import { expect, test, type Browser, type Page } from "@playwright/test";

async function signedInPage(browser: Browser, person: string, path = "/"): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await page.goto(path);
  await page.getByRole("link", { name: person }).click();
  return page;
}

test("an owner sets up subgroups, invites someone, and they choose what to share", async ({ browser, request }) => {
  const owner = await signedInPage(browser, "Sam");
  await owner.getByRole("link", { name: "New group" }).click();
  await owner.getByLabel("Group name").fill("Acme");
  await owner.getByRole("button", { name: "Create" }).click();
  await expect(owner.getByRole("heading", { name: "Acme" })).toBeVisible();

  await owner.getByLabel("New subgroup").fill("Engineering");
  await owner.getByRole("button", { name: "Add", exact: true }).click();
  await owner.getByRole("link", { name: "Engineering" }).click();
  await owner.getByLabel("New subgroup").fill("Vision");
  await owner.getByRole("button", { name: "Add", exact: true }).click();
  await owner.getByRole("link", { name: "Vision" }).click();
  await expect(owner.getByRole("navigation", { name: "Parent groups" })).toContainText("Acme/Engineering");
  await owner.getByRole("button", { name: "Create invite link" }).click();
  const link = await owner.getByTestId("invite-link").innerText();

  const member = await signedInPage(browser, "Alex", new URL(link).pathname + new URL(link).search);
  await expect(member.getByText("Acme and its subgroup Vision")).toBeVisible();
  await member.getByRole("button", { name: "Join Acme" }).click();
  await expect(member.getByText("You are not sharing any usage with Acme yet.")).toBeVisible();
  await expect(member.getByRole("heading", { name: "Settings" })).toHaveCount(0);
  await expect(member.getByRole("button", { name: "Create invite link" })).toHaveCount(0);
  await expect(member.getByText("sam@example.com")).toHaveCount(0);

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

  await owner.goto("/");
  await owner.getByRole("navigation").getByRole("link", { name: "Acme" }).click();
  await expect(owner.getByRole("row", { name: /Alex/ })).toContainText("Yes");
  await expect(owner.getByRole("row", { name: /Sam/ })).toContainText("Not yet");
  await expect(owner.getByRole("row", { name: /Engineering/ })).toContainText("1");

  await member.goto("/");
  member.once("dialog", (dialog) => dialog.accept());
  await member.getByLabel("Acme").selectOption("Not shared");
  await expect(member.getByLabel("Acme")).toHaveValue("private");
  await owner.reload();
  await expect(owner.getByRole("row", { name: /Alex/ })).toContainText("Not yet");
});
