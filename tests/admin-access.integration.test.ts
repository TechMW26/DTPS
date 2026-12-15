import {decideAdminAccess, canAccess, toClaimLetters, togglePermission, sectionForPage, ADMIN_ACCESS_SECTIONS} from '@/lib/access/admin-access';
import {assignAccessRole, createAccessRole, deleteAccessRole, listAccessRoles, loadAccessClaim, loadAdminAccess, updateAccessRole, cleanRoleInput} from '@/lib/db/repository/native-access-roles';

const viewOnly = {id: 'r1', name: 'Viewer', p: {users: 'v', clients: 'v', payments: 'v'}};
const editor = {id: 'r2', name: 'Editor', p: {clients: 'vae', recipes: 'vaed'}};
const d = (pathname: string, method = 'GET', claim: any = viewOnly, referer?: string) => decideAdminAccess({pathname, method, claim, referer});

describe('admin access decisions', () => {
  it('full-access admins (no role) keep everything except Roles & Access', () => {
    expect(d('/api/users/abc', 'DELETE', null)).toEqual({allow: true});
    expect(d('/admin/permissions', 'GET', null)).toEqual({allow: true});
    expect(d('/api/admin/permissions', 'POST', null)).toEqual({allow: true});
    expect(d('/admin/roles', 'GET', null)).toMatchObject({allow: false, redirectTo: '/dashboard/admin'});
    expect(d('/api/admin/access-roles', 'GET', null)).toMatchObject({allow: false, status: 403});
    expect(d('/api/admin/access-roles/assign', 'POST', null).allow).toBe(false);
  });

  it('a Super Admin can do everything, a role on them is ignored', () => {
    for (const claim of [null, viewOnly]) {
      expect(decideAdminAccess({pathname: '/admin/roles', method: 'GET', claim, superAdmin: true})).toEqual({allow: true});
      expect(decideAdminAccess({pathname: '/api/admin/access-roles', method: 'POST', claim, superAdmin: true})).toEqual({allow: true});
      expect(decideAdminAccess({pathname: '/api/users/abc', method: 'DELETE', claim, superAdmin: true})).toEqual({allow: true});
    }
  });

  it('view-only role: can open and read its sections, cannot change anything', () => {
    expect(d('/admin/users').allow).toBe(true);
    expect(d('/api/admin/clients').allow).toBe(true);
    expect(d('/api/users', 'POST')).toMatchObject({allow: false, status: 403});
    expect(d('/api/users/abc', 'PATCH').allow).toBe(false);
    expect(d('/api/users/abc', 'DELETE').allow).toBe(false);
    expect(d('/api/admin/clients/abc/hold', 'POST').allow).toBe(false);
  });

  it('blocks sections without view: pages redirect, admin-only reads are refused, shared reads stay open', () => {
    expect(d('/admin/recipes')).toMatchObject({allow: false, redirectTo: '/dashboard/admin'});
    expect(d('/admin/ecommerce/orders').allow).toBe(false);
    expect(d('/api/admin/leads').allow).toBe(false);
    expect(d('/api/analytics/stats').allow).toBe(false);
    expect(d('/api/recipes').allow).toBe(true); // shared list used by other screens
    expect(d('/api/admin/goal-categories').allow).toBe(true); // used by the layout
  });

  it('dashboard is always viewable but never changeable; super-admin screens are always closed', () => {
    expect(d('/dashboard/admin').allow).toBe(true);
    expect(d('/api/dashboard/admin-stats').allow).toBe(true);
    expect(d('/api/admin/system-refresh', 'POST').allow).toBe(false);
    expect(d('/admin/roles').allow).toBe(false);
    expect(d('/admin/permissions').allow).toBe(false);
    expect(d('/api/admin/access-roles').allow).toBe(false);
    expect(d('/api/admin/access-roles/assign', 'POST', editor).allow).toBe(false);
  });

  it('maps methods to add / edit / delete per section', () => {
    expect(d('/api/recipes', 'POST', editor).allow).toBe(true);
    expect(d('/api/recipes/1', 'DELETE', editor).allow).toBe(true);
    expect(d('/api/admin/clients/1', 'PATCH', editor).allow).toBe(true);
    expect(d('/api/admin/clients/1', 'DELETE', editor)).toMatchObject({allow: false, message: expect.stringContaining('delete from All Clients')});
  });

  it('unknown APIs are judged by the screen they came from, and refused without one', () => {
    expect(d('/api/meal-plans/1', 'PATCH', editor, 'https://dtps.tech/dietician/clients/abc').allow).toBe(true);
    expect(d('/api/meal-plans/1', 'PATCH', viewOnly, 'https://dtps.tech/dietician/clients/abc').allow).toBe(false);
    expect(d('/api/meal-plans/1', 'PATCH', editor).allow).toBe(false);
    expect(d('/api/meal-plans/1', 'PATCH', editor, 'not a url').allow).toBe(false);
  });

  it('keeps own-account actions and read-only POSTs working', () => {
    expect(d('/api/users/profile', 'PUT').allow).toBe(true);
    expect(d('/api/client/notifications', 'PATCH').allow).toBe(true);
    expect(d('/api/fcm/token', 'POST').allow).toBe(true);
    expect(d('/api/admin/data/export', 'POST', {id: 'x', name: 'Data viewer', p: {data: 'v'}}).allow).toBe(true);
  });

  it('helpers', () => {
    expect(canAccess(viewOnly, 'dashboard', 'view')).toBe(true);
    expect(canAccess(viewOnly, 'dashboard', 'edit')).toBe(false);
    expect(toClaimLetters({delete: true})).toBe('vd');
    expect(toClaimLetters({})).toBe('');
    expect(togglePermission({view: true, edit: true}, 'view', false)).toEqual({});
    expect(togglePermission(undefined, 'delete', true)).toEqual({view: true, delete: true});
    expect(togglePermission({view: true, add: true}, 'add', false)).toEqual({view: true});
    expect(sectionForPage('/dietician/clients/abc')?.key).toBe('clients');
    expect(new Set(ADMIN_ACCESS_SECTIONS.map(s => s.key)).size).toBe(ADMIN_ACCESS_SECTIONS.length);
  });
});

