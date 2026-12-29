import type { ReactNode } from "react";
import { Note } from "./components.js";
import { isDraft, isPlaceholder, LEGAL } from "./legal.js";
import { PublicLayout } from "./PublicLayout.js";

function Fact({ name }: { name: keyof typeof LEGAL }) {
  const value = LEGAL[name];
  return isPlaceholder(value) ? <mark>{value}</mark> : value;
}

function LegalPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <PublicLayout>
      <article className="legal">
        <h1>{title}</h1>
        {isDraft && (
          <Note kind="warn" icon="warning">This is a draft. The marked parts still have to be filled in.</Note>
        )}
        <p className="muted">In effect from <Fact name="effectiveDate" /></p>
        {children}
      </article>
    </PublicLayout>
  );
}

export function PrivacyPage() {
  return (
    <LegalPage title="Privacy">
      <p>
        Gumball counts the tokens your AI agents use. It stores numbers about your usage, and never your
        prompts, the answers, your code or your file names. Gumball is run by <Fact name="operator" />. For anything
        about your data, write to <Fact name="contact" />.
      </p>

      <h2>What is stored</h2>
      <h3>Your account</h3>
      <p>
        When you sign in with Google, we receive and store your name, email address, profile picture address, Google
        account ID, the sign-in tokens Google issues and, for company accounts, your Google Workspace domain.
      </p>
      <h3>Your sign-ins</h3>
      <p>
        Each time you sign in, we store the time, your IP address and your browser's description of itself. A cookie
        keeps you signed in. There are no advertising or analytics cookies.
      </p>
      <h3>Your computers</h3>
      <p>
        For each computer you link, we store a name, which is its network name unless you choose another, the version of
        the command-line tool, and when it was linked and last synced.
      </p>
      <h3>Your usage</h3>
      <p>
        The command-line tool reads the transcripts that supported AI agents keep on your computer, and uploads hourly
        totals. Each one holds the hour, a session ID, the model, the app and speed used, token counts by type, and the number of
        responses, web searches and web fetches. To see exactly what would be sent,
        run <code>npx gumballs sync --dry-run --json</code>.
      </p>
      <h3>Your groups</h3>
      <p>We store which groups you are in, your role, your nickname, and what you chose to share with each group.</p>
      <h3>Your public leaderboard entry</h3>
      <p>If you join, we store your handle, when you joined, which computers count and from what date.</p>

      <h2>Who can see it</h2>
      <p>Your usage is private until you share it. Joining a group shares none of it.</p>
      <ul>
        <li>
          <b>Group owners and admins</b> see the name and email address of every member. For computers you share with the
          group, they also see and can download your usage per day, model and app.
        </li>
        <li>
          <b>Other group members</b> see your usage totals next to your nickname, or your name if you have no nickname.
          The owner can hide names or usage from members.
        </li>
        <li>
          <b>Everyone</b> can see the public leaderboard. You are only on it if you choose to join. It shows the handle
          you pick and your usage totals, and never your name, email address or groups. You can leave at any time.
        </li>
        <li>
          <b>Companies that run the service for us</b> process data on our behalf: <Fact name="hosting" /> for the
          server and <Fact name="backups" /> for backups. Google handles the sign-in.
        </li>
      </ul>
      <p>We use your data to run Gumball and keep it secure. We do not sell it or use it for advertising.</p>

      <h2>How long it is kept</h2>
      <p>
        We keep your account and usage until you delete them. Unlinking a computer stops uploads but keeps the usage it
        sent. Deleting the computer removes that usage too. Expired sign-ins are removed daily. Backups may hold deleted
        data for up to about 30 more days.
      </p>

      <h2>Your choices</h2>
      <ul>
        <li>Download everything stored about your usage and groups as a file from your account page.</li>
        <li>Stop sharing a computer with a group, or leave the group, at any time.</li>
        <li>Delete a computer with its usage, or your whole account, yourself.</li>
        <li>
          Ask us about access, correction, deletion or an objection at <Fact name="contact" />. Depending on where you
          live, you may also complain to your data protection authority.
        </li>
      </ul>

      <h2>Changes</h2>
      <p>When this policy changes, we update this page and its date.</p>
    </LegalPage>
  );
}

export function TermsPage() {
  return (
    <LegalPage title="Terms">
      <p>
        These terms cover your use of Gumball, run by <Fact name="operator" />. By signing in, you agree to them. The{" "}
        <a href="/privacy">privacy policy</a> explains what happens to your data.
      </p>

      <h2>Your account</h2>
      <p>
        You need a Google account you are allowed to use. You are responsible for the computers you link. If one is lost,
        unlink it on the site. If a computer or account belongs to your employer, make sure you may share usage from it.
      </p>

      <h2>Fair use</h2>
      <ul>
        <li>Upload only your own, real usage. Do not make up or inflate numbers.</li>
        <li>Do not pretend to be someone else, or use offensive handles, nicknames or group names.</li>
        <li>Do not overload the service, get around its limits, or try to reach other people's data.</li>
      </ul>
      <p>We may hide usage that looks wrong, remove people from the public leaderboard, or close accounts that break these rules.</p>

      <h2>Groups</h2>
      <p>
        Owners and admins decide who is in a group and see what its members share. Use that information fairly, and follow
        the laws and workplace rules that apply to you.
      </p>

      <h2>Numbers are estimates</h2>
      <p>
        Usage is reported by people's own computers, and costs are estimates based on published API prices. They are not
        a bill, and may differ from what a provider charges you.
      </p>

      <h2>The service</h2>
      <p>
        Gumball is provided as it is. It can change, be unavailable or end, and we cannot promise that data is never
        lost. As far as the law allows, we are not liable for indirect losses from using it. Nothing here limits rights
        that the law does not let you give up.
      </p>

      <h2>Ending</h2>
      <p>You can delete your account at any time from your account page.</p>

      <h2>Other companies</h2>
      <p>
        Gumball is independent. The names and logos of other companies and their products belong to their owners, who do
        not endorse it.
      </p>

      <h2>Law and changes</h2>
      <p>
        These terms are governed by <Fact name="governingLaw" />. When they change, we update this page and its date.
        Questions go to <Fact name="contact" />.
      </p>
    </LegalPage>
  );
}
