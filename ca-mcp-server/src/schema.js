// Canonical invoice record — the single shape everything downstream consumes.
// The whole point of normalization is to get every client's messy sheet INTO
// this shape, with anything uncertain pushed out as an `issue` rather than
// silently guessed.

/**
 * @typedef {Object} CanonicalInvoice
 * @property {string}  invoiceNo
 * @property {string}  invoiceDate        ISO yyyy-mm-dd
 * @property {string}  counterpartyName
 * @property {string|null} counterpartyGstin   null => treat as B2C
 * @property {string}  placeOfSupply       2-digit state code
 * @property {string}  supplierState       2-digit state code (the taxpayer)
 * @property {number}  taxableValue
 * @property {number}  rate                GST rate %, e.g. 18
 * @property {number}  cgst
 * @property {number}  sgst
 * @property {number}  igst
 * @property {number}  cess
 * @property {number}  invoiceValue        taxable + all taxes
 * @property {string}  hsn
 * @property {boolean} reverseCharge
 */

export const CANONICAL_FIELDS = [
  "invoiceNo",
  "invoiceDate",
  "counterpartyName",
  "counterpartyGstin",
  "placeOfSupply",
  "supplierState",
  "taxableValue",
  "rate",
  "cgst",
  "sgst",
  "igst",
  "cess",
  "invoiceValue",
  "hsn",
  "reverseCharge",
];

export function isInterState(inv) {
  return inv.placeOfSupply !== inv.supplierState;
}

export function isB2B(inv) {
  return !!inv.counterpartyGstin;
}

// Sum of tax actually present on the line (whichever heads apply).
export function lineTax(inv) {
  return (inv.cgst || 0) + (inv.sgst || 0) + (inv.igst || 0) + (inv.cess || 0);
}
