import type { InvitePreview } from "@gumball/shared";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { request, RequestError } from "./api.js";
import { Button, CenteredPage, ErrorMessage, HomeLink, Note, TextInput } from "./components.js";
import { describeError, useChange } from "./queries.js";

/** Leads to the same page as an invite link. */
export function InviteCodeForm() {
  return (
    <form className="inline-form" action="/invite">
      <label className="field">
        Invite code
        <TextInput
          name="code"
          required
          autoCapitalize="characters"
          autoComplete="off"
          spellCheck={false}
          placeholder="ABCD-2345"
          maxLength={50}
        />
      </label>
      <Button type="submit">Continue</Button>
    </form>
  );
}

export function InvitePage() {
  const code = new URLSearchParams(window.location.search).get("code")?.trim() ?? "";
  const navigate = useNavigate();
  const accept = useChange<{ orgId: string }>();
  const preview = useQuery({
    queryKey: ["invite", code],
    queryFn: () => request<InvitePreview>("POST", "/api/v1/invites/preview", { code }),
    retry: (failures, error) => !(error instanceof RequestError) && failures < 3,
    enabled: code !== "" && !accept.isSuccess,
  });
  if (!code) {
    return (
      <CenteredPage title="Join a group">
        <InviteCodeForm />
      </CenteredPage>
    );
  }
  if (preview.isPending) return null;
  if (preview.isError) {
    return (
      <CenteredPage title="Invite not available">
        <ErrorMessage>{describeError(preview.error)}</ErrorMessage>
        <InviteCodeForm />
        <HomeLink />
      </CenteredPage>
    );
  }
  const { orgName } = preview.data;
  return (
    <CenteredPage title={`Join ${orgName}`}>
      <p>You will become a member of {orgName}.</p>
      <Note icon="hidden">Joining does not share your usage. You choose that separately for each device.</Note>
      <Button
        variant="primary"
        isWide
        disabled={accept.isPending}
        onClick={() =>
          accept.mutate(
            { method: "POST", path: "/invites/accept", body: { code } },
            { onSuccess: ({ orgId }) => navigate({ to: "/groups/$orgId", params: { orgId } }) },
          )
        }
      >
        Join {orgName}
      </Button>
      {accept.isError && <ErrorMessage>{describeError(accept.error)}</ErrorMessage>}
    </CenteredPage>
  );
}
