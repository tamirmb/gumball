// How to link a computer, on the home page.
import { CopyButton } from "./feedback.js";

const COMMAND = "npx gumball-sh setup";
const BUN_COMMAND = "bunx gumball-sh setup";
const PROMPT = `Set up Gumball on this computer. It uploads my Claude Code token counts to https://gumball.sh, and never prompts, code or file names.

1. Check that "node --version" shows 22.13 or later. If not, stop and tell me.
2. Run "${COMMAND}" and keep it running.
3. It opens an approval page in my browser. Show me the link and the code it prints, and wait while I approve it. Do not approve it for me.
4. When it finishes, tell me whether automatic sync is on.`;

export function SetupCommand() {
  return (
    <div className="stack-2">
      <div className="term">
        <pre><span><i>$ </i>{COMMAND}</span></pre>
        <CopyButton isSmall text={COMMAND} />
      </div>
      <p>With Bun, run <code>{BUN_COMMAND}</code>. Both need Node.js 22.13 or later.</p>
    </div>
  );
}

export function AgentPrompt() {
  return (
    <div className="stack-2">
      <pre className="prompt">{PROMPT}</pre>
      <CopyButton text={PROMPT} />
    </div>
  );
}
