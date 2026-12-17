'use client';

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { Download, FileSpreadsheet, RefreshCw, RotateCcw } from 'lucide-react';
import DashboardLayout from '@/components/layout/DashboardLayout';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { buildPivot, cellKey, statusLabel, type PivotAssignment, type PivotDietitian, type PivotFilters, type PivotSourceRow, type PivotView } from '@/lib/reports/client-status-pivot';
import { exportClientReportCsv, exportClientReportXlsx } from '@/lib/reports/export-client-report';
import { IST_DAY, presetRange, type Preset } from '@/lib/reports/report-dates';

interface ReportData {
  generatedAt: string;
  totalClients: number;
  dietitians: PivotDietitian[];
  rows: PivotSourceRow[];
}

const ALL = '__all__';
const showDate = (day: string) => day ? new Date(`${day}T00:00:00+05:30`).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }) : '';

const STATUS_HEAD: Record<string, string> = {
  active: 'bg-orange-100 text-orange-900',
  hold: 'bg-purple-100 text-purple-900',
  inactive: 'bg-blue-100 text-blue-900',
  lead: 'bg-pink-100 text-pink-900',
};
const STATUS_DOT: Record<string, string> = { active: 'bg-orange-400', hold: 'bg-purple-400', inactive: 'bg-blue-400', lead: 'bg-pink-400' };
const VIEWS: Array<{ value: PivotView; label: string }> = [
  { value: 'dt', label: 'By dietitian' },
  { value: 'dt-plan', label: 'Dietitian + plan' },
  { value: 'plan', label: 'By plan' },
];
const ASSIGNMENTS: Array<{ value: PivotAssignment; label: string }> = [
  { value: 'primary', label: 'Primary dietitian' },
  { value: 'secondary', label: 'Secondary dietitian' },
  { value: 'both', label: 'Primary + secondary' },
];

export type ReportScope = 'admin' | 'dietitian';

