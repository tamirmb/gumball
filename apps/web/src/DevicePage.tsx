import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { request, RequestError } from "./api.js";
import { Button, CenteredPage, ErrorMessage, HomeLink, TextInput } from "./components.js";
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
    return "This code has expired. Start again in your terminal.";
  }
  if (error instanceof RequestError && error.code === "too_many_devices") {
    return "Your account has as many devices as it can hold. Delete one on the My usage page first.";
  }
  if (error instanceof RequestError && error.code === "rate_limited") {
    return "Too many requests. Wait a few minutes, then try again.";
  }
  if (error instanceof RequestError && error.status < 500) {
    return "This code is not valid, or was already used. Start again in your terminal.";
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
      <CenteredPage
        title={decide.data === "approve" ? "Device linked" : "Login denied"}
        icon={decide.data === "approve" ? "check" : "close"}
      >
        <p>
          {decide.data === "approve"
            ? "You're all set. Close this page and return to your terminal."
            : "The device was not linked to your account."}
        </p>
        <HomeLink />
      </CenteredPage>
    );
  }

  // Sharing is never assumed: every group needs an answer first.
  const hasAnswered = me.isSuccess && orgs.every((org) => sharing[org.id]);
  return (
    <CenteredPage title="Link a device">
      <p>
        Only approve this if you just started linking a computer and your terminal shows the same code.
      </p>
      <TextInput
        aria-label="Login code"
        className="input code-input"
        value={userCode}
        autoComplete="off"
        onChange={(event) => setUserCode(event.target.value.trim().toUpperCase())}
      />
      <p className="small muted">
        The device can then upload token counts, models, session IDs and times to your account. It never sends
        messages, code or file names.
      </p>
      {orgs.map((org) => (
        <fieldset key={org.id}>
          <legend className="field" style={{ marginBottom: 8 }}>Share this device's usage with {org.name}?</legend>
          <div className="options">
            {SHARING_OPTIONS.map(({ value, label }) => (
              <label key={value} className="check">
                <input
                  type="radio"
                  name={org.id}
                  checked={sharing[org.id] === value}
                  onChange={() => setSharing({ ...sharing, [org.id]: value })}
                />
                <span>{label}</span>
              </label>
            ))}
          </div>
        </fieldset>
      ))}
      <div className="row">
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
