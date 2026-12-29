export function safeCsvCell(value) {
  let text = String(value ?? '').replace(/[\r\n]+/g, ' ');
  if (/^[\s]*[=+\-@\t]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}
export function toCsv(rows, columns) {
  return [columns.map(safeCsvCell).join(';'), ...rows.map(row => columns.map(key => safeCsvCell(row[key])).join(';'))].join('\r\n');
}
