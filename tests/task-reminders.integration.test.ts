import {runNativeTaskReminders} from '@/lib/notifications/taskReminders';
import type {MongoDatabase} from '@/lib/db/mongo-types';

jest.mock('@/lib/db/database', () => ({getNativeDatabase: jest.fn()}));
jest.mock('@/lib/firebase/firebaseNotification', () => ({sendNotificationToUser: jest.fn()}));
jest.mock('@/lib/storage/native-document', () => ({hydrateNativeDocument: async (value: unknown) => value}));
jest.mock('@/lib/db/repository/native-plan-editor', () => ({nativeDates: (value: unknown) => value}));

const CLIENT = 'a'.repeat(24), DT = 'b'.repeat(24);
type Row = Record<string, any>;

/** Small in-memory stand-in for the Mongo facade: only what the reminder job uses. */
function fakeDb(tasks: Record<string, Row>) {
  const store: Record<string, Record<string, Row>> = {tasks, users: {[CLIENT]: {firstName: 'Neha', lastName: 'Patel'}}, taskreminderdispatches: {}};
  const snap = (col: string, id: string) => ({id, exists: !!store[col]?.[id], data: () => store[col]?.[id], ref: {col, id}});
  const query = (col: string, filters: [string, string, any][] = []): any => ({
    where: (field: string, op: string, value: any) => query(col, [...filters, [field, op, value]]),
    get: async () => ({docs: Object.keys(store[col] || {}).filter(id => filters.every(([f, op, v]) => {
      const x = store[col][id][f]; return op === '>=' ? x >= v : op === '<=' ? x <= v : x === v;
    })).map(id => snap(col, id))}),
  });
  let lock = Promise.resolve();
  const db = {
    collection: (col: string) => ({...query(col), doc: (id: string) => ({col, id, get: async () => snap(col, id)})}),
    runTransaction: async (fn: (tx: any) => Promise<any>) => {
      const run = lock.then(async () => {
        const writes: [any, Row][] = [];
        const result = await fn({get: async (ref: any) => snap(ref.col, ref.id), create: (ref: any, data: Row) => writes.push([ref, data])});
        for (const [ref, data] of writes) { if (store[ref.col][ref.id]) throw new Error('exists'); store[ref.col][ref.id] = data; }
        return result;
      });
      lock = run.then(() => undefined, () => undefined);
      return run;
    },
  };
  return {db: db as unknown as MongoDatabase, store};
}

// 19 Dec 2026, task stored as IST midnight with time 11:00 AM -> reminder at 10:45 AM IST = 05:15 UTC.
const task = (extra: Row = {}) => ({client: CLIENT, dietitian: DT, title: 'Upload BCA report', taskType: 'BCA Update', status: 'pending',
  startDate: new Date('2026-12-18T18:30:00Z'), endDate: new Date('2026-12-18T18:30:00Z'), allottedTime: '11:00 AM', ...extra});
const ok = () => jest.fn(async () => ({successCount: 1, failureCount: 0, invalidTokens: [], responses: []}));

it('reminds the client and the creator 15 minutes before, exactly once across overlapping runs', async () => {
  const {db, store} = fakeDb({t1: task()});
  const deliver = ok();
  expect(await runNativeTaskReminders(db, new Date('2026-12-19T05:14:00Z'), deliver)).toMatchObject({due: 0});
  const now = new Date('2026-12-19T05:15:30Z');
  const [a, b] = await Promise.all([runNativeTaskReminders(db, now, deliver), runNativeTaskReminders(db, now, deliver)]);
  expect(a.sent + b.sent).toBe(2);
  expect(a.duplicates + b.duplicates).toBe(1);
  expect(await runNativeTaskReminders(db, new Date('2026-12-19T05:17:00Z'), deliver)).toMatchObject({duplicates: 1, sent: 0});
  expect(deliver).toHaveBeenCalledTimes(2);
  expect(deliver).toHaveBeenNthCalledWith(1, CLIENT, expect.objectContaining({title: 'Task reminder', body: 'Upload BCA report is due today at 11:00 AM.', clickAction: '/user/tasks'}));
  expect(deliver).toHaveBeenNthCalledWith(2, DT, expect.objectContaining({title: 'Task follow-up', body: 'Neha Patel: Upload BCA report at 11:00 AM today.', data: expect.objectContaining({type: 'task_reminder', clientId: CLIENT})}));
  expect(Object.keys(store.taskreminderdispatches)).toHaveLength(1);
});

it('skips completed and cancelled tasks, other days, and runs too late', async () => {
  const {db} = fakeDb({done: task({status: 'completed'}), off: task({status: 'cancelled'}), tomorrow: task({startDate: new Date('2026-12-19T18:30:00Z')})});
  const deliver = ok();
  expect(await runNativeTaskReminders(db, new Date('2026-12-19T05:16:00Z'), deliver)).toMatchObject({due: 0, sent: 0});
  const late = fakeDb({t: task()});
  expect(await runNativeTaskReminders(late.db, new Date('2026-12-19T05:40:00Z'), deliver)).toMatchObject({due: 0});
  expect(deliver).not.toHaveBeenCalled();
});

it('uses 10:00 AM when a task has no time, and never chases the DT for a client on hold', async () => {
  const {db} = fakeDb({t: task({allottedTime: undefined})});
  const deliver = jest.fn(async () => ({successCount: 0, failureCount: 0, invalidTokens: [], responses: [], errorCode: 'CLIENT_ON_HOLD' as const}));
  expect(await runNativeTaskReminders(db, new Date('2026-12-19T04:15:00Z'), deliver)).toMatchObject({due: 1, sent: 0});
  expect(deliver).toHaveBeenCalledTimes(1);
  expect(deliver).toHaveBeenCalledWith(CLIENT, expect.anything());
});

it('a send failure is counted, never thrown, and other tasks still go out', async () => {
  const {db} = fakeDb({bad: task({client: 'c'.repeat(24)}), good: task()});
  const deliver = jest.fn(async (id: string) => { if (id === 'c'.repeat(24)) throw new Error('provider down'); return {successCount: 1, failureCount: 0, invalidTokens: [], responses: []}; });
  jest.spyOn(console, 'error').mockImplementation(() => {});
  const result = await runNativeTaskReminders(db, new Date('2026-12-19T05:15:00Z'), deliver as any);
  expect(result).toMatchObject({failed: 1, sent: 2});
});
