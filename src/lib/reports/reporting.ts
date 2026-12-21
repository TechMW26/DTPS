// Reporting dashboard and detailed reports. Pure functions over one compact list of clients,
// so every number on every screen and every export is worked out the same way.
//
// Status follows the All Clients page exactly (computeClientStatusFromDocs):
//   lead     = never paid
//   hold     = paid and on hold
//   active   = paid and the latest plan end date is today or later
//   inactive = paid and the latest plan has ended  (shown as "Expired")
// Days are India days (Asia/Kolkata).

export type ClientStatusKey = 'active' | 'inactive' | 'hold' | 'lead';

/** One successful purchase (paid / completed). */
export interface ReportPurchase {
  /** When it was paid (or created), ISO. */
  at: string | null;
  /** Plan start, ISO date or null. */
  start: string | null;
  /** Plan end, ISO date or null. */
  end: string | null;
  amount: number;
  plan: string;
  category: string;
  duration: string;
}

export interface ReportClient {
  id: string;
  name: string;
  code: string;
  phone: string;
  dt: string;
  /** Secondary dietitians (the client also shows on their My Clients and dashboard). */
  dts?: string[];
  hc: string;
  status: ClientStatusKey;
  enrolledAt: string | null;
  /** Successful purchases, oldest first. */
  purchases: ReportPurchase[];
}

export interface ReportPerson { id: string; name: string }

export interface ReportDataset {
  generatedAt: string;
  clients: ReportClient[];
  dietitians: ReportPerson[];
  healthCounselors: ReportPerson[];
}

export interface ReportFilters {
  /** Period, IST days YYYY-MM-DD (empty = all time). */
  from: string;
  to: string;
  category: string;
  plan: string;
  dietitianId: string;
}

export const NO_PLAN = 'No plan';
export const STATUS_LABEL: Record<ClientStatusKey, string> = { active: 'Active', inactive: 'Expired', hold: 'On hold', lead: 'Lead (registered only)' };

const IST = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' });
/** IST day (YYYY-MM-DD) of a date, or '' when missing. */
export function istDay(value: string | Date | null | undefined): string {
  if (!value) return '';
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? '' : IST.format(date);
}
const dayNumber = (day: string) => Math.round(Date.parse(`${day}T00:00:00Z`) / 86400000);
const addDays = (day: string, days: number) => new Date((dayNumber(day) + days) * 86400000).toISOString().slice(0, 10);
const inRange = (day: string, from: string, to: string) => Boolean(day) && (!from || day >= from) && (!to || day <= to);

/** The plan the client is on now: the purchase with the latest end date (same rule as the status). */
export function currentPurchase(client: ReportClient): ReportPurchase | null {
  let best: ReportPurchase | null = null;
  for (const p of client.purchases) {
    if (!best) { best = p; continue; }
    const a = p.end || '', b = best.end || '';
    if (a > b || (a === b && (p.at || '') > (best.at || ''))) best = p;
  }
  return best;
}

/** Days left on the current plan (0 = ends today). Null when there is no end date or the plan has ended. */
export function remainingDays(client: ReportClient, today: string): number | null {
  const plan = currentPurchase(client);
  const end = istDay(plan?.end);
  if (!end) return null;
  const left = dayNumber(end) - dayNumber(today);
  return left >= 0 ? left : null;
}

/** A purchase that is not the client's first one is a renewal. */
export function isRenewal(client: ReportClient, purchase: ReportPurchase): boolean {
  return client.purchases.indexOf(purchase) > 0;
}

/** Did the client book another plan that runs past this purchase's end? */
export function continuesAfter(client: ReportClient, purchase: ReportPurchase): boolean {
  const end = istDay(purchase.end);
  if (!end) return true;
  return client.purchases.some((p) => p !== purchase && istDay(p.end) > end && (istDay(p.start || p.at) || end) >= istDay(purchase.start || purchase.at));
}

/** Clients that match the plan / category / dietitian filters (the period is applied per report). */
export function filterClients(data: ReportDataset, f: ReportFilters): ReportClient[] {
  return data.clients.filter((c) => {
    if (f.dietitianId && c.dt !== f.dietitianId && !(c.dts || []).includes(f.dietitianId)) return false;
    if (!f.category && !f.plan) return true;
    const plan = currentPurchase(c);
    if (f.category && (plan?.category || NO_PLAN) !== f.category) return false;
    if (f.plan && (plan?.plan || NO_PLAN) !== f.plan) return false;
    return true;
  });
}

