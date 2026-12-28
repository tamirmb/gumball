import type { DeviceSummary, GroupUsage, Me, OrgDetails, OrgMember, Period } from "@tokencount/shared";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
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

export const useGroupUsage = (orgId: string, groupId: string, period: Period) =>
  useQuery({
    queryKey: ["org", orgId, "group", groupId, "usage", period],
    queryFn: () => request<GroupUsage>("GET", `/api/v1/orgs/${orgId}/groups/${groupId}/usage?period=${period}`),
    placeholderData: keepPreviousData,
  });

export interface Change {
  method: "POST" | "PUT" | "PATCH" | "DELETE";
  path: string;
  body?: unknown;
}

/** Sends a change, then refreshes everything on the page, since most changes affect several lists. */
export function useChange<Result = void>() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ method, path, body }: Change) => request<Result>(method, `/api/v1${path}`, body),
    onSettled: () => queryClient.invalidateQueries(),
  });
}

const MESSAGES: Record<string, string> = {
  forbidden: "You do not have permission to do that.",
  not_found: "That no longer exists, or you no longer have access to it.",
  name_taken: "Another group here already has that name.",
  nickname_taken: "Someone here already uses that name.",
  has_subgroups: "Move or delete the groups inside this one first.",
  group_inside_itself: "A group cannot be moved inside itself.",
  last_owner: "This is the only owner. Make someone else an owner first.",
  no_workspace_domain: "Your account is not part of a Google Workspace domain.",
  invite_not_valid: "This invite has expired or was already used. Ask for a new one.",
};

export function describeError(error: Error): string {
  const message = error instanceof RequestError ? MESSAGES[error.code] : undefined;
  return message ?? "Something went wrong. Please try again.";
}
