'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ChevronRight, Crown, Eye, HeartPulse, RefreshCw, Salad, Search, Sparkles, UserRound, Users } from 'lucide-react';
import DashboardLayout from '@/components/layout/DashboardLayout';
import { StatusChip, fmtDate, initials } from '@/components/rm/rm-ui';

type Counts = { total: number; active: number; lead: number; inactive: number; hold: number };
type Member = {
  id: string; name: string; email: string; role: string; position: string | null; positionLabel: string;
  reportsTo: string | null; reportsToName: string | null; counts: Counts;
};
type Overview = {
  me: { id: string; name: string; role: string; position: string | null; positionLabel: string };
  canEdit: boolean; everyone: boolean; members: Member[]; totals: Counts;
};
type TeamClient = {
  _id: string; firstName?: string; lastName?: string; clientId?: string; phone?: string; clientStatus?: string;
  activePlanName?: string | null; mealPlanEndDate?: string | null; programEnd?: string | null;
};

const STATUS_FILTERS = [
  { key: '', label: 'All' },
  { key: 'active', label: 'Active' },
  { key: 'lead', label: 'Lead' },
  { key: 'inactive', label: 'Expired' },
  { key: 'hold', label: 'On hold' },
];
const roleLabel = (role: string) => (role === 'health_counselor' ? 'Health Counselor' : role === 'dietitian' ? 'Dietitian' : role);
const RoleIcon = ({ role, className }: { role: string; className?: string }) =>
  role === 'health_counselor' ? <HeartPulse className={className} /> : <Salad className={className} />;

