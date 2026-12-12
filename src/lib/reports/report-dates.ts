// Quick period choices for reports, worked out in India time.
export type Preset = 'all' | 'this-month' | 'last-month' | 'last-3-months' | 'this-year' | 'custom';

export const IST_DAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' });
const pad = (n: number) => String(n).padStart(2, '0');
const lastDayOf = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate(); // m is 1-12

/** From / To dates (IST) for a quick period choice. */
export function presetRange(preset: Preset, now = new Date()): { from: string; to: string } {
  const today = IST_DAY.format(now);
  const [y, m] = today.split('-').map(Number);
  const monthStart = (offset: number) => { const t = y * 12 + (m - 1) - offset; return { y: Math.floor(t / 12), m: (t % 12) + 1 }; };
  switch (preset) {
    case 'this-month': return { from: `${y}-${pad(m)}-01`, to: today };
    case 'last-month': { const p = monthStart(1); return { from: `${p.y}-${pad(p.m)}-01`, to: `${p.y}-${pad(p.m)}-${pad(lastDayOf(p.y, p.m))}` }; }
    case 'last-3-months': { const p = monthStart(2); return { from: `${p.y}-${pad(p.m)}-01`, to: today }; }
    case 'this-year': return { from: `${y}-01-01`, to: today };
    default: return { from: '', to: '' };
  }
}
