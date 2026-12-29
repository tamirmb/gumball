// What signed-out visitors see first. The usage, leaderboard and group it shows are made up.
import type { ReactNode } from "react";
import { Icon } from "./artwork.js";
import { BarList } from "./charts.js";
import { Tile } from "./components.js";
import { HeroScene } from "./HeroScene.js";
import { ModelBreakdown } from "./ModelBreakdown.js";
import { PublicLayout } from "./PublicLayout.js";
import { Ranking } from "./PublicLeaderboardPage.js";
import { SAMPLE_GROUP_APPS, SAMPLE_GROUP_MODELS, SAMPLE_LEADERBOARD, SAMPLE_MODELS } from "./sampleUsage.js";
import { SetupPicker } from "./SetupCommand.js";

function Part({ title, intro, children }: {
  title: string;
  intro: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="part">
      <header>
        <h2>{title}</h2>
        <p>{intro}</p>
      </header>
      {children}
    </section>
  );
}

export function HomePage() {
  return (
    <PublicLayout>
      <section className="hero">
        <HeroScene />
        <h1>Know where your tokens go.</h1>
        <p>
          Gumball adds up your tokens across AI agents. Track your own usage, compete with friends, or see how
          your whole company uses AI. One command sets it up.
        </p>
        <SetupPicker><a href="/leaderboard">See the leaderboard</a></SetupPicker>
      </section>

      <Part
        title="Find out which models you really use"
        intro="See your favorites, how many tokens each one takes, and how that changes from day to day. Link all your computers and Gumball adds them up."
      >
        <ModelBreakdown models={SAMPLE_MODELS} days={30} />
      </Part>

      <Part
        title="See who burns the most tokens"
        intro="Make a group, send an invite and see who comes out on top. Think you can beat everyone else too? Join the public leaderboard."
      >
        <Ranking rows={SAMPLE_LEADERBOARD} />
      </Part>

      <Part
        title="Understand how your company uses AI agents"
        intro="Who's active, which models and apps they use, and what it all costs at API prices. One view of your whole company."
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
        title="Your prompts and code stay on your computer"
        intro={<>Gumball only sends the numbers. The collector is <a href="https://github.com/tamirmb/gumball">open source</a>, so you can check for yourself.</>}
      >
        <div className="stack-2">
          <div className="two sent">
            <div className="panel lift is-hidden stack-2">
              <h3>Never sent</h3>
              <ul>
                {["Your prompts", "The answers", "Your code", "File and folder names"].map((item) => (
                  <li key={item}><Icon name="close" size={22} />{item}</li>
                ))}
              </ul>
            </div>
            <div className="panel lift stack-2">
              <h3>Sent</h3>
              <ul>
                {["Token, response and web lookup counts", "Model, app and speed", "Hour and session ID", "Your computer's name, or one you choose"].map((item) => (
                  <li key={item}><Icon name="check" size={22} />{item}</li>
                ))}
              </ul>
            </div>
          </div>
          <p className="small muted sent-check">See exactly what would be sent: <code>npx gumballs sync --dry-run --json</code></p>
        </div>
      </Part>
    </PublicLayout>
  );
}
