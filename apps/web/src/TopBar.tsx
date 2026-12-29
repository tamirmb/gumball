// The bar at the top of every page, signed in or not.
import { useMutation } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { request } from "./api.js";
import { useSession } from "./queries.js";

export function TopBar() {
  const session = useSession();
  const user = session.data?.user;
  const signOut = useMutation({
    mutationFn: () => request("POST", "/api/auth/sign-out", {}),
    onSuccess: () => window.location.assign("/"),
  });
  return (
    <header className={user ? "topbar has-account" : "topbar"}>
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
        {user && <Link to="/account" className="navlink email">{user.email}</Link>}
      </nav>
      {user && <button type="button" className="bar-end" disabled={signOut.isPending} onClick={() => signOut.mutate()}>Sign out</button>}
      {session.isSuccess && !user && <Link to="/sign-in" className="bar-end is-filled">Sign in</Link>}
    </header>
  );
}
