import { readFileSync } from "node:fs";
import { expect, test, type Browser, type Page } from "@playwright/test";

async function signedInPage(browser: Browser, person: string, path = "/"): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await page.goto(path);
  await page.getByRole("link", { name: person }).click();
  return page;
}

const openTab = (page: Page, name: string) =>
  page.getByRole("navigation", { name: "Group pages" }).getByRole("link", { name }).click();

const choose = (page: Page, group: string, name: string) =>
  page.getByRole("group", { name: group }).getByRole("button", { name }).click();

/** A million input tokens on Opus 5.6, which cost $4. */
function yesterdaysBucket() {
  const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 13);
  return {
    hour: `${yesterday}:00:00Z`, sessionId: "alex-session", model: "claude-opus-5-6", entrypoint: "cli", speed: "standard",
    inputTokens: 1_000_000, outputTokens: 0, thinkingTokens: 0, cacheReadTokens: 0, cacheWrite5mTokens: 0,
    cacheWrite1hTokens: 0, responseCount: 1, webSearchCount: 0, webFetchCount: 0,
  };
}

test("an owner sets up subgroups, invites someone, and they choose what to share", async ({ browser, request }) => {
  const owner = await signedInPage(browser, "Sam");
  await owner.getByRole("link", { name: "My groups" }).click();
  await owner.getByRole("link", { name: "New group" }).click();
  await owner.getByLabel("Group name").fill("Acme");
  await owner.getByLabel("Custom address").fill("Acme-Inc");
  await owner.getByRole("button", { name: "Create" }).click();
  await expect(owner.getByRole("heading", { name: "Acme" })).toBeVisible();
  await expect(owner).toHaveURL(/\/groups\/acme-inc(\?|$)/);

  await openTab(owner, "People");
  await owner.getByLabel("New subgroup").fill("Engineering");
  await owner.getByRole("button", { name: "Add", exact: true }).click();
  await owner.getByRole("navigation", { name: "Subgroups" }).getByRole("link", { name: "Engineering" }).click();
  await owner.getByLabel("New subgroup").fill("Vision");
  await owner.getByRole("button", { name: "Add", exact: true }).click();
  await owner.getByRole("navigation", { name: "Subgroups" }).getByRole("link", { name: "Vision" }).click();
  await expect(owner.getByRole("navigation", { name: "Parent groups" })).toContainText("Acme/Engineering");
  await owner.getByRole("button", { name: "Create invite link" }).click();
  const link = await owner.getByTestId("invite-link").innerText();

  const member = await signedInPage(browser, "Alex", new URL(link).pathname + new URL(link).search);
  await expect(member.getByText("Acme and its subgroup Vision")).toBeVisible();
  await member.getByRole("button", { name: "Join Acme" }).click();
  await expect(member.getByText("You are not sharing any usage with Acme yet.")).toBeVisible();
  // Members only get the leaderboard, and settings for themselves.
  await expect(member.getByRole("navigation", { name: "Group pages" }).getByRole("link")).toHaveText(["Leaderboard", "Settings"]);
  await openTab(member, "Settings");
  await expect(member.getByRole("row", { name: /Vision/ })).toContainText("Member");
  await expect(member.getByLabel("Group name")).toHaveCount(0);
  await member.getByLabel("Nickname").fill("Night Owl");
  await member.getByRole("button", { name: "Save" }).click();
  await expect(member.getByRole("button", { name: "Use my name" })).toBeVisible();

  // Approving needs an explicit sharing answer.
  // Like the real collector, this request carries no browser cookies.
  const response = await request.post("/api/auth/device/code", { data: { client_id: "tokencount-collector" } });
  expect(response.status()).toBe(200);
  const code = (await response.json()) as { user_code: string; device_code: string };
  await member.goto(`/device?user_code=${code.user_code}`);
  await expect(member.getByText("Share this device's usage with Acme?")).toBeVisible();
  await expect(member.getByRole("button", { name: "Approve" })).toBeDisabled();
  await member.getByLabel("Yes, including the last 30 days").check();
  await member.getByRole("button", { name: "Approve" }).click();
  await expect(member.getByRole("heading", { name: "Device linked" })).toBeVisible();
  const linked = await request.post("/api/v1/device/token", {
    data: { deviceCode: code.device_code, deviceName: "Alex laptop" },
  });
  expect(linked.status()).toBe(200);
  const { deviceToken } = (await linked.json()) as { deviceToken: string };
  const uploaded = await request.post("/api/v1/usage", {
    headers: { Authorization: `Bearer ${deviceToken}` },
    data: { schemaVersion: 1, collectorVersion: "0.1.0", parserVersion: 1, buckets: [yesterdaysBucket()] },
  });
  expect(await uploaded.json()).toEqual({ accepted: 1, rejected: [] });

  await owner.goto("/groups");
  await owner.getByRole("button", { name: "Leave Acme" }).click();
  await owner.getByRole("dialog").getByRole("button", { name: "Leave" }).click();
  await expect(owner.getByRole("alert")).toContainText("You are still in Acme. Every group with other people in it needs an owner.");
  await owner.getByRole("cell").getByRole("link", { name: "Acme" }).click();
  await expect(owner).toHaveURL(/\/groups\/acme-inc(\?|$)/);
  await expect(owner.getByRole("row", { name: /Alex/ })).toContainText("1Alex (Night Owl)$4.00");
  await choose(owner, "Rank", "Subgroups");
  await expect(owner.getByRole("row", { name: /Engineering/ })).toContainText("1M");
  await owner.getByLabel("Period").selectOption("Custom range");
  await owner.getByLabel("From").fill("2025-03-01");
  await owner.getByLabel("To", { exact: true }).fill("2025-03-31");
  await owner.getByRole("button", { name: "Apply" }).click();
  await expect(owner.getByRole("row", { name: /Engineering/ })).not.toContainText("1M");
  await owner.getByLabel("Period").selectOption("Last 30 days");
  await expect(owner.getByRole("row", { name: /Engineering/ })).toContainText("1M");
  const download = owner.waitForEvent("download");
  await owner.getByRole("link", { name: "Download CSV" }).click();
  expect(readFileSync(await (await download).path(), "utf8")).toContain(",Alex,alex@example.com,claude-opus-5-6,");
  await openTab(owner, "Overview");
  await expect(owner.getByText("1 of 2")).toBeVisible();
  await choose(owner, "Metric", "Tokens");
  await expect(owner.getByRole("figure").filter({ hasText: "Tokens per day" })).toBeVisible();
  await openTab(owner, "People");
  await expect(owner.getByRole("row", { name: /Alex/ })).toContainText("Sharing");
  await expect(owner.getByRole("row", { name: /Sam/ })).toContainText("Not yet");
  await expect(owner.getByRole("row", { name: /Engineering/ })).toContainText("1");

  await openTab(owner, "Settings");
  const hideNames = owner.getByLabel("Hide names on leaderboards from members, here and in every subgroup");
  await hideNames.click();
  await expect(hideNames).toBeChecked();
  await member.goto("/groups/acme-inc");
  await expect(member.getByText("This group hides names from members.")).toBeVisible();
  await expect(member.getByRole("row", { name: /Alex/ })).toContainText("You");
  await openTab(owner, "People");

  await member.goto("/");
  await member.getByLabel("Acme").selectOption("Not shared");
  await member.getByRole("dialog").getByRole("button", { name: "Cancel" }).click();
  await expect(member.getByLabel("Acme")).toHaveValue("shared");
  await member.getByLabel("Acme").selectOption("Not shared");
  await member.getByRole("dialog").getByRole("button", { name: "Stop sharing" }).click();
  await expect(member.getByLabel("Acme")).toHaveValue("private");
  await owner.reload();
  await expect(owner.getByRole("row", { name: /Alex/ })).toContainText("Not yet");

  const subgroups = owner.getByRole("navigation", { name: "Subgroups" });
  await subgroups.getByRole("link", { name: "Engineering" }).click();
  await subgroups.getByRole("link", { name: "Vision" }).click();
  await openTab(owner, "Settings");
  const inherited = owner.getByLabel("Names are hidden from members, because a group above this one hides them");
  await expect(inherited).toBeChecked();
  await expect(inherited).toBeDisabled();
  await owner.getByRole("button", { name: "Delete Vision" }).click();
  await owner.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
  await expect(owner.getByRole("heading", { name: "Acme" })).toBeVisible();

  // Opening it by ID first leaves the old address in the page's memory.
  const openFromList = async () => {
    await owner.getByRole("link", { name: "My groups" }).click();
    await owner.getByRole("cell").getByRole("link", { name: "Acme" }).click();
  };
  await openFromList();
  await openTab(owner, "Settings");
  await owner.getByLabel("Custom address").fill("acme-labs");
  await owner.getByRole("button", { name: "Save address" }).click();
  await expect(owner).toHaveURL(/\/groups\/acme-labs\?/);
  await expect(owner.getByLabel("Custom address")).toHaveValue("acme-labs");
  await openFromList();
  await expect(owner).toHaveURL(/\/groups\/acme-labs(\?|$)/);
  await openTab(owner, "Settings");
  await owner.getByLabel("Custom address").fill("");
  await owner.getByRole("button", { name: "Save address" }).click();
  await expect(owner).toHaveURL(/\/groups\/[a-z0-9]{24}\?/);
  await expect(owner.getByLabel("Custom address")).toHaveValue("");

  await expect(owner.getByRole("button", { name: "Delete Acme" })).toBeDisabled();
  await owner.getByLabel("Type Acme to confirm").fill("Acme");
  await owner.getByRole("button", { name: "Delete Acme" }).click();
  await expect(owner.getByRole("heading", { name: "My groups" })).toBeVisible();
  await expect(owner.getByRole("link", { name: "Acme" })).toHaveCount(0);
  await member.reload();
  await expect(member.getByText("Alex laptop")).toBeVisible();
  await expect(member.getByLabel("Acme")).toHaveCount(0);
});
