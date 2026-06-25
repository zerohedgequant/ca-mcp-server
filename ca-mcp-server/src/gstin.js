// GSTIN validation: format check + check-digit (15th char) verification.
//
// GSTIN layout (15 chars):
//   [0-1]   state code (2 digits)
//   [2-11]  PAN (10 chars)
//   [12]    entity number for the PAN within the state (1 char, 1-9 / A-Z)
//   [13]    'Z' by default (reserved)
//   [14]    check digit (computed from the first 14 chars)
//
// The check digit uses a base-36 alphanumeric checksum. This is the same
// algorithm the GSTN portal uses, so a value that fails here is almost
// certainly a typo in the client's sheet — exactly what we want to catch
// at ingestion rather than after GSTR-1 is filed and locked.

const CODEPOINTS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const MOD = CODEPOINTS.length; // 36

// 14th char is conventionally 'Z'; we allow it but most real GSTINs use Z.
const GSTIN_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

export function gstinCheckDigit(first14) {
  let factor = 2;
  let sum = 0;
  for (let i = first14.length - 1; i >= 0; i--) {
    const cp = CODEPOINTS.indexOf(first14[i]);
    if (cp < 0) return null; // illegal character
    let addend = factor * cp;
    factor = factor === 2 ? 1 : 2;
    addend = Math.floor(addend / MOD) + (addend % MOD);
    sum += addend;
  }
  const check = (MOD - (sum % MOD)) % MOD;
  return CODEPOINTS[check];
}

export function normalizeGstin(gstin) {
  if (!gstin || typeof gstin !== "string") return null;
  return gstin.trim().toUpperCase().replace(/\s+/g, "");
}

export function isValidGstinFormat(gstin) {
  const g = normalizeGstin(gstin);
  return !!g && GSTIN_RE.test(g);
}

export function isValidGstin(gstin) {
  const g = normalizeGstin(gstin);
  if (!g || !GSTIN_RE.test(g)) return false;
  return gstinCheckDigit(g.slice(0, 14)) === g[14];
}

export function stateCodeFromGstin(gstin) {
  const g = normalizeGstin(gstin);
  return g ? g.slice(0, 2) : null;
}
