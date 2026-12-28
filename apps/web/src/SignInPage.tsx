import { useMutation } from "@tanstack/react-query";
import { request } from "./api.js";
import { Button, CenteredPage, ErrorMessage } from "./components.js";

export function SignInPage() {
  // Return to the page that needed the sign-in, such as a device approval.
  const parameters = new URLSearchParams(window.location.search);
  const failed = parameters.has("error");
  parameters.delete("error");
  parameters.delete("error_description");
  const query = parameters.size > 0 ? `?${parameters}` : "";
  const returnPath = window.location.pathname + query;

  const signIn = useMutation({
    mutationFn: () =>
      request<{ url: string }>("POST", "/api/auth/sign-in/social", {
        provider: "google",
        callbackURL: returnPath,
        errorCallbackURL: returnPath,
      }),
    onSuccess: ({ url }) => window.location.assign(url),
  });

  return (
    <CenteredPage title="Sign in to tokencount">
      <p className="text-sm">See how your group uses Claude Code.</p>
      <Button variant="primary" disabled={signIn.isPending} onClick={() => signIn.mutate()}>
        Continue with Google
      </Button>
      {import.meta.env.DEV && (
        <p className="text-center text-sm">
          Local test users:{" "}
          {["Sam", "Alex", "Riley"].map((person) => (
            <a
              key={person}
              className="mx-1 underline"
              href={`/dev/sign-in?as=${person.toLowerCase()}&next=${encodeURIComponent(returnPath)}`}
            >
              {person}
            </a>
          ))}
        </p>
      )}
      {(failed || signIn.isError) && (
        <ErrorMessage>Sign-in did not work. Make sure you use your company Google account.</ErrorMessage>
      )}
    </CenteredPage>
  );
}
