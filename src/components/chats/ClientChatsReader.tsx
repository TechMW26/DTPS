'use client';

import { useEffect, useRef, useState } from 'react';
import { MessageCircle, Paperclip, Search } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

type Team = 'dietitian' | 'health_counselor';
export interface ClientHit { _id: string; firstName?: string; lastName?: string; clientId?: string; phone?: string; email?: string }
interface Person { _id: string; firstName?: string; lastName?: string; role?: string }
interface Attachment { url: string; filename?: string; mimeType?: string }
interface ChatMessage { _id: string; content?: string; type?: string; attachments?: Attachment[]; createdAt: string; sender: Person | null; receiver: Person | null }
interface ChatPage { messages: ChatMessage[]; total: number; pagination: { page: number; hasMore: boolean } }

const TABS: Array<{ value: Team; label: string }> = [
  { value: 'dietitian', label: 'Dietitian chats' },
  { value: 'health_counselor', label: 'Health counselor chats' },
];
const nameOf = (p?: Person | ClientHit | null) => [p?.firstName, p?.lastName].filter(Boolean).join(' ') || 'Unknown';
const when = (iso: string) => new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

export interface ClientChatsReaderProps {
  title: string;
  intro: string;
  /** Clients matching the search term. Called only when the term has at least minChars characters. */
  searchClients: (term: string, signal: AbortSignal) => Promise<ClientHit[]>;
  /** Read-only chat endpoint for one client. */
  chatUrl: (clientId: string) => string;
  minChars?: number;
  searchHint?: string;
}

