// An hourly sync run by the operating system, for machines where Claude Code is
// not allowed to run hooks, or as a safety net next to the hook.
import { execFile } from "node:child_process";
import { access, mkdir, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import { gumball } from "./invocation.js";

const execute = promisify(execFile);
const LABEL = "gumball.sync";
/** The system starts the job without the settings of the user's shell. */
const PASSED_ON = ["CLAUDE_CONFIG_DIR", "GUMBALL_CONFIG_DIR", "XDG_CONFIG_HOME"];

export interface Job {
  command: string[];
  environment: Record<string, string>;
}

const escapeXml = (text: string) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

export function createLaunchAgent({ command, environment }: Job): string {
  const text = (value: string) => `<string>${escapeXml(value)}</string>`;
  const variables = Object.entries(environment).map(([name, value]) => `<key>${escapeXml(name)}</key>${text(value)}`);
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>${text(LABEL)}
  <key>ProgramArguments</key><array>${command.map(text).join("")}</array>
  <key>EnvironmentVariables</key><dict>${variables.join("")}</dict>
  <key>StartInterval</key><integer>3600</integer>
  <key>RunAtLoad</key><true/>
  <key>ProcessType</key><string>Background</string>
</dict>
</plist>
`;
}

/** In unit files, "%" starts a placeholder everywhere, and "$" a variable in commands. */
const quoteForSystemd = (text: string) =>
  `"${text.replaceAll("\\", "\\\\").replaceAll('"', '\\"').replaceAll("%", "%%")}"`;

export function createSystemdService({ command, environment }: Job): string {
  const variables = Object.entries(environment).map(([name, value]) => `Environment=${quoteForSystemd(`${name}=${value}`)}\n`);
  return `[Unit]
Description=Upload Claude Code usage to Gumball

[Service]
Type=oneshot
${variables.join("")}ExecStart=${command.map((part) => quoteForSystemd(part).replaceAll("$", "$$$$")).join(" ")}
`;
}

export const SYSTEMD_TIMER = `[Unit]
Description=Upload Claude Code usage to Gumball every hour

[Timer]
OnCalendar=hourly
RandomizedDelaySec=10min
Persistent=true

[Install]
WantedBy=timers.target
`;

const launchAgentPath = () => join(homedir(), "Library/LaunchAgents", `${LABEL}.plist`);
const systemdPath = (kind: "service" | "timer") =>
  join(process.env.XDG_CONFIG_HOME || join(homedir(), ".config"), "systemd/user", `gumball.${kind}`);

function jobPath(): string | undefined {
  if (process.platform === "darwin") return launchAgentPath();
  if (process.platform === "linux") return systemdPath("timer");
  return undefined;
}

async function write(path: string, content: string): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  // This file starts a program, so only its owner may change it.
  await writeFile(path, content, { mode: 0o644 });
}

async function control(command: string, ...options: string[]): Promise<void> {
  await execute(command, options).catch((error: { stderr?: string; message: string }) => {
    throw new Error(`The system did not accept the schedule: ${error.stderr?.trim() || error.message}`);
  });
}

const launchDomain = () => `gui/${process.getuid!()}`;
const stopLaunchAgent = () => execute("launchctl", ["bootout", `${launchDomain()}/${LABEL}`]).catch(() => {});

export async function installSchedule(command: string[]): Promise<{ path: string }> {
  const path = jobPath();
  if (!path) throw new Error(`An hourly sync is only available on macOS and Linux. Use ${gumball("install-hook")} instead.`);
  const environment = Object.fromEntries(
    PASSED_ON.flatMap((name) => (process.env[name] ? [[name, process.env[name]] as const] : [])),
  );
  if (process.platform === "darwin") {
    await stopLaunchAgent();
    await write(path, createLaunchAgent({ command, environment }));
    await control("launchctl", "bootstrap", launchDomain(), path);
  } else {
    await write(systemdPath("service"), createSystemdService({ command, environment }));
    await write(path, SYSTEMD_TIMER);
    await control("systemctl", "--user", "daemon-reload");
    await control("systemctl", "--user", "enable", "--now", "gumball.timer");
  }
  return { path };
}

export async function uninstallSchedule(): Promise<void> {
  if (!(await isScheduleInstalled())) return;
  if (process.platform === "darwin") {
    await stopLaunchAgent();
    await rm(launchAgentPath(), { force: true });
  } else {
    await control("systemctl", "--user", "disable", "--now", "gumball.timer");
    await rm(systemdPath("timer"), { force: true });
    await rm(systemdPath("service"), { force: true });
    await control("systemctl", "--user", "daemon-reload");
  }
}

export const isScheduleSupported = () => jobPath() !== undefined;

export async function isScheduleInstalled(): Promise<boolean> {
  const path = jobPath();
  return path !== undefined && access(path).then(() => true, () => false);
}
