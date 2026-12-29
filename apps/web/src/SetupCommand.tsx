// How to link a computer, for people and for coding agents.
import { type ReactNode, useState } from "react";
import { Switch } from "./components.js";
import { CopyButton } from "./feedback.js";

/** Always links to the public site, which is where the collector connects by itself. */
const SETUP_COMMANDS = { npx: "npx gumballs setup", bunx: "bunx gumballs setup" };

/** The steps are in the repository, so that the prompt stays short. */
const AGENT_PROMPT = "Follow github.com/tamirmb/gumball/blob/main/SETUP.md";

function AgentPrompt() {
  return (
    <div className="term">
      <pre data-testid="agent-prompt" className="prompt">{AGENT_PROMPT}</pre>
      <CopyButton isSmall text={AGENT_PROMPT} />
    </div>
  );
}

const WAYS = { npx: "npx", npm: "npm", bunx: "bunx", agent: "Coding agent" };

/** Every way to set up in one place. Anything inside it goes next to the note below the box. */
export function SetupPicker({ children }: { children?: ReactNode }) {
  const [way, setWay] = useState<keyof typeof WAYS>("npx");
  const lines = way === "npm" ? ["npm i -g gumballs", "gumball setup"] : [SETUP_COMMANDS[way === "bunx" ? "bunx" : "npx"]];
  return (
    <div className="setup-picker">
      <Switch label="Set up with" value={way} options={WAYS} onChange={setWay} />
      {way === "agent" ? (
        <AgentPrompt />
      ) : (
        <div className="term">
          <pre data-testid="setup-command">{lines.map((line) => <span key={line}><i>$ </i>{line}{"\n"}</span>)}</pre>
          <CopyButton isSmall text={lines.join("\n")} />
        </div>
      )}
      <p className="small">
        <span>Needs Node.js 22.13+</span>
        {children}
      </p>
    </div>
  );
}
