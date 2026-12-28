import type { InviteSummary } from "@tokencount/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { request } from "./api.js";
import { Button, ErrorMessage, Section, Table } from "./components.js";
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
      <p className="text-sm">An invite link works for 7 days and up to 25 people.</p>
      <Button
        disabled={create.isPending}
        onClick={() =>
          create.mutate(
            { method: "POST", path: `/orgs/${orgId}/invites`, body: { groupId } },
            { onSuccess: ({ token }) => setLink(`${window.location.origin}/invite?token=${token}`) },
          )
        }
      >
        Create invite link
      </Button>
      {link && (
        <div className="space-y-2 text-sm">
          <p>Copy this link now. It will not be shown again.</p>
          <code data-testid="invite-link" className="block break-all">
            {link}
          </code>
          <Button onClick={() => navigator.clipboard.writeText(link)}>Copy</Button>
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
                disabled={remove.isPending}
                onClick={() => {
                  setLink(undefined);
                  remove.mutate({ method: "DELETE", path: `/orgs/${orgId}/invites/${invite.id}` });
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
