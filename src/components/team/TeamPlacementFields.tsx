'use client';

import { useEffect, useState } from 'react';
import { Users } from 'lucide-react';

export type TeamPlacementValue = { position: string; reportsTo: string; dirty: boolean };
type Option = { id: string; name: string; role: string; positionLabel: string };

const NO_USER = '000000000000000000000000';

/**
 * Admin: Position + Reports-to of a dietitian or health counselor (DTPS team hierarchy).
 * Saved separately with PUT /api/team/placement after the user itself is saved.
 */
export function TeamPlacementFields({ userId, value, onChange }: { userId?: string | null; value: TeamPlacementValue; onChange: (next: TeamPlacementValue) => void }) {
  const [positions, setPositions] = useState<{ value: string; label: string }[]>([]);
  const [options, setOptions] = useState<Option[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/team/placement?userId=${userId || NO_USER}`, { cache: 'no-store' })
      .then(async (res) => {
        const body = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(body.error || 'Could not load team options');
        if (cancelled) return;
        setPositions(body.positions || []);
        setOptions(body.options || []);
        if (userId) onChange({ position: body.position || '', reportsTo: body.reportsTo || '', dirty: false });
      })
      .catch((e) => { if (!cancelled) setError(e instanceof Error ? e.message : 'Could not load team options'); });
    return () => { cancelled = true; };
    // Load once per user; onChange identity changes on every render of the parent.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  const field = 'mt-1 h-10 w-full rounded-md border border-gray-200 bg-white px-3 text-sm outline-none focus:border-emerald-400 focus:ring-2 focus:ring-emerald-100';
  return (
    <div className="md:col-span-2 rounded-xl border border-emerald-100 bg-emerald-50/40 p-4">
      <p className="flex items-center gap-2 text-sm font-semibold text-emerald-800"><Users className="h-4 w-4" /> Team position</p>
      <p className="mt-0.5 text-xs text-gray-500">Decides who this person can see in the team panel. Everyone sees their own work plus everyone below them.</p>
      {error && <p role="alert" className="mt-2 text-xs text-red-600">{error}</p>}
      <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
        <label className="text-sm font-medium text-gray-700">
          Position
          <select aria-label="Position" className={field} value={value.position} onChange={(e) => onChange({ ...value, position: e.target.value, dirty: true })}>
            <option value="">Member (no team)</option>
            {positions.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
          </select>
        </label>
        <label className="text-sm font-medium text-gray-700">
          Reports to
          <select aria-label="Reports to" className={field} value={value.reportsTo} onChange={(e) => onChange({ ...value, reportsTo: e.target.value, dirty: true })}>
            <option value="">No one</option>
            {options.map((o) => <option key={o.id} value={o.id}>{o.name} ({o.positionLabel}, {o.role === 'health_counselor' ? 'HC' : 'DT'})</option>)}
          </select>
        </label>
      </div>
    </div>
  );
}

/** Save Position + Reports-to for a staff member. Returns an error message, or '' when saved. */
export async function saveTeamPlacement(userId: string, value: TeamPlacementValue): Promise<string> {
  const res = await fetch('/api/team/placement', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userId, position: value.position || null, reportsTo: value.reportsTo || null }),
  });
  if (res.ok) return '';
  const body = await res.json().catch(() => ({}));
  return body.error || 'Could not save the team position';
}
