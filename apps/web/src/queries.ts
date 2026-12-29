import type { DeviceSummary, GroupUsage, Me, OrgDetails, OrgMember, PublicProfile } from "@gumball/shared";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useFeedback } from "./feedback.js";
import { request, RequestError, type BrowserSession } from "./api.js";

export const useSession = () =>
  useQuery({
    queryKey: ["session"],
    queryFn: () => request<BrowserSession | null>("GET", "/api/auth/get-session"),
  });

export const useMe = () => useQuery({ queryKey: ["me"], queryFn: () => request<Me>("GET", "/api/v1/me") });

export const useDevices = () =>
  useQuery({
    queryKey: ["devices"],
    queryFn: () => request<DeviceSummary[]>("GET", "/api/v1/me/devices"),
  });

export const useOrg = (orgId: string) =>
  useQuery({
    queryKey: ["org", orgId],
    queryFn: () => request<OrgDetails>("GET", `/api/v1/orgs/${orgId}`),
    retry: (failures, error) => !(error instanceof RequestError && error.status === 404) && failures < 3,
  });

export const useOrgMembers = (orgId: string) =>
  useQuery({
    queryKey: ["org", orgId, "members"],
    queryFn: () => request<OrgMember[]>("GET", `/api/v1/orgs/${orgId}/members`),
  });

export const useGroupUsage = (orgId: string, query: string) =>
  useQuery({
    queryKey: ["org", orgId, "usage", query],
    queryFn: () => request<GroupUsage>("GET", `/api/v1/orgs/${orgId}/usage?${query}`),
    placeholderData: keepPreviousData,
  });

export const usePublicProfile = (isSignedIn: boolean) =>
  useQuery({
    queryKey: ["public-profile"],
    queryFn: () => request<PublicProfile | null>("GET", "/api/v1/me/public-profile"),
    enabled: isSignedIn,
  });

export interface Change {
  method: "POST" | "PUT" | "PATCH" | "DELETE";
  path: string;
  body?: unknown;
  /** Shown for a moment once the change is saved, when the page itself does not make that clear. */
  message?: string;
}

/**
 * Sends a change, then refreshes everything on the page, since most changes affect
 * several lists. When the change removes what the page shows, pass a function that
 * leaves the page. It runs before the refresh, which would otherwise find nothing.
 */
export function useChange<Result = void>(leavePage?: () => Promise<void>) {
  const queryClient = useQueryClient();
  const { toast } = useFeedback();
  return useMutation({
    mutationFn: ({ method, path, body }: Change) => request<Result>(method, `/api/v1${path}`, body),
    onSuccess: async (_result, { message }) => {
      if (message) toast(message);
      await leavePage?.();
    },
    onSettled: () => queryClient.invalidateQueries(),
  });
}

const MESSAGES: Record<string, string> = {
  rate_limited: "Too many requests. Wait a few minutes, then try again.",
  too_many_groups: "You own as many groups as one account can have. Delete one first.",
  forbidden: "You do not have permission to do that.",
  not_found: "That no longer exists, or you no longer have access to it.",
  address_taken: "Another group already uses that address.",
  handle_taken: "That handle is not available. Try another one.",
  upgrade_required: "Your plan does not include that.",
  nickname_taken: "Someone here already uses that name.",
  last_owner: "Every group with other people in it needs an owner. Make someone else an owner first.",
  no_workspace_domain: "Your account is not part of a Google Workspace domain.",
  invite_not_valid: "This invite code is wrong or no longer works. Check it, or ask for a new one.",
};

export function describeError(error: Error): string {
  const message = error instanceof RequestError ? MESSAGES[error.code] : undefined;
  return message ?? "Something went wrong. Please try again.";
}
