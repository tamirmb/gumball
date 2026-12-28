import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import {
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { request, type BrowserSession } from "./api.js";
import { CenteredPage, ErrorMessage } from "./components.js";
import { DevicePage } from "./DevicePage.js";
import { SignInPage } from "./SignInPage.js";
import "./styles.css";
import { UsagePage } from "./UsagePage.js";

function useSession() {
  return useQuery({
    queryKey: ["session"],
    queryFn: () => request<BrowserSession | null>("GET", "/api/auth/get-session"),
  });
}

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

function Home() {
  const session = useSession();
  return session.data ? <UsagePage session={session.data} /> : null;
}

const rootRoute = createRootRoute({
  component: RequireSession,
  notFoundComponent: () => (
    <CenteredPage title="Page not found">
      <a className="text-sm underline" href="/">
        Go to my usage
      </a>
    </CenteredPage>
  ),
});
const router = createRouter({
  routeTree: rootRoute.addChildren([
    createRoute({ getParentRoute: () => rootRoute, path: "/", component: Home }),
    createRoute({ getParentRoute: () => rootRoute, path: "/device", component: DevicePage }),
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
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
);
