const committed: Array<{collection: string; id: string; patch: Record<string, any>}> = [];
let clientDoc: Record<string, any> = {};
jest.mock('@/lib/db/repository/native-plan-editor', () => ({
 NativePlanEditor: class {
  async hydrate(d: any) { return d; }
  async query() { return []; }
  async commit(m: any[]) { committed.push(...m); return true; }
 },
}));
jest.mock('@/lib/db/repository/native-admin-client-profile', () => ({
 nativeClientAccess: async () => ({actor: {_id: 'a1', role: 'admin', firstName: 'Mis', lastName: 'Mw'}, client: clientDoc}),
}));
import {changeNativeClientHold, readNativeClientHold, nativeHistoryList} from '@/lib/db/repository/native-client-hold';

const db = {} as any;
const userPatch = () => committed.find(m => m.collection === 'users')!.patch;
beforeEach(() => { committed.length = 0; });

describe('hold with older history formats', () => {
 it('puts a client on hold when the histories were saved as index-keyed maps', async () => {
  clientDoc = {_id: 'c1', role: 'client', clientStatus: 'active', holdStatusHistory: {0: {action: 'hold'}, 1: {action: 'activate'}}, clientStatusHistory: {0: {newStatus: 'active'}}};
  await expect(changeNativeClientHold(db, 'a1', 'c1', true, 'travel')).resolves.toMatchObject({success: true});
  expect(userPatch().holdStatusHistory.map((e: any) => e.action)).toEqual(['hold', 'activate', 'hold']);
  expect(userPatch().clientStatusHistory).toHaveLength(2);
  expect(userPatch().holdStatus.isOnHold).toBe(true);
 });
 it('keeps a single history entry saved as a plain object', async () => {
  clientDoc = {_id: 'c1', role: 'client', holdStatusHistory: {action: 'activate', reason: 'x'}, clientStatusHistory: 'active'};
  await changeNativeClientHold(db, 'a1', 'c1', true);
  expect(userPatch().holdStatusHistory[0]).toEqual({action: 'activate', reason: 'x'});
  expect(userPatch().clientStatusHistory[0]).toEqual({legacyValue: 'active'});
 });
 it('treats a non-object holdStatus as not on hold', async () => {
  clientDoc = {_id: 'c1', role: 'client', holdStatus: 'active'};
  await changeNativeClientHold(db, 'a1', 'c1', true);
  expect(userPatch().holdStatus).toMatchObject({isOnHold: true, holdCount: 1});
  expect(Object.keys(userPatch().holdStatus)).not.toContain('0');
 });
 it('leaves normal lists unchanged and reads old history on the GET', async () => {
  clientDoc = {_id: 'c1', role: 'client', holdStatusHistory: [{action: 'hold'}]};
  await changeNativeClientHold(db, 'a1', 'c1', true);
  expect(userPatch().holdStatusHistory).toHaveLength(2);
  clientDoc = {_id: 'c1', role: 'client', holdStatusHistory: {0: {action: 'hold', holdDurationMs: 60000}}};
  expect((await readNativeClientHold(db, 'a1', 'c1')).history).toEqual([{action: 'hold', holdDurationMs: 60000, holdDuration: '1 minute'}]);
  expect(nativeHistoryList(undefined)).toEqual([]);
 });
});
