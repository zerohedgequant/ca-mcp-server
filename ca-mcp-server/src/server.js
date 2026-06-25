// MCP server. Exposes the engine as tools the orchestrating agent calls.
//
// Design note: tools are THIN wrappers over deterministic functions. The agent
// (Claude) decides sequencing and proposes the column mapping; the math here is
// pure code so it can be unit-tested and is never hallucinated.

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

import { isValidGstin } from "./gstin.js";
import { readWorkbookBase64 } from "./excel.js";
import { normalizeInvoices } from "./normalize.js";
import { buildGstr1 } from "./gstr1.js";
import { buildGstr3bSummary, reconcile3b } from "./gstr3b.js";
import { computeTds } from "./tds.js";

const server = new McpServer({ name: "ca-mcp-server", version: "0.1.0" });

const ok = (data) => ({ content: [{ type: "text", text: JSON.stringify(data, null, 2) }] });

server.tool(
  "validate_gstin",
  "Validate a GSTIN's format and check digit.",
  { gstin: z.string() },
  async ({ gstin }) => ok({ gstin, valid: isValidGstin(gstin) })
);

server.tool(
  "ingest_invoice_excel",
  "Parse a base64 .xlsx (e.g. a Gmail attachment) into raw rows + detected headers. Does not interpret data.",
  { base64: z.string(), sheet: z.string().optional() },
  async ({ base64, sheet }) => ok(readWorkbookBase64(base64, { sheet }))
);

server.tool(
  "normalize_invoices",
  "Coerce raw rows into canonical invoices using a column mapping; returns records + issues to review. Never auto-fixes tax math.",
  {
    rawRows: z.array(z.record(z.any())),
    mapping: z.record(z.string()),
    supplierState: z.string().length(2),
    taxToleranceRupees: z.number().optional(),
  },
  async ({ rawRows, mapping, supplierState, taxToleranceRupees }) =>
    ok(normalizeInvoices(rawRows, mapping, { supplierState, taxToleranceRupees }))
);

server.tool(
  "build_gstr1",
  "Bucket canonical invoices into GSTR-1 tables (B2B, B2C-Large, B2C-Small) with totals.",
  { records: z.array(z.record(z.any())), fy: z.string().optional() },
  async ({ records, fy }) => ok(buildGstr1(records, { fy }))
);

server.tool(
  "build_gstr3b",
  "Produce expected GSTR-3B Table 3.1(a)/(d) from canonical invoices; optionally reconcile against portal auto-populated figures.",
  {
    records: z.array(z.record(z.any())),
    portalAutoPopulated: z.record(z.number()).optional(),
  },
  async ({ records, portalAutoPopulated }) => {
    const summary = buildGstr3bSummary(records);
    const out = { summary };
    if (portalAutoPopulated) out.reconciliation = reconcile3b(summary["3.1(a)"], portalAutoPopulated);
    return ok(out);
  }
);

server.tool(
  "compute_tds",
  "Compute TDS per payment + section-wise summary, using the FY rate/threshold config. Flags missing PAN (penal rate) and judgment items.",
  {
    payments: z.array(z.object({
      payee: z.string(), pan: z.string().optional(),
      section: z.string(), amount: z.number(), date: z.string().optional(),
    })),
    fy: z.string(),
  },
  async ({ payments, fy }) => ok(computeTds(payments, fy))
);

const transport = new StdioServerTransport();
await server.connect(transport);
console.error("ca-mcp-server running on stdio");
