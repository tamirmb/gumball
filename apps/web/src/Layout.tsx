import { useMutation } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { request } from "./api.js";
import { Button } from "./components.js";
import { SiteFooter } from "./PublicLayout.js";
import { useSession } from "./queries.js";

export function Layout({ children }: { children: ReactNode }) {
  // Missing on public pages, for visitors who are not signed in.
  const user = useSession().data?.user;
  const signOut = useMutation({
    mutationFn: () => request("POST", "/api/auth/sign-out", {}),
    onSuccess: () => window.location.assign("/"),
  });
  return (
    <div className="app">
      <div className="app-in">
        <header className="topbar">
          <Link to="/" className="brand" activeOptions={{ exact: true }}>gumball</Link>
          <nav aria-label="Main">
            {user && (
              <>
                <Link to="/" className="navlink" activeOptions={{ exact: true }}>My usage</Link>
                {/* Stays marked on every page inside a group. */}
                <Link to="/groups" className="navlink">My groups</Link>
              </>
            )}
            <Link to="/leaderboard" className="navlink">Leaderboard</Link>
          </nav>
          {user && (
            <div className="row account">
              <Link to="/account" className="navlink">{user.email}</Link>
              <Button isSmall disabled={signOut.isPending} onClick={() => signOut.mutate()}>Sign out</Button>
            </div>
          )}
        </header>
        <main className="stack-3">{children}</main>
        <SiteFooter />
      </div>
    </div>
  );
}
