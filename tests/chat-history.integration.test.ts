import {listNativeClientMessages, listAdminClientChat} from '@/lib/db/repository/native-messages';
import {listNativeConversations, nativeConversationKey} from '@/lib/db/repository/native-conversations';
import {lookupNativeFile} from '@/lib/db/repository/native-media';

// Small in-memory stand-in for the database: equality, in, array-contains(-any), Filter.or/and.
let data: Record<string, Record<string, any>> = {};
const test = (r: any, f: any): boolean => {
  if (f.operator === 'OR') return f.filters.some((x: any) => test(r, x));
  if (f.operator === 'AND') return f.filters.every((x: any) => test(r, x));
  const v = r?.[f.field];
  if (f.operator === 'in') return f.value.includes(v);
  if (f.operator === 'array-contains') return Array.isArray(v) && v.includes(f.value);
  if (f.operator === '>=') return v != null && v >= f.value;
  if (f.operator === 'array-contains-any') return Array.isArray(v) && v.some((x: any) => f.value.includes(x));
  return v === f.value;
};
const writes: Array<[string, string, any]> = [];
const ref = (name: string, id: string): any => ({
  id, path: `${name}/${id}`,
  get: async () => snap(name, id),
  update: async (patch: any) => { writes.push([name, id, patch]); data[name][id] = {...data[name][id], ...patch}; },
  set: async (row: any) => { writes.push([name, id, row]); (data[name] ||= {})[id] = row; },
});
function snap(name: string, id: string) {
  const row = data[name]?.[id];
  return {id, ref: ref(name, id), exists: Boolean(row), data: () => row && {...row}, get: (k: string) => k.split('.').reduce((o: any, p) => o?.[p], row)};
}
const query = (name: string, filters: any[], lim = Infinity, after?: string): any => ({
  where: (f: any, op?: string, v?: unknown) => query(name, [...filters, typeof f === 'object' ? f : {field: f, operator: op, value: v}], lim, after),
  select: () => query(name, filters, lim, after),
  orderBy: () => query(name, filters, lim, after),
  limit: (n: number) => query(name, filters, n, after),
  startAfter: (doc: any) => query(name, filters, lim, doc.id),
  count: () => ({get: async () => { const {size} = await query(name, filters).get(); return {data: () => ({count: size})}; }}),
  get: async () => {
    let ids = Object.keys(data[name] || {}).filter(id => filters.every(f => test(data[name][id], f))).sort();
    if (after) ids = ids.slice(ids.indexOf(after) + 1);
    const docs = ids.slice(0, lim).map(id => snap(name, id));
    return {docs, empty: !docs.length, size: docs.length};
  },
});
const db: any = {
  collection: (name: string) => ({...query(name, []), doc: (id: string) => ref(name, id)}),
  getAll: async (...refs: any[]) => refs.filter(r => r && r.path).map(r => snap(r.path.split('/')[0], r.id)),
  runTransaction: async (fn: any) => fn({getAll: db.getAll, get: (r: any) => r.get(), update: (r: any, p: any) => r.update(p), set: (r: any, v: any) => r.set(v)}),
};

const hex = (c: string) => c.repeat(24);
const ADMIN = hex('0'), OLD_DT = hex('1'), NEW_DT = hex('2'), SEC_DT = hex('3'), HC = hex('4'), OTHER_DT = hex('5'), CLIENT = hex('9'), OTHER_CLIENT = hex('8');
const msg = (n: number, sender: string, receiver: string, extra: any = {}) => ({sender, receiver, content: `m${n}`, type: 'text', isRead: false, createdAt: new Date(Date.UTC(2026, 10, n)), ...extra});
const id = (n: number) => n.toString(16).padStart(24, 'a');

beforeEach(() => {
  writes.length = 0;
  data = {
    users: {
      [ADMIN]: {role: 'admin', status: 'active', firstName: 'Ad'},
      [OLD_DT]: {role: 'dietitian', status: 'active', firstName: 'Old'},
      [NEW_DT]: {role: 'dietitian', status: 'active', firstName: 'New'},
      [SEC_DT]: {role: 'dietitian', status: 'active', firstName: 'Sec'},
      [OTHER_DT]: {role: 'dietitian', status: 'active', firstName: 'Other'},
      [HC]: {role: 'health_counselor', status: 'active', firstName: 'Hc'},
      // Moved from OLD_DT to NEW_DT; SEC_DT is a secondary dietitian.
      [CLIENT]: {role: 'client', status: 'active', firstName: 'Cli', assignedDietitian: NEW_DT, assignedDietitians: [SEC_DT], assignedHealthCounselor: HC},
      [OTHER_CLIENT]: {role: 'client', status: 'active', assignedDietitian: OTHER_DT},
    },
    messages: {
      [id(1)]: msg(1, CLIENT, OLD_DT),
      [id(2)]: msg(2, OLD_DT, CLIENT, {attachments: [{url: `/api/files/${hex('f')}`, fileId: hex('f'), filename: 'plan.pdf', mimeType: 'application/pdf'}]}),
      [id(3)]: msg(3, CLIENT, HC),
      [id(4)]: msg(4, CLIENT, OLD_DT, {deletedAt: new Date()}),
      [id(5)]: msg(5, NEW_DT, CLIENT),
      [id(6)]: msg(6, CLIENT, NEW_DT),
      [id(7)]: msg(7, OTHER_CLIENT, OTHER_DT),
    },
    files: {[hex('f')]: {uploadedBy: OLD_DT, originalName: 'plan.pdf', mimeType: 'application/pdf', storage: 'vercel-blob', imageKitUrl: 'https://x.public.blob.vercel-storage.com/plan.pdf'}},
    _nativeMessageMedia: {[id(2) + '-0']: {messageId: id(2), participants: [OLD_DT, CLIENT], fileId: hex('f'), url: `/api/files/${hex('f')}`}},
    _nativeMigrationState: {conversations: {complete: true}},
    _nativeConversations: {
      [nativeConversationKey(CLIENT, OLD_DT)]: {userIds: [CLIENT, OLD_DT].sort(), lastMessageId: id(2), updatedAt: new Date(Date.UTC(2026, 10, 2))},
      [nativeConversationKey(CLIENT, HC)]: {userIds: [CLIENT, HC].sort(), lastMessageId: id(3), updatedAt: new Date(Date.UTC(2026, 10, 3))},
      [nativeConversationKey(OTHER_CLIENT, OTHER_DT)]: {userIds: [OTHER_CLIENT, OTHER_DT].sort(), lastMessageId: id(7), updatedAt: new Date(Date.UTC(2026, 10, 7))},
    },
  };
});

