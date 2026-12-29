export function formatBRL(cents: number | string | null | undefined): string {
  const value = Number(cents ?? 0) / 100;
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number.isFinite(value) ? value : 0);
}

export function safeCsvCell(value: unknown): string {
  let text = String(value ?? '').replace(/[\r\n]+/g, ' ');
  if (/^[\s]*[=+\-@\t]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}

export function csv(rows: Array<Record<string, unknown>>, columns: string[]): string {
  const header = columns.map(safeCsvCell).join(';');
  const body = rows.map(row => columns.map(key => safeCsvCell(row[key])).join(';'));
  return [header, ...body].join('\r\n');
}

export function formatDate(value: string | Date): string {
  return new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo' }).format(new Date(value));
}

export function titleText(segments: unknown): string {
  if (!Array.isArray(segments)) return '';
  return segments.map((segment) => typeof segment?.text === 'string' ? segment.text : '').join('');
}
