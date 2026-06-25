# ca-mcp-server

An MCP server skeleton for a CA workflow: a client emails an invoice/payment
Excel via Gmail, an agent (Claude) orchestrates, and this server turns the data
into **GSTR-1**, **GSTR-3B (3.1)** and **TDS** workings.

It is a **preparer's tool with a human in the loop**, not an autonomous filer.
The deterministic math lives in plain functions (unit-tested); the agent only
orchestrates and proposes the column mapping.

## Why it's shaped this way

- **Tax math is code, not LLM.** Rates/thresholds are versioned config
  (`src/config/*`). The engine reads them; nothing is hallucinated.
- **Post July-2025 reality.** GSTR-3B Table 3.1/3.2 auto-populate from GSTR-1
  and are **locked**. So the server's job is (a) produce a correct GSTR-1 and
  (b) **reconcile** the portal's auto-populated 3B against books *before*
  filing — while the GSTR-1A correction window is open. See `reconcile3b`.
- **Surface judgment, never decide it.** RCM, zero-rated supplies, POS errors,
  tax mismatches, missing PAN → flagged as `issues`, not silently fixed.

## Layout

```
src/
  gstin.js      GSTIN format + check-digit validation
  pan.js        PAN validation + holder type (drives 194C rate)
  schema.js     canonical invoice shape + helpers
  normalize.js  messy rows -> canonical records + issues  (the hard 60%)
  gstr1.js      bucket into B2B / B2C-Large / B2C-Small
  gstr3b.js     3.1(a)/(d) rollup + reconcile3b()
  tds.js        config-driven TDS engine
  excel.js      base64 .xlsx -> raw rows (SheetJS)
  server.js     MCP wiring (tools)
  config/       tds-rates.js, gst-thresholds.js  <-- update each April
test/           node:test suites (run: npm test)
```

## Tools exposed

| Tool | Purpose |
|---|---|
| `validate_gstin` | format + checksum |
| `ingest_invoice_excel` | base64 xlsx -> rows + headers |
| `normalize_invoices` | rows + mapping -> canonical records + issues |
| `build_gstr1` | GSTR-1 tables + totals |
| `build_gstr3b` | 3.1(a)/(d) + optional reconciliation |
| `compute_tds` | per-payment TDS + section summary + flags |

## Run

```bash
npm install
npm test          # 22 tests, all deterministic
npm start         # MCP server on stdio
```

Register in an MCP client (e.g. Claude Desktop `claude_desktop_config.json`):

```json
{ "mcpServers": { "ca": { "command": "node", "args": ["/abs/path/src/server.js"] } } }
```

## Intended agent loop

1. Gmail MCP: fetch the `.xlsx` attachment, identify client.
2. `ingest_invoice_excel` -> raw rows + headers.
3. Agent proposes `mapping` (header -> canonical field).
4. `normalize_invoices` -> records + **issues**. Agent surfaces issues to the CA.
5. `build_gstr1` / `build_gstr3b` -> workings.
6. After GSTR-1 filing, pass the portal's auto-populated 3.1 to `build_gstr3b`
   for **reconciliation**; resolve any mismatch via GSTR-1A before filing 3B.

## Hard boundaries (do not cross in code)

- **Filing** requires a licensed **GSP** connection — not implemented and not a
  "just call the API" step. This server stops at producing validated workings.
- ITC eligibility (Sec 17(5), Rule 42/43), RCM applicability, place-of-supply
  for services, and HSN classification are **CA judgment** — flagged, never
  auto-resolved.
- Every rate/threshold in `config/` is **illustrative** — verify against the
  current Finance Act / notifications before production use.
