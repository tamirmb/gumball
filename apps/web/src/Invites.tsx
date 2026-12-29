import type { InviteCode } from "@gumball/shared";
import { useQuery } from "@tanstack/react-query";
import { request } from "./api.js";
import { Icon } from "./artwork.js";
import { Button, ErrorMessage, Section } from "./components.js";
import { CopyButton, useFeedback } from "./feedback.js";
import { describeError, useChange } from "./queries.js";

/** The group's one invite code. Looking at it is enough to replace one that has expired. */
export function Invites({ orgId }: { orgId: string }) {
  const { ask } = useFeedback();
  const replace = useChange<InviteCode>();
  const invite = useQuery({
    queryKey: ["org", orgId, "invite"],
    queryFn: () => request<InviteCode>("PUT", `/api/v1/orgs/${orgId}/invite`),
  });
  const regenerate = async () => {
    const isConfirmed = await ask({
      title: "Regenerate the invite code?",
      body: "The current code and link stop working at once. People who already joined stay in the group.",
      action: "Regenerate",
    });
    if (isConfirmed) replace.mutate({ method: "POST", path: `/orgs/${orgId}/invite/regenerate`, message: "New invite code ready" });
  };
  const error = replace.error ?? invite.error;
  const link = invite.data && `${window.location.origin}/invite?code=${invite.data.code}`;
  return (
    <Section title="Invite people">
      <p className="prose">
        Anyone with this code or link can join as a member. It is replaced after 7 days, and you can replace it sooner.
      </p>
      {invite.data && link && (
        <div className="stack-2">
          <div className="copyline">
            <code data-testid="invite-code">{invite.data.code}</code>
            <CopyButton label="Copy code" text={invite.data.code} />
          </div>
          <div className="copyline">
            <code data-testid="invite-link">{link}</code>
            <CopyButton label="Copy link" text={link} />
          </div>
          <div className="row between">
            <span className="small muted">
              Works until {new Date(invite.data.expiresAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}
            </span>
            <Button isSmall disabled={replace.isPending} onClick={regenerate}>
              <Icon name="invite" size={16} />
              Regenerate
            </Button>
          </div>
        </div>
      )}
      {error && <ErrorMessage>{describeError(error)}</ErrorMessage>}
    </Section>
  );
}
