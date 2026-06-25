// Excel ingest: turn a base64-encoded .xlsx (as it arrives from a Gmail
// attachment) into raw rows. Deliberately dumb — it does NOT interpret the
// data, only reads the first sheet into objects keyed by header. All the
// interpretation happens in normalize.js, where it can be validated.

import * as XLSX from "xlsx";

export function readWorkbookBase64(base64, opts = {}) {
  const buf = Buffer.from(base64, "base64");
  const wb = XLSX.read(buf, { type: "buffer", cellDates: false });
  const sheetName = opts.sheet ?? wb.SheetNames[0];
  const ws = wb.Sheets[sheetName];
  if (!ws) throw new Error(`Sheet "${sheetName}" not found`);
  // defval keeps empty cells as "" so downstream coercion sees them.
  const rows = XLSX.utils.sheet_to_json(ws, { defval: "", raw: true });
  return { sheetName, headers: Object.keys(rows[0] ?? {}), rows };
}
