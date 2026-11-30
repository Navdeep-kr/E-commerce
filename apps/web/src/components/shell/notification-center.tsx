'use client';

import React, { useState } from 'react';
import { X, Bell, AlertTriangle, CheckCircle, Package, Clock, ShoppingCart, Boxes, DollarSign } from 'lucide-react';

interface NotificationCenterProps {
  isOpen: boolean;
  onClose: () => void;
}

interface NotificationItem {
  id: string;
  title: string;
  message: string;
  time: string;
  type: 'order' | 'inventory' | 'payment' | 'task';
  unread: boolean;
}

const INITIAL_NOTIFICATIONS: NotificationItem[] = [
  {
    id: 'notif-1',
    title: 'High-Risk Order Auto-Held',
    message: 'Order #ORD-10892 ($420.00) flagged for billing address mismatch.',
    time: '5m ago',
    type: 'order',
    unread: true,
  },
  {
    id: 'notif-2',
    title: 'Low Stock Alert',
    message: 'SKU "HOODIE-BLK-XL" fell below reorder threshold (3 units left).',
    time: '24m ago',
    type: 'inventory',
    unread: true,
  },
  {
    id: 'notif-3',
    title: 'SLA Breach Warning',
    message: 'Ticket #TK-2041 waiting on first response for 3h 45m.',
    time: '1h ago',
    type: 'task',
    unread: true,
  },
  {
    id: 'notif-4',
    title: 'Payment Reconciliation Complete',
    message: 'Stripe payout ($14,250.00) matched with 128 orders with $0 variance.',
    time: '4h ago',
    type: 'payment',
    unread: false,
  },
];

export function NotificationCenter({ isOpen, onClose }: NotificationCenterProps) {
  const [notifications, setNotifications] = useState<NotificationItem[]>(INITIAL_NOTIFICATIONS);

  if (!isOpen) return null;

  function markAllRead() {
    setNotifications((prev) => prev.map((n) => ({ ...n, unread: false })));
  }

  function dismiss(id: string) {
    setNotifications((prev) => prev.filter((n) => n.id !== id));
  }

  const unreadCount = notifications.filter((n) => n.unread).length;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-xs select-none animate-in fade-in-0 duration-150"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex h-full w-full max-w-sm flex-col border-l border-black/10 bg-white shadow-2xl animate-in slide-in-from-right duration-200">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-black/[0.08] p-4 bg-white">
          <div className="flex items-center gap-2">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-black text-white">
              <Bell className="h-4 w-4" />
            </div>
            <h2 className="text-sm font-bold text-black">Notifications</h2>
            {unreadCount > 0 && (
              <span className="rounded-full bg-rose-500 px-2 py-0.5 text-[10px] font-bold text-white">
                {unreadCount}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {unreadCount > 0 && (
              <button
                onClick={markAllRead}
                className="text-xs font-semibold text-zinc-500 hover:text-black transition-colors"
              >
                Mark all read
              </button>
            )}
            <button
              onClick={onClose}
              className="rounded-lg p-1.5 text-zinc-400 hover:text-black hover:bg-zinc-100 transition-colors"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* List */}
        <div className="flex-1 overflow-y-auto divide-y divide-black/[0.05]">
          {notifications.length === 0 ? (
            <div className="p-8 text-center">
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-2xl bg-zinc-100 text-zinc-400 mb-2">
                <Bell className="h-5 w-5" />
              </div>
              <p className="text-xs font-bold text-black">All caught up!</p>
              <p className="text-[11px] text-zinc-500 mt-1">
                Zero unread alerts or operational exceptions.
              </p>
            </div>
          ) : (
            notifications.map((n) => {
              const iconMap = {
                order: ShoppingCart,
                inventory: Boxes,
                payment: DollarSign,
                task: Clock,
              };
              const IconComp = iconMap[n.type] || Bell;

              return (
                <div
                  key={n.id}
                  className={`p-4 transition-colors relative group hover:bg-zinc-50 ${
                    n.unread ? 'bg-zinc-50/70' : 'bg-white'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <div
                        className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md ${
                          n.type === 'order'
                            ? 'bg-rose-50 text-rose-600 border border-rose-200'
                            : n.type === 'inventory'
                            ? 'bg-amber-50 text-amber-600 border border-amber-200'
                            : n.type === 'payment'
                            ? 'bg-emerald-50 text-emerald-600 border border-emerald-200'
                            : 'bg-zinc-100 text-zinc-600'
                        }`}
                      >
                        <IconComp className="h-3 w-3" />
                      </div>
                      <span className="text-xs font-bold text-black">{n.title}</span>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <span className="shrink-0 text-[10px] font-mono text-zinc-400">{n.time}</span>
                      <button
                        onClick={() => dismiss(n.id)}
                        className="opacity-0 group-hover:opacity-100 text-zinc-400 hover:text-black rounded p-0.5 transition-opacity"
                        title="Dismiss"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  </div>

                  <p className="mt-1.5 text-xs text-zinc-600 pl-8 leading-relaxed">{n.message}</p>
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="border-t border-black/[0.08] p-3 bg-zinc-50/80 text-center text-[11px] text-zinc-500">
          <span>Live Ingest Active • WebSocket Stream connected</span>
        </div>
      </div>
    </div>
  );
}
