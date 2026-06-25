// GSTR-1 builder: buckets canonical invoices into the return's tables.
// Skeleton covers the high-volume tables: B2B (Table 4), B2C Large (Table 5),
// B2C Others (Table 7). SEZ/exports/credit-notes are left as explicit TODOs.

import { isB2B, isInterState, lineTax } from "./schema.js";
import { gstThresholds } from "./config/gst-thresholds.js";

const round2 = (n) => +n.toFixed(2);

export function buildGstr1(records, opts = {}) {
  const fy = opts.fy ?? "2025-26";
  const { b2cLargeInterState } = gstThresholds(fy);

  const b2b = [];          // invoice-level
  const b2cLarge = [];     // invoice-level
  const b2cSmallMap = new Map(); // key: POS|rate -> summary
  const flagged = [];

  for (const inv of records) {
    if (inv.reverseCharge || inv.rate === 0) {
      // Needs separate treatment; don't fold into standard tables silently.
      flagged.push({ invoiceNo: inv.invoiceNo, reason: inv.reverseCharge ? "RCM" : "zero/nil/exempt" });
      continue;
    }

    if (isB2B(inv)) {
      b2b.push({
        invoiceNo: inv.invoiceNo,
        invoiceDate: inv.invoiceDate,
        counterpartyGstin: inv.counterpartyGstin,
        placeOfSupply: inv.placeOfSupply,
        taxableValue: inv.taxableValue,
        rate: inv.rate,
        cgst: inv.cgst, sgst: inv.sgst, igst: inv.igst, cess: inv.cess,
        invoiceValue: inv.invoiceValue,
      });
      continue;
    }

    // B2C
    if (isInterState(inv) && inv.invoiceValue > b2cLargeInterState) {
      b2cLarge.push({
        invoiceNo: inv.invoiceNo,
        invoiceDate: inv.invoiceDate,
        placeOfSupply: inv.placeOfSupply,
        taxableValue: inv.taxableValue,
        rate: inv.rate,
        igst: inv.igst, cess: inv.cess,
        invoiceValue: inv.invoiceValue,
      });
    } else {
      const key = `${inv.placeOfSupply}|${inv.rate}`;
      const cur = b2cSmallMap.get(key) ?? {
        placeOfSupply: inv.placeOfSupply, rate: inv.rate,
        taxableValue: 0, cgst: 0, sgst: 0, igst: 0, cess: 0,
      };
      cur.taxableValue += inv.taxableValue;
      cur.cgst += inv.cgst; cur.sgst += inv.sgst; cur.igst += inv.igst; cur.cess += inv.cess;
      b2cSmallMap.set(key, cur);
    }
  }

  const b2cSmall = [...b2cSmallMap.values()].map((r) => ({
    ...r,
    taxableValue: round2(r.taxableValue),
    cgst: round2(r.cgst), sgst: round2(r.sgst), igst: round2(r.igst), cess: round2(r.cess),
  }));

  const tot = (arr, f) => round2(arr.reduce((s, x) => s + (x[f] || 0), 0));
  const allRows = [...b2b, ...b2cLarge, ...b2cSmall];

  return {
    b2b,
    b2cLarge,
    b2cSmall,
    flagged,
    summary: {
      totalTaxableValue: tot(allRows, "taxableValue"),
      totalCgst: tot(b2b.concat(b2cSmall), "cgst"),
      totalSgst: tot(b2b.concat(b2cSmall), "sgst"),
      totalIgst: tot(allRows, "igst"),
      totalCess: tot(allRows, "cess"),
      counts: { b2b: b2b.length, b2cLarge: b2cLarge.length, b2cSmall: b2cSmall.length, flagged: flagged.length },
    },
  };
}