export function planOptions(data: ReportDataset) {
  const categories = new Set<string>(), plans = new Set<string>();
  for (const c of data.clients) for (const p of c.purchases) { if (p.category) categories.add(p.category); if (p.plan) plans.add(p.plan); }
  return { categories: [...categories].sort(), plans: [...plans].sort() };
}

export interface DashboardNumbers {
  total: number;
  active: number;
  expired: number;
  hold: number;
  lead: number;
  expiring7: number;
  expiring30: number;
  enrolled: number;
  plansSold: number;
  renewals: number;
  ended: number;
  revenue: number;
  byPlan: Array<{ plan: string; active: number; total: number }>;
}

/** Numbers for the dashboard. "Right now" numbers ignore the period; period numbers use it. */
export function dashboardNumbers(clients: ReportClient[], f: ReportFilters, today: string): DashboardNumbers {
  const n: DashboardNumbers = { total: clients.length, active: 0, expired: 0, hold: 0, lead: 0, expiring7: 0, expiring30: 0, enrolled: 0, plansSold: 0, renewals: 0, ended: 0, revenue: 0, byPlan: [] };
  const plans = new Map<string, { active: number; total: number }>();
  for (const c of clients) {
    if (c.status === 'active') n.active++;
    else if (c.status === 'inactive') n.expired++;
    else if (c.status === 'hold') n.hold++;
    else n.lead++;
    const left = c.status === 'active' ? remainingDays(c, today) : null;
    if (left !== null && left <= 7) n.expiring7++;
    if (left !== null && left <= 30) n.expiring30++;
    if ((!f.from && !f.to) || inRange(istDay(c.enrolledAt), f.from, f.to)) n.enrolled++;
    for (const p of c.purchases) {
      if ((!f.from && !f.to) || inRange(istDay(p.at), f.from, f.to)) {
        n.plansSold++;
        n.revenue += p.amount;
        if (isRenewal(c, p)) n.renewals++;
      }
      const end = istDay(p.end);
      if (end && end < today && ((!f.from && !f.to) || inRange(end, f.from, f.to)) && !continuesAfter(c, p)) n.ended++;
    }
    const plan = currentPurchase(c)?.plan || NO_PLAN;
    const row = plans.get(plan) || { active: 0, total: 0 };
    row.total++;
    if (c.status === 'active') row.active++;
    plans.set(plan, row);
  }
  n.byPlan = [...plans.entries()].map(([plan, v]) => ({ plan, ...v })).sort((a, b) => b.active - a.active || b.total - a.total || a.plan.localeCompare(b.plan));
  return n;
}

/** A table: header, rows, and an optional totals line. Every report and export uses this shape. */
export interface ReportTable {
  title: string;
  columns: string[];
  rows: Array<Array<string | number>>;
  totals?: Array<string | number>;
  /** Columns holding numbers (right aligned, summed). */
  numeric?: number[];
}

const money = (v: number) => Math.round(v);
const showDay = (iso: string | null | undefined) => {
  const day = istDay(iso);
  if (!day) return '';
  const [y, m, d] = day.split('-');
  return `${d}-${m}-${y}`;
};
const nameOf = (people: ReportPerson[]) => { const map = new Map(people.map((p) => [p.id, p.name])); return (id: string) => (id ? map.get(id) || 'Unknown' : 'Not assigned'); };
const sumRows = (rows: Array<Array<string | number>>, numeric: number[], label = 'Total') =>
  rows[0] ? rows[0].map((_, i) => (i === 0 ? label : numeric.includes(i) ? rows.reduce((s, r) => s + Number(r[i] || 0), 0) : '')) : undefined;

