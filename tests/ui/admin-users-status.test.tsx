import React from 'react';
import {render, screen, fireEvent, waitFor} from '@testing-library/react';
import '@testing-library/jest-dom';

jest.mock('next/navigation', () => ({useRouter: () => ({push: jest.fn()})}));
jest.mock('sonner', () => ({toast: {success: jest.fn(), error: jest.fn()}}));
jest.mock('@/components/layout/DashboardLayout', () => ({__esModule: true, default: ({children}: any) => <main>{children}</main>}));
jest.mock('@/components/admin/BulkTransferDialog', () => ({BulkTransferDialog: ({open, intro}: any) => open ? <div role="dialog" aria-label="Transfer clients">{intro}</div> : null}));
import AdminUsersPage from '@/app/admin/users/page';

const DT = 'a'.repeat(24), CL = 'c'.repeat(24);
const users = [
  {_id: DT, firstName: 'Rukhaya', lastName: 'Khan', role: 'dietitian', status: 'active', email: 'r@x.com'},
  {_id: CL, firstName: 'Neeta', lastName: 'S', role: 'client', status: 'active', email: 'n@x.com'},
];
let calls: Array<{url: string; method: string; body?: any}> = [];

beforeEach(() => {
  calls = [];
  global.fetch = jest.fn(async (url: any, init?: any) => {
    const u = String(url), method = init?.method || 'GET';
    calls.push({url: u, method, body: init?.body ? JSON.parse(init.body) : undefined});
    if (u.startsWith('/api/users?')) return {ok: true, json: async () => ({users, pagination: {pages: 1, total: 2}})};
    if (u === `/api/admin/staff/${DT}/transfer`) return {ok: true, json: async () => ({clients: [{_id: '1'}, {_id: '2'}, {_id: '3'}]})};
    if (u.startsWith('/api/users/') && method === 'PATCH') return {ok: true, json: async () => ({message: 'User updated successfully'})};
    return {ok: true, json: async () => ({})};
  }) as any;
  window.confirm = jest.fn(() => true);
});

test('deactivating a dietitian shows the in-app popup with client count, changes status only, then opens transfer', async () => {
  render(<AdminUsersPage />);
  await screen.findAllByText(/Rukhaya/);
  fireEvent.click(screen.getAllByRole('button', {name: 'Deactivate'})[0]);
  expect(await screen.findByText('Deactivate Rukhaya Khan?')).toBeInTheDocument();
  expect(screen.getByText('3')).toBeInTheDocument();
  expect(window.confirm).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', {name: 'Deactivate and transfer clients'}));
  await waitFor(() => expect(calls.some(c => c.method === 'PATCH')).toBe(true));
  expect(calls.filter(c => c.method === 'DELETE')).toHaveLength(0);
  expect(calls.find(c => c.method === 'PATCH')).toMatchObject({url: `/api/users/${DT}`, body: {status: 'inactive'}});
  expect(await screen.findByRole('dialog', {name: 'Transfer clients'})).toHaveTextContent('still has 3 client(s)');
});

test('deactivating a client never deletes the account', async () => {
  render(<AdminUsersPage />);
  await screen.findAllByText(/Neeta/);
  fireEvent.click(screen.getAllByRole('button', {name: 'Deactivate'})[1]);
  await waitFor(() => expect(calls.some(c => c.method === 'PATCH')).toBe(true));
  expect(window.confirm).toHaveBeenCalled();
  expect(calls.filter(c => c.method === 'DELETE')).toHaveLength(0);
  expect(calls.find(c => c.method === 'PATCH')).toMatchObject({url: `/api/users/${CL}`, body: {status: 'inactive'}});
});
