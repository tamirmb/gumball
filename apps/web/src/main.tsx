import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { CenteredPage, ErrorMessage, HomeLink } from "./components.js";
import { AccountPage } from "./AccountPage.js";
import { FeedbackProvider } from "./feedback.js";
import { DevicePage } from "./DevicePage.js";
import { GroupPage } from "./GroupPage.js";
import { readView } from "./groupView.js";
import { GroupsPage } from "./GroupsPage.js";
import { InvitePage } from "./InvitePage.js";
import { NewGroupPage } from "./NewGroupPage.js";
import { PublicLeaderboardPage, readPublicView } from "./PublicLeaderboardPage.js";
import { PublicProfilePage } from "./PublicProfilePage.js";
import { useSession } from "./queries.js";
import { SignInPage } from "./SignInPage.js";
import "./styles.css";
import { UsagePage } from "./UsagePage.js";

/** Every page about a person or group needs a signed-in user, so the check lives in one place. */
function RequireSession() {
  const session = useSession();
  if (session.isPending) return null;
  if (session.isError) {
    return (
      <CenteredPage title="Cannot reach Gumball">
        <ErrorMessage>Check your connection and reload the page.</ErrorMessage>
      </CenteredPage>
    );
  }
  return session.data ? <Outlet /> : <SignInPage />;
}

const rootRoute = createRootRoute({
  component: Outlet,
  notFoundComponent: () => (
    <CenteredPage title="Page not found">
      <p>Check the address, or start from your own usage.</p>
      <HomeLink />
    </CenteredPage>
  ),
});
const signedInRoute = createRoute({ getParentRoute: () => rootRoute, id: "signed-in", component: RequireSession });
const router = createRouter({
  routeTree: rootRoute.addChildren([
    // Anyone can open these.
    createRoute({ getParentRoute: () => rootRoute, path: "/leaderboard", component: PublicLeaderboardPage, validateSearch: readPublicView }),
    signedInRoute.addChildren([
      createRoute({ getParentRoute: () => signedInRoute, path: "/", component: UsagePage }),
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
