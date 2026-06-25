import test from "node:test";
import assert from "node:assert/strict";
import { normalizeInvoices, coerceNumber, coerceDate } from "../src/normalize.js";

test("coerceNumber strips currency, commas, spaces", () => {
  assert.equal(coerceNumber("\u20B91,00,000"), 100000);
  assert.equal(coerceNumber(" 1,00,000.50 "), 100000.5);
  assert.equal(coerceNumber("(500)"), -500);
  assert.equal(coerceNumber("abc"), null);
});

test("coerceDate handles dd/mm/yyyy, ISO, and Excel serial", () => {
  assert.equal(coerceDate("31/03/2024"), "2024-03-31");
  assert.equal(coerceDate("2024-03-31"), "2024-03-31");
  assert.equal(coerceDate(45382), "2024-03-31"); // Excel serial
});

const mapping = {
  invoiceNo: "Inv No", invoiceDate: "Date", counterpartyName: "Party",
  counterpartyGstin: "GSTIN", placeOfSupply: "POS", taxableValue: "Taxable",
  rate: "Rate", cgst: "CGST", sgst: "SGST", igst: "IGST",
};

test("missing GSTIN -> B2C; valid -> B2B", () => {
  const rows = [
    { "Inv No": "1", Date: "01/04/2025", Party: "Reg Co", GSTIN: "27AAPFU0939F1ZV", POS: "27", Taxable: "100000", Rate: "18", CGST: "9000", SGST: "9000", IGST: "0" },
    { "Inv No": "2", Date: "01/04/2025", Party: "Walk-in", GSTIN: "", POS: "27", Taxable: "20000", Rate: "18", CGST: "1800", SGST: "1800", IGST: "0" },
  ];
  const { records } = normalizeInvoices(rows, mapping, { supplierState: "27" });
  assert.equal(records[0].counterpartyGstin, "27AAPFU0939F1ZV");
  assert.equal(records[1].counterpartyGstin, null);
});

test("tax mismatch is flagged, not corrected", () => {
  const rows = [
    { "Inv No": "3", Date: "01/04/2025", Party: "X", GSTIN: "", POS: "27", Taxable: "100000", Rate: "18", CGST: "8000", SGST: "9000", IGST: "0" },
  ];
  const { issues } = normalizeInvoices(rows, mapping, { supplierState: "27" });
  assert.ok(issues.some((i) => i.field === "tax" && i.severity === "error"));
});

test("inter-state charged as CGST/SGST is flagged (the unfixable POS error)", () => {
  const rows = [
    { "Inv No": "4", Date: "01/04/2025", Party: "Y", GSTIN: "", POS: "29", Taxable: "100000", Rate: "18", CGST: "9000", SGST: "9000", IGST: "0" },
  ];
  const { issues } = normalizeInvoices(rows, mapping, { supplierState: "27" });
  assert.ok(issues.some((i) => i.field === "placeOfSupply" && i.severity === "error"));
});
