import { GROUP_ADDRESS } from "@tokencount/shared";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { Button, ErrorMessage, TextInput } from "./components.js";
import { Layout } from "./Layout.js";
import { describeError, useChange, useMe } from "./queries.js";

export function NewGroupPage() {
  const navigate = useNavigate();
  const me = useMe();
  const create = useChange<{ id: string }>();
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const submit = () =>
    create.mutate(
      {
        method: "POST",
        path: "/orgs",
        body: {
          name: name.trim(),
          address: address || undefined,
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        },
      },
      { onSuccess: ({ id }) => navigate({ to: "/groups/$orgId", params: { orgId: address || id } }) },
    );
  return (
    <Layout>
      <section className="stack-2">
        <h1>New group</h1>
        <p className="prose">You will be its owner. You can invite people and add subgroups, such as departments and teams, next.</p>
        <form
          className="stack-2"
          style={{ maxWidth: "28rem" }}
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          <label className="field">
            Group name
            <TextInput maxLength={100} value={name} onChange={(event) => setName(event.target.value)} />
          </label>
          {me.data?.features.customAddress && (
            <label className="field">
              Custom address (optional)
              <TextInput
                autoCapitalize="none"
                autoComplete="off"
                spellCheck={false}
                placeholder="acme"
                minLength={GROUP_ADDRESS.minLength}
                maxLength={GROUP_ADDRESS.maxLength}
                pattern={GROUP_ADDRESS.pattern}
                title="Lowercase letters and numbers, with single hyphens between them"
                value={address}
                onChange={(event) => setAddress(event.target.value.trim().toLowerCase())}
              />
              <small>
                {window.location.host}/groups/{address || "acme"}. It cannot be changed later.
              </small>
            </label>
          )}
          <div>
            <Button type="submit" variant="primary" disabled={create.isPending || !name.trim()}>Create</Button>
          </div>
        </form>
        {create.isError && <ErrorMessage>{describeError(create.error)}</ErrorMessage>}
      </section>
    </Layout>
  );
}
