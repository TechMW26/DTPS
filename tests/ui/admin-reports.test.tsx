import React from 'react';
import {render, screen, fireEvent, waitFor, within} from '@testing-library/react';
import '@testing-library/jest-dom';

jest.mock('sonner', () => ({toast: {success: jest.fn(), error: jest.fn()}}));
jest.mock('@/components/layout/DashboardLayout', () => ({__esModule: true, default: ({children}: any) => <main>{children}</main>}));
jest.mock('@/components/ui/select', () => {
  const R = require('react');
  const Ctx = R.createContext({value: '', onValueChange: (_: string) => undefined, label: ''});
  return {
    Select: ({value, onValueChange, children}: any) => { const [label, setLabel] = R.useState(''); return <Ctx.Provider value={{value, onValueChange, label, setLabel}}>{children}</Ctx.Provider>; },
    SelectTrigger: ({'aria-label': label}: any) => { const ctx = R.useContext(Ctx); R.useEffect(() => ctx.setLabel(label), [label]); return null; },
    SelectValue: () => null,
    SelectContent: ({children}: any) => { const ctx = R.useContext(Ctx); return <select aria-label={ctx.label} value={ctx.value} onChange={(e: any) => ctx.onValueChange(e.target.value)}>{children}</select>; },
    SelectItem: ({value, children}: any) => <option value={value}>{children}</option>,
  };
});
const exportXlsx = jest.fn(async () => undefined);
jest.mock('@/lib/reports/export-client-report', () => ({exportClientReportXlsx: (...a: any[]) => (exportXlsx as any)(...a), exportClientReportCsv: jest.fn()}));
import AdminReportsPage from '@/app/admin/reports/page';
import DietitianReportsPage from '@/app/dietician/reports/page';

const DT1 = 'a'.repeat(24), DT2 = 'b'.repeat(24);
const report = {
  generatedAt: '2026-12-12T05:00:00.000Z', totalClients: 10, basis: 'joined',
  dietitians: [{id: DT1, name: 'Asha', status: 'active'}, {id: DT2, name: 'Bina', status: 'inactive'}],
  rows: [
    {dt: DT1, role: 'primary', plan: 'Weight Loss', status: 'active', duration: '1 Month', count: 3},
    {dt: DT1, role: 'primary', plan: 'Thyroid', status: 'lead', duration: '10 Days', count: 2},
    {dt: DT2, role: 'primary', plan: 'Weight Loss', status: 'inactive', duration: '1 Month', count: 5},
    {dt: DT1, role: 'secondary', plan: 'Thyroid', status: 'active', duration: '1 Month', count: 4},
  ],
};

beforeEach(() => {
  exportXlsx.mockClear();
  global.fetch = jest.fn(async () => ({ok: true, json: async () => report})) as any;
});

test('shows the pivot with active and inactive DT groups, and filters it', async () => {
  render(<AdminReportsPage />);
  const table = await screen.findByRole('table');
  // Two header rows, like the MIS sheet: client status on top, durations under it.
  expect(within(table).getAllByRole('row')[0].closest('thead')!.querySelectorAll('tr')).toHaveLength(2);
  expect(within(table).getByRole('columnheader', {name: 'Active'})).toHaveAttribute('colspan', '1');
  expect(within(table).getByRole('columnheader', {name: 'Active 1 Month'})).toBeTruthy();
  expect(within(table).getByRole('columnheader', {name: 'Active Total'})).toBeTruthy();
  expect(within(table).getByText('Active DT')).toBeTruthy();
  expect(within(table).getByText('Inactive DT')).toBeTruthy();
  expect(within(table).getByText('Asha')).toBeTruthy();
  expect(within(table).getAllByText('Grand Total').length).toBeGreaterThan(0);
  expect(screen.getByText('Total clients').nextSibling?.textContent).toBe('10');

  fireEvent.change(screen.getByLabelText('DT status'), {target: {value: 'inactive'}});
  expect(within(screen.getByRole('table')).queryByText('Asha')).toBeNull();
  expect(screen.getByText('Total clients').nextSibling?.textContent).toBe('5');

  fireEvent.change(screen.getByLabelText('DT status'), {target: {value: 'all'}});
  fireEvent.click(screen.getByRole('button', {name: 'Lead'}));
  expect(screen.getByRole('button', {name: 'Lead'})).toHaveAttribute('aria-pressed', 'true');
  const onlyLead = screen.getByRole('table');
  expect(within(onlyLead).queryByText('Inactive')).toBeNull();
  expect(within(onlyLead).queryByText('Lead Total')).toBeNull();
  expect(within(onlyLead).getByRole('columnheader', {name: 'Lead 10 Days'})).toBeTruthy();
  expect(within(onlyLead).getAllByRole('row')[0].querySelectorAll('th')).toHaveLength(3); // Dietitian, Lead, Grand Total
  expect(screen.getByText('Total clients').nextSibling?.textContent).toBe('2');
  fireEvent.click(screen.getByRole('button', {name: 'Active'}));
  expect(screen.getByText('Total clients').nextSibling?.textContent).toBe('5');
  fireEvent.click(screen.getByRole('button', {name: 'All statuses'}));
  expect(screen.getByText('Total clients').nextSibling?.textContent).toBe('10');

  fireEvent.click(screen.getByRole('button', {name: 'By plan'}));
  expect(within(screen.getByRole('table')).getByText('Weight Loss')).toBeTruthy();
});

