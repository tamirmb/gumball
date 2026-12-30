import { expect, test } from "@playwright/test";

test("a signed-out visitor sees the home page, and a signed-in one their usage", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Know where your tokens go." })).toBeVisible();
  const command = page.getByTestId("setup-command");
  await expect(command).toContainText("npx gumballs setup");
  await page.getByRole("button", { name: "Agent", exact: true }).click();
  await expect(page.getByTestId("agent-prompt")).toContainText("https://gumball.sh/SETUP.md");
  // The sample must never be saved as if it were someone's real usage.
  await expect(page.getByRole("button", { name: "Export image" })).toHaveCount(0);

  await page.getByRole("link", { name: "Sign in", exact: true }).click();
  await page.getByRole("link", { name: "Riley" }).click();
  await expect(page.getByRole("heading", { name: "My usage" })).toBeVisible();
});

test("the legal pages open without an account", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("contentinfo").getByRole("link", { name: "Privacy" }).click();
  await expect(page.getByRole("heading", { name: "Privacy", exact: true })).toBeVisible();
  await page.getByRole("contentinfo").getByRole("link", { name: "Terms" }).click();
  await expect(page.getByRole("heading", { name: "Terms", exact: true })).toBeVisible();
});

test("a deep link asks for sign-in and then opens the same page", async ({ page }) => {
  for (const path of ["/device?user_code=ABCD1234", "/invite?token=made-up", "/groups/made-up"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  }
  await page.goto("/device?user_code=ABCD1234");
  await page.getByRole("link", { name: "Riley" }).click();
  await expect(page.getByLabel("Login code")).toHaveValue("ABCD1234");
});

test("files for browsers and link previews are served", async ({ request }) => {
  for (const [path, type] of [["/share.png", "image/png"], ["/favicon.svg", "image/svg+xml"], ["/robots.txt", "text/plain"]] as const) {
    const response = await request.get(path);
    expect(response.headers()["content-type"]).toContain(type);
  }
  // A missing file would be answered with the home page, so check what it says.
  const instructions = await request.get("/SETUP.md");
  expect(instructions.headers()["content-type"]).toContain("text/markdown");
  expect(await instructions.text()).toContain("npx --yes gumballs setup");
});
