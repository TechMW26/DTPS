"use client";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

// In-app confirmation shown before a dietitian or health counselor is activated or deactivated.
export function StatusConfirmDialog({
  open,
  name,
  clientCount,
  deactivating,
  roleLabel,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  name: string;
  clientCount: number;
  deactivating: boolean;
  roleLabel: string;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const clients = `${clientCount} client${clientCount === 1 ? "" : "s"}`;
  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) onCancel(); }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{deactivating ? `Deactivate ${name}?` : `Activate ${name}?`}</DialogTitle>
          <DialogDescription>
            {deactivating
              ? `Are you sure you really want to deactivate this ${roleLabel}?`
              : `${name} will be able to log in and get clients again.`}
          </DialogDescription>
        </DialogHeader>

        {deactivating && (
          <div className={`rounded-lg border p-4 text-center ${clientCount ? "border-amber-200 bg-amber-50" : "border-gray-200 bg-gray-50"}`}>
            <p className="text-3xl font-semibold text-gray-900">{clientCount}</p>
            <p className="text-sm text-gray-600">total client{clientCount === 1 ? "" : "s"} with this {roleLabel}</p>
            {clientCount > 0 && (
              <p className="mt-2 text-sm text-amber-800">
                After you confirm, the transfer window opens so you can move these {clients} to other {roleLabel}s.
              </p>
            )}
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={onCancel}>Cancel</Button>
          <Button variant={deactivating ? "destructive" : "default"} onClick={onConfirm}>
            {deactivating ? (clientCount ? "Deactivate and transfer clients" : "Yes, deactivate") : "Yes, activate"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
