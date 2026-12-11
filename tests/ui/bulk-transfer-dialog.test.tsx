import React from 'react';
import {render, screen, fireEvent, waitFor} from '@testing-library/react';

jest.mock('sonner', () => ({toast: {success: jest.fn(), error: jest.fn()}}));
jest.mock('@/components/ui/select', () => {
  const R = require('react');
  const Ctx = R.createContext({value: '', onValueChange: (_: string) => undefined});
  return {
    Select: ({value, onValueChange, children}: any) => <Ctx.Provider value={{value, onValueChange}}>{children}</Ctx.Provider>,
    SelectTrigger: () => null,
    SelectValue: () => null,
    SelectContent: ({children}: any) => { const ctx = R.useContext(Ctx); return <select aria-label="Transfer to" value={ctx.value} onChange={(e: any) => ctx.onValueChange(e.target.value)}><option value="">pick</option>{children}</select>; },
    SelectItem: ({value, children}: any) => <option value={value}>{children}</option>,
  };
});
import {BulkTransferDialog} from '@/components/admin/BulkTransferDialog';

const clients = Array.from({length: 30}, (_, i) => ({_id: String(i).padStart(24, '0'), name: `Client ${i}`, clientCode: `C-${i}`, clientStatus: 'active', isPrimary: true}));
const options = {staff: {_id: 'a'.repeat(24), name: 'Old Dt', role: 'dietitian', status: 'inactive'}, clients, targets: [{_id: 'b'.repeat(24), name: 'New Dt', email: 'new@x.com'}]};

const B = 'b'.repeat(24), C = 'c'.repeat(24);
const twoTargets = [{_id: B, name: 'New Dt', email: 'new@x.com'}, {_id: C, name: 'Other Dt', email: ''}];

test('nothing is picked up front; the dropdown appears once a client is ticked', async () => {
  global.fetch = jest.fn(async () => ({ok: true, json: async () => options})) as any;
  render(<BulkTransferDialog staffId={'a'.repeat(24)} open onOpenChange={() => undefined} />);
  expect(await screen.findByText('0 of 30 clients selected')).toBeTruthy();
  expect(screen.queryByLabelText('Transfer to')).toBeNull();
  fireEvent.click(screen.getByLabelText('Select Client 3'));
  expect(screen.getByText('Transfer the 1 selected client to')).toBeTruthy();
  expect(screen.getByLabelText('Transfer to')).toBeTruthy();
});

test('Select all moves everyone in batches of 25 and keeps failures selected for a retry', async () => {
  const posts: any[] = [];
  global.fetch = jest.fn(async (_url: string, init?: any) => {
    if (!init) return {ok: true, json: async () => options};
    const body = JSON.parse(init.body);
    posts.push(body);
    const failed = body.clientIds.includes(clients[29]._id) ? [{clientId: clients[29]._id, error: 'Client is no longer assigned to this professional'}] : [];
    return {ok: true, json: async () => ({success: true, transferred: body.clientIds.filter((id: string) => !failed.some(f => f.clientId === id)), failed})};
  }) as any;
  window.confirm = jest.fn(() => true);
  const onDone = jest.fn();
  render(<BulkTransferDialog staffId={'a'.repeat(24)} open onOpenChange={() => undefined} onDone={onDone} />);

  fireEvent.click(await screen.findByRole('button', {name: 'Select all'}));
  expect(screen.getByText('30 of 30 clients selected')).toBeTruthy();
  const button = screen.getByRole('button', {name: 'Transfer 30 clients'}) as HTMLButtonElement;
  expect(button.disabled).toBe(true);
  fireEvent.change(screen.getByLabelText('Transfer to'), {target: {value: B}});
  fireEvent.click(screen.getByRole('button', {name: 'Transfer 30 clients'}));

  await waitFor(() => expect(onDone).toHaveBeenCalled());
  expect(posts.map(p => p.clientIds.length)).toEqual([25, 5]);
  expect(posts.every(p => p.toId === B)).toBe(true);
  expect(await screen.findByText(/Client 29: Client is no longer assigned/)).toBeTruthy();
  expect(screen.getByText('1 of 1 clients selected')).toBeTruthy();
});

test('different clients can go to different dietitians, one group at a time', async () => {
  const posts: any[] = [];
  global.fetch = jest.fn(async (_url: string, init?: any) => {
    if (!init) return {ok: true, json: async () => ({...options, clients: clients.slice(0, 3), targets: twoTargets})};
    const body = JSON.parse(init.body); posts.push(body);
    return {ok: true, json: async () => ({success: true, transferred: body.clientIds, failed: []})};
  }) as any;
  window.confirm = jest.fn(() => true);
  const onOpenChange = jest.fn();
  render(<BulkTransferDialog staffId={'a'.repeat(24)} open onOpenChange={onOpenChange} />);

  fireEvent.click(await screen.findByLabelText('Select Client 0'));
  fireEvent.click(screen.getByLabelText('Select Client 2'));
  fireEvent.change(screen.getByLabelText('Transfer to'), {target: {value: B}});
  fireEvent.click(screen.getByRole('button', {name: 'Transfer 2 clients'}));
  expect(await screen.findByText(/2 clients moved to New Dt/)).toBeTruthy();
  expect(onOpenChange).not.toHaveBeenCalled();
  expect(screen.getByText('0 of 1 clients selected')).toBeTruthy();

  fireEvent.click(screen.getByLabelText('Select Client 1'));
  fireEvent.change(screen.getByLabelText('Transfer to'), {target: {value: C}});
  fireEvent.click(screen.getByRole('button', {name: 'Transfer 1 client'}));
  await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
  expect(posts).toEqual([{toId: B, clientIds: [clients[0]._id, clients[2]._id]}, {toId: C, clientIds: [clients[1]._id]}]);
});
