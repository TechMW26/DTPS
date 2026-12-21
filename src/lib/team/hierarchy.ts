// Team hierarchy (DTPS org chart). Pure functions, no database access.
//
// Every dietitian / health counselor keeps their login type. On top of it an admin can set:
//   position  - team_lead | asm | sales_head | service_hod | training_head (or none = member)
//   reportsTo - the staff member directly above them
// A person's team is everyone below them in the reportsTo tree, at any depth.
// One team lead never sees another team lead's people; a manager above both sees both teams.

export const TEAM_POSITIONS = ['team_lead', 'asm', 'sales_head', 'service_hod', 'training_head'] as const;
export type TeamPosition = (typeof TEAM_POSITIONS)[number];

export const POSITION_LABEL: Record<TeamPosition, string> = {
  team_lead: 'Team Lead',
  asm: 'ASM',
  sales_head: 'Sales Head',
  service_hod: 'Service HOD',
  training_head: 'Training',
};

export interface StaffNode {
  id: string;
  role: string;
  position?: string | null;
  reportsTo?: string | null;
  active?: boolean;
}

export const isTeamPosition = (value: unknown): value is TeamPosition =>
  typeof value === 'string' && (TEAM_POSITIONS as readonly string[]).includes(value);

/** Everyone below `rootId` in the reportsTo tree (not including the root). Safe against loops. */
export function teamBelow(staff: StaffNode[], rootId: string): string[] {
  const children = new Map<string, string[]>();
  for (const s of staff) {
    if (!s.reportsTo || s.reportsTo === s.id) continue;
    const list = children.get(s.reportsTo) || [];
    list.push(s.id);
    children.set(s.reportsTo, list);
  }
  const seen = new Set<string>([rootId]);
  const out: string[] = [];
  const queue = [...(children.get(rootId) || [])];
  while (queue.length) {
    const id = queue.shift()!;
    if (seen.has(id)) continue;
    seen.add(id);
    out.push(id);
    queue.push(...(children.get(id) || []));
  }
  return out;
}

/** True when making `userId` report to `managerId` would create a loop. */
export function wouldCreateLoop(staff: StaffNode[], userId: string, managerId: string | null): boolean {
  if (!managerId) return false;
  if (managerId === userId) return true;
  return teamBelow(staff, userId).includes(managerId);
}

export interface TeamScope {
  /** Staff ids this person may see (their whole team). Never includes themselves. */
  memberIds: string[];
  /** Team leads may change their team's clients; heads and training are view only. */
  canEdit: boolean;
  /** Training and admins see every dietitian and health counselor. */
  everyone: boolean;
}

/** Who a staff member can see, from their role and position. */
export function teamScopeOf(staff: StaffNode[], actor: StaffNode): TeamScope {
  const others = staff.filter((s) => s.id !== actor.id && s.active !== false);
  if (actor.role === 'admin' || actor.position === 'training_head') {
    return { memberIds: others.map((s) => s.id), canEdit: false, everyone: true };
  }
  if (!isTeamPosition(actor.position)) return { memberIds: [], canEdit: false, everyone: false };
  const active = new Set(others.map((s) => s.id));
  return {
    memberIds: teamBelow(staff, actor.id).filter((id) => active.has(id)),
    canEdit: actor.position === 'team_lead',
    everyone: false,
  };
}
