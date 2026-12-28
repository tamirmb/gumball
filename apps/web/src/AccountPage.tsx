import { useMutation } from "@tanstack/react-query";
import { request } from "./api.js";
import { Icon } from "./artwork.js";
import { DangerZone, ErrorMessage, Section, TypeToConfirm } from "./components.js";
import { Layout } from "./Layout.js";
import { describeError, useSession } from "./queries.js";

export function AccountPage() {
  const email = useSession().data!.user.email;
  const remove = useMutation({
    mutationFn: () => request("DELETE", "/api/v1/me", { email }),
    onSuccess: () => window.location.assign("/"),
  });
  return (
    <Layout>
      <h1>Account</h1>
      <Section title="Your data">
        <p>Everything stored about you, including your usage per hour, as a JSON file.</p>
        <a className="btn" download href="/api/v1/me/export"><Icon name="download" size={16} />Download my data</a>
      </Section>
      <DangerZone title="Delete account">
        <p className="prose">
          This erases your account, devices and usage, and removes you from every group and leaderboard. A group with
          nobody else in it is deleted too. It cannot be undone. Backups are overwritten within about 30 days.
        </p>
        <TypeToConfirm target={email} action="Delete my account" disabled={remove.isPending} onConfirm={() => remove.mutate()} />
        {remove.isError && <ErrorMessage>{describeError(remove.error)}</ErrorMessage>}
      </DangerZone>
    </Layout>
  );
}
