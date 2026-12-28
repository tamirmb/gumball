import type { InviteSummary } from "@tokencount/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { request } from "./api.js";
import { Icon } from "./artwork.js";
import { Button, ErrorMessage, Section, Table } from "./components.js";
import { CopyButton } from "./feedback.js";
import { describeError, useChange } from "./queries.js";

export function Invites({ orgId, groupId }: { orgId: string; groupId: string }) {
  const [link, setLink] = useState<string>();
  const create = useChange<{ token: string }>();
  const remove = useChange();
  const invites = useQuery({
    queryKey: ["org", orgId, "invites"],
    queryFn: () => request<InviteSummary[]>("GET", `/api/v1/orgs/${orgId}/invites`),
  });
  const error = create.error ?? remove.error ?? invites.error;
  const rows = (invites.data ?? []).filter((invite) => invite.groupId === groupId);
  return (
    <Section title="Invites">
      <p>An invite link works for 7 days and up to 25 people.</p>
      <Button
        variant="primary"
        disabled={create.isPending}
        onClick={() =>
          create.mutate(
            { method: "POST", path: `/orgs/${orgId}/invites`, body: { groupId } },
            { onSuccess: ({ token }) => setLink(`${window.location.origin}/invite?token=${token}`) },
          )
        }
      >
        <Icon name="invite" size={16} />
        Create invite link
      </Button>
      {link && (
        <div className="panel lift stack-2">
          <h3>Copy this link now. It will not be shown again.</h3>
          <div className="copyline">
            <code data-testid="invite-link">{link}</code>
            <CopyButton text={link} />
          </div>
        </div>
      )}
      {rows.length > 0 && (
        <Table
          headers={["Expires", "Places left", ""]}
          textColumns={1}
          rows={rows.map((invite) => ({
            key: invite.id,
            cells: [
              new Date(invite.expiresAt).toLocaleString(),
              invite.remainingUses,
              <Button
                isSmall
                disabled={remove.isPending}
                onClick={() => {
                  setLink(undefined);
                  remove.mutate({ method: "DELETE", path: `/orgs/${orgId}/invites/${invite.id}`, message: "Invite canceled" });
                }}
              >
                Cancel
              </Button>,
            ],
          }))}
        />
      )}
      {error && <ErrorMessage>{describeError(error)}</ErrorMessage>}
    </Section>
  );
}
