import {asList} from '@/lib/utils/as-list';
import {pdfSafeText} from '@/lib/diet-plan-pdf';

const commits: Array<{mutations: any[]; creates: any[]}> = [];
let todayRows: any[] = [];
let allRows: any[] = [];
jest.mock('@/lib/db/repository/native-plan-editor', () => ({
 NativePlanEditor: class {
  async hydrate(d: any) { return d; }
  async document() { return null; }
  async query(_c: string, clauses: unknown[]) { return clauses.length > 1 ? todayRows : allRows; }
  async commit(mutations: any[], creates: any[] = []) { commits.push({mutations, creates}); return true; }
 },
}));
jest.mock('@/lib/db/repository/native-user-documents', () => ({nativeUserRecordAccess: async () => ({actor: {role: 'dietitian'}})}));
import {writeNativeUserRecall} from '@/lib/db/repository/native-user-recall';

const meal = (mealType: string, food: string, hour = '8', meridian = 'AM') => ({mealType, hour, minute: '00', meridian, food});
beforeEach(() => { commits.length = 0; todayRows = []; allRows = []; });

describe('recall is not lost when saving on a new day', () => {
 it('keeps the earlier meals when one meal is saved and nothing exists for today', async () => {
  allRows = [
   {_id: 'old', userId: 'u1', date: new Date('2026-11-01'), meals: [{...meal('Breakfast', 'poha'), _id: 'm1'}, {...meal('Lunch', 'dal rice', '1', 'PM'), _id: 'm2'}]},
   {_id: 'older', userId: 'u1', date: new Date('2026-10-01'), meals: [{...meal('Dinner', 'old'), _id: 'm9'}]},
  ];
  await writeNativeUserRecall({} as any, 'd1', 'u1', meal('Dinner', 'khichdi', '8', 'PM'));
  const saved = commits[0].creates[0].data.meals;
  expect(saved.map((m: any) => [m.mealType, m.food])).toEqual([['Breakfast', 'poha'], ['Lunch', 'dal rice'], ['Dinner', 'khichdi']]);
  expect(saved[0]._id).toBe('m1');
 });
 it('edits today\'s recall as before when it exists', async () => {
  todayRows = [{_id: 'today', userId: 'u1', date: new Date(), meals: [{...meal('Breakfast', 'upma'), _id: 'm5'}]}];
  allRows = [{_id: 'old', userId: 'u1', date: new Date('2026-11-01'), meals: [{...meal('Lunch', 'should not appear', '1', 'PM'), _id: 'm2'}]}];
  await writeNativeUserRecall({} as any, 'd1', 'u1', meal('Breakfast', 'idli'));
  expect(commits[0].mutations[0].patch.meals.map((m: any) => m.food)).toEqual(['idli']);
 });
 it('a full-list save still replaces the list exactly', async () => {
  allRows = [{_id: 'old', userId: 'u1', date: new Date('2026-11-01'), meals: [{...meal('Breakfast', 'poha'), _id: 'm1'}]}];
  await writeNativeUserRecall({} as any, 'd1', 'u1', {meals: [meal('Breakfast', 'oats'), meal('Lunch', 'roti', '1', 'PM')]});
  const saved = commits[0].creates[0].data.meals;
  expect(saved.map((m: any) => m.food)).toEqual(['oats', 'roti']);
  expect(saved[0]._id).toBe('m1');
 });
 it('first recall ever still starts empty', async () => {
  await writeNativeUserRecall({} as any, 'd1', 'u1', meal('Breakfast', 'poha'));
  expect(commits[0].creates[0].data.meals.map((m: any) => m.food)).toEqual(['poha']);
 });
});

describe('asList', () => {
 it('reads arrays and old comma-separated text, and keeps missing as undefined', () => {
  expect(asList(['Thyroid', ' PCOD '])).toEqual(['Thyroid', 'PCOD']);
  expect(asList('Thyroid, PCOD,')).toEqual(['Thyroid', 'PCOD']);
  expect(asList([])).toEqual([]);
  expect(asList(undefined)).toBeUndefined();
  expect(asList(null)).toBeUndefined();
 });
});

describe('pdfSafeText', () => {
 it('removes emojis and markdown and swaps curly punctuation', () => {
  expect(pdfSafeText('\u{1F957} **Salad** \u2013 add lemon \u2705')).toBe('Salad - add lemon');
  expect(pdfSafeText('\u201CDrink water\u201D \u2022 2\uFE0F\u20E3 glasses\u2026')).toBe('"Drink water" - 2 glasses...');
  expect(pdfSafeText('## Notes\nEat on time')).toBe('Notes\nEat on time');
  expect(pdfSafeText('Dal, roti & sabzi (1 plate) 50%')).toBe('Dal, roti & sabzi (1 plate) 50%');
  expect(pdfSafeText(undefined)).toBe('');
 });
});
