// PAN validation.
// A PAN is 10 chars: 5 letters + 4 digits + 1 letter.
// The 4th character encodes the holder type (P=individual, C=company,
// F=firm, H=HUF, A=AOP, T=trust, B=BOI, etc.). We expose that because
// TDS rates under some sections (e.g. 194C) depend on whether the payee
// is an individual/HUF vs. anyone else.

const PAN_RE = /^[A-Z]{5}[0-9]{4}[A-Z]$/;

const HOLDER_TYPE = {
  P: "individual",
  H: "huf",
  C: "company",
  F: "firm",
  A: "aop",
  T: "trust",
  B: "boi",
  L: "local_authority",
  J: "artificial_juridical",
  G: "government",
};

export function isValidPan(pan) {
  if (!pan || typeof pan !== "string") return false;
  return PAN_RE.test(pan.trim().toUpperCase());
}

export function panHolderType(pan) {
  if (!isValidPan(pan)) return null;
  const code = pan.trim().toUpperCase()[3];
  return HOLDER_TYPE[code] ?? "unknown";
}

// For 194C-style rate selection: is the payee an individual or HUF?
export function isIndividualOrHuf(pan) {
  const t = panHolderType(pan);
  return t === "individual" || t === "huf";
}
