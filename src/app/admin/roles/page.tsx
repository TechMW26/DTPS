'use client';

import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Pencil, Plus, ShieldCheck, Trash2 } from 'lucide-react';
import DashboardLayout from '@/components/layout/DashboardLayout';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { ACCESS_ACTIONS, togglePermission, type AccessAction } from '@/lib/access/admin-access';

type Perm = Partial<Record<AccessAction, boolean>>;
interface Role { _id: string; name: string; description: string; permissions: Record<string, Perm>; members: number }
interface Admin { _id: string; name: string; email: string; status: string; accessRoleId: string | null; superAdmin: boolean; lockedSuper: boolean; isYou: boolean }
interface RolesData { sections: Array<{ key: string; label: string }>; roles: Role[]; admins: Admin[] }
interface Draft { _id?: string; name: string; description: string; permissions: Record<string, Perm> }

const ACTION_LABEL: Record<AccessAction, string> = { view: 'View', add: 'Add', edit: 'Edit', delete: 'Delete' };
const SUPER = 'super';
const FULL = 'full';
const accessValue = (a: Admin) => a.superAdmin ? SUPER : a.accessRoleId || FULL;

function summary(role: Role, sections: RolesData['sections']) {
  const entries = sections.filter(s => role.permissions[s.key]?.view);
  if (!entries.length) return 'No sections (dashboard only)';
  const viewOnly = entries.every(s => { const p = role.permissions[s.key]; return !p.add && !p.edit && !p.delete; });
  return `${entries.length} of ${sections.length} sections${viewOnly ? ', view only' : ''}`;
}

