import { execFileSync } from "node:child_process";
import { expect, test } from "vitest";
import { createLaunchAgent, createSystemdService } from "../src/schedule.js";

const job = {
  command: ["/opt/no de/bin/node", "/home/a&b/<50%>/$cli.js", "sync", "--automatic"],
  environment: { CLAUDE_CONFIG_DIR: '/home/a "b"/100%' },
};

test("a launch agent keeps unusual characters in paths", () => {
  const agent = createLaunchAgent(job);
  expect(agent).toContain("<string>/home/a&amp;b/&lt;50%&gt;/$cli.js</string>");
  if (process.platform !== "darwin") return;
  const read = execFileSync("plutil", ["-convert", "json", "-o", "-", "-"], { input: agent, encoding: "utf8" });
  expect(JSON.parse(read)).toMatchObject({
    ProgramArguments: job.command, EnvironmentVariables: job.environment, StartInterval: 3600,
  });
});

test("a systemd service quotes paths and escapes its special characters", () => {
  const service = createSystemdService(job);
  expect(service).toContain('ExecStart="/opt/no de/bin/node" "/home/a&b/<50%%>/$$cli.js" "sync" "--automatic"\n');
  expect(service).toContain('Environment="CLAUDE_CONFIG_DIR=/home/a \\"b\\"/100%%"\n');
});
