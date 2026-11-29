/**
 * Экранирует SQL-идентификатор (имя таблицы или колонки) двойными кавычками.
 */
export function quoteIdent(name: string): string {
  return `"${name.replace(/"/g, '""')}"`;
}

/**
 * Экранирует строковый SQL-литерал одинарными кавычками.
 */
export function quoteLiteral(val: string): string {
  return `'${val.replace(/'/g, "''")}'`;
}

/**
 * Преобразует значение null_percentage из DuckDB SUMMARIZE (число или строка с '%') в число.
 */
export function parseNullPercentage(raw: unknown): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  const parsed = parseFloat(String(raw ?? '0').replace('%', '').trim());
  return Number.isFinite(parsed) ? parsed : 0;
}

/**
 * Приводит имя загруженного файла к безопасному имени SQL-таблицы.
 */
export function sanitizeTableName(filename: string): string {
  const cleaned = filename
    .replace(/\.[^/.]+$/, '')
    .replace(/[^a-zA-Z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .toLowerCase();
  return cleaned || 'uploaded_table';
}

/**
 * Сериализует табличные данные в CSV с UTF-8 BOM для корректного открытия кириллицы в Excel.
 */
export function serializeCsv(
  columns: string[],
  rows: Record<string, unknown>[]
): string {
  if (columns.length === 0) return '';

  const escapeVal = (val: unknown): string => {
    if (val === null || val === undefined) return '';
    const str = String(val);
    if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const header = columns.map(escapeVal).join(',');
  const body = rows
    .map((row) => columns.map((col) => escapeVal(row[col])).join(','))
    .join('\n');

  return `\uFEFF${header}\n${body}`;
}

/**
 * Сериализует строки результата в форматированный JSON.
 */
export function serializeJson(rows: Record<string, unknown>[]): string {
  return JSON.stringify(rows, null, 2);
}

/**
 * Запускает скачивание текстового файла на стороне браузера.
 */
export function triggerFileDownload(
  content: string,
  mimeType: string,
  filename: string
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Проверяет, содержит ли строковое значение лишние пробелы в начале или конце.
 */
export function hasOuterWhitespace(val: unknown): boolean {
  return typeof val === 'string' && val.length > 0 && val !== val.trim();
}

/**
 * Форматирует крупные числа на осях графиков в компактный вид (тыс., млн).
 */
export function formatCompactNumber(value: number): string {
  if (!Number.isFinite(value)) return '0';
  const abs = Math.abs(value);
  if (abs >= 1_000_000) {
    const num = value / 1_000_000;
    return `${Number.isInteger(num) ? num : Number(num.toFixed(1))} млн`;
  }
  if (abs >= 10_000) {
    const num = value / 1_000;
    return `${Number.isInteger(num) ? num : Number(num.toFixed(1))} тыс.`;
  }
  return value.toLocaleString('ru-RU');
}

/**
 * Подготавливает одиночный SQL-запрос к выполнению с EXPLAIN.
 */
export function buildExplainSql(sql: string): string {
  const cleaned = sql.trim().replace(/;+\s*$/, '').trim();
  if (!cleaned) return '';
  if (/^EXPLAIN\b/i.test(cleaned)) return cleaned;
  return `EXPLAIN ${cleaned}`;
}
