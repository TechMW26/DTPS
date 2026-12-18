/** @jest-environment jsdom */
import React from 'react';
import {render, screen, fireEvent, cleanup, within} from '@testing-library/react';
import '@testing-library/jest-dom';
jest.mock('@/components/layout/DashboardLayout', () => ({__esModule: true, default: ({children}: any) => <main>{children}</main>}));
jest.mock('recharts', () => {
  const Box = ({children}: any) => <div>{children}</div>;
  return {ResponsiveContainer: Box, BarChart: Box, Bar: () => null, CartesianGrid: () => null, Legend: () => null, Tooltip: () => null, XAxis: () => null, YAxis: () => null};
});
const xlsx = jest.fn(async () => undefined), csv = jest.fn();
jest.mock('@/lib/reports/export-table', () => ({exportTableXlsx: (...a: any[]) => xlsx(...(a as [])), exportTableCsv: (...a: any[]) => csv(...a)}));
import {ReportingDashboard} from '@/components/reports/ReportingDashboard';

const now = new Date();
const inDays = (n: number) => new Date(now.getTime() + n * 86400000).toISOString();
const dataset = {
  generatedAt: now.toISOString(),
  dietitians: [{id: 'dt1', name: 'Dt Asha'}],
  healthCounselors: [],
  clients: [
    {id: 'c1', name: 'Asha K', code: 'DT001', phone: '', dt: 'dt1', hc: '', status: 'active', enrolledAt: inDays(-100), purchases: [{at: inDays(-100), start: inDays(-100), end: inDays(5), amount: 9000, plan: 'Weight Loss', category: 'Weight', duration: '3 Months'}]},
    {id: 'c2', name: 'Bina', code: '', phone: '', dt: 'dt1', hc: '', status: 'inactive', enrolledAt: inDays(-200), purchases: [{at: inDays(-200), start: inDays(-200), end: inDays(-20), amount: 6000, plan: 'Thyroid', category: 'Medical', duration: '6 Months'}]},
    {id: 'c3', name: 'Chetan', code: '', phone: '', dt: '', hc: '', status: 'lead', enrolledAt: inDays(-3), purchases: []},
  ],
};
beforeEach(() => { global.fetch = jest.fn(async () => ({ok: true, json: async () => dataset})) as any; xlsx.mockClear(); csv.mockClear(); });
afterEach(cleanup);
// A dashboard tile: its label is the small grey caption above the number.
const tile = (label: string) => screen.getAllByText(label).find(el => el.className.includes('text-xs font-medium'))!.parentElement as HTMLElement;

test('shows the dashboard numbers and opens detailed reports with downloads', async () => {
  render(<ReportingDashboard />);
  expect(await screen.findByText('Total clients')).toBeInTheDocument();
  expect(within(tile('Total clients')).getByText('3')).toBeInTheDocument();
  expect(within(tile('Active')).getByText('1')).toBeInTheDocument();
  expect(within(tile('Expired')).getByText('1')).toBeInTheDocument();
  expect(within(tile('Expiring in 7 days')).getByText('1')).toBeInTheDocument();
  // Plan-wise report is the first one, with totals.
  expect(screen.getByText('Plan-wise report')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('tab', {name: /Plan expiry/}));
  expect(await screen.findByText(/Plan expiry report/)).toBeInTheDocument();
  expect(screen.getByText('5 days left')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', {name: /Excel/}));
  expect(xlsx).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole('button', {name: /CSV/}));
  expect(csv).toHaveBeenCalledTimes(1);
});

test('filters by dietitian and shows a status list', async () => {
  render(<ReportingDashboard />);
  await screen.findByText('Total clients');
  fireEvent.change(screen.getByLabelText('Dietitian'), {target: {value: 'dt1'}});
  expect(within(tile('Total clients')).getByText('2')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('tab', {name: /Client status/}));
  fireEvent.change(screen.getByLabelText('Status'), {target: {value: 'inactive'}});
  expect(screen.getByText('Client status report - Expired')).toBeInTheDocument();
  expect(screen.getAllByText('Bina').length).toBeGreaterThan(0);
});

test('shows a friendly error with retry', async () => {
  global.fetch = jest.fn(async () => ({ok: false, json: async () => ({error: 'Admin access required'})})) as any;
  render(<ReportingDashboard />);
  expect(await screen.findByText(/Admin access required/)).toBeInTheDocument();
  expect(screen.getByRole('button', {name: 'Try again'})).toBeInTheDocument();
});
