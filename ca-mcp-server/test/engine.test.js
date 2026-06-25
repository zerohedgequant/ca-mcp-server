import test from "node:test";
import assert from "node:assert/strict";
import { buildGstr1 } from "../src/gstr1.js";
import { buildGstr3bSummary, reconcile3b } from "../src/gstr3b.js";
import { computeTds } from "../src/tds.js";

// The 3-invoice worked example (supplier in MH / state 27):
//  inv1 B2B intra MH 1,00,000 @18  -> CGST 9000 + SGST 9000
//  inv2 B2B inter GJ   50,000 @18  -> IGST 9000
//  inv3 B2C intra MH   20,000 @18  -> CGST 1800 + SGST 1800
const recs = [
  { invoiceNo: "1", invoiceDate: "2025-04-01", counterpartyName: "A", counterpartyGstin: "27AAPFU0939F1ZV", placeOfSupply: "27", supplierState: "27", taxableValue: 100000, rate: 18, cgst: 9000, sgst: 9000, igst: 0, cess: 0, invoiceValue: 118000, hsn: "", reverseCharge: false },
  { invoiceNo: "2", invoiceDate: "2025-04-01", counterpartyName: "B", counterpartyGstin: "24AAPFU0939F1Z6", placeOfSupply: "24", supplierState: "27", taxableValue: 50000, rate: 18, cgst: 0, sgst: 0, igst: 9000, cess: 0, invoiceValue: 59000, hsn: "", reverseCharge: false },
  { invoiceNo: "3", invoiceDate: "2025-04-01", counterpartyName: "Walk-in", counterpartyGstin: null, placeOfSupply: "27", supplierState: "27", taxableValue: 20000, rate: 18, cgst: 1800, sgst: 1800, igst: 0, cess: 0, invoiceValue: 23600, hsn: "", reverseCharge: false },
];

test("GSTR-1: buckets B2B invoice-level, B2C-small summarized", () => {
  const r = buildGstr1(recs, { fy: "2025-26" });
  assert.equal(r.b2b.length, 2);
  assert.equal(r.b2cLarge.length, 0);
  assert.equal(r.b2cSmall.length, 1); // single POS|rate bucket
  assert.equal(r.b2cSmall[0].taxableValue, 20000);
});

test("GSTR-1: inter-state B2C above threshold -> B2C Large", () => {
  const big = [{ invoiceNo: "9", invoiceDate: "2025-04-02", counterpartyName: "C", counterpartyGstin: null, placeOfSupply: "29", supplierState: "27", taxableValue: 340000, rate: 18, cgst: 0, sgst: 0, igst: 61200, cess: 0, invoiceValue: 401200, hsn: "", reverseCharge: false }];
  const r = buildGstr1(big, { fy: "2025-26" });
  assert.equal(r.b2cLarge.length, 1);
  assert.equal(r.b2cSmall.length, 0);
});

test("GSTR-3B 3.1(a) ties to the worked example", () => {
  const s = buildGstr3bSummary(recs)["3.1(a)"];
  assert.equal(s.taxableValue, 170000);
  assert.equal(s.igst, 9000);
  assert.equal(s.cgst, 10800);
  assert.equal(s.sgst, 10800);
});

test("reconcile3b flags a portal mismatch with GSTR-1A action", () => {
  const computed = buildGstr3bSummary(recs)["3.1(a)"];
  const portal = { ...computed, igst: 0, cgst: 19800 }; // POS error: inter booked as intra
  const r = reconcile3b(computed, portal);
  assert.equal(r.matches, false);
  assert.ok(r.mismatches.length >= 1);
  assert.match(r.action, /GSTR-1A/);
});

test("TDS: 194J @10% over threshold", () => {
  const { lines } = computeTds([{ payee: "Consultant", pan: "AAPPU0939F", section: "194J", amount: 50000 }], "2025-26");
  assert.equal(lines[0].tds, 5000);
});

test("TDS: 194C rate differs by payee type", () => {
  const { lines } = computeTds([
    { payee: "Mr X (indiv)", pan: "AAPPU0939F", section: "194C", amount: 100000 },
    { payee: "Y Pvt Ltd", pan: "AAPCU0939F", section: "194C", amount: 100000 },
  ], "2025-26");
  const indiv = lines.find((l) => l.payee.includes("indiv"));
  const co = lines.find((l) => l.payee.includes("Pvt"));
  assert.equal(indiv.rate, 1);
  assert.equal(co.rate, 2);
});

test("TDS: missing PAN -> penal 20%", () => {
  const { lines, flags } = computeTds([{ payee: "NoPan", pan: "", section: "194J", amount: 50000 }], "2025-26");
  assert.equal(lines[0].rate, 20);
  assert.equal(lines[0].tds, 10000);
  assert.ok(flags.some((f) => /PAN/.test(f.message)));
});

test("TDS: below threshold -> no deduction", () => {
  const { lines } = computeTds([{ payee: "Small", pan: "AAPPU0939F", section: "194J", amount: 10000 }], "2025-26");
  assert.equal(lines[0].deductible, false);
  assert.equal(lines[0].tds, 0);
});

test("TDS: aggregate crossing triggers deduction on each payment", () => {
  const { lines } = computeTds([
    { payee: "Z", pan: "AAPCU0939F", section: "194C", amount: 40000 },
    { payee: "Z", pan: "AAPCU0939F", section: "194C", amount: 70000 }, // aggregate 110000 > 100000
  ], "2025-26");
  assert.ok(lines.every((l) => l.deductible));
});
