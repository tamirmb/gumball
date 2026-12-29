import type { ReactNode } from "react";
import { useSession } from "./queries.js";

export function SiteFooter() {
  return (
    <footer className="site-foot">
      <span className="brand">gumball</span>
      <nav aria-label="Footer">
        <a className="navlink" href="/leaderboard">Leaderboard</a>
        <a className="navlink" href="/privacy">Privacy</a>
        <a className="navlink" href="/terms">Terms</a>
      </nav>
    </footer>
  );
}

/** Around pages that anyone can open, signed in or not. */
export function PublicLayout({ children }: { children: ReactNode }) {
  const isSignedIn = Boolean(useSession().data);
  return (
    <div className="app">
      <div className="app-in">
        <header className="topbar">
          <a href="/" className="brand">gumball</a>
          <nav aria-label="Main">
            <a className="navlink" href="/leaderboard">Leaderboard</a>
            {isSignedIn && <a className="navlink" href="/">My usage</a>}
          </nav>
        </header>
        <main>{children}</main>
        <SiteFooter />
      </div>
    </div>
  );
}