// ---- repository ----
const SUPER = 'a'.repeat(24), OTHER = 'b'.repeat(24), STAFF = 'c'.repeat(24), DT = 'd'.repeat(24);
let data: Record<string, Record<string, any>> = {};
const snap = (id: string, row: any) => ({id, exists: Boolean(row), data: () => row, get: (k: string) => row?.[k]});
const db: any = {
  collection: (name: string) => {
    const query = (f: Array<[string, unknown]>, lim = 1e9): any => ({
      where: (k: string, _op: string, v: unknown) => query([...f, [k, v]], lim),
      select: () => query(f, lim), limit: (n: number) => query(f, n),
      get: async () => { const docs = Object.entries(data[name] || {}).filter(([, r]) => f.every(([k, v]) => r[k] === v)).slice(0, lim).map(([id, r]) => snap(id, r)); return {docs, empty: !docs.length}; },
    });
    return {...query([]), doc: (id: string) => ({
      id, get: async () => snap(id, data[name]?.[id]),
      set: async (row: any) => { (data[name] ||= {})[id] = row; },
      update: async (row: any) => { data[name][id] = {...data[name][id], ...row}; },
      delete: async () => { delete data[name][id]; },
    })};
  },
};
beforeEach(() => {
  data = {users: {
    [SUPER]: {role: 'admin', status: 'active', firstName: 'Krishna', superAdmin: true},
    [OTHER]: {role: 'admin', status: 'active', firstName: 'Zainab'},
    [STAFF]: {role: 'admin', status: 'active', firstName: 'Neha'},
    [DT]: {role: 'dietitian', status: 'active'},
  }, accessRoles: {}};
});