/** The client status report. Admins see every dietitian; a dietitian sees only their own clients (by plan). */
export function ClientStatusReport({ scope = 'admin' }: { scope?: ReportScope }) {
  const isAdmin = scope === 'admin';
  const endpoint = isAdmin ? '/api/admin/reports/clients' : '/api/dietitian-panel/reports/clients';
  const [preset, setPreset] = useState<Preset>('all');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [basis, setBasis] = useState<'joined' | 'plan'>('joined');
  const [dtStatus, setDtStatus] = useState<PivotFilters['dtStatus']>('all');
  const [dietitianId, setDietitianId] = useState(ALL);
  const [plan, setPlan] = useState(ALL);
  const [statuses, setStatuses] = useState<string[]>([]);
  const [view, setView] = useState<PivotView>(isAdmin ? 'dt' : 'plan');
  // Admin counts each client once (primary). A dietitian sees every client they work with, like their dashboard.
  const defaultAssignment: PivotAssignment = isAdmin ? 'primary' : 'both';
  const [assignment, setAssignment] = useState<PivotAssignment>(defaultAssignment);
  const [data, setData] = useState<ReportData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [exporting, setExporting] = useState(false);

  // Dates change what is counted, so they are fetched from the server; everything else is filtered here.
  useEffect(() => {
    if (from && to && from > to) { setError('From date must be before To date'); return; }
    let cancelled = false;
    setLoading(true); setError('');
    const qs = new URLSearchParams({ basis });
    if (from) qs.set('from', from);
    if (to) qs.set('to', to);
    fetch(`${endpoint}?${qs}`)
      .then(async (res) => {
        const body = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(body.error || 'Unable to load the report');
        if (!cancelled) setData(body);
      })
      .catch((e) => { if (!cancelled) setError(e?.message || 'Unable to load the report'); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [from, to, basis, reloadKey, endpoint]);

  function choosePreset(next: Preset) {
    setPreset(next);
    if (next !== 'custom') { const r = presetRange(next); setFrom(r.from); setTo(r.to); }
  }
  function resetFilters() {
    choosePreset('all'); setBasis('joined'); setDtStatus('all'); setDietitianId(ALL); setPlan(ALL); setStatuses([]); setView(isAdmin ? 'dt' : 'plan'); setAssignment(defaultAssignment);
  }
  function toggleStatus(value: string) {
    setStatuses(prev => prev.includes(value) ? prev.filter(s => s !== value) : [...prev, value]);
  }

  const dietitianChoices = useMemo(() => (data?.dietitians || []).filter(d => dtStatus === 'all' || d.status === dtStatus), [data, dtStatus]);
  const planChoices = useMemo(() => [...new Set((data?.rows || []).map(r => r.plan))].sort(), [data]);
  // Known statuses first, in the order the MIS sheet uses; anything else after them.
  const statusChoices = useMemo(() => {
    const order = ['active', 'hold', 'inactive', 'lead'];
    const seen = [...new Set((data?.rows || []).map(r => r.status))];
    return [...order.filter(s => seen.includes(s)), ...seen.filter(s => !order.includes(s)).sort()];
  }, [data]);
  // A dietitian picked earlier may not match a newly chosen DT status.
  useEffect(() => { if (dietitianId !== ALL && !dietitianChoices.some(d => d.id === dietitianId)) setDietitianId(ALL); }, [dietitianChoices, dietitianId]);

  const filters: PivotFilters = { dtStatus, dietitianId: dietitianId === ALL ? '' : dietitianId, plan: plan === ALL ? '' : plan, statuses, view, assignment };
  const pivot = useMemo(() => buildPivot(data?.rows || [], data?.dietitians || [], filters),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data, dtStatus, dietitianId, plan, statuses, view, assignment]);

  const periodText = from || to ? `${showDate(from) || 'Start'} to ${showDate(to) || 'today'}` : 'All time';
  const filtersLine = [
    `Period: ${periodText} (${basis === 'plan' ? 'plan purchase date' : 'client joined date'})`,
    `Clients as: ${ASSIGNMENTS.find(a => a.value === assignment)?.label}`,
    isAdmin ? `DT: ${dtStatus === 'all' ? 'All' : statusLabel(dtStatus)}` : '',
    dietitianId !== ALL ? `Dietitian: ${data?.dietitians.find(d => d.id === dietitianId)?.name || ''}` : '',
    plan !== ALL ? `Plan: ${plan}` : '',
    statuses.length ? `Client status: ${statuses.map(statusLabel).join(', ')}` : '',
    isAdmin ? `View: ${VIEWS.find(v => v.value === view)?.label}` : '',
  ].filter(Boolean).join(' | ');
  const firstHeader = view === 'plan' ? 'Plan' : view === 'dt-plan' ? 'Dietitian / Plan' : 'Dietitian';
  // With one status picked, its total equals the grand total, so its total column is left out.
  const showStatusTotals = pivot.columns.length > 1;
  const columnCount = 1 + pivot.columns.reduce((n, c) => n + c.durations.length, 0) + (showStatusTotals ? pivot.columns.length : 0) + 1;

  async function exportReport(kind: 'xlsx' | 'csv') {
    if (!pivot.grand.total) { toast.error('Nothing to export for these filters'); return; }
    const stamp = IST_DAY.format(new Date());
    const opts = { title: isAdmin ? 'Client Status Report' : 'My Client Status Report', filtersLine, firstHeader, fileName: `${isAdmin ? 'client' : 'my-client'}-status-report-${stamp}` };
    setExporting(true);
    try {
      if (kind === 'xlsx') await exportClientReportXlsx(pivot, opts);
      else exportClientReportCsv(pivot, opts);
      toast.success('Report downloaded');
    } catch (e) {
      console.error('[reports] export failed', e);
      toast.error('Excel export failed. Downloading CSV instead.');
      exportClientReportCsv(pivot, opts);
    } finally { setExporting(false); }
  }

  const cell = (n: number | undefined) => (n ? n : '');

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Reports</h1>
            <p className="text-sm text-gray-600">{isAdmin ? 'Client status report by dietitian, plan and plan duration. Filter it, then export it to Excel.' : 'Your clients by plan, client status and plan duration. Filter it, then export it to Excel.'}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => setReloadKey(k => k + 1)} disabled={loading}>
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /> Refresh
            </Button>
            <Button variant="outline" onClick={() => exportReport('csv')} disabled={loading || exporting || !data}>
              <Download className="h-4 w-4" /> CSV
            </Button>
            <Button onClick={() => exportReport('xlsx')} disabled={loading || exporting || !data} className="bg-green-600 hover:bg-green-700 text-white">
              <FileSpreadsheet className="h-4 w-4" /> {exporting ? 'Exporting...' : 'Export Excel'}
            </Button>
          </div>
        </div>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Filters</CardTitle>
            <CardDescription>Dates decide which clients are counted. The other filters change the table instantly.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Field label="Period">
                <Select value={preset} onValueChange={(v) => choosePreset(v as Preset)}>
                  <SelectTrigger aria-label="Period"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All time</SelectItem>
                    <SelectItem value="this-month">This month</SelectItem>
                    <SelectItem value="last-month">Last month</SelectItem>
                    <SelectItem value="last-3-months">Last 3 months (till today)</SelectItem>
                    <SelectItem value="this-year">This year</SelectItem>
                    <SelectItem value="custom">Custom dates</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
              <Field label="From">
                <Input type="date" aria-label="From date" value={from} max={to || undefined} onChange={(e) => { setPreset('custom'); setFrom(e.target.value); }} />
              </Field>
              <Field label="To">
                <Input type="date" aria-label="To date" value={to} min={from || undefined} onChange={(e) => { setPreset('custom'); setTo(e.target.value); }} />
              </Field>
              <Field label="Date based on">
                <Select value={basis} onValueChange={(v) => setBasis(v as 'joined' | 'plan')}>
                  <SelectTrigger aria-label="Date based on"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="joined">Client joined date</SelectItem>
                    <SelectItem value="plan">Plan purchase date</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
              <Field label="Dietitian type">
                <Select value={assignment} onValueChange={(v) => setAssignment(v as PivotAssignment)}>
                  <SelectTrigger aria-label="Dietitian type"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {ASSIGNMENTS.map(a => <SelectItem key={a.value} value={a.value}>{a.label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </Field>
              {isAdmin && (
                <>
              <Field label="DT status">
                <Select value={dtStatus} onValueChange={(v) => setDtStatus(v as PivotFilters['dtStatus'])}>
                  <SelectTrigger aria-label="DT status"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Active and inactive DT</SelectItem>
                    <SelectItem value="active">Active DT only</SelectItem>
                    <SelectItem value="inactive">Inactive DT only</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
              <Field label="Dietitian">
                <Select value={dietitianId} onValueChange={setDietitianId}>
                  <SelectTrigger aria-label="Dietitian"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value={ALL}>All dietitians</SelectItem>
                    {dietitianChoices.map(d => <SelectItem key={d.id} value={d.id}>{d.name}{d.status === 'inactive' ? ' (inactive)' : ''}</SelectItem>)}
                  </SelectContent>
                </Select>
              </Field>
                </>
              )}
              <Field label="Plan">
                <Select value={plan} onValueChange={setPlan}>
                  <SelectTrigger aria-label="Plan"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value={ALL}>All plans</SelectItem>
                    {planChoices.map(p => <SelectItem key={p} value={p}>{p}</SelectItem>)}
                  </SelectContent>
                </Select>
              </Field>
            </div>
            <div className="space-y-1.5">
              <span className="text-xs font-medium uppercase tracking-wide text-gray-500">Client status columns</span>
              <div role="group" aria-label="Client status columns" className="flex flex-wrap gap-2">
                <button type="button" aria-pressed={statuses.length === 0} onClick={() => setStatuses([])}
                  className={`rounded-full border px-3 py-1.5 text-sm font-medium transition-colors ${statuses.length === 0 ? 'border-green-600 bg-green-50 text-green-700' : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-50'}`}>
                  All statuses
                </button>
                {statusChoices.map(s => {
                  const on = statuses.includes(s);
                  return (
                    <button key={s} type="button" aria-pressed={on} onClick={() => toggleStatus(s)}
                      className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm font-medium transition-colors ${on ? 'border-green-600 bg-green-50 text-green-700' : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-50'}`}>
                      <span className={`h-2 w-2 rounded-full ${STATUS_DOT[s] || 'bg-gray-400'}`} />
                      {statusLabel(s)}
                    </button>
                  );
                })}
              </div>
              <p className="text-xs text-gray-500">Pick one or more statuses to show only those columns, so the table fits without scrolling sideways.</p>
            </div>
            <div className={`flex flex-col gap-3 sm:flex-row sm:items-center ${isAdmin ? 'sm:justify-between' : 'sm:justify-end'}`}>
              {isAdmin && <div role="group" aria-label="Report view" className="inline-flex rounded-lg border bg-gray-50 p-1">
                {VIEWS.map(v => (
                  <button key={v.value} type="button" aria-pressed={view === v.value} onClick={() => setView(v.value)}
                    className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${view === v.value ? 'bg-white text-green-700 shadow-sm' : 'text-gray-600 hover:text-gray-900'}`}>
                    {v.label}
                  </button>
                ))}
              </div>}
              <Button variant="ghost" size="sm" onClick={resetFilters}><RotateCcw className="h-4 w-4" /> Reset filters</Button>
            </div>
          </CardContent>
        </Card>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          <SummaryTile label="Total clients" value={pivot.grand.total} />
          {pivot.columns.slice(0, 4).map(c => (
            <SummaryTile key={c.status} label={statusLabel(c.status)} value={pivot.grand.statusTotals[c.status] || 0} dot={STATUS_DOT[c.status] || 'bg-gray-400'} />
          ))}
        </div>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Client Status Report</CardTitle>
            <CardDescription>{filtersLine}</CardDescription>
          </CardHeader>
          <CardContent>
            {error ? (
              <p className="py-10 text-center text-sm text-red-600">{error}</p>
            ) : loading && !data ? (
              <p className="py-10 text-center text-sm text-gray-500">Loading report...</p>
            ) : pivot.grand.total === 0 ? (
              <p className="py-10 text-center text-sm text-gray-500">No clients match these filters.</p>
            ) : (
              <>
              <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-gray-600" aria-label="Column colours">
                {pivot.columns.map(c => (
                  <span key={c.status} className="inline-flex items-center gap-1.5">
                    <span className={`h-3 w-3 rounded-sm ${STATUS_HEAD[c.status]?.split(' ')[0] || 'bg-gray-100'} border border-gray-300`} />
                    {statusLabel(c.status)} columns
                  </span>
                ))}
              </div>
              <div className={`max-h-[70vh] overflow-auto rounded-lg border ${loading ? 'opacity-60' : ''}`} role="region" aria-label="Client status report table" tabIndex={0}>
                <table className="min-w-full border-collapse text-sm">
                  <thead className="sticky top-0 z-20">
                    {/* Two header rows, like the MIS sheet: client status on top, plan durations under it. */}
                    <tr>
                      <th rowSpan={2} className="sticky left-0 z-30 min-w-[220px] border-b border-r bg-gray-100 px-3 py-2 text-left font-semibold text-gray-700">{firstHeader}</th>
                      {pivot.columns.map(c => (
                        <th key={`h-${c.status}`} colSpan={c.durations.length} scope="colgroup" className={`whitespace-nowrap border-b border-r px-3 py-1.5 text-center text-xs font-bold uppercase tracking-wide ${STATUS_HEAD[c.status] || 'bg-gray-100 text-gray-800'}`}>{statusLabel(c.status)}</th>
                      ))}
                      {showStatusTotals && pivot.columns.map(c => (
                        <th key={`t-${c.status}`} rowSpan={2} className={`whitespace-nowrap border-b border-r px-3 py-2 text-center text-xs font-semibold ${STATUS_HEAD[c.status] || 'bg-gray-100 text-gray-800'}`}>{statusLabel(c.status)} Total</th>
                      ))}
                      <th rowSpan={2} className="whitespace-nowrap border-b bg-gray-100 px-3 py-2 text-center text-xs font-semibold text-gray-800">Grand Total</th>
                    </tr>
                    <tr>
                      {pivot.columns.flatMap(c => c.durations.map(d => (
                        <th key={cellKey(c.status, d)} title={`${statusLabel(c.status)} - ${d}`} aria-label={`${statusLabel(c.status)} ${d}`} className={`whitespace-nowrap border-b border-r px-3 py-2 text-center text-xs font-semibold ${STATUS_HEAD[c.status] || 'bg-gray-100 text-gray-800'}`}>{d}</th>
                      )))}
                    </tr>
                  </thead>
                  <tbody>
                    {pivot.sections.map(section => (
                      <SectionRows key={section.title || 'all'} title={section.title} columnCount={columnCount}>
                        {section.lines.map((line, i) => {
                          const isTotal = line.kind === 'total', isSub = line.kind === 'sub';
                          const bold = isTotal || (view === 'dt-plan' && line.kind === 'row');
                          const rowBg = isTotal ? 'bg-gray-50' : 'bg-white hover:bg-gray-50';
                          return (
                            <tr key={`${line.kind}-${line.label}-${i}`} className={`${rowBg} ${bold ? 'font-semibold' : ''}`}>
                              <td className={`sticky left-0 z-10 border-b border-r px-3 py-2 ${isTotal ? 'bg-gray-50' : 'bg-white'} ${isSub ? 'pl-8 text-gray-600' : 'text-gray-900'}`}>{line.label}</td>
                              {pivot.columns.flatMap(c => c.durations.map(d => (
                                <td key={cellKey(c.status, d)} className="border-b border-r px-3 py-2 text-center tabular-nums text-gray-700">{cell(line.cells[cellKey(c.status, d)])}</td>
                              )))}
                              {showStatusTotals && pivot.columns.map(c => (
                                <td key={`t-${c.status}`} className="border-b border-r bg-gray-50/70 px-3 py-2 text-center font-medium tabular-nums">{cell(line.statusTotals[c.status])}</td>
                              ))}
                              <td className="border-b bg-gray-50/70 px-3 py-2 text-center font-semibold tabular-nums">{line.total}</td>
                            </tr>
                          );
                        })}
                      </SectionRows>
                    ))}
                  </tbody>
                  <tfoot className="sticky bottom-0 z-20">
                    <tr className="bg-green-50 font-bold text-gray-900">
                      <td className="sticky left-0 z-10 border-t border-r bg-green-50 px-3 py-2">Grand Total</td>
                      {pivot.columns.flatMap(c => c.durations.map(d => (
                        <td key={cellKey(c.status, d)} className="border-t border-r px-3 py-2 text-center tabular-nums">{cell(pivot.grand.cells[cellKey(c.status, d)])}</td>
                      )))}
                      {showStatusTotals && pivot.columns.map(c => (
                        <td key={`t-${c.status}`} className="border-t border-r px-3 py-2 text-center tabular-nums">{cell(pivot.grand.statusTotals[c.status])}</td>
                      ))}
                      <td className="border-t px-3 py-2 text-center tabular-nums">{pivot.grand.total}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
              </>
            )}
            {data && (
              <p className="mt-3 text-xs text-gray-500">
                {assignment === 'primary' ? (isAdmin ? 'Each client is counted once, under their primary dietitian and their latest purchased plan.' : 'Clients where you are the primary dietitian, under their latest purchased plan.') : assignment === 'secondary' ? 'Clients counted under the dietitians they are a secondary client of, with their latest purchased plan.' : (isAdmin ? 'Each client is counted under their primary and every secondary dietitian (same as the dietitian panels), so a client with two dietitians is counted twice in the grand total.' : 'Every client you work with (primary or secondary), the same as your dashboard, under their latest purchased plan.')} Clients with only an unpaid plan link show that plan; clients with no plan show as &quot;No Plan Purchased, Only Registered.&quot; Updated {new Date(data.generatedAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}.
              </p>
            )}
          </CardContent>
        </Card>
      </div>
    </DashboardLayout>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <span className="text-xs font-medium uppercase tracking-wide text-gray-500">{label}</span>
      {children}
    </div>
  );
}

function SummaryTile({ label, value, dot }: { label: string; value: number; dot?: string }) {
  return (
    <div className="rounded-xl border bg-white p-4 shadow-sm">
      <div className="flex items-center gap-2 text-xs font-medium text-gray-500">
        {dot && <span className={`h-2 w-2 rounded-full ${dot}`} />}
        {label}
      </div>
      <p className="mt-1 text-2xl font-semibold tabular-nums text-gray-900">{value.toLocaleString('en-IN')}</p>
    </div>
  );
}

function SectionRows({ title, columnCount, children }: { title: string; columnCount: number; children: ReactNode }) {
  return (
    <>
      {title && (
        <tr>
          <td colSpan={columnCount} className="border-b bg-yellow-50 px-3 py-2 text-sm font-semibold text-yellow-900">
            <span className="sticky left-3">{title}</span>
          </td>
        </tr>
      )}
      {children}
    </>
  );
}
