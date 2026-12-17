import {NativeDirectoryError} from '@/lib/db/repository/native-client-directory';
import {nativeClientReport, nativeDietitianClientReport, durationLabelOf, istRange, NO_PLAN, NO_DURATION} from '@/lib/db/repository/native-client-report';
import {buildPivot, pivotToMatrix, matrixToCsv, durationDays} from '@/lib/reports/client-status-pivot';
import {presetRange} from '@/lib/reports/report-dates';

const ADMIN = '0'.repeat(24), DT1 = 'a'.repeat(24), DT2 = 'b'.repeat(24);
const c = (n: number) => n.toString(16).padStart(24, '9');
let data: Record<string, Record<string, any>> = {};
const snap = (id: string, row: any) => ({id, exists: Boolean(row), data: () => row, get: (k: string) => row?.[k]});
const writes: string[] = [];
// Evaluates plain where() calls and Filter.or / Filter.and objects the way the database does.
const test = (r: any, f: any): boolean => {
  if (f.operator === 'OR') return f.filters.some((x: any) => test(r, x));
  if (f.operator === 'AND') return f.filters.every((x: any) => test(r, x));
  if (f.operator === 'in') return f.value.includes(r[f.field]);
  if (f.operator === 'array-contains') return Array.isArray(r[f.field]) && r[f.field].includes(f.value);
  return r[f.field] === f.value;
};
const db: any = {
  collection: (name: string) => {
    const query = (filters: any[]): any => ({
      where: (f: any, op?: string, v?: unknown) => query([...filters, typeof f === 'object' ? f : {field: f, operator: op, value: v}]),
      select: () => query(filters),
      get: async () => ({docs: Object.entries(data[name] || {}).filter(([, r]) => filters.every(f => test(r, f))).map(([id, r]) => snap(id, r))}),
    });
    return {...query([]), doc: (id: string) => ({get: async () => snap(id, data[name]?.[id]), set: async () => writes.push(id), update: async () => writes.push(id)})};
  },
};

beforeEach(() => {
  writes.length = 0;
  data = {
    users: {
      [ADMIN]: {role: 'admin', status: 'active'},
      [DT1]: {role: 'dietitian', status: 'active', firstName: 'Asha', lastName: 'Rao'},
      [DT2]: {role: 'dietitian', status: 'inactive', firstName: 'Bina'},
      [c(1)]: {role: 'client', assignedDietitian: DT1, clientStatus: 'active', createdAt: new Date('2026-09-10T10:00:00Z')},
      [c(2)]: {role: 'client', assignedDietitian: DT1, clientStatus: 'lead', createdAt: new Date('2026-10-05T10:00:00Z')},
      [c(3)]: {role: 'client', assignedDietitian: DT2, clientStatus: 'inactive', createdAt: new Date('2026-06-01T10:00:00Z')},
      [c(4)]: {role: 'client', clientStatus: 'on_hold', holdStatus: {isOnHold: true}, createdAt: new Date('2026-11-30T20:00:00Z')}, // 1 Dec in India
      [c(5)]: {role: 'client', assignedDietitian: DT2, assignedDietitians: [DT1, DT2], clientStatus: 'active', createdAt: new Date('2026-05-01T10:00:00Z')}, // DT1 is secondary
    },
    unifiedpayments: {
      p1: {client: c(1), planName: 'Weight Loss', durationLabel: '1 month', status: 'paid', paidAt: new Date('2026-09-11T00:00:00Z')},
      p2: {client: c(1), planName: 'Weight Loss (Extension)', durationDays: 90, status: 'paid', paidAt: new Date('2026-11-01T00:00:00Z'), expectedEndDate: new Date('2099-01-31T00:00:00Z')},
      p3: {client: c(1), planName: 'Thyroid', durationLabel: '6 Months', status: 'pending', createdAt: new Date('2026-12-01T00:00:00Z')},
      p4: {client: c(2), planName: 'Thyroid', durationLabel: '10 Days', status: 'pending', createdAt: new Date('2026-10-06T00:00:00Z')},
      p5: {client: c(3), planName: 'Weight Loss', durationLabel: '2 Months', status: 'cancelled', createdAt: new Date('2026-06-02T00:00:00Z')},
      // Payments with no plan name only decide the live status (same as the All Clients page).
      p6: {client: c(3), status: 'paid', expectedEndDate: new Date('2026-07-01T00:00:00Z')},
      p7: {client: c(4), status: 'paid', expectedEndDate: new Date('2099-01-31T00:00:00Z')},
      p8: {client: c(5), paymentStatus: 'paid', endDate: new Date('2099-01-31T00:00:00Z')},
    },
  };
});