const contents = (page: any) => page.messages.map((m: any) => m.content);
const find = (page: any, text: string): any => page.messages.find((m: any) => m.content === text);

describe('chat history stays with the client', () => {
  it('a new dietitian sees the earlier dietitian chats, but not health counselor chats', async () => {
    const page = await listNativeClientMessages(db, NEW_DT, CLIENT, 1, 50, true);
    expect(contents(page)).toEqual(['m1', 'm2', 'm5', 'm6']); // oldest first, deleted m4 left out, HC m3 left out
    expect(page.total).toBe(4);
    const fromOld = find(page, 'm2');
    expect(fromOld.byColleague).toBe(true);
    expect(fromOld.sender).toMatchObject({_id: OLD_DT, firstName: 'Old'});
    expect(find(page, 'm5').byColleague).toBeUndefined();
    // Only messages sent to the viewer are marked read.
    expect(writes.map(w => w[1])).toEqual([id(6)]);
  });

  it('pages from the newest end', async () => {
    const first = await listNativeClientMessages(db, NEW_DT, CLIENT, 1, 2, true);
    expect(contents(first)).toEqual(['m5', 'm6']);
    expect(first.pagination).toMatchObject({hasMore: true, total: 4});
    expect(contents(await listNativeClientMessages(db, NEW_DT, CLIENT, 2, 2, true))).toEqual(['m1', 'm2']);
  });

  it('a secondary dietitian sees it too; a health counselor sees only health counselor chats', async () => {
    expect(contents(await listNativeClientMessages(db, SEC_DT, CLIENT, 1, 50, true))).toEqual(['m1', 'm2', 'm5', 'm6']);
    expect(contents(await listNativeClientMessages(db, HC, CLIENT, 1, 50, true))).toEqual(['m3']);
  });

  it('a dietitian who is not on the client team keeps the old one-to-one view', async () => {
    expect(contents(await listNativeClientMessages(db, OTHER_DT, CLIENT, 1, 50, true))).toEqual([]);
    expect(contents(await listNativeClientMessages(db, OLD_DT, CLIENT, 1, 50, true)).sort()).toEqual(['m1', 'm2']); // only their own pair
  });

  it('the new dietitian gets the client in their chat list, the HC chat stays out', async () => {
    const list = await listNativeConversations(db, NEW_DT);
    expect(list.map((c: any) => c.user._id)).toEqual([CLIENT]);
    const secondary = await listNativeConversations(db, SEC_DT);
    expect(secondary).toHaveLength(1);
    // Newest team chat: the new dietitian's chat (indexed when their list was opened above).
    expect(secondary[0].lastMessage.content).toBe('m6');
    expect(await listNativeConversations(db, OTHER_DT)).toHaveLength(1); // only their own client
  });

  it('a secondary dietitian sees the earlier chat in the list before anyone else replied', async () => {
    const list = await listNativeConversations(db, SEC_DT);
    expect(list.map((c: any) => [c.user._id, c.lastMessage.content])).toEqual([[CLIENT, 'm2']]);
  });

  it('the new and secondary dietitians can open earlier attachments; others cannot', async () => {
    const file = hex('f');
    expect(await lookupNativeFile(db, file, {id: NEW_DT, role: 'dietitian'})).toMatchObject({originalName: 'plan.pdf'});
    expect(await lookupNativeFile(db, file, {id: SEC_DT, role: 'dietitian'})).toMatchObject({originalName: 'plan.pdf'});
    expect(await lookupNativeFile(db, file, {id: OTHER_DT, role: 'dietitian'})).toBeNull();
    expect(await lookupNativeFile(db, file, {id: HC, role: 'health_counselor'})).toBeNull();
  });
});

describe('admin chat viewer', () => {
  it('shows a client chats with all dietitians or all health counselors, read-only', async () => {
    const dt = await listAdminClientChat(db, ADMIN, CLIENT, 'dietitian', 1, 50);
    expect(contents(dt)).toEqual(['m1', 'm2', 'm5', 'm6']);
    expect(dt.client).toMatchObject({_id: CLIENT, current: {primary: NEW_DT, secondary: [SEC_DT]}});
    expect(contents(await listAdminClientChat(db, ADMIN, CLIENT, 'health_counselor', 1, 50))).toEqual(['m3']);
    expect(writes).toEqual([]); // nothing is marked read
  });

  it('is for admins only and checks the client', async () => {
    await expect(listAdminClientChat(db, NEW_DT, CLIENT, 'dietitian', 1, 50)).rejects.toMatchObject({status: 403});
    await expect(listAdminClientChat(db, ADMIN, OLD_DT, 'dietitian', 1, 50)).rejects.toMatchObject({status: 404});
    await expect(listAdminClientChat(db, ADMIN, 'nope', 'dietitian', 1, 50)).rejects.toMatchObject({status: 400});
  });
});