/** Team panel: the people below me in the hierarchy, their clients and live counts. */
export function TeamPanel() {
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<Member | null>(null);

  const load = useCallback(async () => {
    setError('');
    try {
      const res = await fetch('/api/team', { cache: 'no-store' });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || 'Could not load your team');
      setData(body as Overview);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load your team');
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const members = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (data?.members || []).filter((m) => !q || `${m.name} ${m.email} ${m.positionLabel} ${m.reportsToName || ''}`.toLowerCase().includes(q));
  }, [data, query]);

  const title = data?.everyone ? 'All teams' : 'My team';
  const tiles = data ? [
    { label: 'Team members', value: data.members.length, cls: 'from-emerald-50 to-teal-50 text-emerald-700' },
    { label: 'Clients', value: data.totals.total, cls: 'from-sky-50 to-cyan-50 text-sky-700' },
    { label: 'Active', value: data.totals.active, cls: 'from-emerald-50 to-lime-50 text-emerald-700' },
    { label: 'Lead', value: data.totals.lead, cls: 'from-pink-50 to-rose-50 text-pink-700' },
    { label: 'Expired', value: data.totals.inactive, cls: 'from-rose-50 to-orange-50 text-rose-700' },
    { label: 'On hold', value: data.totals.hold, cls: 'from-violet-50 to-purple-50 text-violet-700' },
  ] : [];

  return (
    <DashboardLayout>
      <div className="mx-auto max-w-6xl space-y-5 p-4 md:p-6">
        <div className="relative overflow-hidden rounded-3xl bg-linear-to-br from-emerald-500 via-green-500 to-teal-400 p-6 text-white shadow-lg">
          <Users className="absolute -right-4 -top-4 h-32 w-32 opacity-15" />
          <p className="flex items-center gap-2 text-sm text-white/85"><Sparkles className="h-4 w-4" /> DTPS team panel</p>
          <h1 className="mt-1 text-2xl font-bold md:text-3xl">{title}</h1>
          {data && (
            <div className="mt-3 flex flex-wrap gap-2 text-sm">
              <span className="rounded-full bg-white/20 px-3 py-1"><Crown className="mr-1 inline h-4 w-4" />{data.me.positionLabel}</span>
              <span className="rounded-full bg-white/20 px-3 py-1">
                {data.canEdit ? <><UserRound className="mr-1 inline h-4 w-4" />Full team access</> : <><Eye className="mr-1 inline h-4 w-4" />View only</>}
              </span>
            </div>
          )}
        </div>

        {error && <p role="alert" className="rounded-2xl bg-red-50 p-4 text-sm text-red-700">{error}</p>}

        {!data && !error ? (
          <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">{[0, 1, 2, 3, 4, 5].map((i) => <div key={i} className="h-20 animate-pulse rounded-2xl bg-white shadow-sm" />)}</div>
        ) : data && (
          <>
            <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
              {tiles.map((t) => (
                <div key={t.label} className={`rounded-2xl bg-linear-to-br p-4 shadow-sm ring-1 ring-black/5 ${t.cls}`}>
                  <p className="text-xs font-medium opacity-80">{t.label}</p>
                  <p className="mt-1 text-2xl font-bold">{t.value}</p>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-semibold text-gray-900">Team members</h2>
              <label className="relative ml-auto">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search team member" aria-label="Search team member" className="h-9 w-64 rounded-xl border border-gray-200 bg-white pl-9 pr-3 text-sm outline-none focus:border-emerald-400 focus:ring-2 focus:ring-emerald-100" />
              </label>
              <button type="button" onClick={() => void load()} aria-label="Refresh" className="flex h-9 w-9 items-center justify-center rounded-xl bg-white ring-1 ring-gray-200 hover:bg-gray-50">
                <RefreshCw className="h-4 w-4 text-gray-600" />
              </button>
            </div>

            {data.members.length === 0 ? (
              <div className="rounded-3xl border border-dashed border-emerald-200 bg-white p-10 text-center">
                <Users className="mx-auto mb-2 h-10 w-10 text-emerald-300" />
                <p className="font-medium text-gray-800">No one reports to you yet</p>
                <p className="mt-1 text-sm text-gray-500">When an admin sets your team members&rsquo; &ldquo;Reports to&rdquo;, they will show up here.</p>
              </div>
            ) : (
              <div className="grid gap-3 md:grid-cols-2">
                {members.map((m) => (
                  <div key={m.id} className="relative">
                  <button type="button" onClick={() => setSelected(m)} aria-label={`View clients of ${m.name}`}
                    className={`group flex w-full items-center gap-4 rounded-2xl bg-white p-4 pr-24 text-left shadow-sm ring-1 transition hover:-translate-y-0.5 hover:shadow-md ${selected?.id === m.id ? 'ring-2 ring-emerald-400' : 'ring-gray-100 hover:ring-emerald-200'}`}>
                    <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-linear-to-br from-emerald-100 to-teal-100 text-sm font-bold text-emerald-700">{initials(m.name)}</span>
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="truncate font-semibold text-gray-900">{m.name}</span>
                        {m.position && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-700 ring-1 ring-amber-200">{m.positionLabel}</span>}
                      </span>
                      <span className="mt-0.5 flex items-center gap-1 text-xs text-gray-500"><RoleIcon role={m.role} className="h-3.5 w-3.5" />{roleLabel(m.role)}{m.reportsToName ? ` \u00b7 Reports to ${m.reportsToName}` : ''}</span>
                      <span className="mt-1.5 flex flex-wrap gap-1.5 text-xs">
                        <span className="rounded-full bg-gray-50 px-2 py-0.5 text-gray-700 ring-1 ring-gray-200">{m.counts.total} clients</span>
                        <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-emerald-700">{m.counts.active} active</span>
                        <span className="rounded-full bg-pink-50 px-2 py-0.5 text-pink-700">{m.counts.lead} lead</span>
                        <span className="rounded-full bg-rose-50 px-2 py-0.5 text-rose-700">{m.counts.inactive} expired</span>
                        <span className="rounded-full bg-violet-50 px-2 py-0.5 text-violet-700">{m.counts.hold} hold</span>
                      </span>
                    </span>
                    <ChevronRight className="h-4 w-4 text-gray-300 transition group-hover:translate-x-0.5 group-hover:text-emerald-500" />
                  </button>
                  <Link href={`/team/${m.role === 'dietitian' ? 'dietitians' : 'health-counselors'}/${m.id}`} aria-label={`View profile of ${m.name}`} title="View profile"
                    className="absolute right-10 top-1/2 flex -translate-y-1/2 items-center gap-1 rounded-full bg-white px-2.5 py-1 text-xs font-medium text-emerald-700 ring-1 ring-emerald-200 transition hover:bg-emerald-50">
                    <Eye className="h-3.5 w-3.5" />View
                  </Link>
                  </div>
                ))}
              </div>
            )}

            {selected && <MemberClients key={selected.id} member={selected} profileBase={data?.canEdit ? (data.me.role === 'dietitian' ? '/dietician/clients' : '/health-counselor/clients') : '/team/clients'} />}
          </>
        )}
      </div>
    </DashboardLayout>
  );
}

/** One team member's clients, the same list as that member's own My Clients page. */
function MemberClients({ member, profileBase = '/team/clients' }: { member: Member; profileBase?: string }) {
  const [clients, setClients] = useState<TeamClient[] | null>(null);
  const [total, setTotal] = useState(0);
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [error, setError] = useState('');

  useEffect(() => { const t = setTimeout(() => setDebounced(search.trim()), 350); return () => clearTimeout(t); }, [search]);
  useEffect(() => {
    const controller = new AbortController();
    setClients(null); setError('');
    const params = new URLSearchParams({ memberId: member.id, limit: '100' });
    if (status) params.set('status', status);
    if (debounced) params.set('search', debounced);
    fetch(`/api/team/clients?${params}`, { cache: 'no-store', signal: controller.signal })
      .then(async (res) => {
        const body = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(body.error || 'Could not load clients');
        setClients(body.clients || []); setTotal(body.pagination?.total ?? (body.clients || []).length);
      })
      .catch((e) => { if (!controller.signal.aborted) { setError(e instanceof Error ? e.message : 'Could not load clients'); setClients([]); } });
    return () => controller.abort();
  }, [member.id, status, debounced]);

  const counts: Record<string, number> = { '': member.counts.total, active: member.counts.active, lead: member.counts.lead, inactive: member.counts.inactive, hold: member.counts.hold };

  return (
    <section aria-label={`Clients of ${member.name}`} className="space-y-3 rounded-3xl bg-white p-4 shadow-sm ring-1 ring-gray-100 md:p-5">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-lg font-semibold text-gray-900">{member.name}&rsquo;s clients</h2>
        <span className="text-sm text-gray-500">{total} shown</span>
        <label className="relative ml-auto">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name, ID or phone" aria-label="Search clients" className="h-9 w-64 rounded-xl border border-gray-200 bg-white pl-9 pr-3 text-sm outline-none focus:border-emerald-400 focus:ring-2 focus:ring-emerald-100" />
        </label>
      </div>
      <div className="flex flex-wrap gap-2">
        {STATUS_FILTERS.map((f) => (
          <button key={f.key} type="button" onClick={() => setStatus(f.key)} className={`rounded-full px-3 py-1.5 text-sm transition ${status === f.key ? 'bg-emerald-500 text-white shadow' : 'bg-gray-50 text-gray-600 ring-1 ring-gray-200 hover:bg-emerald-50'}`}>
            {f.label} <span className="opacity-70">{counts[f.key] ?? 0}</span>
          </button>
        ))}
      </div>
      {error && <p role="alert" className="rounded-2xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {clients === null ? (
        <div className="grid gap-2 md:grid-cols-2">{[0, 1, 2, 3].map((i) => <div key={i} className="h-16 animate-pulse rounded-2xl bg-gray-50" />)}</div>
      ) : clients.length === 0 ? (
        <p className="rounded-2xl bg-gray-50 p-6 text-center text-sm text-gray-500">No clients match this filter.</p>
      ) : (
        <div className="grid gap-2 md:grid-cols-2">
          {clients.map((c) => {
            const name = [c.firstName, c.lastName].filter(Boolean).join(' ') || 'Unnamed client';
            return (
              <Link key={c._id} href={`${profileBase}/${c._id}`} className="group flex items-center gap-3 rounded-2xl p-3 ring-1 ring-gray-100 transition hover:bg-emerald-50/50 hover:ring-emerald-200">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-linear-to-br from-emerald-50 to-sky-50 text-xs font-bold text-emerald-700">{initials(name)}</span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2"><span className="truncate font-medium text-gray-900">{name}</span><StatusChip status={c.clientStatus || 'lead'} /></span>
                  <span className="block truncate text-xs text-gray-500">{[c.clientId, c.activePlanName].filter(Boolean).join(' \u00b7 ') || 'No plan yet'}{c.mealPlanEndDate ? ` \u00b7 till ${fmtDate(c.mealPlanEndDate)}` : ''}</span>
                </span>
                <ChevronRight className="h-4 w-4 text-gray-300 group-hover:text-emerald-500" />
              </Link>
            );
          })}
        </div>
      )}
    </section>
  );
}
