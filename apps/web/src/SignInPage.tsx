import { useMutation } from "@tanstack/react-query";
import { request } from "./api.js";
import { Button, CenteredPage, ErrorMessage } from "./components.js";

function readReturnPath() {
  const parameters = new URLSearchParams(window.location.search);
  const hasFailed = parameters.has("error");
  parameters.delete("error");
  parameters.delete("error_description");
  const query = parameters.size > 0 ? `?${parameters}` : "";
  return { returnPath: window.location.pathname + query, hasFailed };
}

/** Everything needed to sign in. Afterwards people return to the page they are on, such as a device approval. */
export function SignInActions({ isWide }: { isWide?: boolean }) {
  const { returnPath, hasFailed } = readReturnPath();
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
    <div className="stack-2">
      <Button variant="primary" isWide={isWide} disabled={signIn.isPending} onClick={() => signIn.mutate()}>
        Continue with Google
      </Button>
      {import.meta.env.DEV && (
        <p className="small">
          Local test users:{" "}
          {["Sam", "Alex", "Riley", "Dev"].map((person) => (
            <a
              key={person}
              style={{ marginLeft: 8 }}
              href={`/dev/sign-in?as=${person.toLowerCase()}&next=${encodeURIComponent(returnPath)}`}
            >
              {person}
            </a>
          ))}
        </p>
      )}
      {(hasFailed || signIn.isError) && (
        <ErrorMessage>Sign-in did not work. Try again, or use another Google account.</ErrorMessage>
      )}
      <p className="small muted">
        By continuing, you agree to the <a href="/terms">terms</a> and <a href="/privacy">privacy policy</a>.
      </p>
    </div>
  );
}

/** Stands in for a page that needs a signed-in user. */
export function SignInPage() {
  return (
    <CenteredPage title="Sign in">
      <p>You need an account to open this page. Signing in for the first time creates one.</p>
      <SignInActions isWide />
    </CenteredPage>
  );
}
