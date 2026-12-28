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
import { useSession } from "./queries.js";
import { SignInPage } from "./SignInPage.js";
import "./styles.css";
import { UsagePage } from "./UsagePage.js";

/** Every page needs a signed-in user, so the check lives in one place. */
function RequireSession() {
  const session = useSession();
  if (session.isPending) return null;
  if (session.isError) {
    return (
      <CenteredPage title="Cannot reach tokencount">
        <ErrorMessage>Check your connection and reload the page.</ErrorMessage>
      </CenteredPage>
    );
  }
  return session.data ? <Outlet /> : <SignInPage />;
}

const rootRoute = createRootRoute({
  component: RequireSession,
  notFoundComponent: () => (
    <CenteredPage title="Page not found">
      <p>Check the address, or start from your own usage.</p>
      <HomeLink />
    </CenteredPage>
  ),
});
const router = createRouter({
  routeTree: rootRoute.addChildren([
    createRoute({ getParentRoute: () => rootRoute, path: "/", component: UsagePage }),
    createRoute({ getParentRoute: () => rootRoute, path: "/device", component: DevicePage }),
    createRoute({ getParentRoute: () => rootRoute, path: "/account", component: AccountPage }),
    createRoute({ getParentRoute: () => rootRoute, path: "/invite", component: InvitePage }),
    createRoute({ getParentRoute: () => rootRoute, path: "/new-group", component: NewGroupPage }),
    createRoute({ getParentRoute: () => rootRoute, path: "/groups", component: GroupsPage }),
    createRoute({ getParentRoute: () => rootRoute, path: "/groups/$orgId", component: GroupPage, validateSearch: readView }),
    createRoute({ getParentRoute: () => rootRoute, path: "/groups/$orgId/$groupId", component: GroupPage, validateSearch: readView }),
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