/** Plan-wise report: every plan under its category, with clients by status and money collected. */
export function planWiseReport(clients: ReportClient[], f: ReportFilters): ReportTable {
  const map = new Map<string, { category: string; plan: string; total: number; active: number; expired: number; hold: number; sold: number; revenue: number }>();
  for (const c of clients) {
    const cur = currentPurchase(c);
    if (cur) {
      const key = `${cur.category || 'Other'}\u0000${cur.plan || NO_PLAN}`;
      const row = map.get(key) || { category: cur.category || 'Other', plan: cur.plan || NO_PLAN, total: 0, active: 0, expired: 0, hold: 0, sold: 0, revenue: 0 };
      row.total++;
      if (c.status === 'active') row.active++; else if (c.status === 'inactive') row.expired++; else if (c.status === 'hold') row.hold++;
      map.set(key, row);
    }
    for (const p of c.purchases) {
      if (f.from || f.to ? !inRange(istDay(p.at), f.from, f.to) : false) continue;
      const key = `${p.category || 'Other'}\u0000${p.plan || NO_PLAN}`;
      const row = map.get(key) || { category: p.category || 'Other', plan: p.plan || NO_PLAN, total: 0, active: 0, expired: 0, hold: 0, sold: 0, revenue: 0 };
      row.sold++; row.revenue += p.amount;
      map.set(key, row);
    }
  }
  const rows = [...map.values()].sort((a, b) => a.category.localeCompare(b.category) || b.total - a.total).map((r) => [r.category, r.plan, r.total, r.active, r.expired, r.hold, r.sold, money(r.revenue)]);
  const numeric = [2, 3, 4, 5, 6, 7];
  return { title: 'Plan-wise report', columns: ['Plan category', 'Plan', 'Clients on this plan', 'Active', 'Expired', 'On hold', 'Plans sold in period', 'Amount collected (Rs)'], rows, numeric, totals: sumRows(rows, numeric) };
}

/** Active clients, one row each, with their plan; and a plan-wise breakup. */
export function activeClientsReport(clients: ReportClient[], people: ReportPerson[], today: string): ReportTable {
  const dt = nameOf(people);
  const rows = clients.filter((c) => c.status === 'active').map((c) => {
    const p = currentPurchase(c);
    return [c.name, c.code, p?.plan || NO_PLAN, p?.category || '', p?.duration || '', showDay(p?.start || p?.at), showDay(p?.end), remainingDays(c, today) ?? '', dt(c.dt)];
  }).sort((a, b) => String(a[2]).localeCompare(String(b[2])) || String(a[0]).localeCompare(String(b[0])));
  return { title: 'Active client report', columns: ['Client', 'Client ID', 'Plan', 'Category', 'Duration', 'Plan start', 'Plan end', 'Days left', 'Dietitian'], rows, numeric: [7] };
}

export function activeByPlan(clients: ReportClient[]): ReportTable {
  const map = new Map<string, number>();
  for (const c of clients) if (c.status === 'active') { const plan = currentPurchase(c)?.plan || NO_PLAN; map.set(plan, (map.get(plan) || 0) + 1); }
  const rows = [...map.entries()].sort((a, b) => b[1] - a[1]).map(([plan, count]) => [plan, count]);
  return { title: 'Active clients by plan', columns: ['Plan', 'Active clients'], rows, numeric: [1], totals: sumRows(rows, [1]) };
}

/** Plans ending in the window (default: next 30 days), plus how many days are left. */
export function planExpiryReport(clients: ReportClient[], people: ReportPerson[], today: string, f: ReportFilters): ReportTable {
  const dt = nameOf(people);
  const from = f.from || today, to = f.to || addDays(today, 30);
  const rows: Array<Array<string | number>> = [];
  for (const c of clients) {
    if (c.status === 'lead') continue;
    const p = currentPurchase(c);
    const end = istDay(p?.end);
    if (!p || !inRange(end, from, to)) continue;
    const left = dayNumber(end) - dayNumber(today);
    rows.push([c.name, c.code, c.phone, p.plan || NO_PLAN, showDay(p.start || p.at), showDay(p.end), left < 0 ? `Ended ${-left} day${left === -1 ? '' : 's'} ago` : left === 0 ? 'Ends today' : `${left} day${left === 1 ? '' : 's'} left`, STATUS_LABEL[c.status], dt(c.dt)]);
  }
  rows.sort((a, b) => String(a[5]).split('-').reverse().join('').localeCompare(String(b[5]).split('-').reverse().join('')));
  return { title: `Plan expiry report (${showDay(from)} to ${showDay(to)})`, columns: ['Client', 'Client ID', 'Phone', 'Plan', 'Plan start', 'Expiry date', 'Days', 'Status', 'Dietitian'], rows };
}

