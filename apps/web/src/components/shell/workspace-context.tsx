"use client";

import React, { createContext, useContext, useState, useEffect, useCallback } from "react";
import type { UserSession } from "@/lib/auth/session-edge";

export interface WorkspaceOrganizationData {
  organizations?: Array<{ id: string; slug: string; name: string; [key: string]: unknown }>;
  stores?: Array<{ id: string; name?: string; shop_domain?: string; platform?: string }>;
  onboarding?: {
    hasStores?: boolean;
    hasProducts?: boolean;
    hasLocations?: boolean;
    hasOrders?: boolean;
  };
  [key: string]: unknown;
}

interface WorkspaceContextValue {
  session: UserSession | null;
  orgData: WorkspaceOrganizationData | null;
  loading: boolean;
  refreshWorkspace: () => Promise<void>;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

let cachedOrgSlug: string | null = null;
let cachedSessionPromise: Promise<UserSession | null> | null = null;
let cachedOrgDataPromise: Promise<WorkspaceOrganizationData | null> | null = null;

export function invalidateWorkspaceCache(): void {
  cachedSessionPromise = null;
  cachedOrgDataPromise = null;
}

export function WorkspaceProvider({
  orgSlug,
  children,
}: {
  orgSlug: string;
  children: React.ReactNode;
}) {
  const [session, setSession] = useState<UserSession | null>(null);
  const [orgData, setOrgData] = useState<WorkspaceOrganizationData | null>(null);
  const [loading, setLoading] = useState(true);

  const loadWorkspace = useCallback(
    async (force = false) => {
      if (force || cachedOrgSlug !== orgSlug) {
        cachedOrgSlug = orgSlug;
        invalidateWorkspaceCache();
      }

      if (!cachedSessionPromise) {
        cachedSessionPromise = fetch("/api/auth/me")
          .then((res) => (res.ok ? res.json() : null))
          .then((data) => (data?.user as UserSession) || null)
          .catch(() => null);
      }

      if (!cachedOrgDataPromise) {
        cachedOrgDataPromise = fetch("/api/organizations")
          .then((res) => (res.ok ? res.json() : null))
          .catch(() => null);
      }

      const [resolvedSession, resolvedOrgData] = await Promise.all([
        cachedSessionPromise,
        cachedOrgDataPromise,
      ]);

      if (resolvedSession) {
        setSession(resolvedSession);
      }
      if (resolvedOrgData) {
        setOrgData(resolvedOrgData);
      }
      setLoading(false);
    },
    [orgSlug]
  );

  useEffect(() => {
    void loadWorkspace(false);
  }, [loadWorkspace]);

  const refreshWorkspace = useCallback(async () => {
    await loadWorkspace(true);
  }, [loadWorkspace]);

  return (
    <WorkspaceContext.Provider value={{ session, orgData, loading, refreshWorkspace }}>
      {children}
    </WorkspaceContext.Provider>
  );
}

export function useWorkspace(): WorkspaceContextValue | null {
  return useContext(WorkspaceContext);
}
