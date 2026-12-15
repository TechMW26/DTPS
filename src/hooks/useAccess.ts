'use client';

import { useSession } from 'next-auth/react';
import { canAccess, type AccessAction } from '@/lib/access/admin-access';

/**
 * Custom admin roles on the screen: `can('users', 'delete')` tells a page whether to show a button.
 * Admins with no custom role can do everything; only Super Admins manage Roles & Access. The server checks again.
 */
export function useAccess() {
  const { data } = useSession();
  const access = data?.user?.access ?? null;
  return {
    access,
    isSuperAdmin: data?.user?.role === 'admin' && data?.user?.superAdmin === true,
    can: (section: string, action: AccessAction) => canAccess(access, section, action),
  };
}
