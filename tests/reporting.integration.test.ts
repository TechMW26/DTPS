import {reportClientOf, nativeReportingDataset} from '@/lib/db/repository/native-reporting';
import {
  dashboardNumbers, filterClients, planWiseReport, activeClientsReport, activeByPlan, planExpiryReport, remainingDaysReport,
  upcomingRenewalReport, monthlyComparisonReport, yearWiseReport, clientStatusReport, statusCounts, tableToCsv, remainingDays,
  type ReportDataset, type ReportFilters,
} from '@/lib/reports/reporting';
import {computeClientStatusFromDocs} from '@/lib/status/computeClientStatus';

// Fixed "today" for the pure reports; the client statuses come from the real status rule.
const TODAY = '2026-12-18';
const d = (day: string) => new Date(`${day}T06:00:00Z`);
const paid = (o: Record<string, unknown>) => ({status: 'paid', ...o});
const DT1 = 'a'.repeat(24), DT2 = 'b'.repeat(24);
const none: ReportFilters = {from: '', to: '', category: '', plan: '', dietitianId: ''};

jest.useFakeTimers({now: new Date('2026-12-18T06:00:00Z'), doNotFake: ['nextTick', 'setImmediate']});
afterAll(() => jest.useRealTimers());

function dataset(): ReportDataset {
  const raw: Array<[string, Record<string, unknown>, Array<Record<string, unknown>>]> = [
    // Active, ends in 5 days, a renewal of an older plan.
    ['c1', {firstName: 'Asha', lastName: 'K', clientId: 'DT001', createdAt: d('2026-01-10'), assignedDietitian: DT1},
      [paid({planName: 'Weight Loss', planCategory: 'Weight', durationLabel: '3 months', paidAt: d('2026-01-10'), expectedStartDate: d('2026-01-10'), expectedEndDate: d('2026-04-10'), finalAmount: 9000}),
       paid({planName: 'Weight Loss', planCategory: 'Weight', durationLabel: '9 months', paidAt: d('2026-04-05'), expectedStartDate: d('2026-04-11'), expectedEndDate: d('2026-12-23'), finalAmount: 20000})]],
    // Expired in November, never renewed.
    ['c2', {firstName: 'Bina', createdAt: d('2026-08-01'), assignedDietitian: DT1},
      [paid({planName: 'Thyroid', planCategory: 'Medical', durationDays: 90, paidAt: d('2026-08-02'), expectedStartDate: d('2026-08-02'), expectedEndDate: d('2026-11-01'), finalAmount: 6000})]],
    // On hold.
    ['c3', {firstName: 'Chetan', createdAt: d('2026-11-20'), assignedDietitian: DT2, holdStatus: {isOnHold: true}},
      [paid({planName: 'Thyroid', planCategory: 'Medical', paidAt: d('2026-11-20'), expectedStartDate: d('2026-11-20'), expectedEndDate: d('2027-02-20'), finalAmount: 6000})]],
    // Lead: only a failed payment.
    ['c4', {firstName: 'Diya', createdAt: d('2026-12-01'), assignedDietitian: DT2}, [{planName: 'Thyroid', status: 'failed', createdAt: d('2026-12-01')}]],
    // Active, long plan; plan ending 2027-03-01.
    ['c5', {firstName: 'Esha', createdAt: d('2025-06-01'), assignedDietitian: DT2},
      [paid({planName: 'PCOS', planCategory: 'Medical', paidAt: d('2025-06-01'), expectedStartDate: d('2025-06-01'), expectedEndDate: d('2027-03-01'), finalAmount: 30000})]],
  ];
  return {
    generatedAt: '', dietitians: [{id: DT1, name: 'Dt Asha'}, {id: DT2, name: 'Dt Bina'}], healthCounselors: [],
    clients: raw.map(([id, row, pays]) => reportClientOf(id, row, pays)),
  };
}

describe('reporting data', () => {
  it('uses the same status rule as All Clients and keeps only paid purchases', () => {
    const data = dataset();
    expect(data.clients.map(c => c.status)).toEqual(['active', 'inactive', 'hold', 'lead', 'active']);
    const c4 = data.clients[3];
    expect(c4.purchases).toEqual([]);
    expect(c4.status).toBe(computeClientStatusFromDocs([{status: 'failed'}]));
    expect(data.clients[0].purchases[1]).toMatchObject({plan: 'Weight Loss', category: 'Weight', duration: '9 Months', amount: 20000});
  });

  it('is admin only', async () => {
    const db: any = {collection: () => ({doc: () => ({get: async () => ({exists: true, get: (k: string) => ({role: 'dietitian', status: 'active'} as any)[k]})})})};
    await expect(nativeReportingDataset(db, DT1)).rejects.toMatchObject({status: 403});
  });
});

