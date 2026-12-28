/** Spreadsheets run cells that start like this as formulas, and names are chosen by users. */
const LOOKS_LIKE_FORMULA = /^[=+\-@\t\r]/;

function formatCell(value: string | number): string {
  if (typeof value === "number") return String(value);
  const safe = LOOKS_LIKE_FORMULA.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

/** Starts with a byte order mark, without which Excel garbles accented names. */
export function formatCsv(rows: (string | number)[][]): string {
  return "\uFEFF" + rows.map((row) => row.map(formatCell).join(",") + "\r\n").join("");
}
