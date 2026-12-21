import {teamBelow,teamScopeOf,wouldCreateLoop,type StaffNode} from '@/lib/team/hierarchy';

// Sales side from the DTPS hierarchy doc: Sales Head -> ASM -> Team Leads -> HCs.
const staff: StaffNode[] = [
  {id: 'head', role: 'health_counselor', position: 'sales_head'},
  {id: 'asm', role: 'health_counselor', position: 'asm', reportsTo: 'head'},
  {id: 'tlA', role: 'health_counselor', position: 'team_lead', reportsTo: 'asm'},
  {id: 'tlB', role: 'health_counselor', position: 'team_lead', reportsTo: 'asm'},
  {id: 'hc1', role: 'health_counselor', reportsTo: 'tlA'},
  {id: 'hc2', role: 'health_counselor', reportsTo: 'tlA'},
  {id: 'hc3', role: 'health_counselor', reportsTo: 'tlB'},
  {id: 'gone', role: 'health_counselor', reportsTo: 'tlA', active: false},
  {id: 'hod', role: 'dietitian', position: 'service_hod'},
  {id: 'dtl', role: 'dietitian', position: 'team_lead', reportsTo: 'hod'},
  {id: 'dt1', role: 'dietitian', reportsTo: 'dtl'},
  {id: 'trainer', role: 'dietitian', position: 'training_head'},
];
const scope = (id: string) => teamScopeOf(staff, staff.find(s => s.id === id)!);

test('a team lead sees only their own team and can edit it', () => {
  expect(scope('tlA')).toEqual({memberIds: ['hc1', 'hc2'], canEdit: true, everyone: false});
  expect(scope('tlB').memberIds).toEqual(['hc3']);
  expect(scope('tlA').memberIds).not.toContain('hc3');
});

test('a manager above two team leads sees both teams, view only', () => {
  expect(scope('asm').memberIds.sort()).toEqual(['hc1', 'hc2', 'hc3', 'tlA', 'tlB']);
  expect(scope('asm').canEdit).toBe(false);
  expect(scope('head').memberIds.sort()).toEqual(['asm', 'hc1', 'hc2', 'hc3', 'tlA', 'tlB']);
  expect(scope('head').memberIds).not.toContain('dt1');
  expect(scope('hod').memberIds.sort()).toEqual(['dt1', 'dtl']);
});

test('members without a position see no team; training and admin see everyone, view only', () => {
  expect(scope('hc1')).toEqual({memberIds: [], canEdit: false, everyone: false});
  const trainer = scope('trainer');
  expect(trainer.everyone).toBe(true);
  expect(trainer.canEdit).toBe(false);
  expect(trainer.memberIds).toContain('hc3');
  expect(trainer.memberIds).toContain('dt1');
  expect(trainer.memberIds).not.toContain('gone');
  expect(teamScopeOf(staff, {id: 'admin', role: 'admin'}).memberIds).toHaveLength(11);
});

test('inactive staff are hidden and loops never hang or leak', () => {
  expect(scope('tlA').memberIds).not.toContain('gone');
  const looped: StaffNode[] = [{id: 'a', role: 'dietitian', position: 'team_lead', reportsTo: 'b'}, {id: 'b', role: 'dietitian', position: 'team_lead', reportsTo: 'a'}];
  expect(teamBelow(looped, 'a')).toEqual(['b']);
});

test('nobody can report to someone in their own team', () => {
  expect(wouldCreateLoop(staff, 'asm', 'hc1')).toBe(true);
  expect(wouldCreateLoop(staff, 'tlA', 'tlA')).toBe(true);
  expect(wouldCreateLoop(staff, 'hc1', 'tlB')).toBe(false);
  expect(wouldCreateLoop(staff, 'hc1', null)).toBe(false);
});
