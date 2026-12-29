import type { ReactNode } from "react";
import { TopBar } from "./TopBar.js";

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
  return (
    <div className="app">
      <div className="app-in">
        <TopBar />
        <main>{children}</main>
        <SiteFooter />
      </div>
    </div>
  );
}
