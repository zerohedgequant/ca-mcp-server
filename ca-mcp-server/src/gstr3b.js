// GSTR-3B builder.
//
// Post July-2025 reality: Table 3.1/3.2 auto-populate from GSTR-1 and are
// LOCKED. So this module's value is two-fold:
//   (a) produce the EXPECTED 3.1 figures from the same source data, and
//   (b) reconcile those against whatever the portal actually auto-populated,
//       so discrepancies are caught while the GSTR-1A window is still open.

import { isInterState, lineTax } from "./schema.js";

const round2 = (n) => +n.toFixed(2);

export function buildGstr3bSummary(records) {
  // 3.1(a) outward taxable (standard) ; 3.1(d) inward RCM ; flagged = rate 0
  const a = { taxableValue: 0, igst: 0, cgst: 0, sgst: 0, cess: 0 };
  const d = { taxableValue: 0, igst: 0, cgst: 0, sgst: 0, cess: 0 };
  const needsReview = [];

  for (const inv of records) {
    if (inv.rate === 0) { needsReview.push({ invoiceNo: inv.invoiceNo, reason: "zero/nil/exempt -> 3.1(b)/(c)/(e)" }); continue; }
    const bucket = inv.reverseCharge ? d : a;
    bucket.taxableValue += inv.taxableValue;
    bucket.igst += inv.igst; bucket.cgst += inv.cgst; bucket.sgst += inv.sgst; bucket.cess += inv.cess;
  }

  const fix = (o) => ({
    taxableValue: round2(o.taxableValue), igst: round2(o.igst),
    cgst: round2(o.cgst), sgst: round2(o.sgst), cess: round2(o.cess),
  });

  return { "3.1(a)": fix(a), "3.1(d)": fix(d), needsReview };
}

// Compare our computed 3.1(a) against the portal's auto-populated figures.
// Returns per-field deltas above tolerance — the actionable reconciliation output.
export function reconcile3b(computed, portalAutoPopulated, toleranceRupees = 1) {
  const fields = ["taxableValue", "igst", "cgst", "sgst", "cess"];
  const mismatches = [];
  for (const f of fields) {
    const c = computed[f] ?? 0;
    const p = portalAutoPopulated[f] ?? 0;
    if (Math.abs(c - p) > toleranceRupees) {
      mismatches.push({ field: f, computed: c, portal: p, delta: round2(c - p) });
    }
  }
  return {
    matches: mismatches.length === 0,
    mismatches,
    action: mismatches.length
      ? "Resolve via GSTR-1A BEFORE filing GSTR-3B (3.1/3.2 are locked)."
      : "Computed figures tie to portal; safe to file.",
  };
}
