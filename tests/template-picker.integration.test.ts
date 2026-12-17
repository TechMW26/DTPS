import {listStaffTemplates} from '@/lib/db/repository/native-staff-templates';
import {NativeStaffClientError} from '@/lib/db/repository/native-staff-client';

// The plan "Select Diet Template" dialog lists summaries, then loads only the clicked template in full.
const ADMIN = '0'.repeat(24), DT1 = 'a'.repeat(24), DT2 = 'b'.repeat(24);
const T1 = '1'.repeat(24), T2 = '2'.repeat(24), T3 = '3'.repeat(24);
const days = (n: number) => Array.from({length: n}, (_, i) => ({day: i + 1, meals: {breakfast: {foodOptions: [{label: 'Poha', cal: '300'}]}}}));
let data: Record<string, Record<string, any>> = {};
const snap = (name: string, id: string, fields?: string[]) => {
  const full = data[name]?.[id];
  const row = full && fields ? Object.fromEntries(fields.filter(k => k in full).map(k => [k, full[k]])) : full;
  return {id, exists: Boolean(full), ref: {name, id}, data: () => row && {...row}, get: (k: string) => row?.[k]};
};
const db: any = {
  collection: (name: string) => {
    const query = (filters: any[], fields?: string[]): any => ({
      where: (field: string, operator: string, value: unknown) => query([...filters, {field, operator, value}], fields),
      select: (...picked: string[]) => query(filters, picked),
      get: async () => ({docs: Object.keys(data[name] || {}).filter(id => filters.every(f => data[name][id][f.field] === f.value)).map(id => snap(name, id, fields))}),
    });
    return {...query([]), doc: (id: string) => ({get: async () => snap(name, id)})};
  },
  getAll: async (...refs: any[]) => refs.filter(r => r && r.name).map(r => snap(r.name, r.id)),
};

beforeEach(() => {
  data = {
    users: {
      [ADMIN]: {role: 'admin', status: 'active'},
      [DT1]: {role: 'dietitian', status: 'active', firstName: 'Asha'},
      [DT2]: {role: 'dietitian', status: 'active', firstName: 'Bina'},
    },
    diettemplates: {
      [T1]: {name: 'Weight loss 30 days', category: 'weight-loss', isActive: true, createdBy: DT1, meals: days(30), createdAt: new Date('2026-12-01')},
      [T2]: {name: 'Thyroid', category: 'thyroid', isActive: true, createdBy: DT2, meals: days(7), createdAt: new Date('2026-12-02')},
      [T3]: {name: 'Old', category: 'custom', isActive: false, createdBy: DT1, meals: days(3), createdAt: new Date('2026-12-03')},
    },
  };
});
const q = (o: Record<string, string>) => new URLSearchParams(o);

describe('template picker', () => {
  it('lists names only, without the heavy days and meals', async () => {
    const out = await listStaffTemplates(db, 'diettemplates', {id: ADMIN, role: 'admin'}, q({summary: 'true', limit: '50', page: '1', skip: '0'}));
    expect(out.templates.map((t: any) => t.name)).toEqual(['Thyroid', 'Weight loss 30 days']);
    expect(out.templates.every((t: any) => t.meals === undefined)).toBe(true);
    expect(out.total).toBe(2);
  });

  it('loads one clicked template in full, in the same shape as before', async () => {
    const out = await listStaffTemplates(db, 'diettemplates', {id: ADMIN, role: 'admin'}, q({id: T1, limit: '1'}));
    expect(out.templates).toHaveLength(1);
    expect(out.templates[0]).toMatchObject({_id: T1, name: 'Weight loss 30 days', averageDailyCalories: 300, totalRecipes: 30});
    expect(out.templates[0].meals).toHaveLength(30);
  });

  it('keeps the same access rules for a single template', async () => {
    // A dietitian only gets their own diet templates, by id too.
    expect((await listStaffTemplates(db, 'diettemplates', {id: DT1, role: 'dietitian'}, q({id: T2, limit: '1'}))).templates).toEqual([]);
    expect((await listStaffTemplates(db, 'diettemplates', {id: DT1, role: 'dietitian'}, q({id: T1, limit: '1'}))).templates).toHaveLength(1);
    // Archived templates stay hidden.
    expect((await listStaffTemplates(db, 'diettemplates', {id: ADMIN, role: 'admin'}, q({id: T3, limit: '1'}))).templates).toEqual([]);
    await expect(listStaffTemplates(db, 'diettemplates', {id: ADMIN, role: 'admin'}, q({id: 'bad'}))).rejects.toBeInstanceOf(NativeStaffClientError);
  });
});
