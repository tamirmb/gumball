import type { InvitePreview } from "@tokencount/shared";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { request, RequestError } from "./api.js";
import { Button, CenteredPage, ErrorMessage } from "./components.js";
import { describeError, useChange } from "./queries.js";

export function InvitePage() {
  const token = new URLSearchParams(window.location.search).get("token") ?? "";
  const navigate = useNavigate();
  const accept = useChange<{ orgId: string }>();
  const preview = useQuery({
    queryKey: ["invite", token],
    queryFn: () => request<InvitePreview>("POST", "/api/v1/invites/preview", { token }),
    retry: (failures, error) => !(error instanceof RequestError) && failures < 3,
    enabled: !accept.isSuccess,
  });
  if (preview.isPending) return null;
  if (preview.isError) {
    return (
      <CenteredPage title="Invite not available">
        <ErrorMessage>{describeError(preview.error)}</ErrorMessage>
        <a className="text-sm underline" href="/">
          Go to my usage
        </a>
      </CenteredPage>
    );
  }
  const { orgName, groupName } = preview.data;
  return (
    <CenteredPage title={`Join ${orgName}`}>
      <p className="text-sm">
        {groupName ? `You will join ${orgName} and its subgroup ${groupName}.` : `You will become a member of ${orgName}.`}{" "}
        Joining does not share your usage. You choose that separately for each device.
      </p>
      <Button
        variant="primary"
        disabled={accept.isPending}
        onClick={() =>
          accept.mutate(
            { method: "POST", path: "/invites/accept", body: { token } },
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
