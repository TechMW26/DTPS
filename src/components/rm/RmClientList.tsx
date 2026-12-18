'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { CalendarClock, ChevronRight, HeartHandshake, RefreshCw, Search, Sparkles, Users } from 'lucide-react';
import DashboardLayout from '@/components/layout/DashboardLayout';
import { StatusChip, fmtDate, initials } from './rm-ui';

type RmClient = {
  _id: string;
  name: string;
  code: string;
  phone: string;
  status: string;
  plan: { name: string; start: string | null; end: string | null } | null;
  enrolledAt: string | null;
  rmAssignedAt: string | null;
  dietitian: string | null;
  healthCounselor: string | null;
};

const FILTERS = [
  { key: '', label: 'All' },
  { key: 'active', label: 'Active' },
  { key: 'inactive', label: 'Expired' },
  { key: 'hold', label: 'On hold' },
  { key: 'lead', label: 'Lead' },
];

const daysLeft = (end: string | null | undefined) => {
  if (!end) return null;
  const left = Math.ceil((new Date(end).getTime() - Date.now()) / 86400000);
  return left >= 0 ? left : null;
};

/** RM panel home: the clients assigned to this RM. */
export function RmClientList() {
  const [clients, setClients] = useState<RmClient[] | null>(null);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const res = await fetch('/api/rm/clients', { cache: 'no-store' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not load your clients');
      setClients(data.clients || []);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load your clients');
      setClients([]);
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const counts = useMemo(() => {
    const c: Record<string, number> = { '': clients?.length || 0 };
    for (const x of clients || []) c[x.status] = (c[x.status] || 0) + 1;
    return c;
  }, [clients]);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (clients || []).filter((c) => (!status || c.status === status) && (!q || `${c.name} ${c.code} ${c.phone}`.toLowerCase().includes(q)));
  }, [clients, query, status]);
  const expiringSoon = (clients || []).filter((c) => c.status === 'active' && (daysLeft(c.plan?.end) ?? 99) <= 7).length;

  return (
    <DashboardLayout>
      <div className="mx-auto max-w-6xl space-y-5 p-4 md:p-6">
        <div className="relative overflow-hidden rounded-3xl bg-linear-to-br from-pink-500 via-rose-400 to-orange-300 p-6 text-white shadow-lg">
          <HeartHandshake className="absolute -right-3 -top-3 h-28 w-28 opacity-15" />
          <p className="flex items-center gap-2 text-sm text-white/85"><Sparkles className="h-4 w-4" /> RM panel</p>
          <h1 className="mt-1 text-2xl font-bold md:text-3xl">My clients</h1>
          <p className="mt-1 text-sm text-white/85">Follow every client&rsquo;s journey from enrolment to today. View only.</p>
          <div className="mt-4 flex flex-wrap gap-2 text-sm">
            <span className="rounded-full bg-white/20 px-3 py-1"><Users className="mr-1 inline h-4 w-4" />{counts[''] || 0} clients</span>
            <span className="rounded-full bg-white/20 px-3 py-1">{counts.active || 0} active</span>
            <span className="rounded-full bg-white/20 px-3 py-1"><CalendarClock className="mr-1 inline h-4 w-4" />{expiringSoon} ending in 7 days</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {FILTERS.map((f) => (
            <button key={f.key} type="button" onClick={() => setStatus(f.key)} className={`rounded-full px-3 py-1.5 text-sm transition ${status === f.key ? 'bg-rose-500 text-white shadow' : 'bg-white text-gray-600 ring-1 ring-gray-200 hover:ring-rose-300'}`}>
              {f.label} <span className="opacity-70">{counts[f.key] || 0}</span>
            </button>
          ))}
          <label className="relative ml-auto">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search name, ID or phone" aria-label="Search clients" className="h-9 w-64 rounded-xl border border-gray-200 bg-white pl-9 pr-3 text-sm outline-none focus:border-rose-400" />
          </label>
          <button type="button" onClick={() => void load()} aria-label="Refresh" className="flex h-9 w-9 items-center justify-center rounded-xl bg-white ring-1 ring-gray-200 hover:bg-gray-50">
            <RefreshCw className="h-4 w-4 text-gray-600" />
          </button>
        </div>

        {error && <p role="alert" className="rounded-2xl bg-red-50 p-4 text-sm text-red-700">{error}</p>}

        {clients === null ? (
          <div className="grid gap-3 md:grid-cols-2">{[0, 1, 2, 3].map((i) => <div key={i} className="h-28 animate-pulse rounded-2xl bg-white shadow-sm" />)}</div>
        ) : shown.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-rose-200 bg-white p-10 text-center">
            <HeartHandshake className="mx-auto mb-2 h-10 w-10 text-rose-300" />
            <p className="font-medium text-gray-800">{clients.length ? 'No clients match this filter' : 'No clients assigned yet'}</p>
            <p className="mt-1 text-sm text-gray-500">{clients.length ? 'Try another filter or search.' : 'When a health counselor assigns a client to you, they will show up here.'}</p>
          </div>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {shown.map((c) => {
              const left = daysLeft(c.plan?.end);
              return (
                <Link key={c._id} href={`/rm/clients/${c._id}`} className="group flex items-center gap-4 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-gray-100 transition hover:-translate-y-0.5 hover:shadow-md hover:ring-rose-200">
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-linear-to-br from-rose-100 to-orange-100 text-sm font-bold text-rose-600">{initials(c.name)}</span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <span className="truncate font-semibold text-gray-900">{c.name}</span>
                      <StatusChip status={c.status} />
                    </span>
                    <span className="mt-0.5 block truncate text-xs text-gray-500">{[c.code, c.plan?.name].filter(Boolean).join(' \u00b7 ') || 'No plan yet'}</span>
                    <span className="mt-1 block truncate text-xs text-gray-500">DT: {c.dietitian || '-'}{' \u00b7 '}HC: {c.healthCounselor || '-'}</span>
                  </span>
                  <span className="text-right">
                    {left !== null && c.status === 'active' ? (
                      <span className={`block text-sm font-bold ${left <= 7 ? 'text-orange-600' : 'text-emerald-600'}`}>{left}d left</span>
                    ) : (
                      <span className="block text-xs text-gray-400">Since {fmtDate(c.rmAssignedAt || c.enrolledAt)}</span>
                    )}
                    <ChevronRight className="ml-auto mt-1 h-4 w-4 text-gray-300 transition group-hover:translate-x-0.5 group-hover:text-rose-400" />
                  </span>
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
