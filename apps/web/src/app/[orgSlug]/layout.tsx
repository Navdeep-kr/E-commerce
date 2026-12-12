"use client";

import React, { useState, useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import { Sidebar } from "@/components/shell/sidebar";
import { Topbar } from "@/components/shell/topbar";
import { CommandPalette } from "@/components/shell/command-palette";
import { ShortcutHelpDialog } from "@/components/shell/shortcut-help-dialog";
import { QuickCreateDialog } from "@/components/shell/quick-create-dialog";
import { NotificationCenter } from "@/components/shell/notification-center";
import { WorkspaceProvider, useWorkspace } from "@/components/shell/workspace-context";

function WorkspaceShell({ orgSlug, children }: { orgSlug: string; children: React.ReactNode }) {
  const router = useRouter();
  const workspace = useWorkspace();
  const currentSession = workspace?.session ?? null;
  const resolvedOrgName =
    currentSession?.organizationName ||
    (workspace?.orgData as { organization?: { name?: string } } | null)?.organization?.name ||
    orgSlug;

  // State for modals
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [quickCreateOpen, setQuickCreateOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);

  // Global Keyboard Shortcuts Dispatcher
  useEffect(() => {
    let keyBuffer = "";
    let lastKeyTime = Date.now();

    function handleKeyDown(e: KeyboardEvent) {
      // 1. Cmd+K or Ctrl+K -> Toggle Command Palette
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCommandPaletteOpen((prev) => !prev);
        return;
      }

      // 2. Escape -> Close any open modal or drawer
      if (e.key === "Escape") {
        setCommandPaletteOpen(false);
        setShortcutsOpen(false);
        setQuickCreateOpen(false);
        setNotificationsOpen(false);
        return;
      }

      // If user is focused on an input/textarea/select or contentEditable, do not trigger chord or single-key shortcuts
      const activeEl = document.activeElement;
      const tagName = (activeEl?.tagName || "").toLowerCase();
      const isInput =
        tagName === "input" ||
        tagName === "textarea" ||
        tagName === "select" ||
        (activeEl as HTMLElement)?.isContentEditable;
      if (isInput) return;

      // 3. '?' -> Open Shortcut Help Dialog
      if (e.key === "?" && !commandPaletteOpen && !quickCreateOpen && !notificationsOpen) {
        e.preventDefault();
        setShortcutsOpen(true);
        return;
      }

      // 4. 'n' -> Open Quick Create Dialog
      if (
        e.key.toLowerCase() === "n" &&
        !commandPaletteOpen &&
        !shortcutsOpen &&
        !notificationsOpen
      ) {
        e.preventDefault();
        setQuickCreateOpen(true);
        return;
      }

      // 5. Chord Navigation: 'g' followed by target letter within 1000ms
      const now = Date.now();
      if (now - lastKeyTime > 1000) {
        keyBuffer = "";
      }
      lastKeyTime = now;
      keyBuffer += e.key.toLowerCase();

      const chordRoutes: Record<string, string> = {
        gt: `/${orgSlug}/today`,
        go: `/${orgSlug}/orders`,
        gi: `/${orgSlug}/inventory`,
        gf: `/${orgSlug}/fulfillment`,
        gc: `/${orgSlug}/customers`,
        gs: `/${orgSlug}/support`,
        ga: `/${orgSlug}/assistant`,
        gp: `/${orgSlug}/purchasing`,
        gr: `/${orgSlug}/reports`,
        gk: `/${orgSlug}/tasks`,
      };

      if (chordRoutes[keyBuffer]) {
        e.preventDefault();
        const target = chordRoutes[keyBuffer];
        keyBuffer = "";
        router.push(target);
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [orgSlug, router, commandPaletteOpen, shortcutsOpen, quickCreateOpen, notificationsOpen]);

  return (
    <div className="flex h-screen w-full min-w-full overflow-hidden bg-white text-black antialiased">
      {/* Collapsible Left Sidebar (15% screen width) */}
      <Sidebar orgSlug={orgSlug} role={currentSession?.role ?? null} orgName={resolvedOrgName} />

      {/* Main Workspace Column (85% screen width) */}
      <div className="flex flex-col overflow-hidden bg-white w-[85%] flex-1 min-w-0">
        {/* Top Header Bar */}
        <Topbar
          session={currentSession}
          orgSlug={orgSlug}
          onOpenCommandPalette={() => setCommandPaletteOpen(true)}
          onOpenNotifications={() => setNotificationsOpen(true)}
          onOpenQuickCreate={() => setQuickCreateOpen(true)}
        />

        {/* Scrollable Viewport - Full Width Fluid Container */}
        <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8 bg-white w-full min-w-0">
          {children}
        </main>
      </div>

      {/* Interactive Global Modals */}
      <CommandPalette
        isOpen={commandPaletteOpen}
        onClose={() => setCommandPaletteOpen(false)}
        orgSlug={orgSlug}
        onOpenShortcuts={() => setShortcutsOpen(true)}
      />

      <ShortcutHelpDialog isOpen={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />

      <QuickCreateDialog
        isOpen={quickCreateOpen}
        onClose={() => setQuickCreateOpen(false)}
        orgSlug={orgSlug}
      />

      <NotificationCenter isOpen={notificationsOpen} onClose={() => setNotificationsOpen(false)} />
    </div>
  );
}

export default function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  const params = useParams();
  const orgSlug = (params?.orgSlug as string) || "acme-commerce";

  return (
    <WorkspaceProvider orgSlug={orgSlug}>
      <WorkspaceShell orgSlug={orgSlug}>{children}</WorkspaceShell>
    </WorkspaceProvider>
  );
}
