import type { ReactNode } from "react";
import { SiteFooter } from "./PublicLayout.js";
import { TopBar } from "./TopBar.js";

export function Layout({ children }: { children: ReactNode }) {
  return (
    <div className="app">
      <div className="app-in">
        <TopBar />
        <main className="stack-3">{children}</main>
        <SiteFooter />
      </div>
    </div>
  );
}
