"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { AlertTriangle, RefreshCw } from "lucide-react";

interface TenantErrorBoundaryProps {
  error: Error & { digest?: string };
  reset: () => void;
}

export default function TenantErrorBoundary({ error, reset }: TenantErrorBoundaryProps) {
  const params = useParams();
  const orgSlug = (params?.orgSlug as string) || "acme-commerce";

  useEffect(() => {
    console.error("⚠️ [Storefront Ops] Workspace route exception:", error);
  }, [error]);

  return (
    <div className="min-h-[70vh] flex items-center justify-center p-6 bg-white text-black">
      <div className="max-w-lg w-full bg-white border border-zinc-200 rounded-2xl p-8 shadow-sm text-center space-y-5">
        <div className="inline-flex items-center justify-center w-12 h-12 rounded-xl bg-red-50 text-red-600 border border-red-200">
          <AlertTriangle className="w-6 h-6" />
        </div>

        <div className="space-y-2">
          <h1 className="text-xl font-bold tracking-tight text-black">
            Unable to Render Workspace View
          </h1>
          <p className="text-sm text-zinc-600 leading-relaxed">
            An unexpected UI error occurred in this module. Your tenant data and inventory states
            remain safe.
          </p>
        </div>

        {error.digest && (
          <div className="p-3 rounded-lg bg-zinc-50 border border-zinc-200 text-xs font-mono text-zinc-700 break-all">
            Incident Digest: {error.digest}
          </div>
        )}

        <div className="flex flex-col sm:flex-row gap-3 justify-center pt-1">
          <button
            type="button"
            onClick={() => reset()}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-black text-white font-semibold text-xs hover:bg-zinc-800 transition-colors shadow-sm"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Retry View</span>
          </button>
          <Link
            href={`/${orgSlug}/today`}
            className="inline-flex items-center justify-center px-5 py-2.5 rounded-xl bg-white text-black border border-zinc-300 font-semibold text-xs hover:bg-zinc-50 transition-colors"
          >
            Return to Today Overview
          </Link>
        </div>
      </div>
    </div>
  );
}
