"use client";

import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

interface TransferClient {
  _id: string;
  name: string;
  clientCode: string;
  clientStatus: string;
  isPrimary: boolean;
}
interface TransferTarget {
  _id: string;
  name: string;
  email: string;
}
interface TransferOptions {
  staff: { _id: string; name: string; role: "dietitian" | "health_counselor"; status: string };
  clients: TransferClient[];
  targets: TransferTarget[];
}

// The server moves at most this many clients per request, so no request runs long.
const BATCH = 25;

export function BulkTransferDialog({
  staffId,
  open,
  onOpenChange,
  onDone,
  intro,
}: {
  staffId: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDone?: () => void;
  intro?: string;
}) {
  const [options, setOptions] = useState<TransferOptions | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [toId, setToId] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState("");
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [failed, setFailed] = useState<Array<{ clientId: string; error: string }>>([]);
  const [lastMove, setLastMove] = useState("");

  useEffect(() => {
    if (!open || !staffId) return;
    let cancelled = false;
    setOptions(null); setLoadError(""); setToId(""); setSearch(""); setFailed([]); setLastMove(""); setProgress({ done: 0, total: 0 });
    setLoading(true);
    fetch(`/api/admin/staff/${staffId}/transfer`)
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || "Unable to load clients");
        if (cancelled) return;
        setOptions(data);
        // Nothing is picked up front: the admin ticks one client, several, or "Select all".
        setSelected(new Set());
      })
      .catch((e) => { if (!cancelled) setLoadError(e?.message || "Unable to load clients"); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [open, staffId]);

  const roleLabel = options?.staff.role === "health_counselor" ? "health counselor" : "dietitian";
  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = options?.clients || [];
    return q ? list.filter((c) => c.name.toLowerCase().includes(q) || c.clientCode.toLowerCase().includes(q)) : list;
  }, [options, search]);
  const nameOf = (id: string) => options?.clients.find((c) => c._id === id);
  const allVisibleSelected = visible.length > 0 && visible.every((c) => selected.has(c._id));

  function toggle(id: string) {
    setSelected((prev) => { const next = new Set(prev); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  }
  function toggleAllVisible() {
    setSelected((prev) => {
      const next = new Set(prev);
      for (const c of visible) { if (allVisibleSelected) next.delete(c._id); else next.add(c._id); }
      return next;
    });
  }

  async function runTransfer() {
    if (!options || !staffId || !toId || selected.size === 0) return;
    const target = options.targets.find((t) => t._id === toId);
    if (!confirm(`Transfer ${selected.size} client${selected.size === 1 ? "" : "s"} from ${options.staff.name} to ${target?.name}?`)) return;
    const ids = options.clients.map((c) => c._id).filter((id) => selected.has(id));
    setRunning(true); setFailed([]); setLastMove(""); setProgress({ done: 0, total: ids.length });
    const moved: string[] = [];
    const errors: Array<{ clientId: string; error: string }> = [];
    for (let i = 0; i < ids.length; i += BATCH) {
      const batch = ids.slice(i, i + BATCH);
      try {
        const res = await fetch(`/api/admin/staff/${staffId}/transfer`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ toId, clientIds: batch }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          // A whole-batch error (wrong target, permission) will repeat for every batch: stop here.
          for (const id of ids.slice(i)) errors.push({ clientId: id, error: data.error || "Transfer failed" });
          break;
        }
        moved.push(...(data.transferred || []));
        errors.push(...(data.failed || []));
      } catch {
        for (const id of batch) errors.push({ clientId: id, error: "Network error. Please try again." });
      }
      setProgress({ done: Math.min(i + BATCH, ids.length), total: ids.length });
    }
    setRunning(false);
    setFailed(errors);
    if (moved.length) toast.success(`${moved.length} client${moved.length === 1 ? "" : "s"} transferred to ${target?.name}`);
    if (errors.length) toast.error(`${errors.length} client${errors.length === 1 ? "" : "s"} could not be transferred`);
    // Moved clients leave the list; the rest stay, so the next ones can go to a different person.
    const remaining = options.clients.filter((c) => !moved.includes(c._id));
    setOptions((prev) => prev ? { ...prev, clients: prev.clients.filter((c) => !moved.includes(c._id)) } : prev);
    setSelected(new Set(errors.map((e) => e.clientId)));
    setToId("");
    if (moved.length) setLastMove(`${moved.length} client${moved.length === 1 ? "" : "s"} moved to ${target?.name}.`);
    if (moved.length) onDone?.();
    if (!errors.length && remaining.length === 0) onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!running) onOpenChange(next); }}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Transfer clients{options ? ` from ${options.staff.name}` : ""}</DialogTitle>
          <DialogDescription>
            {intro || `Tick one client, several, or Select all, then choose who they go to. You can send different clients to different ${roleLabel}s, one group at a time.`} Primary stays primary, secondary stays secondary.
          </DialogDescription>
        </DialogHeader>

        {loading && <p className="text-sm text-gray-500 py-6 text-center">Loading clients...</p>}
        {loadError && <p className="text-sm text-red-600 py-4">{loadError}</p>}

        {options && !loading && (
          options.clients.length === 0 ? (
            <p className="text-sm text-gray-600 py-6 text-center">No clients are assigned to {options.staff.name}.</p>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <Input placeholder="Search client name or ID" value={search} onChange={(e) => setSearch(e.target.value)} disabled={running} />
                <Button type="button" variant="outline" size="sm" onClick={toggleAllVisible} disabled={running || visible.length === 0}>
                  {allVisibleSelected ? "Unselect all" : "Select all"}
                </Button>
              </div>

              <div className="border rounded-md max-h-72 overflow-y-auto divide-y">
                {visible.map((c) => (
                  <label key={c._id} className="flex items-center gap-3 px-3 py-2 text-sm cursor-pointer hover:bg-gray-50">
                    <input type="checkbox" checked={selected.has(c._id)} onChange={() => toggle(c._id)} disabled={running} aria-label={`Select ${c.name}`} />
                    <span className="flex-1">{c.name} {c.clientCode && <span className="text-gray-500">({c.clientCode})</span>}</span>
                    <span className="text-xs text-gray-500">{c.isPrimary ? "Primary" : "Secondary"}</span>
                    {c.clientStatus && <span className="text-xs rounded-full bg-gray-100 px-2 py-0.5 text-gray-600">{c.clientStatus}</span>}
                  </label>
                ))}
              </div>
              <p className="text-xs text-gray-500">{selected.size} of {options.clients.length} clients selected</p>

              {lastMove && !running && <p className="text-sm text-emerald-700">{lastMove} Select more clients to move them too.</p>}

              {selected.size > 0 && (
                <div>
                  <label className="text-sm text-gray-600">Transfer the {selected.size} selected client{selected.size === 1 ? "" : "s"} to</label>
                  <Select value={toId} onValueChange={setToId} disabled={running}>
                    <SelectTrigger><SelectValue placeholder={`Select active ${roleLabel}`} /></SelectTrigger>
                    <SelectContent>
                      {options.targets.map((t) => (
                        <SelectItem key={t._id} value={t._id}>{t.name}{t.email ? ` (${t.email})` : ""}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}

              {running && (
                <div role="status" className="text-sm text-gray-700">
                  Transferring... {progress.done} of {progress.total}
                  <div className="mt-1 h-2 rounded bg-gray-100">
                    <div className="h-2 rounded bg-emerald-600" style={{ width: `${progress.total ? (progress.done / progress.total) * 100 : 0}%` }} />
                  </div>
                </div>
              )}

              {failed.length > 0 && !running && (
                <div className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700 max-h-32 overflow-y-auto">
                  <p className="font-medium">These clients were not transferred (still selected, you can retry):</p>
                  <ul className="list-disc pl-5">
                    {failed.map((f) => <li key={f.clientId}>{nameOf(f.clientId)?.name || f.clientId}: {f.error}</li>)}
                  </ul>
                </div>
              )}
            </div>
          )
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={running}>Close</Button>
          {options && options.clients.length > 0 && (
            <Button onClick={runTransfer} disabled={running || !toId || selected.size === 0}>
              {running ? "Transferring..." : `Transfer ${selected.size} client${selected.size === 1 ? "" : "s"}`}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
