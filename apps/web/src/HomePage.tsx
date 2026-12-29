// What signed-out visitors see first. Everything it shows is made up and marked as a sample.
import type { ReactNode } from "react";
import { Icon } from "./artwork.js";
import { BarList } from "./charts.js";
import { Note, Tag, Tile } from "./components.js";
import { ModelBreakdown } from "./ModelBreakdown.js";
import { PublicLayout } from "./PublicLayout.js";
import { Ranking } from "./PublicLeaderboardPage.js";
import { SAMPLE_DAYS, SAMPLE_GROUP_APPS, SAMPLE_GROUP_MODELS, SAMPLE_LEADERBOARD, SAMPLE_MODELS } from "./sampleUsage.js";
import { AgentPrompt, SetupCommand } from "./SetupCommand.js";
import { SignInActions } from "./SignInPage.js";

const PITCH = 10;
const DOT_RADIUS = 3.6;

/** A month of usage as counted dots. Every day is a group of columns, and unlit dots fill the rest. */
function DotBoard({ days, columnsPerDay, rows, millionsPerDot, kind }: {
  days: number[];
  columnsPerDay: number;
  rows: number;
  millionsPerDot: number;
  kind: "wide" | "small";
}) {
  const width = (days.length * (columnsPerDay + 1) - 1) * PITCH;
  const height = rows * PITCH;
  const dots = days.flatMap((tokens, day) =>
    Array.from({ length: Math.round(tokens / millionsPerDot) }, (_, index) => ({
      x: (day * (columnsPerDay + 1) + (index % columnsPerDay) + 0.5) * PITCH,
      y: height - (Math.floor(index / columnsPerDay) + 0.5) * PITCH,
    })),
  );
  return (
    <div className={`dots ${kind}`}>
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="A made-up month of token usage, drawn as dots">
        <pattern id={`unlit-${kind}`} width={PITCH} height={PITCH} patternUnits="userSpaceOnUse">
          <circle cx="5" cy="5" r="1.3" fill="currentColor" />
        </pattern>
        <rect width={width} height={height} fill={`url(#unlit-${kind})`} opacity=".32" />
        {dots.map(({ x, y }) => <circle key={`${x}-${y}`} cx={x} cy={y} r={DOT_RADIUS} fill="currentColor" />)}
      </svg>
      <p>Sample month. One dot is {millionsPerDot}M tokens.</p>
    </div>
  );
}

function Part({ id, title, intro, isSample, children }: {
  id?: string;
  title: string;
  intro: ReactNode;
  isSample?: boolean;
  children: ReactNode;
}) {
  return (
    <section className="part" id={id}>
      <header>
        <h2>{title}</h2>
        <p>{intro}</p>
        {isSample && <p><Tag kind="warn">Sample data</Tag></p>}
      </header>
      {children}
    </section>
  );
}

export function HomePage() {
  return (
    <PublicLayout>
      <section className="hero">
        <div className="copy">
          <h1>Count every token.</h1>
          <p>
            Gumball adds up what you use in Claude Code. Keep it to yourself, compare with your group, or take a spot on
            the public leaderboard.
          </p>
          <SignInActions />
        </div>
        <DotBoard kind="wide" days={SAMPLE_DAYS} columnsPerDay={3} rows={44} millionsPerDot={4} />
        <DotBoard kind="small" days={SAMPLE_DAYS} columnsPerDay={1} rows={16} millionsPerDot={12} />
      </section>

      <Part
        title="See which models you lean on"
        intro="Your own page shows tokens by model, day and app, going back as far as your computer still has transcripts."
        isSample
      >
        <div className="stack-2">
          <ModelBreakdown models={SAMPLE_MODELS} days={30} />
          <Note>
            Gumball works with Claude Code today: the terminal, the editor extensions and the desktop app. Other coding
            agents, like the ones in this sample, are coming later.
          </Note>
        </div>
      </Part>

      <Part
        title="Climb the public leaderboard"
        intro="Join with a handle of your choice. Nobody sees your name or email address, and you can leave whenever you like."
        isSample
      >
        <Ranking rows={SAMPLE_LEADERBOARD} />
      </Part>

      <Part
        title="Compare notes with your group"
        intro="Make a group for your friends or your company and send an invite. Everyone gets the leaderboard, and owners get the overview below. Each person decides what to share."
        isSample
      >
        <div className="group-demo">
          <dl className="tiles">
            <Tile label="Cost" value="$680.75" note="At API prices" />
            <Tile label="Tokens" value="1.1B" />
            <Tile label="Active people" value="5 of 6" note="6 sharing usage" />
            <Tile label="Sessions" value="318" note="10,482 responses" />
          </dl>
          <div className="two">
            <BarList title="Models" items={SAMPLE_GROUP_MODELS} />
            <BarList title="Apps" items={SAMPLE_GROUP_APPS} />
          </div>
        </div>
      </Part>

      <Part
        title="Only numbers leave your computer"
        intro={<>Gumball reads Claude Code's transcripts on your computer, adds them up, and sends hourly totals.</>}
      >
        <div className="two sent">
          <div className="panel lift stack-2">
            <h3>Sent</h3>
            <ul>
              {["Token counts by type", "Model, app and speed", "The hour and a session ID", "Number of responses and web lookups"].map((item) => (
                <li key={item}><Icon name="check" />{item}</li>
              ))}
            </ul>
          </div>
          <div className="panel lift stack-2">
            <h3>Never sent</h3>
            <ul>
              {["Your prompts", "The answers", "Your code", "File and folder names"].map((item) => (
                <li key={item}><Icon name="close" />{item}</li>
              ))}
            </ul>
          </div>
        </div>
        <p className="after">
          Check for yourself: <code>npx gumballs sync --dry-run --json</code> prints exactly what would be sent. More in
          the <a href="/privacy">privacy policy</a>.
        </p>
      </Part>

      <Part
        id="setup"
        title="Set it up with one command"
        intro="It links your computer, uploads your usage so far, and keeps it up to date while you work."
      >
        <div className="setup">
          <SetupCommand />
          <h3>Or hand it to your coding agent</h3>
          <p>Paste this prompt. You only need to approve the link in your browser.</p>
          <AgentPrompt />
        </div>
      </Part>
    </PublicLayout>
  );
}