const q = (o: Record<string, string> = {}) => new URLSearchParams(o);
const find = (rows: any[], dt: string, status: string) => rows.filter(r => r.dt === dt && r.status === status);

describe('client status report', () => {
  it('is admin only', async () => {
    await expect(nativeClientReport(db, DT1, q())).rejects.toMatchObject({status: 403});
  });

  it('counts each client once, under the latest purchased plan, a pending link, or no plan', async () => {
    const out = await nativeClientReport(db, ADMIN, q());
    expect(out.totalClients).toBe(5);
    expect(find(out.rows, DT1, 'active')).toEqual([
      {dt: DT1, role: 'primary', plan: 'Weight Loss (Extension)', status: 'active', duration: '3 Months', count: 1},
      {dt: DT1, role: 'secondary', plan: NO_PLAN, status: 'active', duration: NO_DURATION, count: 1},
    ]);
    // A secondary list that repeats the primary dietitian does not count them twice.
    expect(find(out.rows, DT2, 'active')).toEqual([{dt: DT2, role: 'primary', plan: NO_PLAN, status: 'active', duration: NO_DURATION, count: 1}]);
    expect(find(out.rows, DT1, 'lead')).toEqual([{dt: DT1, role: 'primary', plan: 'Thyroid', status: 'lead', duration: '10 Days', count: 1}]);
    expect(find(out.rows, DT2, 'inactive')).toEqual([{dt: DT2, role: 'primary', plan: NO_PLAN, status: 'inactive', duration: NO_DURATION, count: 1}]);
    expect(find(out.rows, '', 'hold')).toHaveLength(1);
    expect(out.dietitians).toEqual([{id: DT1, name: 'Asha Rao', status: 'active'}, {id: DT2, name: 'Bina', status: 'inactive'}]);
    expect(writes).toEqual([]);
  });

  it('uses the same live status as the All Clients page, not the saved clientStatus field', async () => {
    // Saved as active, but the plan ended: All Clients shows inactive, so the report must too.
    data.unifiedpayments.p2.expectedEndDate = new Date('2026-11-15T00:00:00Z');
    // Saved as active, but never paid: All Clients shows lead.
    data.unifiedpayments.p8.paymentStatus = 'failed';
    const out = await nativeClientReport(db, ADMIN, q());
    expect(find(out.rows, DT1, 'active')).toEqual([]);
    expect(find(out.rows, DT1, 'inactive')).toEqual([{dt: DT1, role: 'primary', plan: 'Weight Loss (Extension)', status: 'inactive', duration: '3 Months', count: 1}]);
    expect(find(out.rows, DT2, 'lead')).toEqual([{dt: DT2, role: 'primary', plan: NO_PLAN, status: 'lead', duration: NO_DURATION, count: 1}]);
    // Hold only applies to a paying client; without payment they are a lead.
    delete data.unifiedpayments.p7;
    expect(find((await nativeClientReport(db, ADMIN, q())).rows, '', 'lead')).toHaveLength(1);
  });

  it('filters by joined date or plan date in India time', async () => {
    expect((await nativeClientReport(db, ADMIN, q({from: '2026-09-01', to: '2026-11-30'}))).totalClients).toBe(2);
    expect((await nativeClientReport(db, ADMIN, q({from: '2026-05-01', to: '2026-05-01'}))).totalClients).toBe(1);
    expect((await nativeClientReport(db, ADMIN, q({from: '2026-12-01', to: '2026-12-01'}))).totalClients).toBe(1);
    const byPlan = await nativeClientReport(db, ADMIN, q({from: '2026-11-01', to: '2026-11-30', basis: 'plan'}));
    expect(byPlan.totalClients).toBe(1);
    expect(byPlan.rows[0]).toMatchObject({dt: DT1, plan: 'Weight Loss (Extension)'});
  });

  it('gives a dietitian their own primary and secondary clients, and nobody else the dietitian report', async () => {
    const mine = await nativeDietitianClientReport(db, DT1, q());
    expect(mine.totalClients).toBe(3);
    expect(mine.rows.every((r: any) => r.dt === DT1)).toBe(true);
    expect(find(mine.rows, DT1, 'active')).toEqual([
      {dt: DT1, role: 'primary', plan: 'Weight Loss (Extension)', status: 'active', duration: '3 Months', count: 1},
      {dt: DT1, role: 'secondary', plan: NO_PLAN, status: 'active', duration: NO_DURATION, count: 1},
    ]);
    expect(mine.dietitians).toEqual([{id: DT1, name: 'Asha Rao', status: 'active'}]);
    expect((await nativeDietitianClientReport(db, DT1, q({from: '2026-10-01', to: '2026-10-31'}))).totalClients).toBe(1);
    await expect(nativeDietitianClientReport(db, DT2, q())).rejects.toMatchObject({status: 403});
    await expect(nativeDietitianClientReport(db, ADMIN, q())).rejects.toMatchObject({status: 403});
    expect(writes).toEqual([]);
  });

  it('rejects bad dates', async () => {
    await expect(nativeClientReport(db, ADMIN, q({from: 'yesterday'}))).rejects.toBeInstanceOf(NativeDirectoryError);
    expect(() => istRange('2026-12-02', '2026-12-01')).toThrow('From date must be before To date');
  });

  it('labels durations consistently', () => {
    expect(durationLabelOf('1 month', null)).toBe('1 Month');
    expect(durationLabelOf('1 Months', null)).toBe('1 Month');
    expect(durationLabelOf('9 Month', null)).toBe('9 Months');
    expect(durationLabelOf('1 year', null)).toBe('1 Year');
    expect(durationLabelOf('Custom plan', null)).toBe('Custom Plan');
    expect(durationLabelOf('', 60)).toBe('2 Months');
    expect(durationLabelOf(undefined, 10)).toBe('10 Days');
    expect(['1 Month', '10 Days', 'No plan', '6 Months'].sort((a, b) => durationDays(a) - durationDays(b))).toEqual(['10 Days', '1 Month', '6 Months', 'No plan']);
  });
});

