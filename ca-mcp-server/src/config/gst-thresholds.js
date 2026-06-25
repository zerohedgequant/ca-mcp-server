// GST structural thresholds — KEPT IN CONFIG ON PURPOSE.
//
// Thresholds change by notification (e.g. the B2C-Large inter-state limit
// has been revised). The engine never hardcodes these; it reads them by FY.
// >>> VERIFY each value against the current CGST notification before relying
//     on it in production. The numbers below are illustrative defaults. <<<

export const GST_THRESHOLDS = {
  "2025-26": {
    // Inter-state B2C invoice above this value is reported invoice-level in
    // GSTR-1 Table 5 (B2C Large) instead of the rate-wise Table 7 summary.
    b2cLargeInterState: 100000,
  },
};

export function gstThresholds(fy) {
  const t = GST_THRESHOLDS[fy];
  if (!t) throw new Error(`No GST thresholds configured for FY ${fy}`);
  return t;
}
