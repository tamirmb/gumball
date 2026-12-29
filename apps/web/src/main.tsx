import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createRootRoute,
  createRoute,
  createRouter,
  Navigate,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { StrictMode, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { CenteredPage, ErrorMessage } from "./components.js";
import { AccountPage } from "./AccountPage.js";
import { FeedbackProvider } from "./feedback.js";
import { DevicePage } from "./DevicePage.js";
import { GroupPage } from "./GroupPage.js";
import { readView } from "./groupView.js";
import { GroupsPage } from "./GroupsPage.js";
import { HomePage } from "./HomePage.js";
import { InvitePage } from "./InvitePage.js";
import { PrivacyPage, TermsPage } from "./LegalPages.js";
import { NewGroupPage } from "./NewGroupPage.js";
import { PublicLeaderboardPage, readPublicView } from "./PublicLeaderboardPage.js";
import { PublicProfilePage } from "./PublicProfilePage.js";
import { useSession } from "./queries.js";
import { SignInPage } from "./SignInPage.js";
import "./styles.css";
import { UsagePage } from "./UsagePage.js";

/** Shows its children to people who are signed in, and something else to everyone else. */
function SessionGate({ signedOut, children }: { signedOut: ReactNode; children: ReactNode }) {
  const session = useSession();
  if (session.isPending) return null;
  if (session.isError) {
    return (
      <CenteredPage title="Cannot reach Gumball">
        <ErrorMessage>Check your connection and reload the page.</ErrorMessage>
      </CenteredPage>
    );
  }
  return session.data ? children : signedOut;
}

/** Pages under this route need a signed-in user, so the check lives in one place. */
function RequireSession() {
  return <SessionGate signedOut={<SignInPage />}><Outlet /></SessionGate>;
}

function StartPage() {
  return <SessionGate signedOut={<HomePage />}><UsagePage /></SessionGate>;
}

const rootRoute = createRootRoute({
  component: Outlet,
  notFoundComponent: () => (
    <CenteredPage title="Page not found">
      <p>Check the address for typos.</p>
      <a className="btn" href="/">Go to the start page</a>
    </CenteredPage>
  ),
});
const signedInRoute = createRoute({ getParentRoute: () => rootRoute, id: "signed-in", component: RequireSession });
const router = createRouter({
  routeTree: rootRoute.addChildren([
    createRoute({ getParentRoute: () => rootRoute, path: "/", component: StartPage }),
    createRoute({ getParentRoute: () => rootRoute, path: "/privacy", component: PrivacyPage }),
    createRoute({ getParentRoute: () => rootRoute, path: "/terms", component: TermsPage }),
    createRoute({ getParentRoute: () => rootRoute, path: "/leaderboard", component: PublicLeaderboardPage, validateSearch: readPublicView }),
    signedInRoute.addChildren([
      // Asks for the sign-in like any other page here, then moves on.
      createRoute({ getParentRoute: () => signedInRoute, path: "/sign-in", component: () => <Navigate to="/" replace /> }),
      createRoute({ getParentRoute: () => signedInRoute, path: "/device", component: DevicePage }),
      createRoute({ getParentRoute: () => signedInRoute, path: "/account", component: AccountPage }),
      createRoute({ getParentRoute: () => signedInRoute, path: "/invite", component: InvitePage }),
      createRoute({ getParentRoute: () => signedInRoute, path: "/new-group", component: NewGroupPage }),
      createRoute({ getParentRoute: () => signedInRoute, path: "/groups", component: GroupsPage }),
      createRoute({ getParentRoute: () => signedInRoute, path: "/groups/$orgId", component: GroupPage, validateSearch: readView }),
      createRoute({ getParentRoute: () => signedInRoute, path: "/leaderboard/me", component: PublicProfilePage }),
    ]),
  ]),
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={new QueryClient()}>
      <FeedbackProvider>
        <RouterProvider router={router} />
      </FeedbackProvider>
    </QueryClientProvider>
  </StrictMode>,
);
