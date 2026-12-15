import { UserRole } from './index';
import type { AccessClaim } from '@/lib/access/admin-access';

declare module 'next-auth' {
  interface Session {
    user: {
      id: string;
      email: string;
      name: string;
      role: UserRole;
      firstName: string;
      lastName: string;
      avatar?: string;
      emailVerified: boolean;
      // Onboarding status for client users
      onboardingCompleted?: boolean;
      // Flag to indicate if user just registered
      isNewUser?: boolean;
      // WooCommerce client specific fields
      isWooCommerceClient?: boolean;
      phone?: string;
      city?: string;
      country?: string;
      totalOrders?: number;
      totalSpent?: number;
      sessionId?: string;
      sessionStartedAt?: number;
      // Custom admin role; null means Super Admin (full access)
      access?: AccessClaim | null;
    };
  }

  interface User {
    id: string;
    email: string;
    name: string;
    role: UserRole;
    firstName: string;
    lastName: string;
    avatar?: string;
    emailVerified: boolean;
    // Onboarding status for client users
    onboardingCompleted?: boolean;
    // Flag to indicate if user just registered
    isNewUser?: boolean;
    // WooCommerce client specific fields
    isWooCommerceClient?: boolean;
    phone?: string;
    city?: string;
    country?: string;
    totalOrders?: number;
    totalSpent?: number;
    sessionId?: string;
    sessionStartedAt?: number;
  }
}

declare module 'next-auth/jwt' {
  interface JWT {
    role: UserRole;
    firstName: string;
    lastName: string;
    avatar?: string;
    emailVerified: boolean;
    // Onboarding status for client users
    onboardingCompleted?: boolean;
    // Flag to indicate if user just registered
    isNewUser?: boolean;
    // WooCommerce client specific fields
    isWooCommerceClient?: boolean;
    phone?: string;
    city?: string;
    country?: string;
    totalOrders?: number;
    totalSpent?: number;
    sessionId?: string;
    sessionStartedAt?: number;
    // Custom admin role (absent = Super Admin) and when it was last read
    access?: AccessClaim;
    accessCheckedAt?: number;
  }
}
