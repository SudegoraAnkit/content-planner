export const DEFAULT_TZ = 'Asia/Kolkata';

export const STAGES = [
  { key: 'IDEA', label: 'Idea', color: '#64748b' },
  { key: 'SCRIPTING', label: 'Scripting', color: '#8b5cf6' },
  { key: 'SHOOTING', label: 'Shooting', color: '#f59e0b' },
  { key: 'EDITING', label: 'Editing', color: '#0ea5e9' },
  { key: 'READY_TO_UPLOAD', label: 'Ready to upload', color: '#10b981' },
  { key: 'SCHEDULED', label: 'Scheduled', color: '#6366f1' },
  { key: 'PUBLISHED', label: 'Published', color: '#22c55e' },
];

export const FORMATS = [
  { key: 'ONE_OFF', label: 'One-off video' },
  { key: 'SHORT', label: 'Short' },
  { key: 'COURSE', label: 'Course' },
  { key: 'SHOW', label: 'Show' },
];

export const LANGUAGES = [
  'Hinglish', 'Hindi', 'English', 'Tamil', 'Telugu', 'Marathi',
  'Bengali', 'Gujarati', 'Kannada', 'Malayalam', 'Punjabi', 'Odia', 'Urdu',
];

export function stageMeta(key) {
  return STAGES.find((s) => s.key === key) || STAGES[0];
}

export function formatLabel(key) {
  return FORMATS.find((f) => f.key === key)?.label || key;
}

export function formatNumberIN(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '—';
  return new Intl.NumberFormat('en-IN').format(Number(value));
}

export function formatCurrencyIN(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '—';
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(Number(value));
}

// Formats dates like "15 Aug 2027" in IST (Asia/Kolkata)
export function formatDateIN(isoOrDate, tz = DEFAULT_TZ) {
  if (!isoOrDate) return '—';
  const date = typeof isoOrDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(isoOrDate)
    ? new Date(`${isoOrDate}T00:00:00+05:30`)
    : new Date(isoOrDate);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: tz,
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

// Formats times like "6:30 pm" in IST 12-hour clock
export function formatTimeIN(iso, tz = DEFAULT_TZ) {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: tz,
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(date);
}

export function formatDateTimeIN(iso, tz = DEFAULT_TZ) {
  if (!iso) return 'Not scheduled';
  return `${formatDateIN(iso, tz)}, ${formatTimeIN(iso, tz)}`;
}

// Convert ISO instant into <input type="datetime-local"> string in Asia/Kolkata (+05:30)
export function toIstDatetimeLocal(iso) {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: DEFAULT_TZ,
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hour12: false,
  }).formatToParts(date);
  const get = (t) => parts.find((p) => p.type === t)?.value || '00';
  const hh = get('hour') === '24' ? '00' : get('hour');
  return `${get('year')}-${get('month')}-${get('day')}T${hh}:${get('minute')}`;
}

// Convert a local datetime string from input (assumed IST) to UTC ISO string
export function istLocalToIso(localStr) {
  if (!localStr) return null;
  const trimmed = localStr.length === 16 ? `${localStr}:00` : localStr;
  return new Date(`${trimmed}+05:30`).toISOString();
}

export function formatMmSs(totalSec) {
  const s = Math.max(0, Math.floor(Number(totalSec) || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}
