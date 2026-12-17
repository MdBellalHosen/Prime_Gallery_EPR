import { expect, test, type Page } from "@playwright/test";
import { CASHIER, OWNER } from "./people";

// One story, in order: the owner sets up staff, then the cashier logs in.
test.describe.configure({ mode: "serial" });

async function login(page: Page, identifier: string, password: string) {
  await page.goto("/login");
  await page.locator("[name=identifier]").fill(identifier);
  await page.locator("[name=password]").fill(password);
  await page.locator("form button[type=submit]").click();
}

async function asOwner(page: Page) {
  await login(page, OWNER.email, OWNER.password);
  await expect(page.getByRole("heading", { level: 1 })).toContainText(OWNER.name);
}

async function addStaff(page: Page, person: { name: string; email: string; password: string }, role: string) {
  await page.getByRole("button", { name: "Add staff" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Name").fill(person.name);
  await dialog.getByLabel("Email").fill(person.email);
  await dialog.getByLabel("Role").selectOption({ label: role });
  await dialog.getByLabel("Password").fill(person.password);
  await dialog.getByRole("button", { name: "Add staff" }).click();
}

test("sends visitors to the login page", async ({ page }) => {
  for (const path of ["/", "/staff", "/audit", "/settings"]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/login$/);
  }
});

test("gives the same answer for a wrong password and an unknown person", async ({ page }) => {
  const message = "The email, mobile number or password is not correct.";
  await login(page, OWNER.email, "wrong-password");
  await expect(page.getByRole("alert").filter({ hasText: message })).toBeVisible();
  await login(page, "nobody@example.com", "wrong-password");
  await expect(page.getByRole("alert").filter({ hasText: message })).toBeVisible();
});

test("the owner logs in with a mobile number in Bangla digits and adds a cashier", async ({ page }) => {
  await login(page, "০১৭১২-৩৪৫৬৭৮", OWNER.password);
  await expect(page.getByRole("heading", { level: 1 })).toContainText(OWNER.name);
  await page.goto("/staff");
  await addStaff(page, CASHIER, "Cashier");
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(page.getByRole("row", { name: CASHIER.name })).toContainText("Cashier");

  await addStaff(page, CASHIER, "Cashier");
  await expect(page.getByRole("dialog")).toContainText("Already used by another record.");
});

test("language and dark mode change at once, keep the open form, and follow the user", async ({ page, browser }) => {
  await asOwner(page);
  await page.goto("/settings");
  await page.getByLabel("Address").fill("12 Mirpur Road");
  await page.getByRole("button", { name: "বাংলা" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("সেটিংস");
  await expect(page.getByLabel("ঠিকানা")).toHaveValue("12 Mirpur Road");
  await page.getByRole("button", { name: "ডার্ক" }).click();
  await expect(page.locator("html")).toHaveCSS("background-color", "rgb(14, 20, 32)");
  await expect(page.getByRole("button", { name: "ডার্ক" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("group", { name: "থিম" })).toHaveAttribute("aria-busy", "false");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");

  const other = await (await browser.newContext()).newPage();
  await login(other, OWNER.email, OWNER.password);
  await expect(other.locator("html")).toHaveAttribute("lang", "bn");
  await expect(other.locator("html")).toHaveAttribute("data-theme", "dark");
  await other.context().close();

  await page.getByRole("button", { name: "English" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Settings");
});

test("dark mode stays after a reload, even when the server did not answer", async ({ page }) => {
  await page.goto("/login");
  await page.route("**/login", (route) => (route.request().method() === "POST" ? route.abort() : route.continue()));
  await page.getByRole("button", { name: "Dark" }).click();
  await expect(page.getByRole("group", { name: "Appearance" })).toHaveAttribute("aria-busy", "false");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Log in");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
});

test("saves shop details with a checked mobile number", async ({ page }) => {
  await asOwner(page);
  await page.goto("/settings");
  await page.getByLabel("Mobile number").fill("123");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Use a Bangladesh mobile number")).toBeVisible();
  await page.getByLabel("Mobile number").fill("+880 1812-345678");
  await page.getByLabel("Address").fill("12 Mirpur Road, Dhaka");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Mobile number")).toHaveValue("01812345678");
});

test("Delete all shows what stays, needs DELETE, and can be undone", async ({ page }) => {
  await asOwner(page);
  await page.goto("/staff");
  await page.getByRole("button", { name: "Delete all", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("1 will stay");
  await expect(dialog).toContainText("This is you");
  const confirm = dialog.getByRole("button", { name: "Delete", exact: true });
  await expect(confirm).toBeDisabled();
  await dialog.getByLabel("Type DELETE to confirm").fill("delete");
  await confirm.click();
  await expect(page.getByRole("row", { name: CASHIER.name })).toBeHidden();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByRole("row", { name: CASHIER.name })).toBeVisible();
});

test("a deleted person waits in Trash and comes back", async ({ page }) => {
  await asOwner(page);
  await page.goto("/staff");
  await page.getByRole("button", { name: `Delete ${CASHIER.name}` }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page.getByText("1 moved to Trash")).toBeVisible();
  await page.goto("/trash");
  await expect(page.getByText("30 days left")).toBeVisible();
  await page.getByRole("button", { name: `Restore ${CASHIER.name}` }).click();
  await expect(page.getByText("Trash is empty.")).toBeVisible();
});

test("a new role can be made, and the Admin role is locked", async ({ page }) => {
  await asOwner(page);
  await page.goto("/roles/new");
  await page.getByLabel("Name in English").fill("Helper");
  await page.getByLabel("Use the POS").check();
  await page.getByRole("button", { name: "Add role" }).click();
  await expect(page).toHaveURL(/\/roles$/);
  await expect(page.getByRole("row", { name: "Helper" })).toContainText("1 of 31");
  await page.getByRole("link", { name: "Edit Admin" }).click();
  await expect(page.getByText("It cannot be changed or deleted.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Save" })).toHaveCount(0);
});

test("a cashier sees no admin screens, and is logged out when access is turned off", async ({ page, browser }) => {
  const cashier = await (await browser.newContext()).newPage();
  await login(cashier, CASHIER.email, CASHIER.password);
  await expect(cashier.getByRole("heading", { level: 1 })).toContainText(CASHIER.name);
  await expect(cashier.getByRole("navigation").getByRole("link")).toHaveText(["Dashboard", "Sell", "Bills", "Cash drawer"]);
  for (const path of ["/staff", "/roles", "/roles/new", "/trash", "/audit", "/settings"]) {
    await cashier.goto(path);
    await expect(cashier.getByRole("heading", { level: 1 })).toHaveText("You do not have access to this page");
  }

  await asOwner(page);
  await page.goto("/staff");
  await page.getByRole("button", { name: `Edit ${CASHIER.name}` }).click();
  await page.getByLabel("Can log in").uncheck();
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("row", { name: CASHIER.name })).toContainText("Inactive");

  await cashier.goto("/");
  await expect(cashier).toHaveURL(/\/login$/);
  await login(cashier, CASHIER.email, CASHIER.password);
  await expect(cashier.getByText("password is not correct")).toBeVisible();
  await cashier.context().close();

  await page.goto("/audit");
  // The audit log is never emptied, so earlier runs may be listed too.
  await expect(page.getByText(`Edited · Staff: ${CASHIER.name}`).first()).toBeVisible();
});

test("changing the password needs the current one and logs other computers out", async ({ page, browser }) => {
  const other = await (await browser.newContext()).newPage();
  await asOwner(other);
  await asOwner(page);
  await page.goto("/account");
  await page.getByLabel("Current password").first().fill("not-my-password");
  await page.getByLabel("New password").fill("owner-password-2");
  await page.getByRole("button", { name: "Change password" }).click();
  await expect(page.getByText("This password is not correct.")).toBeVisible();
  await page.getByLabel("Current password").first().fill(OWNER.password);
  await page.getByRole("button", { name: "Change password" }).click();
  await expect(page.getByText("Password changed")).toBeVisible();
  await page.waitForLoadState("networkidle");
  await expect(page).toHaveURL(/\/account$/);
  await expect(page.getByText("Password changed")).toBeVisible();
  await other.goto("/");
  await expect(other).toHaveURL(/\/login$/);
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText(OWNER.name);
});

test("too many tries are stopped", async ({ page }) => {
  for (let i = 0; i < 5; i++) {
    await login(page, "target@example.com", `guess-${i}`);
    await expect(page.getByText("password is not correct")).toBeVisible();
  }
  await login(page, "target@example.com", "guess-6");
  await expect(page.getByText("Too many tries.")).toBeVisible();
});
