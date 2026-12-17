// Custom admin roles: which parts of the admin panel a restricted admin may view, add to, edit or delete.
// Pure and edge-safe: used by the middleware (enforcement), the sidebar (hiding) and the roles screen.
// An admin with NO custom role keeps full access, exactly as before.
// Only a Super Admin (users.superAdmin = true, or listed in SUPER_ADMIN_EMAILS) can see and manage Roles & Access.

export type AccessAction = 'view' | 'add' | 'edit' | 'delete';
export const ACCESS_ACTIONS: AccessAction[] = ['view', 'add', 'edit', 'delete'];
const LETTER: Record<AccessAction, string> = {view: 'v', add: 'a', edit: 'e', delete: 'd'};

/** What a restricted admin's login token carries: the role and, per section, the allowed action letters. */
export interface AccessClaim {
  id: string;
  name: string;
  p: Record<string, string>;
}

export interface AccessSection {
  key: string;
  label: string;
  /** Page paths (prefixes) that belong to this section. */
  pages: string[];
  /** API paths (prefixes) that belong to this section. */
  apis: string[];
  /** Dashboard: always viewable, nothing to add/edit/delete. */
  alwaysView?: boolean;
}

export const ADMIN_ACCESS_SECTIONS: AccessSection[] = [
  {key: 'dashboard', label: 'Dashboard', pages: ['/dashboard/admin'], apis: ['/api/dashboard', '/api/admin/system-alerts', '/api/system-alerts', '/api/admin/recent-activity', '/api/admin/top-dietitians', '/api/admin/revenue-collection', '/api/admin/system-refresh', '/api/admin/performance'], alwaysView: true},
  {key: 'users', label: 'Users', pages: ['/admin/users'], apis: ['/api/users', '/api/admin/users', '/api/admin/import', '/api/admin/client-erasure', '/api/admin/migrate-client-status']},
  {key: 'clients', label: 'All Clients', pages: ['/admin/allclients', '/admin/clients', '/dietician/clients'], apis: ['/api/admin/clients', '/api/clients', '/api/client-meal-plans', '/api/client-purchases']},
  {key: 'dietitians', label: 'Dietitians', pages: ['/admin/dietitians'], apis: ['/api/admin/dietitians', '/api/admin/staff']},
  {key: 'health_counselors', label: 'Health Counselors', pages: ['/admin/health-counselors'], apis: ['/api/admin/health-counselors']},
  {key: 'subscription_plans', label: 'Subscription Plans', pages: ['/admin/subscription-plans'], apis: ['/api/admin/subscription-plans', '/api/subscription-plans', '/api/subscriptions']},
  {key: 'service_plans', label: 'Service Plans', pages: ['/admin/service-plans'], apis: ['/api/admin/service-plans', '/api/service-plans']},
  {key: 'duration_presets', label: 'Duration Presets', pages: ['/admin/duration-presets'], apis: ['/api/admin/duration-presets', '/api/duration-presets']},
  {key: 'appointments', label: 'Appointments', pages: ['/admin/appointments', '/appointments'], apis: ['/api/appointments', '/api/zoom']},
  {key: 'appointment_config', label: 'Appointment Config', pages: ['/admin/appointment-config'], apis: ['/api/admin/appointment-config']},
  {key: 'notifications', label: 'Send Notifications', pages: ['/settings/notifications'], apis: ['/api/admin/notifications', '/api/fcm/send']},
  {key: 'recipes', label: 'Recipes', pages: ['/admin/recipes', '/recipes'], apis: ['/api/admin/recipes', '/api/recipes']},
  {key: 'diet_templates', label: 'Diet Templates', pages: ['/admin/diet-templates', '/meal-plan-templates'], apis: ['/api/diet-templates', '/api/meal-plan-templates']},
  {key: 'analytics', label: 'Analytics', pages: ['/analytics'], apis: ['/api/analytics']},
  {key: 'revenue_report', label: 'Revenue Report', pages: ['/revenue-report'], apis: []},
  {key: 'reports', label: 'Reports', pages: ['/admin/reports'], apis: ['/api/admin/reports']},
  {key: 'chats', label: 'Client Chats', pages: ['/admin/chats'], apis: ['/api/admin/chats']},
  {key: 'payments', label: 'Payments', pages: ['/admin/payments'], apis: ['/api/admin/payments', '/api/payment-links', '/api/payments', '/api/invoices', '/api/receipts']},
  {key: 'other_payments', label: 'Other Platform Payments', pages: ['/admin/other-platform-payments'], apis: ['/api/other-platform-payments']},
  {key: 'content', label: 'Content (blogs, tags, goals, transformations)', pages: ['/admin/content', '/admin/blogs', '/admin/tags', '/admin/goal-categories', '/admin/transformations'], apis: ['/api/admin/blogs', '/api/admin/tags', '/api/tags', '/api/admin/goal-categories', '/api/admin/transformations']},
  {key: 'ecommerce', label: 'E-commerce', pages: ['/admin/ecommerce'], apis: ['/api/admin/ecommerce', '/api/woocommerce', '/api/ecommerce']},
  {key: 'leads', label: 'Leads', pages: ['/admin/leads'], apis: ['/api/admin/leads', '/api/leads']},
  {key: 'data', label: 'Data Export & Bulk Update', pages: ['/admin/data'], apis: ['/api/admin/data']},
  {key: 'logs', label: 'Activity & Audit Logs', pages: ['/admin/audit-logs', '/admin/activity-logs', '/admin/recent-activity'], apis: ['/api/admin/audit-logs']},
];

