import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { request, RequestError } from "./api.js";
import { Button, CenteredPage, ErrorMessage } from "./components.js";
import { useMe } from "./queries.js";

type Decision = "approve" | "deny";
type Sharing = "history" | "now" | "private";

const SHARING_OPTIONS: { value: Sharing; label: string }[] = [
  { value: "history", label: "Yes, including the last 30 days" },
  { value: "now", label: "Yes, from now on" },
  { value: "private", label: "No, keep it private" },
];

function describeError(error: Error): string {
  if (error instanceof RequestError && error.code === "expired_token") {
    return "This code has expired. Run tokencount login again.";
  }
  if (error instanceof RequestError && error.status < 500) {
    return "This code is not valid, or was already used. Run tokencount login again.";
  }
  return "Something went wrong. Please try again.";
}

export function DevicePage() {
  const [userCode, setUserCode] = useState(
    () => new URLSearchParams(window.location.search).get("user_code") ?? "",
  );
  const [sharing, setSharing] = useState<Record<string, Sharing>>({});
  const me = useMe();
  const orgs = me.data?.orgs ?? [];
  const decide = useMutation({
    mutationFn: async (decision: Decision) => {
      if (decision === "approve") {
        const shares = orgs
          .filter((org) => sharing[org.id] !== "private")
          .map((org) => ({ orgId: org.id, includeHistory: sharing[org.id] === "history" }));
        await request("POST", "/api/v1/device/approve", { userCode, shares });
      } else {
        // The server requires the code to be tied to this account before it can be denied.
        await request("GET", `/api/auth/device?user_code=${encodeURIComponent(userCode)}`);
        await request("POST", "/api/auth/device/deny", { userCode });
      }
      return decision;
    },
  });

  if (decide.isSuccess) {
    return (
      <CenteredPage title={decide.data === "approve" ? "Device linked" : "Login denied"}>
        <p className="text-sm">
          {decide.data === "approve"
            ? "You can close this page and return to your terminal."
            : "The device was not linked to your account."}
        </p>
        <a className="text-sm underline" href="/">
          Go to my usage
        </a>
      </CenteredPage>
    );
  }

  // Sharing is never assumed: every group needs an answer first.
  const hasAnswered = me.isSuccess && orgs.every((org) => sharing[org.id]);
  return (
    <CenteredPage title="Link a device">
      <p className="text-sm">
        Only approve this if you just ran <code>tokencount login</code> and your terminal shows the same code.
      </p>
      <input
        aria-label="Login code"
        className="rounded-md border border-neutral-300 bg-transparent px-3 py-2 text-center font-mono text-2xl tracking-widest dark:border-neutral-700"
        value={userCode}
        autoComplete="off"
        onChange={(event) => setUserCode(event.target.value.trim().toUpperCase())}
      />
      <p className="text-sm">
        The device can then upload token counts, models, session IDs and times to your account. It never sends
        messages, code or file names.
      </p>
      {orgs.map((org) => (
        <fieldset key={org.id} className="space-y-2 text-sm">
          <legend className="mb-2 font-medium">Share this device's usage with {org.name}?</legend>
          {SHARING_OPTIONS.map(({ value, label }) => (
            <label key={value} className="flex items-center gap-2">
              <input
                type="radio"
                name={org.id}
                checked={sharing[org.id] === value}
                onChange={() => setSharing({ ...sharing, [org.id]: value })}
              />
              {label}
            </label>
          ))}
        </fieldset>
      ))}
      <div className="flex gap-3">
        <Button
          variant="primary"
          disabled={!userCode || !hasAnswered || decide.isPending}
          onClick={() => decide.mutate("approve")}
        >
          Approve
        </Button>
        <Button disabled={!userCode || decide.isPending} onClick={() => decide.mutate("deny")}>
          Deny
        </Button>
      </div>
      {me.isError && <ErrorMessage>Your groups could not be loaded. Reload to try again.</ErrorMessage>}
      {decide.isError && <ErrorMessage>{describeError(decide.error)}</ErrorMessage>}
    </CenteredPage>
  );
}
