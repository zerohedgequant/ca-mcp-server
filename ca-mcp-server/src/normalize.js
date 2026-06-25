// Normalization layer.
//
// Input: raw rows (objects with whatever headers the client used) + a column
// mapping {canonicalField: "Client Header"}. The mapping is the part an LLM
// is good at proposing; the coercion + validation below is deterministic and
// must NEVER silently "fix" tax math — it flags and lets the CA decide.

import { normalizeGstin, isValidGstin } from "./gstin.js";
import { isInterState, lineTax } from "./schema.js";

const SEV = { ERROR: "error", WARN: "warn" };

// "₹1,00,000.50" / " 1,00,000 " / "(500)" -> number
export function coerceNumber(raw) {
  if (raw == null || raw === "") return null;
  if (typeof raw === "number") return raw;
  let s = String(raw).trim();
  const negative = /^\(.*\)$/.test(s);
  s = s.replace(/[₹,\s()]/g, "");
  if (s === "" || isNaN(Number(s))) return null;
  const n = Number(s);
  return negative ? -n : n;
}

// Accepts 2024-03-31, 31/03/2024, 31-03-2024, 03/31/2024 (heuristic), Excel serials.
export function coerceDate(raw) {
  if (raw == null || raw === "") return null;
  if (typeof raw === "number") {
    // Excel serial date (1900 system).
    const ms = (raw - 25569) * 86400 * 1000;
    const d = new Date(ms);
    return isNaN(d) ? null : d.toISOString().slice(0, 10);
  }
  const s = String(raw).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const m = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/);
  if (m) {
    let [, a, b, y] = m;
    a = +a; b = +b; y = +y;
    if (y < 100) y += 2000;
    // Prefer dd/mm/yyyy (Indian convention); fall back to mm/dd if day>12.
    let day = a, mon = b;
    if (a > 12 && b <= 12) { day = a; mon = b; }
    else if (b > 12 && a <= 12) { day = b; mon = a; }
    const d = new Date(Date.UTC(y, mon - 1, day));
    return isNaN(d) ? null : d.toISOString().slice(0, 10);
  }
  const d = new Date(s);
  return isNaN(d) ? null : d.toISOString().slice(0, 10);
}

function pick(row, header) {
  if (header == null) return undefined;
  return row[header];
}

/**
 * @param {Object[]} rawRows
 * @param {Record<string,string>} mapping canonicalField -> client header
 * @param {Object} opts { supplierState: "27", taxToleranceRupees?: number }
 * @returns {{records: CanonicalInvoice[], issues: Object[]}}
 */
export function normalizeInvoices(rawRows, mapping, opts = {}) {
  const supplierState = opts.supplierState;
  const tol = opts.taxToleranceRupees ?? 1; // rounding slack
  if (!supplierState) throw new Error("opts.supplierState (2-digit code) is required");

  const records = [];
  const issues = [];
  const flag = (rowIdx, field, severity, message) =>
    issues.push({ row: rowIdx, field, severity, message });

  rawRows.forEach((row, i) => {
    const rowNo = i + 1;

    const rawGstin = pick(row, mapping.counterpartyGstin);
    const gstin = normalizeGstin(rawGstin);
    let counterpartyGstin = null;
    if (gstin) {
      if (isValidGstin(gstin)) counterpartyGstin = gstin;
      else flag(rowNo, "counterpartyGstin", SEV.ERROR, `GSTIN "${gstin}" fails checksum — treated as unregistered (B2C)`);
    }

    const taxableValue = coerceNumber(pick(row, mapping.taxableValue));
    const rate = coerceNumber(pick(row, mapping.rate));
    const cgst = coerceNumber(pick(row, mapping.cgst)) ?? 0;
    const sgst = coerceNumber(pick(row, mapping.sgst)) ?? 0;
    const igst = coerceNumber(pick(row, mapping.igst)) ?? 0;
    const cess = coerceNumber(pick(row, mapping.cess)) ?? 0;
    const invoiceDate = coerceDate(pick(row, mapping.invoiceDate));
    let placeOfSupply = pick(row, mapping.placeOfSupply);
    placeOfSupply = placeOfSupply == null ? supplierState : String(placeOfSupply).trim().padStart(2, "0").slice(0, 2);

    if (taxableValue == null) flag(rowNo, "taxableValue", SEV.ERROR, "Missing/unparseable taxable value");
    if (!invoiceDate) flag(rowNo, "invoiceDate", SEV.ERROR, "Missing/unparseable invoice date");

    const rec = {
      invoiceNo: String(pick(row, mapping.invoiceNo) ?? "").trim(),
      invoiceDate,
      counterpartyName: String(pick(row, mapping.counterpartyName) ?? "").trim(),
      counterpartyGstin,
      placeOfSupply,
      supplierState,
      taxableValue: taxableValue ?? 0,
      rate: rate ?? 0,
      cgst, sgst, igst, cess,
      invoiceValue: coerceNumber(pick(row, mapping.invoiceValue)) ?? ((taxableValue ?? 0) + cgst + sgst + igst + cess),
      hsn: String(pick(row, mapping.hsn) ?? "").trim(),
      reverseCharge: /^(y|yes|true|1)$/i.test(String(pick(row, mapping.reverseCharge) ?? "").trim()),
    };

    // ---- Cross-checks that catch real-world errors (do not auto-correct) ----

    // 1. tax = rate% of taxable, within tolerance
    if (taxableValue != null && rate != null) {
      const expected = +(taxableValue * rate / 100).toFixed(2);
      const actual = lineTax(rec);
      if (Math.abs(expected - actual) > tol) {
        flag(rowNo, "tax", SEV.ERROR, `Tax ${actual} != ${rate}% of ${taxableValue} (=${expected})`);
      }
    }

    // 2. intra-state must split CGST+SGST; inter-state must be IGST. A mismatch
    //    here is the classic POS error that becomes unfixable after GSTR-1 locks.
    const inter = isInterState(rec);
    if (lineTax(rec) > 0) {
      if (inter && (cgst > 0 || sgst > 0)) {
        flag(rowNo, "placeOfSupply", SEV.ERROR, `Inter-state (POS ${placeOfSupply} != ${supplierState}) but CGST/SGST charged — should be IGST`);
      }
      if (!inter && igst > 0) {
        flag(rowNo, "placeOfSupply", SEV.ERROR, `Intra-state but IGST charged — should be CGST+SGST`);
      }
    }

    // 3. judgment items we must surface, never decide
    if (rec.reverseCharge) flag(rowNo, "reverseCharge", SEV.WARN, "RCM supply — review GSTR-3B Table 3.1(d), not 3.1(a)");
    if (rate === 0) flag(rowNo, "rate", SEV.WARN, "0% — classify as zero-rated / nil / exempt before bucketing");

    records.push(rec);
  });

  return { records, issues };
}