describe('dashboard numbers', () => {
  it('adds up right now and for the period', () => {
    const data = dataset();
    const all = dashboardNumbers(data.clients, none, TODAY);
    expect(all).toMatchObject({total: 5, active: 2, expired: 1, hold: 1, lead: 1, expiring7: 1, expiring30: 1, plansSold: 5, renewals: 1, revenue: 71000});
    // Ended and not renewed: c2's Thyroid (Nov). c1's first plan was renewed, so it does not count.
    expect(all.ended).toBe(1);
    expect(all.active + all.expired + all.hold + all.lead).toBe(all.total);
    const nov = dashboardNumbers(data.clients, {...none, from: '2026-11-01', to: '2026-11-30'}, TODAY);
    expect(nov).toMatchObject({enrolled: 1, plansSold: 1, revenue: 6000, ended: 1, renewals: 0});
  });

  it('filters by dietitian, category and plan', () => {
    const data = dataset();
    expect(filterClients(data, {...none, dietitianId: DT1}).map(c => c.id)).toEqual(['c1', 'c2']);
    expect(filterClients(data, {...none, category: 'Medical'}).map(c => c.id)).toEqual(['c2', 'c3', 'c5']);
    expect(filterClients(data, {...none, plan: 'No plan'}).map(c => c.id)).toEqual(['c4']);
  });
});

describe('detailed reports', () => {
  const data = dataset();
  const people = data.dietitians;

  it('plan-wise report sums to the client total', () => {
    const t = planWiseReport(data.clients, none);
    expect(t.rows).toContainEqual(['Medical', 'Thyroid', 2, 0, 1, 1, 2, 12000]);
    expect(t.totals?.[2]).toBe(4);
    expect(t.totals?.[7]).toBe(71000);
  });

  it('active clients with days left and plan breakup', () => {
    expect(activeClientsReport(data.clients, people, TODAY).rows.map(r => [r[0], r[7], r[8]])).toEqual([['Esha', 73, 'Dt Bina'], ['Asha K', 5, 'Dt Asha']]);
    expect(activeByPlan(data.clients).totals).toEqual(['Total', 2]);
    expect(remainingDays(data.clients[0], TODAY)).toBe(5);
  });

  it('plan expiry for the next 30 days by default', () => {
    const t = planExpiryReport(data.clients, people, TODAY, none);
    expect(t.rows).toHaveLength(1);
    expect(t.rows[0]).toEqual(['Asha K', 'DT001', '', 'Weight Loss', '11-04-2026', '23-12-2026', '5 days left', 'Active', 'Dt Asha']);
  });

  it('remaining days groups running plans', () => {
    const t = remainingDaysReport(data.clients, people, TODAY);
    expect(t.rows.map(r => [r[0], r[5]])).toEqual([['Asha K', '0-7 days'], ['Chetan', '31+ days'], ['Esha', '31+ days']]);
  });

  it('upcoming renewal tells continue from expire', () => {
    const due = upcomingRenewalReport(data.clients, people, TODAY, none);
    expect(due.rows.map(r => [r[0], r[5]])).toEqual([['Asha K', 'Will expire (renewal due)']]);
    const april = upcomingRenewalReport(data.clients, people, TODAY, {...none, from: '2026-04-01', to: '2026-04-30'});
    expect(april.rows.map(r => [r[0], r[5], r[6]])).toEqual([['Asha K', 'Will continue (renewed)', 'Weight Loss till 23-12-2026']]);
  });

  it('monthly and yearly comparisons add up', () => {
    const m = monthlyComparisonReport(data.clients, 2026, TODAY);
    expect(m.rows).toHaveLength(12);
    expect(m.rows[10]).toEqual(['Nov 2026', 1, 1, 0, 1, 3, 6000]);
    expect(m.totals?.slice(1, 5)).toEqual([4, 4, 1, 1]);
    const y = yearWiseReport(data.clients, TODAY);
    expect(y.rows.map(r => r[0])).toEqual(['2025', '2026']);
    expect(y.rows[1][6]).toBe(41000);
  });

  it('client status report and counts', () => {
    expect(statusCounts(data.clients).rows).toEqual([['Active', 2], ['Expired', 1], ['On hold', 1], ['Lead (registered only)', 1]]);
    expect(clientStatusReport(data.clients, people, TODAY, 'hold').rows.map(r => r[0])).toEqual(['Chetan']);
  });

  it('CSV is safe to open in Excel', () => {
    const csv = tableToCsv({title: 'T', columns: ['Name', 'Amount'], rows: [['=HYPERLINK("x")', -5], ['A, B', 3]]}, 'Period: all time');
    expect(csv).toBe('T\r\nPeriod: all time\r\nName,Amount\r\n"\'=HYPERLINK(""x"")",-5\r\n"A, B",3');
  });
});