/** Read-only: pick a client and read their chats with dietitians and health counselors. Used by Admin (any client) and RM (own clients). */
export function ClientChatsReader({ title, intro, searchClients, chatUrl, minChars = 2, searchHint = 'Search by name, phone, email or client ID.' }: ClientChatsReaderProps) {
  const [search, setSearch] = useState('');
  const [hits, setHits] = useState<ClientHit[]>([]);
  const [searching, setSearching] = useState(false);
  const [client, setClient] = useState<ClientHit | null>(null);
  const [team, setTeam] = useState<Team>('dietitian');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const bottom = useRef<HTMLDivElement>(null);

  // Client search (debounced).
  useEffect(() => {
    const term = search.trim();
    if (term.length < minChars) { setHits([]); return; }
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        setHits(await searchClients(term, controller.signal));
      } catch { /* aborted */ } finally { setSearching(false); }
    }, 300);
    return () => { clearTimeout(timer); controller.abort(); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search, minChars]);

  async function load(next: number, replace: boolean) {
    if (!client) return;
    setLoading(true); setError('');
    try {
      const res = await fetch(`${chatUrl(client._id)}?${new URLSearchParams({ with: team, page: String(next), limit: '100' })}`);
      const body: ChatPage & { error?: string } = await res.json().catch(() => ({} as any));
      if (!res.ok) throw new Error(body.error || 'Unable to load the chat');
      setMessages(prev => replace ? body.messages : [...body.messages, ...prev]);
      setPage(next); setHasMore(body.pagination.hasMore); setTotal(body.total);
      if (replace) setTimeout(() => bottom.current?.scrollIntoView({ block: 'end' }), 0);
    } catch (e: any) { setError(e?.message || 'Unable to load the chat'); } finally { setLoading(false); }
  }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (client) { setMessages([]); load(1, true); } }, [client, team]);

  return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">{title}</h1>
          <p className="text-sm text-gray-600">{intro}</p>
        </div>

        <div className="grid gap-6 lg:grid-cols-[320px_1fr]">
          <Card className="h-fit">
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Find a client</CardTitle>
              <CardDescription>{searchHint}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                <Input aria-label="Search clients" className="pl-9" placeholder={minChars > 0 ? `Type at least ${minChars} letters` : 'Search your clients'} value={search} onChange={(e) => setSearch(e.target.value)} />
              </div>
              {searching && <p className="text-xs text-gray-500">Searching...</p>}
              {!searching && search.trim().length >= minChars && hits.length === 0 && <p className="text-xs text-gray-500">No clients found.</p>}
              <ul className="max-h-[55vh] divide-y overflow-auto rounded-lg border empty:hidden">
                {hits.map(h => (
                  <li key={h._id}>
                    <button type="button" onClick={() => setClient(h)}
                      className={`w-full px-3 py-2 text-left hover:bg-gray-50 ${client?._id === h._id ? 'bg-green-50' : ''}`}>
                      <p className="text-sm font-medium text-gray-900">{nameOf(h)}</p>
                      <p className="text-xs text-gray-500">{[h.clientId, h.phone, h.email].filter(Boolean).join(' | ')}</p>
                    </button>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">{client ? `${nameOf(client)}${client.clientId ? ` (${client.clientId})` : ''}` : 'Chats'}</CardTitle>
              <CardDescription>{client ? `${total} message${total === 1 ? '' : 's'}` : 'Pick a client to see their chats.'}</CardDescription>
            </CardHeader>
            <CardContent>
              {client && (
                <div role="tablist" aria-label="Chat type" className="mb-4 inline-flex rounded-lg border bg-gray-50 p-1">
                  {TABS.map(t => (
                    <button key={t.value} type="button" role="tab" aria-selected={team === t.value} onClick={() => setTeam(t.value)}
                      className={`rounded-md px-3 py-1.5 text-sm font-medium ${team === t.value ? 'bg-white text-green-700 shadow-sm' : 'text-gray-600 hover:text-gray-900'}`}>
                      {t.label}
                    </button>
                  ))}
                </div>
              )}
              {!client ? (
                <div className="flex flex-col items-center py-16 text-center text-gray-500">
                  <MessageCircle className="mb-3 h-10 w-10 text-gray-300" />
                  <p className="text-sm">Pick a client on the left.</p>
                </div>
              ) : error ? (
                <p className="py-10 text-center text-sm text-red-600">{error}</p>
              ) : (
                <div className="max-h-[65vh] space-y-3 overflow-auto rounded-lg bg-[#f5f5f5] p-4" aria-label="Chat messages">
                  {hasMore && (
                    <div className="flex justify-center">
                      <Button variant="outline" size="sm" disabled={loading} onClick={() => load(page + 1, false)}>Load older messages</Button>
                    </div>
                  )}
                  {loading && !messages.length && <p className="py-10 text-center text-sm text-gray-500">Loading chat...</p>}
                  {!loading && !messages.length && <p className="py-10 text-center text-sm text-gray-500">No {team === 'dietitian' ? 'dietitian' : 'health counselor'} chats for this client.</p>}
                  {messages.map(m => {
                    const fromClient = m.sender?._id === client._id;
                    return (
                      <div key={m._id} className={`flex ${fromClient ? 'justify-start' : 'justify-end'}`}>
                        <div className={`max-w-[75%] rounded-2xl px-3 py-2 text-sm shadow-sm ${fromClient ? 'rounded-tl-sm bg-white text-gray-900' : 'rounded-tr-sm bg-[#DCF8C6] text-gray-900'}`}>
                          <p className="mb-0.5 text-[11px] font-semibold text-gray-600">{nameOf(m.sender)}{fromClient ? ' (client)' : ` \u2192 ${nameOf(m.receiver)}`}</p>
                          {(m.attachments || []).map((a, i) => (a.mimeType || '').startsWith('image/') || m.type === 'image' ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <a key={i} href={a.url} target="_blank" rel="noreferrer"><img src={a.url} alt={a.filename || 'Image'} className="mb-1 max-h-60 rounded-lg" /></a>
                          ) : (
                            <a key={i} href={a.url} target="_blank" rel="noreferrer" className="mb-1 flex items-center gap-1 text-blue-700 underline"><Paperclip className="h-3.5 w-3.5" />{a.filename || 'Attachment'}</a>
                          ))}
                          {m.content && <p className="whitespace-pre-wrap break-words">{m.content}</p>}
                          <p className="mt-1 text-right text-[10px] text-gray-500">{when(m.createdAt)}</p>
                        </div>
                      </div>
                    );
                  })}
                  <div ref={bottom} />
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
  );
}