/** Only a Super Admin may open or call these. Every other admin, even with full access, is kept out. */
export const SUPER_ADMIN_ONLY_PAGES = ['/admin/roles'];
export const SUPER_ADMIN_ONLY_APIS = ['/api/admin/access-roles'];
/** Admins on a custom role are also kept out of these (full-access admins keep them, as before). */
export const FULL_ACCESS_PAGES = ['/admin/permissions', '/admin/test-role'];
export const FULL_ACCESS_APIS = ['/api/admin/permissions'];
/** Own-account actions every signed-in admin keeps (profile, own notifications, sign-out, calls, activity pings). */
export const ALWAYS_ALLOWED_APIS = ['/api/users/profile', '/api/fcm/token', '/api/client/notifications', '/api/activity-logs', '/api/webrtc', '/api/admin/permissions/check'];
/** POST endpoints that only read data, so "view" is enough. */
export const READ_ONLY_POSTS = ['/api/admin/data/export', '/api/admin/permissions/check'];
/** Reads that shared screens need (dropdowns, layout), so they stay open even without view on their section. */
const OPEN_READS = ['/api/admin/goal-categories', '/api/admin/system-alerts', '/api/admin/permissions/check'];
/** Reads blocked without "view": admin-only data. Shared lists like /api/users stay readable for dropdowns. */
const PRIVATE_READ_PREFIXES = ['/api/admin', '/api/analytics', '/api/other-platform-payments', '/api/woocommerce'];

export const matchesPrefix = (path: string, prefix: string) => path === prefix || path.startsWith(prefix.endsWith('/') ? prefix : prefix + '/');
const longest = (path: string, pick: (s: AccessSection) => string[]) => {
  let best: AccessSection | null = null, len = -1;
  for (const s of ADMIN_ACCESS_SECTIONS) for (const p of pick(s)) if (matchesPrefix(path, p) && p.length > len) { best = s; len = p.length; }
  return best;
};
export const sectionForPage = (path: string) => longest(path, s => s.pages);
export const sectionForApi = (path: string) => longest(path, s => s.apis);
export const sectionByKey = (key: string) => ADMIN_ACCESS_SECTIONS.find(s => s.key === key) || null;

/** Does this claim allow the action in the section? No claim means full access: everything is allowed. */
export function canAccess(claim: AccessClaim | null | undefined, sectionKey: string, action: AccessAction): boolean {
  if (!claim) return true;
  const section = sectionByKey(sectionKey);
  if (section?.alwaysView) return action === 'view';
  return (claim.p?.[sectionKey] || '').includes(LETTER[action]);
}

