'use client';

import { useSession } from 'next-auth/react';
import { canAccess, type AccessAction } from '@/lib/access/admin-access';

/**
 * Custom admin roles on the screen: `can('users', 'delete')` tells a page whether to show a button.
 * Super Admins (no custom role) can do everything. The server checks again, so hiding is only for comfort.
 */
export function useAccess() {
  const { data } = useSession();
  const access = data?.user?.access ?? null;
  return {
    access,
    isSuperAdmin: data?.user?.role === 'admin' && !access,
    can: (section: string, action: AccessAction) => canAccess(access, section, action),
  };
}
