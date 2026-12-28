import { useMutation } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { request } from "./api.js";
import { Button } from "./components.js";
import { useMe, useSession } from "./queries.js";

const linkStyle = "hover:underline";
const activeLink = { className: "font-semibold" };

export function Layout({ children }: { children: ReactNode }) {
  const session = useSession();
  const me = useMe();
  const signOut = useMutation({
    mutationFn: () => request("POST", "/api/auth/sign-out", {}),
    onSuccess: () => window.location.assign("/"),
  });
  return (
    <div className="mx-auto max-w-5xl space-y-10 px-6 py-8">
      <header className="flex flex-wrap items-center justify-between gap-3 text-sm">
        <nav className="flex flex-wrap items-center gap-5">
          <Link to="/" className={linkStyle} activeOptions={{ exact: true }} activeProps={activeLink}>
            My usage
          </Link>
          {me.data?.orgs.map((org) => (
            <Link key={org.id} to="/groups/$orgId" params={{ orgId: org.id }} className={linkStyle} activeProps={activeLink}>
              {org.name}
            </Link>
          ))}
          {me.data?.canCreateOrg && (
            <Link to="/new-group" className={linkStyle} activeProps={activeLink}>
              New group
            </Link>
          )}
        </nav>
        <div className="flex items-center gap-4">
          <Link to="/account" className={linkStyle} activeProps={activeLink}>
            {session.data?.user.email}
          </Link>
          <Button disabled={signOut.isPending} onClick={() => signOut.mutate()}>
            Sign out
          </Button>
        </div>
      </header>
      {children}
    </div>
  );
}
