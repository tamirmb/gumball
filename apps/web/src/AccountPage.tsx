import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { request } from "./api.js";
import { Button, ErrorMessage, Section, TextInput } from "./components.js";
import { Layout } from "./Layout.js";
import { describeError, useSession } from "./queries.js";

export function AccountPage() {
  const email = useSession().data!.user.email;
  const [typed, setTyped] = useState("");
  const remove = useMutation({
    mutationFn: () => request("DELETE", "/api/v1/me", { email: typed }),
    onSuccess: () => window.location.assign("/"),
  });
  return (
    <Layout>
      <h1 className="text-2xl font-semibold">Account</h1>
      <Section title="Your data">
        <p className="text-sm">Everything stored about you, including your usage per hour, as a JSON file.</p>
        <a className="text-sm underline" download href="/api/v1/me/export">
          Download my data
        </a>
      </Section>
      <Section title="Delete account">
        <p className="text-sm">
          This erases your account, devices and usage, and removes you from every group and leaderboard. A group with
          nobody else in it is deleted too. It cannot be undone. Backups are overwritten within about 30 days.
        </p>
        <form
          className="flex flex-wrap gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            remove.mutate();
          }}
        >
          <TextInput
            aria-label="Your email address"
            placeholder={`Type ${email} to confirm`}
            size={36}
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
          />
          <Button type="submit" disabled={remove.isPending || typed.toLowerCase() !== email.toLowerCase()}>
            Delete my account
          </Button>
        </form>
        {remove.isError && <ErrorMessage>{describeError(remove.error)}</ErrorMessage>}
      </Section>
    </Layout>
  );
}
