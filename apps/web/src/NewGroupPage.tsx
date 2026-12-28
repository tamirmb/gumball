import { useNavigate } from "@tanstack/react-router";
import { ErrorMessage, NameForm } from "./components.js";
import { Layout } from "./Layout.js";
import { describeError, useChange } from "./queries.js";

export function NewGroupPage() {
  const navigate = useNavigate();
  const create = useChange<{ id: string }>();
  return (
    <Layout>
      <section className="space-y-4">
        <h1 className="text-2xl font-semibold">New group</h1>
        <p className="text-sm">You will be its owner. You can invite people and add subgroups, such as departments and teams, next.</p>
        <NameForm
          label="Group name"
          action="Create"
          disabled={create.isPending}
          onSubmit={(name) =>
            create.mutate(
              { method: "POST", path: "/orgs", body: { name, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone } },
              { onSuccess: ({ id }) => navigate({ to: "/groups/$orgId", params: { orgId: id } }) },
            )
          }
        />
        {create.isError && <ErrorMessage>{describeError(create.error)}</ErrorMessage>}
      </section>
    </Layout>
  );
}
