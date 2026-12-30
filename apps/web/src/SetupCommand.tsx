// How to link a computer, for people and for agents.
import { type ReactNode, useState } from "react";
import { Switch } from "./components.js";
import { CopyButton } from "./feedback.js";

/** Always links to the public site, which is where the collector connects by itself. */
const SETUP_COMMAND = "npx gumballs setup";

/** The site serves the steps from public/SETUP.md, so that the prompt stays short. */
const AGENT_PROMPT = "Set up Gumball from https://gumball.sh/SETUP.md";

const WAYS = { npx: "npx", agent: "Agent" };

/** Every way to set up in one place. Anything inside it goes next to the note below the box. */
export function SetupPicker({ children }: { children?: ReactNode }) {
  const [way, setWay] = useState<keyof typeof WAYS>("npx");
  return (
    <div className="setup-picker">
      <Switch label="Set up with" value={way} options={WAYS} onChange={setWay} />
      <div className="term">
        {way === "agent" ? (
          <pre data-testid="agent-prompt" className="prompt">{AGENT_PROMPT}</pre>
        ) : (
          <pre data-testid="setup-command"><i>$ </i>{SETUP_COMMAND}</pre>
        )}
        <CopyButton key={way} isSmall text={way === "agent" ? AGENT_PROMPT : SETUP_COMMAND} />
      </div>
      <p className="small">
        <span>Needs Node.js 22.13+</span>
        {children}
      </p>
    </div>
  );
}
