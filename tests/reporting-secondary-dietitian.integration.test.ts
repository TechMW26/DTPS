import {filterClients} from '@/lib/reports/reporting';

// Reports filtered by a dietitian count the same clients as that dietitian's My Clients:
// primary and secondary assignments.
test('dietitian filter includes secondary clients and nobody else', () => {
  const base = { name: '', clientId: '', phone: '', createdAt: null, hc: '', purchases: [], onHold: false } as any;
  const data = { clients: [
    { ...base, id: 'a', dt: 'dt1', dts: [], status: 'active' },
    { ...base, id: 'b', dt: 'dt2', dts: ['dt1'], status: 'lead' },
    { ...base, id: 'c', dt: 'dt2', dts: [], status: 'active' },
    { ...base, id: 'd', dt: 'dt2', status: 'inactive' },
  ] } as any;
  expect(filterClients(data, { dietitianId: 'dt1' } as any).map((c: any) => c.id)).toEqual(['a', 'b']);
  expect(filterClients(data, { dietitianId: 'dt2' } as any).map((c: any) => c.id)).toEqual(['b', 'c', 'd']);
  expect(filterClients(data, {} as any)).toHaveLength(4);
});
