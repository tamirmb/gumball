import { useMutation } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { request } from "./api.js";
import { Button } from "./components.js";
import { SiteFooter } from "./PublicLayout.js";
import { useSession } from "./queries.js";

export function Layout({ children }: { children: ReactNode }) {
  const session = useSession();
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
            <Link to="/" className="navlink" activeOptions={{ exact: true }}>My usage</Link>
            {/* Stays marked on every page inside a group. */}
            <Link to="/groups" className="navlink">My groups</Link>
          </nav>
          <div className="row account">
            <Link to="/account" className="navlink">{session.data?.user.email}</Link>
            <Button isSmall disabled={signOut.isPending} onClick={() => signOut.mutate()}>Sign out</Button>
          </div>
        </header>
        <main className="stack-3">{children}</main>
        <SiteFooter />
      </div>
    </div>
  );
}
