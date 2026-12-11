const assignNativeClient = jest.fn();
jest.mock('@/lib/db/repository/native-client-assignment', () => ({assignNativeClient: (...a: unknown[]) => assignNativeClient(...a)}));
const notifyBulkAssignment = jest.fn(async () => undefined);
jest.mock('@/lib/notifications/staffPushService', () => ({notifyBulkAssignment: (...a: unknown[]) => notifyBulkAssignment(...(a as []))}));
import {NativeDirectoryError} from '@/lib/db/repository/native-client-directory';
import {nativeStaffTransferOptions, transferNativeStaffClients} from '@/lib/db/repository/native-bulk-transfer';

const ADMIN = '0'.repeat(24), OLD = 'a'.repeat(24), NEW = 'b'.repeat(24), OFF = 'c'.repeat(24), HC = 'd'.repeat(24);
const c = (n: number) => n.toString(16).padStart(24, '9');
let users: Record<string, any> = {};
const snap = (id: string, data: any) => ({id, exists: Boolean(data), data: () => data, get: (k: string) => data?.[k]});
const db: any = {
  collection: () => {
    const query = (filters: Array<[string, string, unknown]>): any => ({
      where: (f: string, op: string, v: unknown) => query([...filters, [f, op, v]]),
      select: () => query(filters),
      get: async () => ({docs: Object.entries(users).filter(([, u]) => filters.every(([f, op, v]) => op === 'array-contains' ? (u[f] || []).includes(v) : u[f] === v)).map(([id, u]) => snap(id, u))}),
    });
    return {...query([]), doc: (id: string) => ({get: async () => snap(id, users[id])})};
  },
};

beforeEach(() => {
  assignNativeClient.mockReset(); notifyBulkAssignment.mockClear();
  users = {
    [ADMIN]: {role: 'admin', status: 'active'},
    [OLD]: {role: 'dietitian', status: 'inactive', firstName: 'Old', lastName: 'Dt'},
    [NEW]: {role: 'dietitian', status: 'active', firstName: 'New', lastName: 'Dt'},
    [OFF]: {role: 'dietitian', status: 'inactive', firstName: 'Off'},
    [HC]: {role: 'health_counselor', status: 'active', firstName: 'Hc'},
    [c(1)]: {role: 'client', firstName: 'Zara', clientId: 'C-1', assignedDietitian: OLD, assignedDietitians: [OLD]},
    [c(2)]: {role: 'client', firstName: 'Asha', clientId: 'C-2', assignedDietitian: NEW, assignedDietitians: [OLD]},
    [c(3)]: {role: 'client', firstName: 'Other', clientId: 'C-3', assignedDietitian: NEW, assignedDietitians: []},
  };
});

describe('bulk client transfer', () => {
  it('lists each of the person\'s clients once, and only active people of the same role as targets', async () => {
    const out = await nativeStaffTransferOptions(db, ADMIN, OLD);
    expect(out.staff).toMatchObject({name: 'Old Dt', role: 'dietitian', status: 'inactive'});
    expect(out.clients.map((x: any) => [x.name, x.isPrimary])).toEqual([['Asha', false], ['Zara', true]]);
    expect(out.targets.map((t: any) => t._id)).toEqual([NEW]);
  });
  it('moves each client through the normal assignment save and sends one summary push', async () => {
    assignNativeClient.mockResolvedValue({success: true});
    const out = await transferNativeStaffClients(db, ADMIN, OLD, {toId: NEW, clientIds: [c(1), c(2), c(2)]});
    expect(out.transferred).toEqual([c(1), c(2)]);
    expect(assignNativeClient).toHaveBeenCalledWith(db, ADMIN, c(1), {action: 'swap', swap: {from: OLD, to: NEW, role: 'dietitian'}}, false, {notify: false});
    expect(notifyBulkAssignment).toHaveBeenCalledTimes(1);
    expect(notifyBulkAssignment).toHaveBeenCalledWith({recipientUserId: NEW, role: 'dietitian', count: 2, firstClientId: c(1)});
  });
  it('keeps going when one client fails and reports it', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    assignNativeClient.mockResolvedValueOnce({success: true}).mockRejectedValueOnce(new NativeDirectoryError('Client is no longer assigned to this professional', 409)).mockRejectedValueOnce(new Error('db down'));
    const out = await transferNativeStaffClients(db, ADMIN, OLD, {toId: NEW, clientIds: [c(1), c(2), c(3)]});
    expect(out.transferred).toEqual([c(1)]);
    expect(out.failed).toEqual([{clientId: c(2), error: 'Client is no longer assigned to this professional'}, {clientId: c(3), error: 'Could not transfer this client'}]);
  });
  it('refuses non-admins, the same person, inactive or wrong-role targets, and big batches', async () => {
    await expect(transferNativeStaffClients(db, NEW, OLD, {toId: NEW, clientIds: [c(1)]})).rejects.toThrow('Admin access required');
    await expect(transferNativeStaffClients(db, ADMIN, OLD, {toId: OLD, clientIds: [c(1)]})).rejects.toThrow('different professional');
    await expect(transferNativeStaffClients(db, ADMIN, OLD, {toId: OFF, clientIds: [c(1)]})).rejects.toThrow('not an active dietitian');
    await expect(transferNativeStaffClients(db, ADMIN, OLD, {toId: HC, clientIds: [c(1)]})).rejects.toThrow('not an active dietitian');
    await expect(transferNativeStaffClients(db, ADMIN, OLD, {toId: NEW, clientIds: Array.from({length: 26}, (_, i) => c(i + 10))})).rejects.toThrow('up to 25');
    await expect(nativeStaffTransferOptions(db, ADMIN, c(1))).rejects.toThrow('not found');
    expect(assignNativeClient).not.toHaveBeenCalled();
  });
});
