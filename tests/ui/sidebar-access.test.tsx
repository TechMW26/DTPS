import React from 'react';
import {render, screen} from '@testing-library/react';
import '@testing-library/jest-dom';

let session: any = null;
jest.mock('next-auth/react', () => ({useSession: () => ({data: session})}));
jest.mock('next/navigation', () => ({usePathname: () => '/dashboard/admin'}));
import * as SidebarModule from '@/components/layout/Sidebar';
const Sidebar: any = (SidebarModule as any).default || (SidebarModule as any).Sidebar;

const admin = (access: any, superAdmin = false) => ({user: {id: 'a', role: 'admin', firstName: 'A', lastName: 'B', access, superAdmin}});

test('a Super Admin sees every section, including Roles & Access', () => {
  session = admin(null, true);
  render(<Sidebar />);
  for (const label of ['Users', 'Recipes', 'User Payments', 'Leads', 'Roles & Access', 'Permissions', 'DTPSecommerce']) expect(screen.getByText(label)).toBeInTheDocument();
});

test('a full-access admin sees everything except Roles & Access', () => {
  session = admin(null);
  render(<Sidebar />);
  for (const label of ['Users', 'Recipes', 'User Payments', 'Leads', 'Permissions', 'DTPSecommerce']) expect(screen.getByText(label)).toBeInTheDocument();
  expect(screen.queryByText('Roles & Access')).toBeNull();
});

test('a restricted admin only sees the sections their role can view', () => {
  session = admin({id: 'r', name: 'Viewer', p: {users: 'v', content: 'v'}});
  render(<Sidebar />);
  expect(screen.getByText('Users')).toBeInTheDocument();
  expect(screen.getByText('Profile')).toBeInTheDocument();
  expect(screen.getByText('Content Management')).toBeInTheDocument(); // folder stays: its children are viewable
  for (const label of ['Recipes', 'User Payments', 'Leads', 'Roles & Access', 'Permissions', 'DTPSecommerce', 'Book Appointment']) expect(screen.queryByText(label)).toBeNull();
});

test('an RM sees the health counselor sections, view only, and no booking', () => {
  session = {user: {id: 'r', role: 'rm', firstName: 'R', lastName: 'M'}};
  render(<Sidebar />);
  const links = screen.getAllByRole('link').map(a => a.getAttribute('href'));
  for (const href of ['/rm/clients', '/rm/recipes', '/rm/appointments', '/rm/messages', '/profile', '/settings']) expect(links).toContain(href);
  for (const label of ['My Clients', 'Recipes', 'Appointments', 'Messages', 'Profile', 'Settings']) expect(screen.getByText(label)).toBeInTheDocument();
  expect(screen.queryByText('Book Appointment')).toBeNull();
  expect(links).toContain('/rm/dashboard');
  expect(links.filter(h => h?.startsWith('/health-counselor') || h?.startsWith('/appointments'))).toEqual([]);
});
