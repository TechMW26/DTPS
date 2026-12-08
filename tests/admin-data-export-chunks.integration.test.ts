import {NextRequest} from 'next/server';
import {getServerSession} from 'next-auth';

const docs = Array.from({length: 7}, (_, i) => ({id: `id${i}`, data: () => ({name: `User ${i}`, notes: i === 3 ? 'x'.repeat(40000) : 'ok', bad: i === 5})}));
jest.mock('@/lib/auth/config', () => ({authOptions: {}}));
jest.mock('@/lib/import/modelRegistry', () => ({modelRegistry: {getAll: () => []}}));
jest.mock('@/lib/db/repository/native-admin-audit', () => ({requireNativeAuditAdmin: async () => undefined}));
jest.mock('@/lib/db/repository/native-admin-data', () => ({
  nativeAdminCatalog: () => ({collection: 'users'}),
  nativeCatalogFields: () => [{path: 'name'}, {path: 'notes'}],
  safeNativeCatalogDocument: (_m: unknown, row: any) => ({_id: row._id, name: row.name, notes: row.notes}),
}));
jest.mock('@/lib/storage/native-document', () => ({
  hydrateNativeDocument: async (data: any) => { if (data.bad) throw new Error('blob missing'); return data; },
}));
jest.mock('@/lib/db/database', () => ({
  getNativeDatabase: () => ({
    collection: () => {
      const query = (start = 0, max = 1000): any => ({
        orderBy: () => query(start, max),
        limit: (n: number) => query(start, n),
        startAfter: (id: string) => query(docs.findIndex((d) => d.id === id) + 1, max),
        get: async () => { const slice = docs.slice(start, start + max); return {docs: slice, size: slice.length, empty: !slice.length}; },
      });
      return query();
    },
  }),
}));
import {GET} from '@/app/api/admin/data/export/route';

const call = async (qs: string) => (await GET(new NextRequest(`http://x/api/admin/data/export?model=User&download=true&chunk=1&${qs}`))).json();

describe('admin data export in pages', () => {
  beforeEach(() => {
    jest.mocked(getServerSession).mockResolvedValue({user: {id: 'admin1'}} as any);
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
  });
  it('walks every record page by page without skipping or repeating any', async () => {
    const seen: string[] = [];
    let after = '';
    let header = '';
    for (let i = 0; i < 10; i++) {
      const data = await call(`format=csv&limit=3${after ? `&after=${after}` : ''}`);
      expect(data.success).toBe(true);
      if (!after) header = data.header;
      seen.push(...data.lines.map((l: string) => l.split(',')[0]));
      if (!data.next) break;
      after = data.next;
    }
    expect(header).toBe('"_id","name","notes"\r\n');
    expect(seen).toEqual(docs.map((d) => `"${d.id}"`));
  });
  it('keeps going when one record has an unreadable stored file, and trims huge cells', async () => {
    const data = await call('format=csv&limit=10');
    expect(data.unreadable).toBe(1);
    expect(data.lines).toHaveLength(7);
    expect(data.lines[3]).toContain('...[truncated]');
    expect(data.lines[3].length).toBeLessThan(33000);
    expect(data.next).toBeNull();
  });
  it('returns JSON rows and rejects a bad cursor', async () => {
    const data = await call('format=json&limit=2');
    expect(data.rows.map((r: any) => r._id)).toEqual(['id0', 'id1']);
    expect(data.next).toBe('id1');
    const bad = await GET(new NextRequest('http://x/api/admin/data/export?model=User&download=true&chunk=1&after=../x'));
    expect(bad.status).toBe(400);
  });
});
