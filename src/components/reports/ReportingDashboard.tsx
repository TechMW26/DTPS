'use client';

import { useCallback, useEffect, useMemo, useState, type ComponentType, type ReactNode } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import {
  Activity, AlarmClock, BarChart3, CalendarClock, CalendarRange, Crown, Download, FileSpreadsheet, Hourglass,
  IndianRupee, PauseCircle, RefreshCw, Repeat, RotateCcw, Search, Sparkles, Sprout, TableProperties, TrendingUp,
  UserPlus, Users, UserX,
} from 'lucide-react';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import DashboardLayout from '@/components/layout/DashboardLayout';
import { presetRange, IST_DAY, type Preset } from '@/lib/reports/report-dates';
import { exportTableCsv, exportTableXlsx } from '@/lib/reports/export-table';
import {
  activeByPlan, activeClientsReport, clientStatusReport, dashboardNumbers, filterClients, lastMonthsTrend,
  monthlyComparisonReport, planExpiryReport, planOptions, planWiseReport, remainingDaysReport, statusCounts,
  upcomingRenewalReport, yearWiseReport, STATUS_LABEL, type ClientStatusKey, type ReportDataset, type ReportFilters, type ReportTable,
} from '@/lib/reports/reporting';

// Reporting dashboard: quick numbers, small charts and eight detailed reports with
// Excel / CSV download. Everything is worked out from one dataset, so the numbers agree.

type ReportKey = 'plan' | 'active' | 'expiry' | 'remaining' | 'renewal' | 'monthly' | 'yearly' | 'status';
const REPORTS: Array<{ key: ReportKey; label: string; icon: ComponentType<{ className?: string }>; hint: string }> = [
  { key: 'plan', label: 'Plan-wise', icon: Crown, hint: 'Clients and amount by plan category' },
  { key: 'active', label: 'Active clients', icon: Activity, hint: 'All active clients with plan-wise breakup' },
  { key: 'expiry', label: 'Plan expiry', icon: CalendarClock, hint: 'Plans ending in the period (default next 30 days)' },
  { key: 'remaining', label: 'Remaining days', icon: Hourglass, hint: 'Days left on every running plan' },
  { key: 'renewal', label: 'Upcoming renewal', icon: Repeat, hint: 'Plans ending soon: will continue or expire' },
  { key: 'monthly', label: 'Monthly comparison', icon: BarChart3, hint: 'Month by month for one year' },
  { key: 'yearly', label: 'Year-wise', icon: TrendingUp, hint: 'Year by year comparison' },
  { key: 'status', label: 'Client status', icon: Users, hint: 'Active, expired, on hold and leads' },
];
const PRESETS: Array<{ value: Preset; label: string }> = [
  { value: 'all', label: 'All time' },
  { value: 'this-month', label: 'This month' },
  { value: 'last-month', label: 'Last month' },
  { value: 'last-3-months', label: 'Last 3 months' },
  { value: 'this-year', label: 'This year' },
  { value: 'custom', label: 'Custom' },
];
const SERIES = { enrolled: '#2a9d8f', renewals: '#e06a26', ended: '#6c5ce7' };
const PAGE = 100;
const rupees = (v: number) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(v);
const showDay = (day: string) => (day ? new Date(`${day}T00:00:00+05:30`).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }) : '');

