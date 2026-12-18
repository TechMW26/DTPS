import {bookNativeClientAppointment} from '@/lib/db/repository/native-appointments';

const DT = 'a'.repeat(24), CL = 'b'.repeat(24);
let users: Record<string, any> = {};
let created: any[] = [];
const snap = (id: string, data: any) => ({id, exists: !!data, get: (k: string) => data?.[k], data: () => data});
const query: any = {where: () => query, orderBy: () => query, limit: () => query};
const fakeDb: any = {
  collection: (name: string) => ({doc: (id: string) => ({name, id}), where: () => query}),
  runTransaction: async (fn: any) => fn({
    getAll: async (...refs: any[]) => refs.map(r => snap(r.id, r.name === 'users' ? users[r.id] : undefined)),
    get: async () => ({docs: []}),
    create: (_ref: any, record: any) => created.push(record),
  }),
};
const tomorrow = () => new Date(Date.now() + 86400000).toISOString();

beforeEach(() => {
  created = [];
  users = {[CL]: {role: 'client', assignedDietitian: DT, firstName: 'Test'}, [DT]: {role: 'dietitian', status: 'active', firstName: 'Dt'}};
});

describe('client Book Appointment', () => {
  it('books a video call', async () => {
    const r = await bookNativeClientAppointment(fakeDb, CL, {dietitianId: DT, scheduledAt: tomorrow(), type: 'video_consultation'});
    expect(created[0].type).toBe('video_consultation');
    expect(r.appointment.type).toBe('video');
  });

  it('books an audio call (used to fail with "Invalid appointment details")', async () => {
    const r = await bookNativeClientAppointment(fakeDb, CL, {dietitianId: DT, scheduledAt: tomorrow(), type: 'audio'});
    expect(created[0].type).toBe('consultation');
    expect(r.appointment.type).toBe('audio');
  });

  it('books an in-person visit and shows it as in-person', async () => {
    const r = await bookNativeClientAppointment(fakeDb, CL, {dietitianId: DT, scheduledAt: tomorrow(), type: 'in-person'});
    expect(created[0]).toMatchObject({type: 'consultation', modeName: 'In-person'});
    expect(r.appointment.type).toBe('in-person');
  });

  it('still rejects unknown types and other dietitians', async () => {
    await expect(bookNativeClientAppointment(fakeDb, CL, {dietitianId: DT, scheduledAt: tomorrow(), type: 'hack'})).rejects.toMatchObject({status: 400});
    await expect(bookNativeClientAppointment(fakeDb, CL, {dietitianId: 'c'.repeat(24), scheduledAt: tomorrow()})).rejects.toMatchObject({status: 403});
    expect(created).toHaveLength(0);
  });
});
