import test from "node:test";
import assert from "node:assert/strict";
import { isValidGstin, gstinCheckDigit, stateCodeFromGstin, normalizeGstin } from "../src/gstin.js";
import { isValidPan, isIndividualOrHuf, panHolderType } from "../src/pan.js";

test("GSTIN: valid checksum passes", () => {
  assert.equal(isValidGstin("27AAPFU0939F1ZV"), true);
});

test("GSTIN: wrong check digit fails", () => {
  assert.equal(isValidGstin("27AAPFU0939F1ZX"), false);
});

test("GSTIN: trailing space and lowercase tolerated", () => {
  assert.equal(isValidGstin("  27aapfu0939f1zv "), true);
});

test("GSTIN: bad format fails", () => {
  assert.equal(isValidGstin("27AAPFU0939F1Z"), false); // 14 chars
  assert.equal(isValidGstin("ABCDE"), false);
});

test("GSTIN: state code extracted", () => {
  assert.equal(stateCodeFromGstin("27AAPFU0939F1ZV"), "27");
});

test("GSTIN: check digit is computed correctly", () => {
  assert.equal(gstinCheckDigit("27AAPFU0939F1Z"), "V");
});

test("PAN: format validation", () => {
  assert.equal(isValidPan("AAPFU0939F"), true);
  assert.equal(isValidPan("AAPF0939F"), false);
  assert.equal(isValidPan(""), false);
});

test("PAN: holder type from 4th char", () => {
  assert.equal(panHolderType("AAPFU0939F"), "firm");      // F
  assert.equal(panHolderType("AAPPU0939F"), "individual"); // P
  assert.equal(isIndividualOrHuf("AAPPU0939F"), true);
  assert.equal(isIndividualOrHuf("AAPFU0939F"), false);
});
