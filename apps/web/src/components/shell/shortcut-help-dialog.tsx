'use client';

import React from 'react';
import { X, Keyboard, Navigation, Layers, Command } from 'lucide-react';

interface ShortcutHelpDialogProps {
  isOpen: boolean;
  onClose: () => void;
}

interface ShortcutItem {
  key: string;
  description: string;
}

interface ShortcutGroup {
  title: string;
  icon: React.ElementType;
  items: ShortcutItem[];
}

export function ShortcutHelpDialog({ isOpen, onClose }: ShortcutHelpDialogProps) {
  if (!isOpen) return null;

  const groups: ShortcutGroup[] = [
    {
      title: 'Global Navigation Chords (press sequentially)',
      icon: Navigation,
      items: [
        { key: 'g then t', description: 'Jump to Today Dashboard' },
        { key: 'g then o', description: 'Jump to Orders Management' },
        { key: 'g then i', description: 'Jump to Multi-Location Inventory' },
        { key: 'g then f', description: 'Jump to Fulfillment & Pack Station' },
        { key: 'g then c', description: 'Jump to Customer Directory' },
        { key: 'g then s', description: 'Jump to Customer Support Inbox' },
        { key: 'g then a', description: 'Jump to Operations AI Copilot' },
        { key: 'g then p', description: 'Jump to Purchasing & Suppliers' },
        { key: 'g then r', description: 'Jump to Executive Reports' },
        { key: 'g then k', description: 'Jump to Tasks & Kanban Board' },
      ],
    },
    {
      title: 'Overlays & Modals',
      icon: Command,
      items: [
        { key: 'Cmd / Ctrl + K', description: 'Toggle Global Command Palette & Omnisearch' },
        { key: 'n', description: 'Open Quick-Create menu (Order, SKU, Ticket, Task)' },
        { key: '?', description: 'Open this Keyboard Shortcuts Cheat Sheet' },
        { key: 'Esc', description: 'Dismiss any modal, slide-over drawer, or search' },
      ],
    },
    {
      title: 'Lists & In-Page Productivity',
      icon: Layers,
      items: [
        { key: '/', description: 'Focus table search filter' },
        { key: 'b', description: 'Launch warehouse Barcode Scanner' },
        { key: '↑ ↓', description: 'Navigate items in Command Palette' },
        { key: 'Enter', description: 'Execute selected command or open record' },
      ],
    },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4 select-none animate-in fade-in-0 duration-150"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-xl rounded-2xl border border-black/10 bg-white shadow-2xl overflow-hidden flex flex-col animate-in zoom-in-95 duration-150 max-h-[85vh]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-black/[0.08] px-5 py-4 bg-white">
          <div className="flex items-center gap-2.5">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-black text-white">
              <Keyboard className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-black">Keyboard Shortcuts</h2>
              <p className="text-[11px] text-zinc-500">
                Speed through storefront operations without touching your mouse.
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

        {/* Groups Content */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {groups.map((grp, gIdx) => {
            const GroupIcon = grp.icon;
            return (
              <div key={gIdx} className="space-y-2">
                <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                  <GroupIcon className="h-3.5 w-3.5" />
                  <span>{grp.title}</span>
                </div>

                <div className="rounded-xl border border-black/[0.06] bg-zinc-50/60 divide-y divide-black/[0.05] overflow-hidden">
                  {grp.items.map((it, idx) => (
                    <div
                      key={idx}
                      className="flex items-center justify-between px-3.5 py-2 text-xs"
                    >
                      <span className="text-zinc-700 font-medium">{it.description}</span>
                      <kbd className="rounded-md border border-black/10 bg-white px-2 py-0.5 font-mono text-[11px] font-bold text-black shadow-2xs">
                        {it.key}
                      </kbd>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-black/[0.08] bg-zinc-50/80 px-5 py-3 text-xs text-zinc-500">
          <span>Shortcuts are inactive while typing in input or text fields.</span>
          <button
            onClick={onClose}
            className="rounded-lg bg-black px-3.5 py-1.5 text-xs font-bold text-white hover:bg-zinc-800 transition-colors shadow-xs"
          >
            Got it
          </button>
        </div>
      </div>
    </div>
  );
}