export default function RolesPage() {
  const [data, setData] = useState<RolesData | null>(null);
  const [error, setError] = useState('');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/access-roles');
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || 'Unable to load roles');
      setData(body); setError('');
    } catch (e: any) { setError(e?.message || 'Unable to load roles'); }
  }, []);
  useEffect(() => { load(); }, [load]);

  function setAll(mode: 'view' | 'full' | 'none') {
    if (!draft || !data) return;
    const permissions: Record<string, Perm> = {};
    if (mode !== 'none') for (const s of data.sections) permissions[s.key] = mode === 'view' ? { view: true } : { view: true, add: true, edit: true, delete: true };
    setDraft({ ...draft, permissions });
  }

  async function saveRole() {
    if (!draft) return;
    setSaving(true);
    try {
      const res = await fetch(draft._id ? `/api/admin/access-roles/${draft._id}` : '/api/admin/access-roles', {
        method: draft._id ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: draft.name, description: draft.description, permissions: draft.permissions }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || 'Unable to save the role');
      toast.success(draft._id ? 'Role updated' : 'Role created');
      setDraft(null); await load();
    } catch (e: any) { toast.error(e?.message || 'Unable to save the role'); }
    finally { setSaving(false); }
  }

  async function deleteRole(role: Role) {
    if (!confirm(`Delete the role "${role.name}"?`)) return;
    const res = await fetch(`/api/admin/access-roles/${role._id}`, { method: 'DELETE' });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) { toast.error(body.error || 'Unable to delete the role'); return; }
    toast.success('Role deleted'); await load();
  }

  async function assign(admin: Admin, value: string) {
    const roleName = value === SUPER ? 'Super Admin' : value === FULL ? 'Admin (full access)' : data?.roles.find(r => r._id === value)?.name;
    if (!confirm(`Change ${admin.name}'s access to "${roleName}"?`)) return;
    const res = await fetch('/api/admin/access-roles/assign', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ userId: admin._id, access: value }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) { toast.error(body.error || 'Unable to change access'); return; }
    toast.success(`${admin.name} is now on "${roleName}". It applies within a minute.`); await load();
  }

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Roles & Access</h1>
            <p className="text-sm text-gray-600">Create admin roles with view, add, edit and delete access per section, then give them to admins.</p>
          </div>
          <Button onClick={() => setDraft({ name: '', description: '', permissions: {} })} disabled={!data} className="bg-green-600 hover:bg-green-700 text-white">
            <Plus className="h-4 w-4" /> New role
          </Button>
        </div>

        <div className="flex gap-3 rounded-xl border border-green-200 bg-green-50 p-4 text-sm text-green-900">
          <ShieldCheck className="h-5 w-5 shrink-0" />
          <p><b>Admin (full access)</b> can do everything except this page. <b>Super Admin</b> can also manage roles and access; only Super Admins see this page. A role change reaches the admin within a minute or when they reload. You cannot change your own access.</p>
        </div>

        {error && <p className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</p>}
        {!data && !error && <p className="py-10 text-center text-sm text-gray-500">Loading roles...</p>}

        {data && (
          <>
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">Roles</CardTitle>
                <CardDescription>Each role decides which sections an admin can see and change.</CardDescription>
              </CardHeader>
              <CardContent>
                {data.roles.length === 0 ? (
                  <p className="py-6 text-center text-sm text-gray-500">No roles yet. Create one, for example &quot;View only&quot;.</p>
                ) : (
                  <ul className="divide-y rounded-lg border">
                    {data.roles.map(role => (
                      <li key={role._id} className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                          <p className="font-medium text-gray-900">{role.name}</p>
                          <p className="text-xs text-gray-500">{role.description ? `${role.description} | ` : ''}{summary(role, data.sections)} | {role.members} admin{role.members === 1 ? '' : 's'}</p>
                        </div>
                        <div className="flex gap-2">
                          <Button variant="outline" size="sm" onClick={() => setDraft({ _id: role._id, name: role.name, description: role.description, permissions: role.permissions })}>
                            <Pencil className="h-4 w-4" /> Edit
                          </Button>
                          <Button variant="outline" size="sm" onClick={() => deleteRole(role)} disabled={role.members > 0} title={role.members > 0 ? 'Move its admins to another role first' : undefined}>
                            <Trash2 className="h-4 w-4" /> Delete
                          </Button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">Admins</CardTitle>
                <CardDescription>Pick the access each admin should have.</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="overflow-x-auto rounded-lg border">
                  <table className="min-w-full text-sm">
                    <thead className="bg-gray-50 text-left text-gray-600">
                      <tr><th className="px-3 py-2 font-medium">Admin</th><th className="px-3 py-2 font-medium">Status</th><th className="px-3 py-2 font-medium">Access</th></tr>
                    </thead>
                    <tbody className="divide-y">
                      {data.admins.map(admin => (
                        <tr key={admin._id}>
                          <td className="px-3 py-2"><p className="font-medium text-gray-900">{admin.name}{admin.isYou ? ' (you)' : ''}</p><p className="text-xs text-gray-500">{admin.email}</p></td>
                          <td className="px-3 py-2 capitalize text-gray-600">{admin.status}</td>
                          <td className="px-3 py-2">
                            <select aria-label={`Access for ${admin.name}`} value={accessValue(admin)} disabled={admin.isYou || admin.lockedSuper}
                              title={admin.lockedSuper ? 'Set in the server settings' : undefined}
                              onChange={(e) => assign(admin, e.target.value)}
                              className="w-full max-w-xs rounded-md border border-gray-300 bg-white px-2 py-1.5 text-sm disabled:bg-gray-100 disabled:text-gray-500">
                              <option value={SUPER}>Super Admin (manages roles)</option>
                              <option value={FULL}>Admin (full access)</option>
                              {data.roles.map(r => <option key={r._id} value={r._id}>{r.name}</option>)}
                            </select>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>
          </>
        )}

        <Dialog open={Boolean(draft)} onOpenChange={(open) => { if (!open && !saving) setDraft(null); }}>
          <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>{draft?._id ? 'Edit role' : 'New role'}</DialogTitle>
              <DialogDescription>Tick what this role can do in each section. Add, Edit or Delete also gives View.</DialogDescription>
            </DialogHeader>
            {draft && data && (
              <div className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="space-y-1 text-sm"><span className="font-medium text-gray-700">Role name</span>
                    <Input aria-label="Role name" value={draft.name} maxLength={60} placeholder="e.g. View only" onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
                  </label>
                  <label className="space-y-1 text-sm"><span className="font-medium text-gray-700">Description (optional)</span>
                    <Input aria-label="Role description" value={draft.description} maxLength={200} placeholder="Who is this for?" onChange={(e) => setDraft({ ...draft, description: e.target.value })} />
                  </label>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button type="button" variant="outline" size="sm" onClick={() => setAll('view')}>View everything</Button>
                  <Button type="button" variant="outline" size="sm" onClick={() => setAll('full')}>Full access everywhere</Button>
                  <Button type="button" variant="ghost" size="sm" onClick={() => setAll('none')}>Clear all</Button>
                </div>
                <div className="overflow-x-auto rounded-lg border">
                  <table className="min-w-full text-sm">
                    <thead className="bg-gray-50 text-gray-600">
                      <tr>
                        <th className="px-3 py-2 text-left font-medium">Section</th>
                        {ACCESS_ACTIONS.map(a => <th key={a} className="px-3 py-2 text-center font-medium">{ACTION_LABEL[a]}</th>)}
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {data.sections.map(s => (
                        <tr key={s.key} className="hover:bg-gray-50">
                          <td className="px-3 py-2 text-gray-900">{s.label}</td>
                          {ACCESS_ACTIONS.map(a => (
                            <td key={a} className="px-3 py-2 text-center">
                              <input type="checkbox" aria-label={`${ACTION_LABEL[a]} ${s.label}`} className="h-4 w-4 accent-green-600"
                                checked={Boolean(draft.permissions[s.key]?.[a])}
                                onChange={(e) => setDraft({ ...draft, permissions: { ...draft.permissions, [s.key]: togglePermission(draft.permissions[s.key], a, e.target.checked) } })} />
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="text-xs text-gray-500">The Dashboard is always visible. Roles & Access stays with Super Admins, and Permissions with full-access admins.</p>
              </div>
            )}
            <DialogFooter>
              <Button variant="outline" onClick={() => setDraft(null)} disabled={saving}>Cancel</Button>
              <Button onClick={saveRole} disabled={saving || !draft || draft.name.trim().length < 2} className="bg-green-600 hover:bg-green-700 text-white">
                {saving ? 'Saving...' : 'Save role'}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </DashboardLayout>
  );
}