/** Stored role permissions -> compact token letters. Add/edit/delete always include view. */
export function toClaimLetters(perm: Partial<Record<AccessAction, boolean>> | undefined): string {
  if (!perm) return '';
  const any = perm.add || perm.edit || perm.delete;
  return (perm.view || any ? 'v' : '') + (perm.add ? 'a' : '') + (perm.edit ? 'e' : '') + (perm.delete ? 'd' : '');
}

/** Roles screen: ticking add/edit/delete also ticks view; unticking view clears the rest. */
export function togglePermission(perm: Partial<Record<AccessAction, boolean>> | undefined, action: AccessAction, on: boolean): Partial<Record<AccessAction, boolean>> {
  if (action === 'view' && !on) return {};
  const next: Partial<Record<AccessAction, boolean>> = {...(perm || {}), [action]: on};
  if (on) next.view = true;
  for (const a of ACCESS_ACTIONS) if (!next[a]) delete next[a];
  return next;
}

export type AccessDecision = {allow: true} | {allow: false; status: 403; message: string; redirectTo?: string};
const ALLOW: AccessDecision = {allow: true};
const VERB: Record<AccessAction, string> = {view: 'view', add: 'add new items in', edit: 'edit', delete: 'delete from'};

/** The middleware's single decision for a restricted admin's request. */
export function decideAdminAccess(input: {pathname: string; method: string; referer?: string | null; claim: AccessClaim | null | undefined; superAdmin?: boolean}): AccessDecision {
  const {pathname, claim} = input;
  if (!input.superAdmin) {
    if (SUPER_ADMIN_ONLY_APIS.some(p => matchesPrefix(pathname, p))) return {allow: false, status: 403, message: 'Only a Super Admin can manage roles and access.'};
    if (SUPER_ADMIN_ONLY_PAGES.some(p => matchesPrefix(pathname, p))) return {allow: false, status: 403, message: 'Super Admin only', redirectTo: '/dashboard/admin'};
  }
  if (!claim || input.superAdmin) return ALLOW;
  const roleNote = `Your role "${claim.name}" does not allow this.`;
  if (pathname.startsWith('/api/')) {
    if (ALWAYS_ALLOWED_APIS.some(p => matchesPrefix(pathname, p))) return ALLOW;
    if (FULL_ACCESS_APIS.some(p => matchesPrefix(pathname, p))) return {allow: false, status: 403, message: `Only a full-access admin can do this. ${roleNote}`};
    const method = (input.method || 'GET').toUpperCase();
    const isRead = method === 'GET' || method === 'HEAD' || method === 'OPTIONS' || READ_ONLY_POSTS.some(p => matchesPrefix(pathname, p));
    const action: AccessAction = isRead ? 'view' : method === 'POST' ? 'add' : method === 'DELETE' ? 'delete' : 'edit';
    let section = sectionForApi(pathname);
    if (action === 'view') {
      if (!section || canAccess(claim, section.key, 'view')) return ALLOW;
      if (OPEN_READS.some(p => matchesPrefix(pathname, p))) return ALLOW;
      if (!PRIVATE_READ_PREFIXES.some(p => matchesPrefix(pathname, p))) return ALLOW;
      return {allow: false, status: 403, message: `You cannot view ${section.label}. ${roleNote}`};
    }
    // A change: decided by the API's own section, or else by the screen it was made from.
    if (!section && input.referer) {
      try { section = sectionForPage(new URL(input.referer).pathname); } catch { section = null; }
    }
    if (!section) return {allow: false, status: 403, message: `This change is not allowed for your role. ${roleNote}`};
    if (canAccess(claim, section.key, action)) return ALLOW;
    return {allow: false, status: 403, message: `You cannot ${VERB[action]} ${section.label}. ${roleNote}`};
  }
  if (FULL_ACCESS_PAGES.some(p => matchesPrefix(pathname, p))) return {allow: false, status: 403, message: 'Full-access admins only', redirectTo: '/dashboard/admin'};
  const section = sectionForPage(pathname);
  if (section && !canAccess(claim, section.key, 'view')) return {allow: false, status: 403, message: `No access to ${section.label}`, redirectTo: '/dashboard/admin'};
  return ALLOW;
}
