// How to link a computer, for people and for coding agents.
import { DEFAULT_SERVER } from "@gumball/shared";
import { CopyButton } from "./feedback.js";

/** The collector connects to the public site by itself. Any other site has to be named. */
function setupWith(runner: "npx" | "bunx"): string {
  const { origin } = window.location;
  return `${runner} gumball-sh setup${origin === DEFAULT_SERVER ? "" : ` --server ${origin}`}`;
}

const describeForAgent = () => `Set up Gumball on this computer, so that my Claude Code usage is counted.

1. Run this in the background, because it waits up to 10 minutes for me: ${setupWith("npx")}
2. It prints a link and a code. Show me both and ask me to approve the login in my browser. Only I may approve it, so do not open or approve the link yourself.
3. When the command ends, tell me whether setup is finished, or show me the error.`;

export function SetupCommand() {
  const command = setupWith("npx");
  return (
    <div className="stack-2">
      <div className="term">
        <pre data-testid="setup-command"><i>$ </i>{command}</pre>
        <CopyButton isSmall text={command} />
      </div>
      <p className="small muted">
        Needs Node.js 22.13 or later. If you prefer Bun: <code>{setupWith("bunx")}</code>
      </p>
    </div>
  );
}

export function AgentPrompt() {
  const prompt = describeForAgent();
  return (
    <div className="term">
      {/* Unlike a command, this is prose, so it wraps. The padding keeps it clear of the button. */}
      <pre data-testid="agent-prompt" style={{ whiteSpace: "pre-wrap", paddingTop: 56 }}>{prompt}</pre>
      <CopyButton isSmall text={prompt} />
    </div>
  );
}
