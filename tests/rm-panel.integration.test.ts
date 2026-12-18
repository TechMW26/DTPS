import {nativeAssignRm, nativeRmOptions, nativeRmClients, nativeRmJourney} from '@/lib/db/repository/native-rm';

// In-memory database good enough for the RM repository: where/select/get, doc get, getAll, transactions.
const HC = '1'.repeat(24), HC2 = '2'.repeat(24), RM = '3'.repeat(24), RM2 = '4'.repeat(24), ADMIN = '5'.repeat(24), DT = '6'.repeat(24), CL = '7'.repeat(24), CL2 = '8'.repeat(24), DT2 = '9'.repeat(24);
let data: Record<string, Record<string, any>> = {};
const snap = (name: string, id: string) => {
  const row = data[name]?.[id];
  return {id, exists: Boolean(row), ref: {name, id}, data: () => row && structuredClone(row), get: (k: string) => row?.[k]};
};
const match = (row: any, f: any) => f.op === 'in' ? f.value.includes(row[f.field]) : row[f.field] === f.value;
const db: any = {
  collection: (name: string) => {
    const query = (filters: any[]): any => ({
      where: (field: string, op: string, value: unknown) => query([...filters, {field, op, value}]),
      select: () => query(filters),
      get: async () => ({docs: Object.keys(data[name] || {}).filter(id => filters.every(f => match(data[name][id], f))).map(id => snap(name, id))}),
    });
    return {...query([]), doc: (id: string) => ({id, _c: name, get: async () => snap(name, id)})};
  },
  getAll: async (...refs: any[]) => refs.filter(r => r && r._c).map(r => snap(r._c, r.id)),
  runTransaction: async (fn: any) => fn({
    get: async (ref: any) => snap(ref._c, ref.id),
    update: (ref: any, patch: any) => { data[ref._c][ref.id] = {...data[ref._c][ref.id], ...patch}; },
    create: (ref: any, value: any) => { data[ref._c] = data[ref._c] || {}; if (data[ref._c][ref.id]) throw new Error('exists'); data[ref._c][ref.id] = value; },
  }),
};
const t = (day: string) => new Date(`${day}T06:00:00Z`);

beforeEach(() => {
  data = {
    users: {
      [HC]: {role: 'health_counselor', status: 'active', firstName: 'Hema'},
      [HC2]: {role: 'health_counselor', status: 'active', firstName: 'Other'},
      [RM]: {role: 'rm', status: 'active', firstName: 'Riya', email: 'riya@x.com'},
      [RM2]: {role: 'rm', status: 'active', firstName: 'Ravi', email: 'ravi@x.com'},
      [ADMIN]: {role: 'admin', status: 'active', firstName: 'Admin'},
      [DT]: {role: 'dietitian', status: 'active', firstName: 'Jyoti'},
      [DT2]: {role: 'dietitian', status: 'active', firstName: 'Neha'},
      [CL]: {role: 'client', status: 'active', firstName: 'Asha', clientId: 'C001', createdAt: t('2026-09-01'), source: 'Instagram', assignedHealthCounselor: HC, assignedDietitian: DT2, assignedDietitians: [],
        holdStatusHistory: [{action: 'hold', performedBy: HC, timestamp: t('2026-10-10'), reason: 'Travel'}, {action: 'activate', performedBy: HC, timestamp: t('2026-10-20'), holdDurationMs: 864000000}]},
      [CL2]: {role: 'client', status: 'active', firstName: 'Bina', assignedHealthCounselor: HC2, assignedRm: RM2},
    },
    activitylogs: {},
    _nativeOutbox: {
      a1: {type: 'assignment-changed', clientId: CL, actorId: HC, before: {assignedDietitian: null, assignedHealthCounselor: HC}, after: {assignedDietitian: DT, assignedDietitians: []}, createdAt: t('2026-09-02')},
      a2: {type: 'assignment-changed', clientId: CL, actorId: ADMIN, before: {assignedDietitian: DT, assignedHealthCounselor: HC}, after: {assignedDietitian: DT2, assignedDietitians: []}, createdAt: t('2026-11-01')},
    },
    clientmealplans: {
      p1: {clientId: CL, name: 'Phase 1', status: 'active', dietitianId: DT, createdAt: t('2026-09-03'), startDate: t('2026-09-05'), endDate: t('2026-10-05'), firstPublishedAt: t('2026-09-04'), lifecycleAudit: [{action: 'publish', at: t('2026-09-04'), by: DT}]},
      p2: {clientId: CL, name: 'Old draft', status: 'draft', dietitianId: DT, createdAt: t('2026-09-03'), isDeleted: true, deletedAt: t('2026-09-06'), deletedBy: DT, deletionReason: 'Duplicate'},
    },
    histories: {h1: {userId: CL, category: 'plan', action: 'update', description: 'Updated meal plan', performedBy: {userId: DT, name: 'Jyoti', role: 'dietitian'}, createdAt: t('2026-09-08')}},
    clientnotes: {n1: {client: CL, content: 'Prefers evening calls', topicType: 'General', createdBy: HC, createdAt: t('2026-09-02')}},
    tasks: {k1: {client: CL, title: 'Weight check', taskType: 'General Followup', status: 'pending', createdBy: DT, startDate: t('2026-09-15'), createdAt: t('2026-09-10')}},
    unifiedpayments: {u1: {client: CL, planName: 'Weight Loss', status: 'paid', paidAt: t('2026-09-01'), expectedStartDate: t('2026-09-01'), expectedEndDate: t('2099-01-01'), finalAmount: 9000}},
  };
});

