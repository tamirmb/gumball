import { compareVersions } from "@gumball/shared";
import { afterEach, expect, test } from "vitest";
import { describeUpdate, detectCommand, gumball, setCommand } from "../src/invocation.js";
import { describeRejections } from "../src/rejections.js";

afterEach(() => setCommand("gumball"));

test.each([
  ["/home/sam/.npm/_npx/1a2b/node_modules/.bin/gumball", undefined, "npx gumballs"],
  ["C:\\Users\\sam\\npm-cache\\_npx\\1a2b\\node_modules\\gumballs\\dist\\cli.js", undefined, "npx gumballs"],
  ["/work/node_modules/.bin/gumball", "exec", "npx gumballs"],
  ["/tmp/bunx-501-gumballs@latest/node_modules/.bin/gumball", undefined, "bunx gumballs"],
  ["/home/sam/.bun/install/cache/.bunx-501/gumballs@latest/node_modules/.bin/gumball", "exec", "bunx gumballs"],
  ["/opt/homebrew/bin/gumball", undefined, "gumball"],
])("recognizes how %s was started", (script, npmCommand, expected) => {
  expect(detectCommand(script, npmCommand)).toBe(expected);
});

test("messages name a command that works for the person", () => {
  expect(describeUpdate()).toContain("npm install -g gumballs@latest");
  setCommand("bunx gumballs");
  expect(gumball("status")).toBe("bunx gumballs status");
  expect(describeUpdate()).toBe("bunx gumballs@latest setup");
});

test("refused uploads are explained by reason, including unknown ones", () => {
  expect(describeRejections([])).toEqual([]);
  expect(describeRejections(["hour_in_future", "account_full", "some_new_rule", "some_new_rule"])).toEqual([
    "1 hourly totals had an impossible date. Check this machine's clock.",
    "1 hourly totals did not fit, because your account stores as much as it can. Delete an old device on the website to make room.",
    "The server did not accept 2 hourly totals: some new rule.",
  ]);
});

test("versions compare by number", () => {
  expect(compareVersions("0.10.0", "0.9.9")).toBeGreaterThan(0);
  expect(compareVersions("1.0.0", "1.0.0-beta.1")).toBe(0);
  expect(compareVersions("0.0.9", "0.1.0")).toBeLessThan(0);
});
