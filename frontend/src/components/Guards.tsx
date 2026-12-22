import { Navigate, useLocation } from "react-router-dom";
import type { ReactNode } from "react";
import { Loader2, ShieldAlert } from "lucide-react";
import { useMe } from "@/lib/app";
import { endSession } from "@/lib/session";
import { Button } from "@/components/ui/button";

function FullPageMessage({ children }: { children: ReactNode }) {
  return <div className="min-h-[60vh] flex items-center justify-center px-4">{children}</div>;
}

export function SuspendedNotice() {
  return (
    <FullPageMessage>
      <div data-testid="suspended-notice" className="max-w-md rounded-2xl border border-line bg-white p-8 text-center shadow-sm">
        <ShieldAlert className="mx-auto h-10 w-10 text-destructive" />
        <h2 className="mt-4 text-xl font-bold text-ink">Account suspended</h2>
        <p className="mt-2 text-sm text-slate-ink">
          Your FINDLE account has been suspended by the organisers. Contact the FINXplore team if you believe this is a mistake.
        </p>
        <Button data-testid="suspended-logout-button" className="mt-6" variant="outline" onClick={() => endSession("/")}>
          Sign out
        </Button>
      </div>
    </FullPageMessage>
  );
}

export function RequireAuth({ children, role }: { children: ReactNode; role?: "player" | "admin" }) {
  const { data: me, isLoading, error } = useMe();
  const loc = useLocation();
  if (isLoading)
    return (
      <FullPageMessage>
        <Loader2 data-testid="auth-loading" className="h-6 w-6 animate-spin text-brand" />
      </FullPageMessage>
    );
  if (error?.status === 403) return <SuspendedNotice />;
  if (!me) return <Navigate to={`/login?next=${encodeURIComponent(loc.pathname)}`} replace />;
  if (role && me.role !== role) return <Navigate to={me.role === "admin" ? "/admin" : "/dashboard"} replace />;
  return <>{children}</>;
}
