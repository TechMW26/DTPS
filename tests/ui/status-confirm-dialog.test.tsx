import React from 'react';
import {render, screen, fireEvent} from '@testing-library/react';
import {StatusConfirmDialog} from '@/components/admin/StatusConfirmDialog';

test('deactivate popup shows the client count and confirms or cancels', () => {
  const onCancel = jest.fn(), onConfirm = jest.fn();
  render(<StatusConfirmDialog open name="Priya Sharma" clientCount={42} deactivating roleLabel="dietitian" onCancel={onCancel} onConfirm={onConfirm} />);
  expect(screen.getByText('Deactivate Priya Sharma?')).toBeTruthy();
  expect(screen.getByText('42')).toBeTruthy();
  expect(screen.getByText(/move these 42 clients to other dietitians/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', {name: 'Cancel'}));
  expect(onCancel).toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', {name: 'Deactivate and transfer clients'}));
  expect(onConfirm).toHaveBeenCalledTimes(1);
});

test('activate popup has no client box', () => {
  render(<StatusConfirmDialog open name="Neha" clientCount={0} deactivating={false} roleLabel="health counselor" onCancel={() => undefined} onConfirm={() => undefined} />);
  expect(screen.getByText('Activate Neha?')).toBeTruthy();
  expect(screen.getByRole('button', {name: 'Yes, activate'})).toBeTruthy();
  expect(screen.queryByText(/total client/)).toBeNull();
});
