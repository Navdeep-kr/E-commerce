"use client";

import React, { useEffect, useMemo } from "react";
import { useRouter } from "next/navigation";
import { X, ShoppingCart, Package, Headphones, Kanban, Plus, ArrowRight } from "lucide-react";

interface QuickCreateDialogProps {
  isOpen: boolean;
  onClose: () => void;
  orgSlug: string;
}

export function QuickCreateDialog({ isOpen, onClose, orgSlug }: QuickCreateDialogProps) {
  const router = useRouter();

  const items = useMemo(
    () => [
      {
        keyDigit: "1",
        title: "Manual Phone / B2B Order",
        description: "Draft custom order with customer lookup and immediate stock reservation",
        icon: ShoppingCart,
        href: `/${orgSlug}/orders/new`,
      },
      {
        keyDigit: "2",
        title: "New Product / Variant SKU",
        description: "Add title, price, cost of goods, and initial warehouse bin location",
        icon: Package,
        href: `/${orgSlug}/catalog`,
      },
      {
        keyDigit: "3",
        title: "Inbound Support Ticket",
        description: "Log customer email, phone inquiry, or return resolution request",
        icon: Headphones,
        href: `/${orgSlug}/support`,
      },
      {
        keyDigit: "4",
        title: "Warehouse Task or Recount",
        description: "Assign picking priority, stock discrepancy audit, or restock task",
        icon: Kanban,
        href: `/${orgSlug}/tasks`,
      },
    ],
    [orgSlug]
  );

  // Number shortcut listener inside modal
  useEffect(() => {
    if (!isOpen) return;

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        onClose();
        return;
      }
      const matched = items.find((i) => i.keyDigit === e.key);
      if (matched) {
        e.preventDefault();
        onClose();
        router.push(matched.href);
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose, router, items]);

  if (!isOpen) return null;

  function handleSelect(href: string) {
    onClose();
    router.push(href);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4 select-none animate-in fade-in-0 duration-150"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg rounded-2xl border border-black/10 bg-white p-5 shadow-2xl space-y-4 animate-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-black/[0.08] pb-3.5">
          <div className="flex items-center gap-2">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-black text-white">
              <Plus className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-black">Quick Create</h2>
              <p className="text-[11px] text-zinc-500">
                Choose an action or press a number key{" "}
                <kbd className="font-mono font-bold">1–4</kbd>
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-400 hover:text-black hover:bg-zinc-100 transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Options */}
        <div className="grid grid-cols-1 gap-2.5">
          {items.map((it, idx) => {
            const IconC = it.icon;
            return (
              <button
                key={idx}
                onClick={() => handleSelect(it.href)}
                className="flex items-center justify-between rounded-xl border border-black/[0.08] bg-zinc-50/60 p-3.5 text-left hover:border-black/30 hover:bg-white hover:shadow-sm transition-all group"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white border border-black/[0.08] text-black group-hover:bg-black group-hover:text-white transition-colors">
                    <IconC className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-black">{it.title}</div>
                    <div className="text-[11px] text-zinc-500 mt-0.5 truncate">
                      {it.description}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0 ml-3">
                  <kbd className="rounded-md border border-black/10 bg-white px-2 py-0.5 font-mono text-[10px] font-bold text-zinc-600 shadow-2xs group-hover:border-black/30">
                    {it.keyDigit}
                  </kbd>
                  <ArrowRight className="h-3.5 w-3.5 text-zinc-400 group-hover:text-black group-hover:translate-x-0.5 transition-all" />
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