function Tile({ label, value, icon: Icon, tone, onClick, note }: { label: string; value: ReactNode; icon: ComponentType<{ className?: string }>; tone: string; onClick?: () => void; note?: string }) {
  const body = (
    <>
      <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl ${tone}`}>
        <Icon className="h-5 w-5" />
      </span>
      <span className="min-w-0">
        <span className="block text-xs font-medium text-gray-500">{label}</span>
        <span className="block text-2xl font-bold tabular-nums text-gray-900">{value}</span>
        {note && <span className="block text-[11px] text-gray-400">{note}</span>}
      </span>
    </>
  );
  const cls = 'flex items-center gap-3 rounded-2xl border border-gray-100 bg-white p-4 text-left shadow-sm transition';
  return onClick ? (
    <button type="button" onClick={onClick} className={`${cls} hover:-translate-y-0.5 hover:border-[#2a9d8f]/40 hover:shadow-md`}>{body}</button>
  ) : (
    <div className={cls}>{body}</div>
  );
}

function ReportTableView({ table, filtersLine }: { table: ReportTable; filtersLine: string }) {
  const [query, setQuery] = useState('');
  const [shown, setShown] = useState(PAGE);
  useEffect(() => setShown(PAGE), [table, query]);
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? table.rows.filter((r) => r.some((v) => String(v).toLowerCase().includes(q))) : table.rows;
  }, [table, query]);
  const numeric = new Set(table.numeric || []);
  const [busy, setBusy] = useState(false);
  const excel = async () => {
    setBusy(true);
    try { await exportTableXlsx(table, filtersLine); } catch { toast.error('Could not create the Excel file'); } finally { setBusy(false); }
  };
  return (
    <div className="rounded-2xl border border-gray-100 bg-white shadow-sm">
      <div className="flex flex-wrap items-center gap-2 border-b border-gray-100 p-4">
        <div className="mr-auto">
          <h3 className="font-semibold text-gray-900">{table.title}</h3>
          <p className="text-xs text-gray-500">{table.rows.length.toLocaleString('en-IN')} rows{' \u00b7 '}{filtersLine}</p>
        </div>
        <label className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search in this report" aria-label="Search in this report" className="h-9 w-56 rounded-xl border border-gray-200 pl-9 pr-3 text-sm outline-none focus:border-[#2a9d8f]" />
        </label>
        <button type="button" onClick={excel} disabled={busy || !table.rows.length} className="flex h-9 items-center gap-1.5 rounded-xl bg-[#2a9d8f] px-3 text-sm font-medium text-white disabled:opacity-50">
          <FileSpreadsheet className="h-4 w-4" /> Excel
        </button>
        <button type="button" onClick={() => exportTableCsv(table, filtersLine)} disabled={!table.rows.length} className="flex h-9 items-center gap-1.5 rounded-xl border border-gray-200 px-3 text-sm font-medium text-gray-700 disabled:opacity-50">
          <Download className="h-4 w-4" /> CSV
        </button>
      </div>
      {rows.length === 0 ? (
        <div className="flex flex-col items-center gap-2 p-10 text-center text-sm text-gray-500">
          <Sprout className="h-8 w-8 text-[#2a9d8f]" />
          Nothing to show for these filters.
        </div>
      ) : (
        <div className="max-h-[560px] overflow-auto">
          <table className="w-full text-sm">
            <thead className="sticky top-0 z-10 bg-gray-50 text-left text-xs uppercase tracking-wide text-gray-500">
              <tr>{table.columns.map((c, i) => <th key={c} className={`whitespace-nowrap px-3 py-2.5 font-semibold ${numeric.has(i) ? 'text-right' : ''}`}>{c}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {rows.slice(0, shown).map((r, ri) => (
                <tr key={ri} className="hover:bg-[#2a9d8f]/5">
                  {r.map((v, i) => <td key={i} className={`whitespace-nowrap px-3 py-2 ${numeric.has(i) ? 'text-right tabular-nums' : ''} ${i === 0 ? 'font-medium text-gray-900' : 'text-gray-700'}`}>{v}</td>)}
                </tr>
              ))}
            </tbody>
            {table.totals && !query && (
              <tfoot className="sticky bottom-0 bg-gray-100 font-semibold">
                <tr>{table.totals.map((v, i) => <td key={i} className={`px-3 py-2 ${numeric.has(i) ? 'text-right tabular-nums' : ''}`}>{v}</td>)}</tr>
              </tfoot>
            )}
          </table>
          {rows.length > shown && (
            <button type="button" onClick={() => setShown((s) => s + PAGE)} className="w-full border-t border-gray-100 py-3 text-sm font-medium text-[#2a9d8f]">
              Show more ({(rows.length - shown).toLocaleString('en-IN')} left)
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export function ReportingDashboard() {
  const [data, setData] = useState<ReportDataset | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [preset, setPreset] = useState<Preset>('all');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [category, setCategory] = useState('');
  const [plan, setPlan] = useState('');
  const [dietitianId, setDietitianId] = useState('');
  const [report, setReport] = useState<ReportKey>('plan');
  const [status, setStatus] = useState<ClientStatusKey | ''>('');
  const today = IST_DAY.format(new Date());
  const [year, setYear] = useState(Number(today.slice(0, 4)));

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/admin/reports/overview', { cache: 'no-store' });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || 'Unable to load the reports');
      setData(body as ReportDataset);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to load the reports');
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const choosePreset = (value: Preset) => {
    setPreset(value);
    if (value !== 'custom') { const r = presetRange(value); setFrom(r.from); setTo(r.to); }
  };
  const reset = () => { choosePreset('all'); setCategory(''); setPlan(''); setDietitianId(''); setStatus(''); };

  const badRange = Boolean(from && to && from > to);
  const filters: ReportFilters = useMemo(() => ({ from: badRange ? '' : from, to: badRange ? '' : to, category, plan, dietitianId }), [from, to, category, plan, dietitianId, badRange]);
  const clients = useMemo(() => (data ? filterClients(data, filters) : []), [data, filters]);
  const numbers = useMemo(() => dashboardNumbers(clients, filters, today), [clients, filters, today]);
  const trend = useMemo(() => lastMonthsTrend(clients, today), [clients, today]);
  const options = useMemo(() => (data ? planOptions(data) : { categories: [], plans: [] }), [data]);
  const people = useMemo(() => data?.dietitians || [], [data]);
  const years = useMemo(() => {
    const set = new Set<number>([Number(today.slice(0, 4))]);
    for (const c of data?.clients || []) { const d = c.enrolledAt?.slice(0, 4); if (d) set.add(Number(d)); }
    return [...set].sort((a, b) => b - a);
  }, [data, today]);

  const filtersLine = [
    from || to ? `Period: ${showDay(from) || 'start'} to ${showDay(to) || 'today'}` : 'Period: all time',
    category && `Category: ${category}`, plan && `Plan: ${plan}`,
    dietitianId && `Dietitian: ${people.find((p) => p.id === dietitianId)?.name || ''}`,
    `As on ${showDay(today)}`,
  ].filter(Boolean).join(' | ');

  const tables = useMemo<ReportTable[]>(() => {
    switch (report) {
      case 'plan': return [planWiseReport(clients, filters)];
      case 'active': return [activeByPlan(clients), activeClientsReport(clients, people, today)];
      case 'expiry': return [planExpiryReport(clients, people, today, filters)];
      case 'remaining': return [remainingDaysReport(clients, people, today)];
      case 'renewal': return [upcomingRenewalReport(clients, people, today, filters)];
      case 'monthly': return [monthlyComparisonReport(clients, year, today)];
      case 'yearly': return [yearWiseReport(clients, today)];
      case 'status': return [statusCounts(clients), clientStatusReport(clients, people, today, status)];
    }
  }, [report, clients, filters, people, today, year, status]);

  const open = (key: ReportKey, nextStatus: ClientStatusKey | '' = '', days = 0) => {
    setReport(key);
    setStatus(nextStatus);
    // Expiry tiles: show plans ending from today to today + days.
    if (days) { setPreset('custom'); setFrom(today); setTo(new Date(Date.parse(`${today}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10)); }
    setTimeout(() => document.getElementById('detailed-reports')?.scrollIntoView({ behavior: 'smooth' }), 50);
  };

  const select = 'h-9 rounded-xl border border-gray-200 bg-white px-3 text-sm outline-none focus:border-[#2a9d8f]';
  const activeReport = REPORTS.find((r) => r.key === report)!;

  return (
    <DashboardLayout>
      <div className="mx-auto max-w-7xl space-y-6 p-4 md:p-6">
        <div className="relative overflow-hidden rounded-3xl bg-linear-to-br from-[#2a9d8f] via-[#2a9d8f] to-[#e06a26] p-6 text-white shadow-lg">
          <Sparkles className="absolute -right-4 -top-4 h-28 w-28 opacity-15" />
          <div className="relative flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="flex items-center gap-2 text-sm text-white/80"><BarChart3 className="h-4 w-4" /> Reports dashboard</p>
              <h1 className="mt-1 text-2xl font-bold md:text-3xl">How our clients are doing</h1>
              <p className="mt-1 text-sm text-white/80">Live numbers from client plans and payments. Same status rules as All Clients.</p>
            </div>
            <div className="flex gap-2">
              <Link href="/admin/reports" className="flex h-9 items-center gap-1.5 rounded-xl bg-white/15 px-3 text-sm font-medium backdrop-blur hover:bg-white/25">
                <TableProperties className="h-4 w-4" /> Dietitian status report
              </Link>
              <button type="button" onClick={() => void load()} disabled={loading} className="flex h-9 items-center gap-1.5 rounded-xl bg-white px-3 text-sm font-semibold text-[#2a9d8f] disabled:opacity-60">
                <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /> Refresh
              </button>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-gray-100 bg-white p-3 shadow-sm">
          <CalendarRange className="h-4 w-4 text-[#2a9d8f]" />
          {PRESETS.map((p) => (
            <button key={p.value} type="button" onClick={() => choosePreset(p.value)} className={`h-8 rounded-full px-3 text-xs font-medium transition ${preset === p.value ? 'bg-[#2a9d8f] text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}>{p.label}</button>
          ))}
          {preset === 'custom' && (
            <>
              <input type="date" aria-label="From date" value={from} onChange={(e) => setFrom(e.target.value)} className={select} />
              <input type="date" aria-label="To date" value={to} onChange={(e) => setTo(e.target.value)} className={select} />
            </>
          )}
          <span className="mx-1 hidden h-6 w-px bg-gray-200 md:block" />
          <select aria-label="Plan category" value={category} onChange={(e) => setCategory(e.target.value)} className={select}>
            <option value="">All categories</option>
            {options.categories.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <select aria-label="Plan" value={plan} onChange={(e) => setPlan(e.target.value)} className={select}>
            <option value="">All plans</option>
            {options.plans.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
          <select aria-label="Dietitian" value={dietitianId} onChange={(e) => setDietitianId(e.target.value)} className={select}>
            <option value="">All dietitians</option>
            {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          <button type="button" onClick={reset} className="ml-auto flex h-8 items-center gap-1 rounded-full px-3 text-xs font-medium text-gray-500 hover:bg-gray-100">
            <RotateCcw className="h-3.5 w-3.5" /> Reset
          </button>
        </div>
        {badRange && <p className="rounded-xl bg-amber-50 px-4 py-2 text-sm text-amber-800">From date must be before To date. Showing all time.</p>}

        {error ? (
          <div className="rounded-2xl border border-red-100 bg-red-50 p-6 text-center text-sm text-red-700">
            {error}
            <button type="button" onClick={() => void load()} className="ml-3 font-semibold underline">Try again</button>
          </div>
        ) : !data ? (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" aria-label="Loading reports">
            {Array.from({ length: 8 }, (_, i) => <div key={i} className="h-20 animate-pulse rounded-2xl bg-white shadow-sm" />)}
          </div>
        ) : (
          <>
            <section>
              <h2 className="mb-3 text-sm font-semibold text-gray-700">Right now</h2>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <Tile label="Total clients" value={numbers.total.toLocaleString('en-IN')} icon={Users} tone="bg-sky-100 text-sky-700" onClick={() => open('status')} />
                <Tile label="Active" value={numbers.active.toLocaleString('en-IN')} icon={Activity} tone="bg-emerald-100 text-emerald-700" onClick={() => open('active')} />
                <Tile label="Expired" value={numbers.expired.toLocaleString('en-IN')} icon={UserX} tone="bg-rose-100 text-rose-700" onClick={() => open('status', 'inactive')} />
                <Tile label="On hold" value={numbers.hold.toLocaleString('en-IN')} icon={PauseCircle} tone="bg-violet-100 text-violet-700" onClick={() => open('status', 'hold')} />
                <Tile label="Leads (registered only)" value={numbers.lead.toLocaleString('en-IN')} icon={Sprout} tone="bg-pink-100 text-pink-700" onClick={() => open('status', 'lead')} />
                <Tile label="Expiring in 7 days" value={numbers.expiring7.toLocaleString('en-IN')} icon={AlarmClock} tone="bg-amber-100 text-amber-700" onClick={() => open('expiry', '', 7)} />
                <Tile label="Expiring in 30 days" value={numbers.expiring30.toLocaleString('en-IN')} icon={CalendarClock} tone="bg-orange-100 text-orange-700" onClick={() => open('expiry', '', 30)} />
                <Tile label="Plans on offer" value={numbers.byPlan.filter((p) => p.plan !== 'No plan').length} icon={Crown} tone="bg-teal-100 text-teal-700" onClick={() => open('plan')} />
              </div>
            </section>

            <section>
              <h2 className="mb-3 text-sm font-semibold text-gray-700">In the selected period <span className="font-normal text-gray-400">({filtersLine.split(' | ')[0].replace('Period: ', '')})</span></h2>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                <Tile label="New enrolments" value={numbers.enrolled.toLocaleString('en-IN')} icon={UserPlus} tone="bg-sky-100 text-sky-700" />
                <Tile label="Plans sold" value={numbers.plansSold.toLocaleString('en-IN')} icon={Crown} tone="bg-teal-100 text-teal-700" onClick={() => open('plan')} />
                <Tile label="Renewals" value={numbers.renewals.toLocaleString('en-IN')} icon={Repeat} tone="bg-orange-100 text-orange-700" onClick={() => open('renewal')} />
                <Tile label="Plans ended (not renewed)" value={numbers.ended.toLocaleString('en-IN')} icon={Hourglass} tone="bg-violet-100 text-violet-700" />
                <Tile label="Amount collected" value={rupees(numbers.revenue)} icon={IndianRupee} tone="bg-emerald-100 text-emerald-700" />
              </div>
            </section>

            <section className="grid gap-4 lg:grid-cols-5">
              <div className="rounded-2xl border border-gray-100 bg-white p-4 shadow-sm lg:col-span-3">
                <h3 className="font-semibold text-gray-900">Last 6 months</h3>
                <p className="mb-2 text-xs text-gray-500">New enrolments, renewals and plans that ended without renewal</p>
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={trend} barGap={2}>
                      <CartesianGrid vertical={false} stroke="#f1f1f1" />
                      <XAxis dataKey="month" tickLine={false} axisLine={false} fontSize={12} />
                      <YAxis allowDecimals={false} tickLine={false} axisLine={false} fontSize={12} width={36} />
                      <Tooltip cursor={{ fill: 'rgba(42,157,143,0.06)' }} />
                      <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
                      <Bar dataKey="enrolled" name="New enrolments" fill={SERIES.enrolled} radius={[4, 4, 0, 0]} />
                      <Bar dataKey="renewals" name="Renewals" fill={SERIES.renewals} radius={[4, 4, 0, 0]} />
                      <Bar dataKey="ended" name="Ended (not renewed)" fill={SERIES.ended} radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
              <div className="rounded-2xl border border-gray-100 bg-white p-4 shadow-sm lg:col-span-2">
                <h3 className="font-semibold text-gray-900">Active clients by plan</h3>
                <p className="mb-3 text-xs text-gray-500">Top plans right now</p>
                <div className="space-y-2.5">
                  {numbers.byPlan.filter((p) => p.active > 0).slice(0, 7).map((p) => (
                    <div key={p.plan}>
                      <div className="flex justify-between text-xs"><span className="truncate pr-2 text-gray-700">{p.plan}</span><span className="font-semibold tabular-nums text-gray-900">{p.active}</span></div>
                      <div className="mt-1 h-2 rounded-full bg-gray-100"><div className="h-2 rounded-full bg-[#2a9d8f]" style={{ width: `${Math.max(4, (p.active / Math.max(1, numbers.active)) * 100)}%` }} /></div>
                    </div>
                  ))}
                  {numbers.active === 0 && <p className="py-6 text-center text-sm text-gray-400">No active clients for these filters.</p>}
                </div>
              </div>
            </section>

            <section id="detailed-reports" className="scroll-mt-4 space-y-4">
              <div>
                <h2 className="text-lg font-bold text-gray-900">Detailed reports</h2>
                <p className="text-sm text-gray-500">Pick a report. Filters above apply. Download any report as Excel or CSV.</p>
              </div>
              <div className="flex flex-wrap gap-2" role="tablist" aria-label="Detailed reports">
                {REPORTS.map((r) => (
                  <button key={r.key} type="button" role="tab" aria-selected={report === r.key} onClick={() => setReport(r.key)} className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm transition ${report === r.key ? 'border-[#2a9d8f] bg-[#2a9d8f] text-white shadow' : 'border-gray-200 bg-white text-gray-600 hover:border-[#2a9d8f]/50'}`}>
                    <r.icon className="h-4 w-4" /> {r.label}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-3 text-sm text-gray-500">
                <span>{activeReport.hint}</span>
                {report === 'monthly' && (
                  <select aria-label="Year" value={year} onChange={(e) => setYear(Number(e.target.value))} className={select}>
                    {years.map((y) => <option key={y} value={y}>{y}</option>)}
                  </select>
                )}
                {report === 'status' && (
                  <select aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value as ClientStatusKey | '')} className={select}>
                    <option value="">All statuses</option>
                    {(Object.keys(STATUS_LABEL) as ClientStatusKey[]).map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
                  </select>
                )}
              </div>
              {tables.map((t) => <ReportTableView key={t.title} table={t} filtersLine={filtersLine} />)}
            </section>
          </>
        )}
      </div>
    </DashboardLayout>
  );
}
