// How the person started this program, so that messages name a command that works
// for them. Someone who used npx or bunx has no "gumball" command of their own.

export const PACKAGE = "gumball-sh";

let command = "gumball";

/** npx and bunx keep packages in folders of their own, which they may clear at any time. */
export function detectCommand(script: string, npmCommand: string | undefined): string {
  // Checked first, because bunx also describes itself as "exec".
  if (/[\\/]\.?bunx-/.test(script)) return `bunx ${PACKAGE}`;
  if (/[\\/](_npx|dlx)[\\/]/.test(script) || npmCommand === "exec") return `npx ${PACKAGE}`;
  return "gumball";
}

export function setCommand(value: string): void {
  command = value;
}

export const currentCommand = () => command;

/** Writes out a command the person can run, such as "npx gumball-sh status". */
export const gumball = (rest: string) => `${command} ${rest}`;

/** Asks for the latest version by name, because npx and bunx may otherwise reuse the old one. */
export function describeUpdate(): string {
  return command === "gumball"
    ? `npm install -g ${PACKAGE}@latest, and then: gumball setup`
    : `${command}@latest setup`;
}
