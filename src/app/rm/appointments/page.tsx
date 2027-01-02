'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { CalendarClock, RefreshCw, Search } from 'lucide-react';
import DashboardLayout from '@/components/layout/DashboardLayout';
import { fmtDateTime } from '@/components/rm/rm-ui';
import { ApptStatus, fetchRmAppointments, istDay, type RmAppointment } from '@/components/rm/rm-appointments';

const TABS = [
  { key: 'upcoming', label: 'Upcoming' },
  { key: 'today', label: 'Today' },
  { key: 'past', label: 'Last 30 days' },
] as const;
type Tab = (typeof TABS)[number]['key'];

/** RM, view only: appointments of the clients assigned to this RM. No booking, cancelling or rescheduling. */
export default function RmAppointmentsPage() {
  const [rows, setRows] = useState<RmAppointment[] | null>(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<Tab>('upcoming');
  const [query, setQuery] = useState('');

  async function load() {
    setError('');
    try { setRows(await fetchRmAppointments()); } catch (e) { setRows([]); setError(e instanceof Error ? e.message : 'Unable to load appointments'); }
  }
  useEffect(() => { void load(); }, []);

  const today = istDay(new Date());
  const shown = useMemo(() => {
    const now = Date.now(), q = query.trim().toLowerCase();
    const list = (rows || []).filter((a) => {
      const at = new Date(a.scheduledAt).getTime();
      if (tab === 'today' && istDay(a.scheduledAt) !== today) return false;
      if (tab === 'upcoming' && at < now) return false;
      if (tab === 'past' && at >= now) return false;
      return !q || `${a.client.name} ${a.client.code} ${a.dietitian || ''} ${a.healthCounselor || ''}`.toLowerCase().includes(q);
    });
    return tab === 'past' ? [...list].reverse() : list;
  }, [rows, tab, query, today]);

  return (
    <DashboardLayout>
      <div className="mx-auto max-w-6xl space-y-5 p-4 md:p-6">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-gray-900"><CalendarClock className="h-6 w-6 text-rose-500" /> Appointments</h1>
          <p className="text-sm text-gray-600">Appointments of your clients with their dietitians and health counselors. View only.</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div role="tablist" aria-label="Appointment period" className="inline-flex rounded-xl bg-gray-100 p-1">
            {TABS.map((t) => (
              <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} onClick={() => setTab(t.key)}
                className={`rounded-lg px-3 py-1.5 text-sm font-medium ${tab === t.key ? 'bg-white text-rose-600 shadow-sm' : 'text-gray-600 hover:text-gray-900'}`}>{t.label}</button>
            ))}
          </div>
          <label className="relative ml-auto">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search client or staff" aria-label="Search appointments" className="h-9 w-64 rounded-xl border border-gray-200 bg-white pl-9 pr-3 text-sm outline-none focus:border-rose-400" />
          </label>
          <button type="button" onClick={() => void load()} aria-label="Refresh" className="flex h-9 w-9 items-center justify-center rounded-xl bg-white ring-1 ring-gray-200 hover:bg-gray-50">
            <RefreshCw className="h-4 w-4 text-gray-600" />
          </button>
        </div>

        {error && <p role="alert" className="rounded-2xl bg-red-50 p-4 text-sm text-red-700">{error}</p>}

        {rows === null ? (
          <div className="space-y-2">{[0, 1, 2].map((i) => <div key={i} className="h-16 animate-pulse rounded-2xl bg-white shadow-sm" />)}</div>
        ) : shown.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-rose-200 bg-white p-10 text-center text-sm text-gray-500">No appointments here.</div>
        ) : (
          <ul className="divide-y rounded-2xl bg-white shadow-sm ring-1 ring-gray-100">
            {shown.map((a) => (
              <li key={a._id} className="flex flex-wrap items-center gap-3 p-4">
                <span className="w-44 shrink-0 text-sm font-medium text-gray-900">{fmtDateTime(a.scheduledAt)}</span>
                <span className="min-w-0 flex-1">
                  <Link href={`/rm/clients/${a.client._id}`} className="font-semibold text-gray-900 hover:text-rose-600">{a.client.name}</Link>
                  {a.client.code && <span className="ml-2 text-xs text-gray-500">{a.client.code}</span>}
                  <span className="mt-0.5 block text-xs text-gray-500">
                    {[a.dietitian && `DT: ${a.dietitian}`, a.healthCounselor && `HC: ${a.healthCounselor}`, a.type && a.type.replace(/[-_]/g, ' '), a.duration && `${a.duration} min`].filter(Boolean).join(' \u00b7 ')}
                  </span>
                </span>
                <ApptStatus status={a.status} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </DashboardLayout>
  );
}
