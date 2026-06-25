// TDS rate + threshold master — VERSIONED BY FINANCIAL YEAR.
//
// This is the single thing you update each April after the Finance Act.
// The engine reads from here; nothing about rates lives in code or in the
// LLM. >>> The values below are ILLUSTRATIVE. Verify every rate/threshold
// against the Finance Act and CBDT circulars for the relevant FY. <<<
//
// Fields per section:
//   rate              : default rate (%)
//   ratesByPayeeType  : optional overrides, e.g. 194C individual/HUF vs others
//   thresholdSingle   : per-transaction limit; a single payment >= this triggers
//   thresholdAggregate: per-payee annual limit; aggregate >= this triggers
//   rateNoPan         : penal rate when PAN is missing/invalid (Sec 206AA)

export const TDS_CONFIG = {
  "2025-26": {
    "194C": {
      description: "Payments to contractors",
      ratesByPayeeType: { individual_huf: 1, default: 2 },
      thresholdSingle: 30000,
      thresholdAggregate: 100000,
      rateNoPan: 20,
    },
    "194J": {
      description: "Professional / technical fees",
      rate: 10, // technical services are 2% — flagged for review, not auto-applied
      thresholdSingle: 50000,
      thresholdAggregate: 50000,
      rateNoPan: 20,
    },
    "194H": {
      description: "Commission / brokerage",
      rate: 2,
      thresholdSingle: 20000,
      thresholdAggregate: 20000,
      rateNoPan: 20,
    },
    "194I-building": {
      description: "Rent — land/building/furniture",
      rate: 10,
      thresholdSingle: 0,
      thresholdAggregate: 600000,
      rateNoPan: 20,
    },
    "194I-plant": {
      description: "Rent — plant/machinery",
      rate: 2,
      thresholdSingle: 0,
      thresholdAggregate: 600000,
      rateNoPan: 20,
    },
    "194A": {
      description: "Interest other than securities",
      rate: 10,
      thresholdSingle: 0,
      thresholdAggregate: 5000,
      rateNoPan: 20,
    },
  },
};

export function tdsConfig(fy) {
  const c = TDS_CONFIG[fy];
  if (!c) throw new Error(`No TDS config for FY ${fy}`);
  return c;
}