describe('RM assignment by the health counselor', () => {
  it('lists active RMs and lets the client\'s HC assign and remove the RM, with an audit log', async () => {
    const options = await nativeRmOptions(db, HC, CL);
    expect(options.rms.map((r: any) => r.name)).toEqual(['Ravi', 'Riya']);
    expect(options.current).toBeNull();
    await nativeAssignRm(db, HC, CL, {rmId: RM});
    expect(data.users[CL]).toMatchObject({assignedRm: RM, rmAssignedBy: HC});
    expect((await nativeRmOptions(db, HC, CL)).current).toMatchObject({_id: RM, name: 'Riya'});
    const logs = Object.values(data.activitylogs);
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({category: 'rm_assignment', targetUserId: CL, userId: HC, before: {assignedRm: null}, after: {assignedRm: RM}});
    await nativeAssignRm(db, HC, CL, {rmId: null});
    expect(data.users[CL].assignedRm).toBeNull();
    // Nothing else on the client changed.
    expect(data.users[CL]).toMatchObject({assignedHealthCounselor: HC, assignedDietitian: DT2});
  });

  it('blocks other health counselors, dietitians, RMs themselves and wrong people', async () => {
    await expect(nativeAssignRm(db, HC2, CL, {rmId: RM})).rejects.toMatchObject({status: 403});
    await expect(nativeAssignRm(db, DT, CL, {rmId: RM})).rejects.toMatchObject({status: 403});
    await expect(nativeAssignRm(db, RM, CL, {rmId: RM})).rejects.toMatchObject({status: 403});
    await expect(nativeAssignRm(db, HC, CL, {rmId: DT})).rejects.toThrow('not an active RM');
    await expect(nativeAssignRm(db, HC, CL, {rmId: 'bad'})).rejects.toThrow('Invalid RM');
    await nativeAssignRm(db, ADMIN, CL, {rmId: RM});
    expect(data.users[CL].assignedRm).toBe(RM);
  });
});

describe('RM panel', () => {
  it('shows an RM only their own clients; admin sees all clients with an RM', async () => {
    await nativeAssignRm(db, HC, CL, {rmId: RM});
    const mine = await nativeRmClients(db, RM, new URLSearchParams());
    expect(mine.clients.map((c: any) => c.name)).toEqual(['Asha']);
    expect(mine.clients[0]).toMatchObject({status: 'active', dietitian: 'Neha', healthCounselor: 'Hema', plan: {name: 'Weight Loss'}});
    expect((await nativeRmClients(db, ADMIN, new URLSearchParams())).clients.map((c: any) => c.name)).toEqual(['Asha', 'Bina']);
    expect((await nativeRmClients(db, ADMIN, new URLSearchParams({rmId: RM2}))).clients.map((c: any) => c.name)).toEqual(['Bina']);
    await expect(nativeRmClients(db, HC, new URLSearchParams())).rejects.toMatchObject({status: 403});
  });

  it('builds the full journey for the assigned RM only', async () => {
    await nativeAssignRm(db, HC, CL, {rmId: RM});
    await expect(nativeRmJourney(db, RM2, CL)).rejects.toMatchObject({status: 403});
    const j = await nativeRmJourney(db, RM, CL);
    expect(j.team).toMatchObject({originalHealthCounselor: 'Hema', healthCounselor: 'Hema', dietitian: 'Neha', rm: 'Riya'});
    expect(j.team.dietitianAssignedAt).toBe(t('2026-09-02').toISOString());
    const titles = j.events.map((e: any) => e.title);
    expect(titles).toEqual(expect.arrayContaining([
      'Client enrolled', 'Team assigned', 'Client transferred / team changed', 'RM assigned', 'Diet plan created: Phase 1', 'Plan published: Phase 1',
      'Plan deleted: Old draft', 'Updated meal plan', 'Plan purchased: Weight Loss', 'Plan put on hold', 'Plan resumed', 'Note added (General)', 'Follow-up: Weight check',
    ]));
    const transfer = j.events.find((e: any) => e.title === 'Client transferred / team changed');
    expect(transfer).toMatchObject({detail: 'Primary dietitian: Jyoti -> Neha', by: {name: 'Admin', role: 'Admin'}});
    expect(j.events.find((e: any) => e.title === 'Client enrolled')?.detail).toBe('Source: Instagram');
    // Newest first.
    expect(j.events.map((e: any) => e.at)).toEqual([...j.events.map((e: any) => e.at)].sort().reverse());
    expect(j.transfers).toHaveLength(2);
    expect(j.plans.find((p: any) => p.name === 'Old draft')).toMatchObject({status: 'deleted', deletionReason: 'Duplicate'});
    expect(j.notes[0]).toMatchObject({content: 'Prefers evening calls', by: {name: 'Hema', role: 'Health Counselor'}});
    // Admin can open it too; a health counselor cannot use the RM view.
    await expect(nativeRmJourney(db, ADMIN, CL)).resolves.toMatchObject({success: true});
    await expect(nativeRmJourney(db, HC, CL)).rejects.toMatchObject({status: 403});
  });
});