describe('report pivot', () => {
  const dts = [{id: DT1, name: 'Asha', status: 'active' as const}, {id: DT2, name: 'Bina', status: 'inactive' as const}];
  const rows = [
    {dt: DT1, plan: 'Weight Loss', status: 'active', duration: '1 Month', count: 3},
    {dt: DT1, plan: 'Thyroid', status: 'active', duration: '10 Days', count: 2},
    {dt: DT1, plan: NO_PLAN, status: 'lead', duration: NO_DURATION, count: 1},
    {dt: DT2, plan: 'Weight Loss', status: 'inactive', duration: '1 Month', count: 4},
    {dt: '', plan: 'Thyroid', status: 'hold', duration: '1 Month', count: 1},
  ];
  const base = {dtStatus: 'all' as const, dietitianId: '', plan: '', statuses: [] as string[], view: 'dt' as const};

  it('groups active and inactive DT with totals that add up', () => {
    const p = buildPivot(rows, dts, base);
    expect(p.columns.map(c => c.status)).toEqual(['active', 'hold', 'inactive', 'lead']);
    expect(p.columns[0].durations).toEqual(['10 Days', '1 Month']);
    expect(p.sections.map(s => s.title)).toEqual(['Active DT', 'Inactive DT', 'No DT assigned']);
    const asha = p.sections[0].lines[0];
    expect(asha).toMatchObject({label: 'Asha', total: 6, statusTotals: {active: 5, lead: 1}});
    expect(p.sections[0].lines[1]).toMatchObject({kind: 'total', label: 'Active DT Total', total: 6});
    expect(p.grand.total).toBe(11);
  });

  it('applies DT status, plan and status filters, and the plan views', () => {
    expect(buildPivot(rows, dts, {...base, dtStatus: 'inactive'}).grand.total).toBe(4);
    expect(buildPivot(rows, dts, {...base, plan: 'Thyroid'}).grand.total).toBe(3);
    expect(buildPivot(rows, dts, {...base, statuses: ['active']}).columns.map(c => c.status)).toEqual(['active']);
    const two = buildPivot(rows, dts, {...base, statuses: ['active', 'lead']});
    expect(two.columns.map(c => c.status)).toEqual(['active', 'lead']);
    expect(two.grand.total).toBe(6);
    expect(two.sections.map(s => s.title)).toEqual(['Active DT']);
    const dtPlan = buildPivot(rows, dts, {...base, dietitianId: DT1, view: 'dt-plan'});
    expect(dtPlan.sections[0].lines.map(l => `${l.kind}:${l.label}`)).toEqual(['row:Asha', 'sub:Thyroid', 'sub:Weight Loss', `sub:${NO_PLAN}`, 'total:Active DT Total']);
    const byPlan = buildPivot(rows, dts, {...base, view: 'plan'});
    expect(byPlan.sections[0].lines.map(l => [l.label, l.total])).toEqual([['Thyroid', 3], ['Weight Loss', 7], [NO_PLAN, 1]]);
  });

  it('shows primary, secondary or both kinds of dietitian assignment', () => {
    const withSecondary = [...rows, {dt: DT2, role: 'secondary' as const, plan: 'Thyroid', status: 'active', duration: '10 Days', count: 2}];
    expect(buildPivot(withSecondary, dts, base).grand.total).toBe(11); // primary is the default
    expect(buildPivot(withSecondary, dts, {...base, assignment: 'primary'}).grand.total).toBe(11);
    expect(buildPivot(withSecondary, dts, {...base, assignment: 'secondary'}).grand.total).toBe(2);
    const both = buildPivot(withSecondary, dts, {...base, assignment: 'both'});
    expect(both.grand.total).toBe(13);
    expect(both.sections[1].lines[0]).toMatchObject({label: 'Bina', total: 6});
  });

  it('exports the same numbers as a matrix and safe CSV', () => {
    const m = pivotToMatrix(buildPivot(rows, dts, base), 'Dietitian');
    expect(m.head1).toEqual(['Dietitian', 'Active', '', 'Hold', 'Inactive', 'Lead', 'Active Total', 'Hold Total', 'Inactive Total', 'Lead Total', 'Grand Total']);
    expect(m.body.at(-1)!.values).toEqual(['Grand Total', 2, 3, 1, 4, 1, 5, 1, 4, 1, 11]);
    expect(matrixToCsv([['=cmd()', 'a,b', null, 5]])).toBe("'=cmd(),\"a,b\",,5");
  });

  it('works out quick periods in India time', () => {
    const now = new Date('2026-12-12T05:00:00Z');
    expect(presetRange('last-3-months', now)).toEqual({from: '2026-10-01', to: '2026-12-12'});
    expect(presetRange('last-month', now)).toEqual({from: '2026-11-01', to: '2026-11-30'});
    expect(presetRange('this-year', new Date('2026-12-31T20:00:00Z'))).toEqual({from: '2027-01-01', to: '2027-01-01'});
  });
});