test('admin: primary dietitian by default, with secondary and both on the Dietitian type filter', async () => {
  render(<AdminReportsPage />);
  await screen.findByRole('table');
  expect((screen.getByLabelText('Dietitian type') as HTMLSelectElement).value).toBe('primary');
  expect(screen.getByText('Total clients').nextSibling?.textContent).toBe('10');
  fireEvent.change(screen.getByLabelText('Dietitian type'), {target: {value: 'secondary'}});
  expect(screen.getByText('Total clients').nextSibling?.textContent).toBe('4');
  fireEvent.change(screen.getByLabelText('Dietitian type'), {target: {value: 'both'}});
  expect(screen.getByText('Total clients').nextSibling?.textContent).toBe('14');
  expect(screen.getByText(/counted under their primary and every secondary dietitian/)).toBeTruthy();
});

test('dates are sent to the server and Excel export uses the current table', async () => {
  render(<AdminReportsPage />);
  await screen.findByRole('table');
  fireEvent.change(screen.getByLabelText('Period'), {target: {value: 'last-3-months'}});
  await waitFor(() => expect((global.fetch as jest.Mock).mock.calls.at(-1)[0]).toMatch(/from=\d{4}-\d{2}-01&to=\d{4}-\d{2}-\d{2}|basis=joined&from=/));
  await screen.findByRole('table');
  fireEvent.click(screen.getByRole('button', {name: /Export Excel/}));
  await waitFor(() => expect(exportXlsx).toHaveBeenCalled());
  const [pivot, opts] = (exportXlsx.mock.calls[0] as any[]);
  expect(pivot.grand.total).toBe(10);
  expect(opts.filtersLine).toMatch(/Period: .* to .*client joined date/);
});

test('shows the server error instead of a table', async () => {
  global.fetch = jest.fn(async () => ({ok: false, json: async () => ({error: 'Admin access required'})})) as any;
  render(<AdminReportsPage />);
  expect(await screen.findByText('Admin access required')).toBeTruthy();
});

test('dietitian report: own data from the dietitian endpoint, plan view only, no dietitian filters', async () => {
  render(<DietitianReportsPage />);
  const table = await screen.findByRole('table');
  expect((global.fetch as jest.Mock).mock.calls[0][0]).toMatch(/^\/api\/dietitian-panel\/reports\/clients\?/);
  expect(screen.queryByLabelText('DT status')).toBeNull();
  expect(screen.queryByLabelText('Dietitian')).toBeNull();
  expect(screen.queryByRole('group', {name: 'Report view'})).toBeNull();
  expect(within(table).getByRole('columnheader', {name: 'Plan'})).toBeTruthy();
  expect(within(table).getByText('Weight Loss')).toBeTruthy();
  expect(within(table).queryByText('Active DT')).toBeNull();
  // Like their dashboard: primary and secondary clients together by default.
  expect((screen.getByLabelText('Dietitian type') as HTMLSelectElement).value).toBe('both');
  expect(screen.getByText('Total clients').nextSibling?.textContent).toBe('14');
  fireEvent.click(screen.getByRole('button', {name: /Export Excel/}));
  await waitFor(() => expect(exportXlsx).toHaveBeenCalled());
  const [, opts] = (exportXlsx.mock.calls[0] as any[]);
  expect(opts.title).toBe('My Client Status Report');
  expect(opts.filtersLine).not.toMatch(/DT:|View:/);
});
