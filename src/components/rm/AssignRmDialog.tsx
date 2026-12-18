'use client';

import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { HeartHandshake, Loader2, Search, UserCheck, UserMinus } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';

type Rm = { _id: string; name: string; email: string };

/** Health counselor picks the Relationship Manager (RM) for one client. */
export function AssignRmDialog({ clientId, clientName, open, onOpenChange }: { clientId: string; clientName: string; open: boolean; onOpenChange: (open: boolean) => void }) {
  const [rms, setRms] = useState<Rm[] | null>(null);
  const [current, setCurrent] = useState<Rm | null>(null);
  const [search, setSearch] = useState('');
  const [saving, setSaving] = useState<string | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    let active = true;
    setRms(null); setError(''); setSearch('');
    fetch(`/api/clients/${clientId}/rm`, { cache: 'no-store' })
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || 'Could not load RMs');
        if (active) { setRms(data.rms || []); setCurrent(data.current || null); }
      })
      .catch((e) => { if (active) { setError(e instanceof Error ? e.message : 'Could not load RMs'); setRms([]); } });
    return () => { active = false; };
  }, [open, clientId]);

  const save = async (rmId: string | null) => {
    setSaving(rmId || 'none');
    try {
      const res = await fetch(`/api/clients/${clientId}/rm`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ rmId }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not save');
      setCurrent(rmId ? rms?.find((r) => r._id === rmId) || null : null);
      toast.success(rmId ? 'RM assigned' : 'RM removed');
      onOpenChange(false);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not save');
    } finally {
      setSaving(null);
    }
  };

  const list = (rms || []).filter((r) => !search.trim() || `${r.name} ${r.email}`.toLowerCase().includes(search.trim().toLowerCase()));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><HeartHandshake className="h-5 w-5 text-[#2a9d8f]" /> Relationship Manager</DialogTitle>
          <DialogDescription>Pick the RM for {clientName}. The RM can view this client&rsquo;s full journey but cannot change anything.</DialogDescription>
        </DialogHeader>
        {rms === null ? (
          <div className="flex items-center justify-center gap-2 py-8 text-sm text-gray-500"><Loader2 className="h-4 w-4 animate-spin" /> Loading RMs...</div>
        ) : error ? (
          <p role="alert" className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800">{error}</p>
        ) : (
          <div className="space-y-3">
            {current && (
              <div className="flex items-center gap-3 rounded-xl border border-[#2a9d8f]/30 bg-[#2a9d8f]/5 p-3">
                <UserCheck className="h-5 w-5 text-[#2a9d8f]" />
                <div className="min-w-0 flex-1"><p className="text-xs text-gray-500">Current RM</p><p className="truncate text-sm font-semibold">{current.name}</p></div>
                <button type="button" disabled={Boolean(saving)} onClick={() => void save(null)} className="flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-red-600 hover:bg-red-50 disabled:opacity-50">
                  {saving === 'none' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <UserMinus className="h-3.5 w-3.5" />} Remove
                </button>
              </div>
            )}
            {rms.length === 0 ? (
              <p className="rounded-xl bg-gray-50 px-4 py-6 text-center text-sm text-gray-500">No RM accounts yet. Ask the admin to add a user with the RM role.</p>
            ) : (
              <>
                <label className="relative block">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                  <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search RM" aria-label="Search RM" className="h-9 w-full rounded-xl border border-gray-200 pl-9 pr-3 text-sm outline-none focus:border-[#2a9d8f]" />
                </label>
                <div className="max-h-64 space-y-1 overflow-y-auto">
                  {list.map((rm) => (
                    <button key={rm._id} type="button" disabled={Boolean(saving) || current?._id === rm._id} onClick={() => void save(rm._id)} className="flex w-full items-center gap-3 rounded-xl border border-transparent p-2 text-left hover:border-[#2a9d8f]/30 hover:bg-[#2a9d8f]/5 disabled:opacity-60">
                      <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#2a9d8f]/15 text-xs font-bold text-[#2a9d8f]">{rm.name.slice(0, 1).toUpperCase()}</span>
                      <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{rm.name}</span><span className="block truncate text-xs text-gray-500">{rm.email}</span></span>
                      {saving === rm._id ? <Loader2 className="h-4 w-4 animate-spin" /> : current?._id === rm._id ? <span className="text-xs font-medium text-[#2a9d8f]">Assigned</span> : <span className="text-xs font-medium text-gray-400">Choose</span>}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
