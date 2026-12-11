const commits: Array<{mutations: any[]; creates: any[]}> = [];
let docs: Record<string, any> = {};
let payments: any[] = [];
let clientDoc: Record<string, any> = {};
jest.mock('@/lib/db/repository/native-plan-editor', () => ({
  NativePlanEditor: class {
    async document(_c: string, id: string) { return docs[id] || null; }
    async query(collection: string) { return collection === 'unifiedpayments' ? payments : []; }
    async commit(mutations: any[], creates: any[] = []) { commits.push({mutations, creates}); return true; }
  },
}));
jest.mock('@/lib/db/repository/native-admin-client-profile', () => ({
  nativeClientAccess: async () => ({actor: {_id: 'ad', role: 'admin', status: 'active'}, client: clientDoc}),
}));
jest.mock('@/lib/db/repository/native-client-directory', () => ({
  ...jest.requireActual('@/lib/db/repository/native-client-directory'),
  populateNativeDirectory: async (_db: unknown, rows: any[]) => rows,
  nativeDirectoryProfile: (id: string, data: any) => ({_id: id, ...data}),
}));
const notifyAssignmentChanges = jest.fn(async () => undefined);
jest.mock('@/lib/notifications/staffPushService', () => ({
  buildAssignmentSnapshot: (c: any) => c,
  notifyAssignmentChanges: (...args: unknown[]) => notifyAssignmentChanges(...(args as [])),
}));
import {assignNativeClient} from '@/lib/db/repository/native-client-assignment';

const A = 'a'.repeat(24), B = 'b'.repeat(24), C = 'c'.repeat(24), D = 'd'.repeat(24), X = 'e'.repeat(24), CL = 'f'.repeat(24);
const dt = (status = 'active') => ({role: 'dietitian', status, firstName: 'Dt'});
const swap = (from: string, to: string, role = 'dietitian') => ({action: 'swap', swap: {from, to, role}});
const userPatch = () => commits[0].mutations.find((m: any) => m.collection === 'users').patch;

beforeEach(() => {
  commits.length = 0; payments = []; notifyAssignmentChanges.mockClear();
  docs = {[A]: dt('inactive'), [B]: dt(), [C]: dt(), [D]: dt(), [X]: {role: 'health_counselor', status: 'active'}};
});

describe('swap one professional for another on a client', () => {
  it('moves the primary dietitian and updates only open payments', async () => {
    clientDoc = {_id: CL, role: 'client', assignedDietitian: A, assignedDietitians: [B]};
    payments = [{_id: 'p1', status: 'active'}, {_id: 'p2', status: 'completed'}];
    await assignNativeClient({} as any, 'ad', CL, swap(A, C), false, {notify: false});
    expect(userPatch()).toEqual({assignedDietitian: C, assignedDietitians: [B]});
    const paymentPatches = commits[0].mutations.filter((m: any) => m.collection === 'unifiedpayments');
    expect(paymentPatches).toEqual([{collection: 'unifiedpayments', id: 'p1', patch: {dietitian: C}}]);
    expect(notifyAssignmentChanges).not.toHaveBeenCalled();
  });
  it('moves a secondary dietitian without touching the primary or payments', async () => {
    clientDoc = {_id: CL, role: 'client', assignedDietitian: B, assignedDietitians: [A, D]};
    payments = [{_id: 'p1', status: 'active'}];
    await assignNativeClient({} as any, 'ad', CL, swap(A, C));
    expect(userPatch()).toEqual({assignedDietitians: [C, D]});
    expect(commits[0].mutations.some((m: any) => m.collection === 'unifiedpayments')).toBe(false);
    expect(notifyAssignmentChanges).toHaveBeenCalledTimes(1);
  });
  it('does not list the new primary again as secondary', async () => {
    clientDoc = {_id: CL, role: 'client', assignedDietitian: A, assignedDietitians: [C, A]};
    await assignNativeClient({} as any, 'ad', CL, swap(A, C), false, {notify: false});
    expect(userPatch()).toEqual({assignedDietitian: C, assignedDietitians: []});
  });
  it('swaps health counselors the same way', async () => {
    const H = '1'.repeat(24);
    docs[H] = {role: 'health_counselor', status: 'inactive'};
    clientDoc = {_id: CL, role: 'client', assignedDietitian: B, assignedHealthCounselor: H, assignedHealthCounselors: []};
    await assignNativeClient({} as any, 'ad', CL, swap(H, X, 'health_counselor'), false, {notify: false});
    expect(userPatch()).toEqual({assignedHealthCounselor: X, assignedHealthCounselors: []});
  });
  it('refuses a client that no longer has that professional', async () => {
    clientDoc = {_id: CL, role: 'client', assignedDietitian: B, assignedDietitians: []};
    await expect(assignNativeClient({} as any, 'ad', CL, swap(A, C))).rejects.toThrow('no longer assigned');
    expect(commits).toHaveLength(0);
  });
  it('refuses an inactive or wrong-role target', async () => {
    clientDoc = {_id: CL, role: 'client', assignedDietitian: A, assignedDietitians: []};
    docs[C] = dt('inactive');
    await expect(assignNativeClient({} as any, 'ad', CL, swap(A, C))).rejects.toThrow('not an active dietitian');
    await expect(assignNativeClient({} as any, 'ad', CL, swap(A, X))).rejects.toThrow('not an active dietitian');
    expect(commits).toHaveLength(0);
  });
  it('is admin-only and needs two different people', async () => {
    clientDoc = {_id: CL, role: 'client', assignedDietitian: A};
    await expect(assignNativeClient({} as any, 'ad', CL, swap(A, C), true)).rejects.toThrow('Invalid assignment');
    await expect(assignNativeClient({} as any, 'ad', CL, swap(A, A))).rejects.toThrow('Invalid assignment');
    await expect(assignNativeClient({} as any, 'ad', CL, {action: 'swap'})).rejects.toThrow('Invalid assignment');
  });
  it('leaves the existing single-client save unchanged', async () => {
    clientDoc = {_id: CL, role: 'client', assignedDietitian: A, assignedDietitians: []};
    await assignNativeClient({} as any, 'ad', CL, {mode: 'primary_secondary', primaryDietitianId: C, secondaryDietitianIds: [D]});
    expect(userPatch()).toEqual({assignedDietitian: C, assignedDietitians: [D]});
    expect(notifyAssignmentChanges).toHaveBeenCalledTimes(1);
  });
});
