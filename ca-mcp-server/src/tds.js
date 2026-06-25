// TDS engine. Entirely config-driven: rates/thresholds come from
// config/tds-rates.js keyed by FY. The engine only knows the *logic*:
//   - pick the section's config
//   - choose rate (payee-type override for 194C; penal 20% if PAN invalid)
//   - apply threshold (single-transaction OR per-payee aggregate)
//
// Aggregate handling: we group by (PAN, section) for the FY. If the cumulative
// amount crosses the aggregate threshold, TDS applies to the whole aggregate.
// (Real-world month-by-month "catch-up" deduction is a refinement, flagged.)

import { isValidPan, isIndividualOrHuf } from "./pan.js";
import { tdsConfig } from "./config/tds-rates.js";

const round2 = (n) => +n.toFixed(2);

function pickRate(cfg, payment) {
  if (cfg.ratesByPayeeType) {
    const k = isIndividualOrHuf(payment.pan) ? "individual_huf" : "default";
    return cfg.ratesByPayeeType[k] ?? cfg.ratesByPayeeType.default;
  }
  return cfg.rate;
}

/**
 * @param {Array<{payee:string, pan:string, section:string, amount:number, date?:string}>} payments
 * @param {string} fy
 * @returns {{lines:Object[], sectionSummary:Object[], flags:Object[]}}
 */
export function computeTds(payments, fy) {
  const conf = tdsConfig(fy);
  const flags = [];

  // Aggregate per (pan|payee, section).
  const groups = new Map();
  for (const p of payments) {
    const key = `${(p.pan || p.payee || "NOPAN")}|${p.section}`;
    const g = groups.get(key) ?? { total: 0, items: [], section: p.section };
    g.total += p.amount || 0;
    g.items.push(p);
    groups.set(key, g);
  }

  const lines = [];
  for (const g of groups.values()) {
    const cfg = conf[g.section];
    if (!cfg) { flags.push({ section: g.section, severity: "error", message: `No config for section ${g.section} in FY ${fy}` }); continue; }

    const anySingleCrosses = g.items.some((p) => (p.amount || 0) >= (cfg.thresholdSingle || Infinity));
    const aggregateCrosses = g.total >= (cfg.thresholdAggregate || Infinity);
    const deductible = anySingleCrosses || aggregateCrosses;

    for (const p of g.items) {
      const panOk = isValidPan(p.pan);
      if (!panOk) flags.push({ payee: p.payee, section: g.section, severity: "warn", message: "Invalid/missing PAN — penal rate (Sec 206AA) applied" });

      let rate = 0, tds = 0;
      if (deductible) {
        rate = panOk ? pickRate(cfg, p) : cfg.rateNoPan;
        tds = round2((p.amount || 0) * rate / 100);
      }
      lines.push({
        payee: p.payee, pan: p.pan ?? null, section: g.section,
        amount: p.amount || 0, deductible, rate, tds,
        reason: deductible ? (anySingleCrosses ? "single-txn threshold" : "aggregate threshold") : "below threshold",
      });
    }
  }

  // Section-wise rollup (the challan / 26Q working).
  const secMap = new Map();
  for (const l of lines) {
    const s = secMap.get(l.section) ?? { section: l.section, totalPaid: 0, totalTds: 0, deductees: 0 };
    s.totalPaid += l.amount; s.totalTds += l.tds; s.deductees += 1;
    secMap.set(l.section, s);
  }
  const sectionSummary = [...secMap.values()].map((s) => ({ ...s, totalPaid: round2(s.totalPaid), totalTds: round2(s.totalTds) }));

  return { lines, sectionSummary, flags };
}