describe('access roles repository', () => {
  afterEach(() => { delete process.env.SUPER_ADMIN_EMAILS; });

  it('only a Super Admin manages roles; full-access admins cannot', async () => {
    await expect(listAccessRoles(db, DT)).rejects.toMatchObject({status: 403});
    await expect(listAccessRoles(db, OTHER)).rejects.toMatchObject({status: 403}); // full access, not Super Admin
    await expect(createAccessRole(db, OTHER, {name: 'Sneaky', permissions: {}})).rejects.toMatchObject({status: 403});
    const role = await createAccessRole(db, SUPER, {name: 'View only', permissions: {users: {view: true}}});
    await assignAccessRole(db, SUPER, {userId: STAFF, access: role._id});
    await expect(assignAccessRole(db, STAFF, {userId: STAFF, access: 'full'})).rejects.toMatchObject({status: 403});
  });

  it('a Super Admin can be set by the server setting and then cannot be changed on screen', async () => {
    data.users[OTHER].email = 'Zainab@X.com';
    process.env.SUPER_ADMIN_EMAILS = ' boss@x.com , zainab@x.com ';
    expect(await loadAdminAccess(db, OTHER)).toEqual({superAdmin: true, claim: null});
    await expect(listAccessRoles(db, OTHER)).resolves.toBeTruthy();
    await expect(assignAccessRole(db, SUPER, {userId: OTHER, access: 'full'})).rejects.toMatchObject({status: 409});
    data.users[OTHER].status = 'inactive';
    expect((await loadAdminAccess(db, OTHER)).superAdmin).toBe(false); // inactive accounts are never Super Admin
  });

  it('validates input and normalises add/edit/delete to include view', () => {
    expect(() => cleanRoleInput({name: 'x', permissions: {}})).toThrow('2 to 60');
    expect(() => cleanRoleInput({name: 'Ok role', permissions: {nope: {view: true}}})).toThrow('Unknown section');
    expect(() => cleanRoleInput({name: 'Ok role', permissions: {dashboard: {view: true}}})).toThrow('Unknown section');
    expect(cleanRoleInput({name: '  Ok   role ', permissions: {users: {delete: true}, clients: {}}})).toEqual({name: 'Ok role', description: '', permissions: {users: {view: true, delete: true}}});
  });

  it('creates, renames, assigns, loads the token claim and makes or removes Super Admins', async () => {
    const role = await createAccessRole(db, SUPER, {name: 'Clients editor', permissions: {clients: {view: true, edit: true}}});
    await expect(createAccessRole(db, SUPER, {name: 'clients EDITOR', permissions: {}})).rejects.toMatchObject({status: 409});
    await updateAccessRole(db, SUPER, role._id, {name: 'Clients team', permissions: {clients: {view: true, edit: true}, reports: {view: true}}});
    await expect(assignAccessRole(db, SUPER, {userId: SUPER, access: role._id})).rejects.toThrow('own access');
    await expect(assignAccessRole(db, SUPER, {userId: DT, access: role._id})).rejects.toMatchObject({status: 404});
    await expect(assignAccessRole(db, SUPER, {userId: STAFF, access: 'owner'})).rejects.toThrow('Invalid access');
    await assignAccessRole(db, SUPER, {userId: STAFF, access: role._id});
    expect(await loadAccessClaim(db, STAFF)).toEqual({id: role._id, name: 'Clients team', p: {clients: 've', reports: 'v'}});
    expect(await loadAdminAccess(db, SUPER)).toEqual({superAdmin: true, claim: null});
    expect(await loadAdminAccess(db, OTHER)).toEqual({superAdmin: false, claim: null});
    expect(await loadAccessClaim(db, DT)).toBeNull();
    await assignAccessRole(db, SUPER, {userId: OTHER, access: 'super'});
    expect(data.users[OTHER]).toMatchObject({superAdmin: true, accessRoleId: null});
    await assignAccessRole(db, OTHER, {userId: SUPER, access: 'full'}); // a Super Admin can step another one down
    expect(await loadAdminAccess(db, SUPER)).toEqual({superAdmin: false, claim: null});
    await expect(listAccessRoles(db, SUPER)).rejects.toMatchObject({status: 403});
  });

  it('a deleted role never widens access, and a role in use cannot be deleted', async () => {
    const role = await createAccessRole(db, SUPER, {name: 'Viewer', permissions: {users: {view: true}}});
    await assignAccessRole(db, SUPER, {userId: STAFF, access: role._id});
    await expect(deleteAccessRole(db, SUPER, role._id)).rejects.toMatchObject({status: 409});
    delete data.accessRoles[role._id];
    expect(await loadAccessClaim(db, STAFF)).toEqual({id: role._id, name: 'Removed role', p: {}});
    await assignAccessRole(db, SUPER, {userId: STAFF, access: 'full'});
    expect(await loadAccessClaim(db, STAFF)).toBeNull();
  });

  it('lists roles with member counts and the admins', async () => {
    const role = await createAccessRole(db, SUPER, {name: 'Viewer', permissions: {users: {view: true}}});
    await assignAccessRole(db, SUPER, {userId: STAFF, access: role._id});
    const out = await listAccessRoles(db, SUPER);
    expect(out.roles).toEqual([expect.objectContaining({name: 'Viewer', members: 1})]);
    expect(out.admins.map((a: any) => [a.name, a.accessRoleId, a.superAdmin, a.isYou])).toEqual([['Krishna', null, true, true], ['Neha', role._id, false, false], ['Zainab', null, false, false]]);
    expect(out.sections.some((s: any) => s.key === 'dashboard')).toBe(false);
  });
});
