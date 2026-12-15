import React from 'react';
import {render, screen, fireEvent, waitFor, within} from '@testing-library/react';
import '@testing-library/jest-dom';

jest.mock('sonner', () => ({toast: {success: jest.fn(), error: jest.fn()}}));
jest.mock('@/components/layout/DashboardLayout', () => ({__esModule: true, default: ({children}: any) => <main>{children}</main>}));
import RolesPage from '@/app/admin/roles/page';

const ME = 'a'.repeat(24), NEHA = 'c'.repeat(24), BOSS = 'e'.repeat(24), ROLE = 'f'.repeat(24);
const state = () => ({
  sections: [{key: 'users', label: 'Users'}, {key: 'clients', label: 'All Clients'}],
  roles: [{_id: ROLE, name: 'View only', description: '', permissions: {users: {view: true}}, members: 1}],
  admins: [
    {_id: ME, name: 'Krishna', email: 'k@x.com', status: 'active', accessRoleId: null, superAdmin: true, lockedSuper: false, isYou: true},
    {_id: NEHA, name: 'Neha', email: 'n@x.com', status: 'active', accessRoleId: ROLE, superAdmin: false, lockedSuper: false, isYou: false},
    {_id: BOSS, name: 'Boss', email: 'b@x.com', status: 'active', accessRoleId: null, superAdmin: true, lockedSuper: true, isYou: false},
  ],
});
let calls: Array<{url: string; method: string; body?: any}> = [];
beforeEach(() => {
  calls = [];
  window.confirm = jest.fn(() => true);
  global.fetch = jest.fn(async (url: string, init?: any) => {
    calls.push({url, method: init?.method || 'GET', body: init?.body ? JSON.parse(init.body) : undefined});
    return {ok: true, json: async () => (init?.method ? {success: true} : state())};
  }) as any;
});

test('lists roles and admins; your own access cannot be changed', async () => {
  render(<RolesPage />);
  expect((await screen.findAllByText('View only')).length).toBeGreaterThan(0);
  expect(screen.getByText(/1 of 2 sections, view only/)).toBeInTheDocument();
  expect(screen.getByLabelText('Access for Krishna')).toBeDisabled();
  expect((screen.getByLabelText('Access for Krishna') as HTMLSelectElement).value).toBe('super');
  expect(screen.getByLabelText('Access for Boss')).toBeDisabled(); // set in the server settings
  expect((screen.getByLabelText('Access for Neha') as HTMLSelectElement).value).toBe(ROLE);
  expect(screen.getByRole('button', {name: /Delete/})).toBeDisabled(); // role still has an admin
});

test('creating a role: ticking Edit also ticks View, and the form is sent', async () => {
  render(<RolesPage />);
  await screen.findAllByText('View only');
  fireEvent.click(screen.getByRole('button', {name: /New role/}));
  const dialog = await screen.findByRole('dialog');
  fireEvent.change(within(dialog).getByLabelText('Role name'), {target: {value: 'Clients editor'}});
  fireEvent.click(within(dialog).getByLabelText('Edit All Clients'));
  expect(within(dialog).getByLabelText('View All Clients')).toBeChecked();
  fireEvent.click(within(dialog).getByRole('button', {name: 'Save role'}));
  await waitFor(() => expect(calls.some(c => c.method === 'POST')).toBe(true));
  expect(calls.find(c => c.method === 'POST')).toMatchObject({url: '/api/admin/access-roles', body: {name: 'Clients editor', permissions: {clients: {view: true, edit: true}}}});
});

test('"View everything" preset, full access and Super Admin choices', async () => {
  render(<RolesPage />);
  await screen.findAllByText('View only');
  fireEvent.click(screen.getByRole('button', {name: /New role/}));
  const dialog = await screen.findByRole('dialog');
  fireEvent.click(within(dialog).getByRole('button', {name: 'View everything'}));
  expect(within(dialog).getByLabelText('View Users')).toBeChecked();
  expect(within(dialog).getByLabelText('Delete Users')).not.toBeChecked();
  fireEvent.click(within(dialog).getByRole('button', {name: 'Cancel'}));

  fireEvent.change(screen.getByLabelText('Access for Neha'), {target: {value: 'full'}});
  await waitFor(() => expect(calls.some(c => c.url === '/api/admin/access-roles/assign')).toBe(true));
  expect(calls.find(c => c.url === '/api/admin/access-roles/assign')?.body).toEqual({userId: NEHA, access: 'full'});
  fireEvent.change(screen.getByLabelText('Access for Neha'), {target: {value: 'super'}});
  await waitFor(() => expect(calls.filter(c => c.url === '/api/admin/access-roles/assign').length).toBe(2));
  expect(calls.filter(c => c.url === '/api/admin/access-roles/assign')[1].body).toEqual({userId: NEHA, access: 'super'});
});