/** Days remaining for every client with a running plan, in easy buckets. */
export function remainingDaysReport(clients: ReportClient[], people: ReportPerson[], today: string): ReportTable {
  const dt = nameOf(people);
  const rows = clients.filter((c) => c.status === 'active' || c.status === 'hold').map((c) => {
    const p = currentPurchase(c), left = remainingDays(c, today);
    const bucket = left === null ? 'No end date' : left <= 7 ? '0-7 days' : left <= 15 ? '8-15 days' : left <= 30 ? '16-30 days' : '31+ days';
    return [c.name, c.code, p?.plan || NO_PLAN, showDay(p?.end), left ?? '', bucket, STATUS_LABEL[c.status], dt(c.dt)];
  }).sort((a, b) => (a[4] === '' ? 1e9 : Number(a[4])) - (b[4] === '' ? 1e9 : Number(b[4])));
  return { title: 'Remaining days report', columns: ['Client', 'Client ID', 'Plan', 'Plan end', 'Days left', 'Group', 'Status', 'Dietitian'], rows, numeric: [4] };
}

/** Plans ending in the coming month: renewed (will continue) or not yet (will expire). */
export function upcomingRenewalReport(clients: ReportClient[], people: ReportPerson[], today: string, f: ReportFilters): ReportTable {
  const dt = nameOf(people);
  const from = f.from || today, to = f.to || addDays(today, 30);
  const rows: Array<Array<string | number>> = [];
  for (const c of clients) {
    for (const p of c.purchases) {
      const end = istDay(p.end);
      if (!inRange(end, from, to)) continue;
      const continues = continuesAfter(c, p);
      const next = continues ? c.purchases.filter((x) => istDay(x.end) > end).sort((a, b) => (a.end || '').localeCompare(b.end || ''))[0] : null;
      rows.push([c.name, c.code, c.phone, p.plan || NO_PLAN, showDay(p.end), continues ? 'Will continue (renewed)' : 'Will expire (renewal due)', next ? `${next.plan} till ${showDay(next.end)}` : '', dt(c.dt)]);
    }
  }
  rows.sort((a, b) => String(a[5]).localeCompare(String(b[5])) || String(a[4]).split('-').reverse().join('').localeCompare(String(b[4]).split('-').reverse().join('')));
  return { title: `Upcoming renewal report (${showDay(from)} to ${showDay(to)})`, columns: ['Client', 'Client ID', 'Phone', 'Current plan', 'Ends on', 'Renewal', 'Next plan', 'Dietitian'], rows };
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const monthKey = (day: string) => day.slice(0, 7);
const lastDayOfMonth = (key: string) => { const [y, m] = key.split('-').map(Number); return `${key}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}`; };
const covers = (p: ReportPurchase, day: string) => { const s = istDay(p.start || p.at), e = istDay(p.end); return Boolean(s) && s <= day && (!e || e >= day); };

interface PeriodRow { enrolled: number; sold: number; renewals: number; ended: number; activeAtEnd: number; revenue: number }
function periodRows(clients: ReportClient[], keys: string[], keyOf: (day: string) => string, endOf: (key: string) => string, today: string) {
  const out = new Map<string, PeriodRow>(keys.map((k) => [k, { enrolled: 0, sold: 0, renewals: 0, ended: 0, activeAtEnd: 0, revenue: 0 }]));
  for (const c of clients) {
    const e = out.get(keyOf(istDay(c.enrolledAt)));
    if (e) e.enrolled++;
    for (const p of c.purchases) {
      const row = out.get(keyOf(istDay(p.at)));
      if (row) { row.sold++; row.revenue += p.amount; if (isRenewal(c, p)) row.renewals++; }
      const end = istDay(p.end);
      const endRow = end && end < today ? out.get(keyOf(end)) : undefined;
      if (endRow && !continuesAfter(c, p)) endRow.ended++;
    }
  }
  for (const key of keys) {
    const day = endOf(key) < today ? endOf(key) : today;
    out.get(key)!.activeAtEnd = clients.filter((c) => c.purchases.some((p) => covers(p, day))).length;
  }
  return out;
}

/** Month by month for one year: enrolments, plans sold, renewals, plans ended, active at month end, money. */
export function monthlyComparisonReport(clients: ReportClient[], year: number, today: string): ReportTable {
  const keys = MONTHS.map((_, i) => `${year}-${String(i + 1).padStart(2, '0')}`).filter((k) => `${k}-01` <= today);
  const data = periodRows(clients, keys, monthKey, lastDayOfMonth, today);
  const rows = keys.map((k) => { const r = data.get(k)!; return [`${MONTHS[Number(k.slice(5)) - 1]} ${year}`, r.enrolled, r.sold, r.renewals, r.ended, r.activeAtEnd, money(r.revenue)]; });
  const numeric = [1, 2, 3, 4, 6];
  const totals = sumRows(rows, numeric);
  if (totals) totals[5] = rows.length ? rows[rows.length - 1][5] : 0;
  return { title: `Monthly comparison ${year}`, columns: ['Month', 'New enrolments', 'Plans sold', 'Renewals', 'Plans ended (not renewed)', 'Active at month end', 'Amount collected (Rs)'], rows, numeric: [1, 2, 3, 4, 5, 6], totals };
}

/** Year by year: the same numbers per calendar year. */
export function yearWiseReport(clients: ReportClient[], today: string): ReportTable {
  const years = new Set<number>();
  for (const c of clients) { const d = istDay(c.enrolledAt); if (d) years.add(Number(d.slice(0, 4))); for (const p of c.purchases) { const a = istDay(p.at); if (a) years.add(Number(a.slice(0, 4))); } }
  const keys = [...years].sort().map(String);
  const data = periodRows(clients, keys, (d) => d.slice(0, 4), (k) => `${k}-12-31`, today);
  const rows = keys.map((k) => { const r = data.get(k)!; return [k, r.enrolled, r.sold, r.renewals, r.ended, r.activeAtEnd, money(r.revenue)]; });
  const numeric = [1, 2, 3, 4, 6];
  const totals = sumRows(rows, numeric);
  if (totals) totals[5] = rows.length ? rows[rows.length - 1][5] : 0;
  return { title: 'Year-wise report', columns: ['Year', 'New enrolments', 'Plans sold', 'Renewals', 'Plans ended (not renewed)', 'Active at year end', 'Amount collected (Rs)'], rows, numeric: [1, 2, 3, 4, 5, 6], totals };
}

/** Clients by status, with the list. */
export function clientStatusReport(clients: ReportClient[], people: ReportPerson[], today: string, status: ClientStatusKey | ''): ReportTable {
  const dt = nameOf(people);
  const rows = clients.filter((c) => !status || c.status === status).map((c) => {
    const p = currentPurchase(c);
    return [c.name, c.code, STATUS_LABEL[c.status], p?.plan || NO_PLAN, showDay(p?.start || p?.at), showDay(p?.end), c.status === 'active' ? remainingDays(c, today) ?? '' : '', showDay(c.enrolledAt), dt(c.dt)];
  }).sort((a, b) => String(a[2]).localeCompare(String(b[2])) || String(a[0]).localeCompare(String(b[0])));
  return { title: `Client status report${status ? ` - ${STATUS_LABEL[status]}` : ''}`, columns: ['Client', 'Client ID', 'Status', 'Plan', 'Plan start', 'Plan end', 'Days left', 'Joined on', 'Dietitian'], rows, numeric: [6] };
}

export function statusCounts(clients: ReportClient[]): ReportTable {
  const order: ClientStatusKey[] = ['active', 'inactive', 'hold', 'lead'];
  const rows = order.map((s) => [STATUS_LABEL[s], clients.filter((c) => c.status === s).length]);
  return { title: 'Clients by status', columns: ['Status', 'Clients'], rows, numeric: [1], totals: sumRows(rows, [1]) };
}

/** Monthly trend for the dashboard chart (last 6 months). */
export function lastMonthsTrend(clients: ReportClient[], today: string, count = 6) {
  const [y, m] = today.split('-').map(Number);
  const keys: string[] = [];
  for (let i = count - 1; i >= 0; i--) { const t = y * 12 + (m - 1) - i; keys.push(`${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`); }
  const data = periodRows(clients, keys, monthKey, lastDayOfMonth, today);
  return keys.map((k) => ({ month: `${MONTHS[Number(k.slice(5)) - 1]} ${k.slice(2, 4)}`, ...data.get(k)! }));
}

/** CSV text for a table (Excel opens it). Cells that look like formulas are made safe. */
export function tableToCsv(table: ReportTable, filtersLine = ''): string {
  const cell = (v: unknown) => { let t = v === undefined || v === null ? '' : String(v); if (/^[=+\-@\t\r]/.test(t) && !/^-?\d+(\.\d+)?$/.test(t)) t = `'${t}`; return /[",\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
  const lines = [[table.title], ...(filtersLine ? [[filtersLine]] : []), table.columns, ...table.rows, ...(table.totals ? [table.totals] : [])];
  return lines.map((line) => line.map(cell).join(',')).join('\r\n');
}
