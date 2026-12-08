/**
 * Reads a list that older records may hold as a comma-separated string instead of an array.
 * Returns undefined only when the value is missing, so `a || b || []` fallbacks keep working.
 */
export function asList(value: unknown): string[] | undefined {
  if (value === undefined || value === null) return undefined;
  const list = Array.isArray(value) ? value : typeof value === 'string' ? value.split(',') : [];
  return list.map((item) => String(item ?? '').trim()).filter(Boolean);
}
