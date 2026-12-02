import {listStaffRecipes} from '@/lib/db/repository/native-staff-recipes';

type Recipe = Record<string, unknown> & {id: string};
const updatedAt = (ms: number) => ({toMillis: () => ms});
const recipes: Recipe[] = [
 {id: 'r1', name: 'Blueberry Smoothie', description: 'Fresh berries', uuid: '101', calories: 180, protein: 6, carbs: 30, fat: 3, servings: 1, servingSize: '1 glass', tags: ['breakfast'], allergens: ['dairy'], ingredients: [{name: 'blueberry'}, {name: 'milk'}], instructions: 'Blend it all', updatedAt: updatedAt(1)},
 {id: 'r2', name: 'Blue Lagoon Salad', description: 'Greens', uuid: '102', calories: 120, protein: 4, carbs: 12, fat: 5, servings: 2, tags: ['lunch'], allergens: [], ingredients: [{name: 'lettuce'}], instructions: 'Toss', updatedAt: updatedAt(2)},
 {id: 'r3', name: 'Paneer Tikka', description: 'Grilled', uuid: '103', calories: 300, protein: 18, carbs: 8, fat: 20, servings: 1, tags: ['dinner'], allergens: ['dairy'], ingredients: [{name: 'paneer'}], instructions: 'Grill', updatedAt: updatedAt(3)},
 {id: 'r4', name: 'Old Blue Cheese Toast', uuid: '104', calories: 250, protein: 9, carbs: 22, fat: 14, isActive: false, ingredients: [], updatedAt: updatedAt(4)},
];

function fakeDb() {
 const scans: string[][] = [];
 let fullReads = 0;
 const snapshot = (rows: Recipe[], fields?: string[]) => {
  const docs = rows.map(r => {
   const data = fields ? Object.fromEntries(Object.entries(r).filter(([k]) => fields.includes(k))) : {...r};
   delete (data as Record<string, unknown>).id;
   return {id: r.id, exists: true, ref: {id: r.id}, data: () => data, get: (k: string) => (data as Record<string, unknown>)[k]};
  });
  return {size: docs.length, docs};
 };
 const db = {
  collection: (name: string) => {
   if (name === 'users') return {doc: () => ({get: async () => ({exists: true, get: (k: string) => ({role: 'dietitian', status: 'active'} as Record<string, unknown>)[k]})})};
   let fields: string[] | undefined;
   const query = {select: (...f: string[]) => { fields = f; return query; }, get: async () => { scans.push(fields || []); return snapshot(recipes, fields); }};
   return query;
  },
  getAll: async (...refs: Array<{id: string}>) => { fullReads += refs.length; return snapshot(recipes.filter(r => refs.some(ref => ref.id === r.id))).docs; },
 };
 return {db: db as never, scans, fullReads: () => fullReads};
}
const params = (extra: Record<string, string>) => new URLSearchParams({limit: '20', page: '1', includeTotal: 'true', ...extra});
const fullScans = (scans: string[][]) => scans.filter(fields => fields.length > 1);

test('Food Database search returns light rows straight from a light scan', async () => {
 const {db, scans, fullReads} = fakeDb();
 const result = await listStaffRecipes(db, 'dietitian1', params({view: 'food-database', search: 'blue', sortBy: 'relevance'}));
 expect(result.recipes.map((r: Record<string, unknown>) => r.name)).toEqual(['Blue Lagoon Salad', 'Blueberry Smoothie']);
 expect(result.pagination.total).toBe(2);
 expect(result.recipes[1]).toEqual({_id: 'r1', name: 'Blueberry Smoothie', uuid: '101', servings: 1, servingSize: '1 glass', calories: 180, protein: 6, carbs: 30, fat: 3,
  nutrition: {calories: 180, protein: 6, carbs: 30, fat: 3}, flatNutrition: {calories: 180, protein: 6, carbs: 30, fat: 3}});
 expect(fullReads()).toBe(0); // no second read of the page, no per-recipe hydration
 expect(scans[0]).not.toContain('instructions');
 expect(scans[0]).toEqual(expect.arrayContaining(['name', 'ingredients', 'allergens', 'updatedAt']));
});

test('Food Database keeps the same search and client filters as the full list', async () => {
 const {db} = fakeDb();
 const filters = {search: 'blue', sortBy: 'relevance', excludeAllergens: 'dairy'};
 const light = await listStaffRecipes(db, 'dietitian1', params({view: 'food-database', ...filters}));
 const full = await listStaffRecipes(db, 'dietitian1', params(filters));
 expect(light.recipes.map((r: Record<string, unknown>) => r._id)).toEqual(['r2']);
 expect(full.recipes.map((r: Record<string, unknown>) => r._id)).toEqual(['r2']);
 const byIngredient = await listStaffRecipes(db, 'dietitian1', params({view: 'food-database', search: 'paneer'}));
 expect(byIngredient.recipes.map((r: Record<string, unknown>) => r._id)).toEqual(['r3']);
});

test('repeat searches reuse the cached scan instead of rescanning every recipe', async () => {
 const {db, scans} = fakeDb();
 await listStaffRecipes(db, 'dietitian1', params({view: 'food-database', search: 'blue'}));
 for (const term of ['blu', 'blue s', 'paneer', 'toast']) await listStaffRecipes(db, 'dietitian1', params({view: 'food-database', search: term}));
 expect(fullScans(scans)).toHaveLength(1);

 const list = fakeDb();
 await listStaffRecipes(list.db, 'admin1', params({}));
 await listStaffRecipes(list.db, 'admin1', params({search: 'blue'}));
 await listStaffRecipes(list.db, 'admin1', params({search: 'tikka'}));
 expect(fullScans(list.scans)).toHaveLength(1);
});
