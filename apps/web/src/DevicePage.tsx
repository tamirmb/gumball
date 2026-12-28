import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { request, RequestError } from "./api.js";
import { Button, CenteredPage, ErrorMessage } from "./components.js";

type Decision = "approve" | "deny";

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
  const decide = useMutation({
    mutationFn: async (decision: Decision) => {
      // Ties the code to this account, which the server requires before a decision.
      await request("GET", `/api/auth/device?user_code=${encodeURIComponent(userCode)}`);
      await request("POST", `/api/auth/device/${decision}`, { userCode });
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
      <div className="flex gap-3">
        <Button variant="primary" disabled={!userCode || decide.isPending} onClick={() => decide.mutate("approve")}>
          Approve
        </Button>
        <Button disabled={!userCode || decide.isPending} onClick={() => decide.mutate("deny")}>
          Deny
        </Button>
      </div>
      {decide.isError && <ErrorMessage>{describeError(decide.error)}</ErrorMessage>}
    </CenteredPage>
  );
}
