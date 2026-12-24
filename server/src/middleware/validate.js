export function cleanString(value, field, max = 100, required = true) {
  if (typeof value !== 'string') throw Object.assign(new Error(`${field} must be text.`), { status: 400, code: 'VALIDATION_ERROR' });
  const v = value.trim();
  if (required && !v) throw Object.assign(new Error(`${field} is required.`), { status: 400, code: 'VALIDATION_ERROR' });
  if (v.length > max) throw Object.assign(new Error(`${field} is too long.`), { status: 400, code: 'VALIDATION_ERROR' });
  return v;
}
export function amount(value, field = 'amount', allowZero = false) {
  const n = Number(value);
  if (!Number.isFinite(n) || n > 1e9 || (allowZero ? n < 0 : n <= 0)) throw Object.assign(new Error(`${field} must be a valid ${allowZero ? 'non-negative' : 'positive'} amount.`), { status: 400, code: 'VALIDATION_ERROR' });
  return n;
}
export function isoDate(value, field) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(`${value}T00:00:00Z`)) || new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) !== value) throw Object.assign(new Error(`${field} must be a valid YYYY-MM-DD date.`), { status: 400, code: 'VALIDATION_ERROR' });
  return value;
}
export function monthKey(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}$/.test(value) || Number(value.slice(5)) < 1 || Number(value.slice(5)) > 12) throw Object.assign(new Error('Month must use YYYY-MM format.'), { status: 400, code: 'VALIDATION_ERROR' });
  return value;
}
