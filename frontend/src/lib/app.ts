import { useQuery } from "@tanstack/react-query";
import { ApiError, apiGet } from "@/lib/api";
import type { SessionOut, TournamentOut, UserOut } from "@/lib/types";

export const LOGO_FULL =
  "https://customer-assets-agu9un31.emergentagent.net/job_41e975ad-f12e-4923-8d44-eb42171aa7b0/artifacts/0aa883a8ee55465c_WhatsApp%20Image%202026-12-17%20at%208.46.09%20PM.jpeg";
export const LOGO_ICON =
  "https://customer-assets-agu9un31.emergentagent.net/job_41e975ad-f12e-4923-8d44-eb42171aa7b0/artifacts/ec1f9ff8aea42408_WhatsApp%20Image%202026-12-17%20at%208.46.10%20PM.jpeg";

export const qk = {
  me: ["me"] as const,
  tournament: ["tournament"] as const,
  dashboard: ["dashboard"] as const,
  profile: ["profile"] as const,
  game: (kind: string) => ["game", kind] as const,
  leaderboard: ["leaderboard"] as const,
  admin: ["admin"] as const,
};

/** Current user, or null when signed out. A 403 (suspended) surfaces as error. */
export function useMe() {
  return useQuery<UserOut | null, ApiError>({
    queryKey: qk.me,
    queryFn: async () => (await apiGet<SessionOut>("/v1/auth/session")).user,
    retry: false,
    staleTime: 60_000,
  });
}

export function useTournament() {
  return useQuery({
    queryKey: qk.tournament,
    queryFn: () => apiGet<TournamentOut>("/v1/tournament"),
    staleTime: 30_000,
  });
}

export function errorMessage(e: unknown, fallback = "Something went wrong. Please try again."): string {
  if (e instanceof ApiError) {
    const body = e.body as { detail?: unknown } | null;
    const detail = body?.detail;
    if (typeof detail === "string") return detail;
    if (Array.isArray(detail) && detail.length) {
      const first = detail[0] as { msg?: string; loc?: unknown[] };
      const field = Array.isArray(first.loc) ? String(first.loc[first.loc.length - 1]) : "";
      return `${field ? field + ": " : ""}${first.msg ?? fallback}`;
    }
  }
  return fallback;
}

export const STATUS_LABEL: Record<string, string> = {
  NOT_STARTED: "Not started",
  SCHEDULED: "Scheduled",
  ACTIVE: "Live",
  COMPLETED: "Completed",
};

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso.length === 10 ? `${iso}T00:00:00+05:30` : iso);
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
}

export function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString("en-IN", {
    day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata",
  });
}
