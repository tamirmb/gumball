import { expect, test } from "@playwright/test";

test("someone joins the public leaderboard, appears to everyone, and leaves", async ({ browser, request }) => {
  const visitor = await (await browser.newContext()).newPage();
  await visitor.goto("/leaderboard?period=all");
  await expect(visitor.getByText("Nobody is on the board yet")).toBeVisible();
  await expect(visitor.getByRole("link", { name: "My usage" })).toHaveCount(0);

  // Signing in leads back to joining. Dev appears in no other test.
  const page = await (await browser.newContext()).newPage();
  await page.goto("/leaderboard");
  await page.getByRole("link", { name: "Sign in to join" }).click();
  await page.getByRole("link", { name: "Dev", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Join the public leaderboard" })).toBeVisible();
  await expect(page.getByText("You need a linked computer first.")).toBeVisible();

  const response = await request.post("/api/auth/device/code", { data: { client_id: "gumball-collector" } });
  const code = (await response.json()) as { user_code: string; device_code: string };
  await page.goto(`/device?user_code=${code.user_code}`);
  await page.getByRole("button", { name: "Approve" }).click();
  await expect(page.getByRole("heading", { name: "Device linked" })).toBeVisible();
  const linked = await request.post("/api/v1/device/token", { data: { deviceCode: code.device_code, deviceName: "Dev laptop" } });
  const { deviceToken } = (await linked.json()) as { deviceToken: string };
  const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 13);
  const uploaded = await request.post("/api/v1/usage", {
    headers: { Authorization: `Bearer ${deviceToken}` },
    data: {
      schemaVersion: 1, collectorVersion: "0.1.0", parserVersion: 1,
      buckets: [{
        hour: `${yesterday}:00:00Z`, sessionId: "dev-session", model: "claude-opus-5-6", entrypoint: "cli", speed: "standard",
        inputTokens: 1_000_000, outputTokens: 0, thinkingTokens: 0, cacheReadTokens: 0, cacheWrite5mTokens: 0,
        cacheWrite1hTokens: 0, responseCount: 1, webSearchCount: 0, webFetchCount: 0,
      }],
    },
  });
  expect(uploaded.status()).toBe(200);

  await page.goto("/leaderboard/me");
  const join = page.getByRole("button", { name: "Join the leaderboard" });
  await expect(join).toBeDisabled();
  await page.getByLabel("Public handle").fill("Admin");
  await page.getByLabel("Dev laptop").selectOption("Count, including the last 30 days");
  await join.click();
  await expect(page.getByRole("alert")).toContainText("That handle is not available.");
  await page.getByLabel("Public handle").fill("Quick-Fox");
  await join.click();
  await expect(page).toHaveURL(/\/leaderboard$/);
  await page.getByRole("button", { name: "All time" }).click();
  await expect(page.getByRole("row", { name: /quick-fox/ })).toContainText("You");

  await visitor.reload();
  const row = visitor.getByRole("row", { name: /quick-fox/ });
  await expect(row).toContainText("$4.00");
  await expect(row).toContainText("1M");
  await expect(row).not.toContainText("You");
  await expect(visitor.getByText("Dev laptop")).toHaveCount(0);

  await page.getByRole("link", { name: "Manage my entry" }).click();
  await expect(page.getByLabel("Dev laptop")).toHaveValue("unchanged");
  await page.getByRole("button", { name: "Leave the leaderboard" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Leave" }).click();
  await expect(page.getByRole("link", { name: "Join the leaderboard" })).toBeVisible();
  await visitor.reload();
  await expect(visitor.getByText("Nobody is on the board yet")).toBeVisible();
});
