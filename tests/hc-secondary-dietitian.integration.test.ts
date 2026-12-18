const commits: Array<{mutations: any[]; creates: any[]}> = [];
let docs: Record<string, any> = {};
let clientDoc: Record<string, any> = {};
const HC = 'c'.repeat(24);
jest.mock('@/lib/db/repository/native-plan-editor', () => ({
  NativePlanEditor: class {
    async document(_c: string, id: string) { return docs[id] || null; }
    async query(collection: string, filters: any[]) {
      if (collection === 'permissions') return [{key: filters[0][2], isActive: true, allowedRoles: ['health_counselor'], allowedUsers: [], deniedUsers: []}];
      return [];
    }
    async commit(mutations: any[], creates: any[] = []) { commits.push({mutations, creates}); return true; }
  },
}));
jest.mock('@/lib/db/repository/native-admin-client-profile', () => ({
  nativeClientAccess: async () => ({actor: {_id: HC, role: 'health_counselor', status: 'active'}, client: clientDoc}),
}));
jest.mock('@/lib/db/repository/native-client-directory', () => ({
  ...jest.requireActual('@/lib/db/repository/native-client-directory'),
  populateNativeDirectory: async (_db: unknown, rows: any[]) => rows,
  nativeDirectoryProfile: (id: string, data: any) => ({_id: id, ...data}),
}));
import {assignNativeClient, nativeAssignmentOptions} from '@/lib/db/repository/native-client-assignment';

const A = 'a'.repeat(24), B = 'b'.repeat(24), D = 'd'.repeat(24), CL = 'f'.repeat(24);
const dt = () => ({role: 'dietitian', status: 'active', firstName: 'Dt'});
const fakeDb: any = {collection: () => ({where: () => fakeDb.collection(), select: () => ({get: async () => ({docs: [{id: A, data: () => ({firstName: 'Asha'})}]})})})};

beforeEach(() => {
  commits.length = 0;
  docs = {[A]: dt(), [B]: dt(), [D]: dt()};
  clientDoc = {_id: CL, role: 'client', assignedDietitian: A, assignedDietitians: [], assignedHealthCounselor: HC};
});

describe('health counselor secondary dietitian', () => {
  it('lets a health counselor save the primary and secondary dietitians together', async () => {
    await assignNativeClient({} as any, HC, CL, {mode: 'primary_secondary', primaryDietitianId: A, secondaryDietitianIds: [B, D, A]}, true, {notify: false});
    expect(commits[0].mutations.find((m: any) => m.collection === 'users').patch).toEqual({assignedDietitian: A, assignedDietitians: [B, D]});
  });

  it('still blocks removing or transferring dietitians for a health counselor', async () => {
    await expect(assignNativeClient({} as any, HC, CL, {mode: 'remove', dietitianIds: [A]}, true)).rejects.toMatchObject({status: 403});
    await expect(assignNativeClient({} as any, HC, CL, {mode: 'transfer', dietitianId: B}, true)).rejects.toMatchObject({status: 403});
    await expect(assignNativeClient({} as any, HC, CL, {mode: 'add', secondaryDietitianIds: [B]}, true)).rejects.toMatchObject({status: 403});
    expect(commits).toHaveLength(0);
  });

  it('no longer tells the screen to hide the secondary dietitian list', async () => {
    const options = await nativeAssignmentOptions(fakeDb, HC, CL);
    expect(options.primaryDietitianOnly).toBeUndefined();
    expect(options.dietitians[0]).toMatchObject({_id: A, isPrimary: true, isSecondary: false});
  });
});
