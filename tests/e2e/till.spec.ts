import { expect, test, type Browser, type Page } from "@playwright/test";
import { OWNER } from "./people";

// Runs after stock-in.spec.ts. Classic Derby costs 2,990 and its Black 42 has an own price of 2,750.
const CASHIER = { name: "Nila Akter", email: "nila@example.com", password: "cashier-password-1" };
const SELLER = { name: "Jamal Uddin", email: "jamal@example.com", password: "seller-password-1" };
const BLACK_42 = "8801234567891";
const PIN = "48213";

test.describe.configure({ mode: "serial" });

async function login(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.locator("[name=identifier]").fill(email);
  await page.locator("[name=password]").fill(password);
  await page.locator("form button[type=submit]").click();
  await expect(page.getByRole("navigation")).toBeVisible();
}
const asOwner = (page: Page) => login(page, OWNER.email, "owner-password-2");
const asCashier = (page: Page) => login(page, CASHIER.email, CASHIER.password);

/** Opens the counter. The print window is replaced by a note of what would be printed. */
async function counter(page: Page) {
  await page.addInitScript(() => {
    window.print = () => {
      const paper = document.querySelector("#print-receipt");
      (window as unknown as { printed: string[] }).printed = [...((window as unknown as { printed?: string[] }).printed ?? []), paper?.outerHTML ?? ""];
      dispatchEvent(new Event("afterprint"));
    };
  });
  await page.goto("/pos");
  await expect(page.getByRole("searchbox")).toBeFocused();
}
const scan = async (page: Page, code: string) => {
  await page.getByRole("searchbox").fill(code);
  await page.keyboard.press("Enter");
};
const bill = (page: Page) => page.getByRole("region", { name: "Bill" });
const pay = (page: Page, amount: string) => page.getByRole("button", { name: `Pay ${amount}` }).click();
const finish = async (page: Page) => {
  await page.getByLabel("Left and right have the same size and colour").check();
  await page.getByRole("button", { name: "Finish sale" }).click();
  await expect(page.getByRole("dialog", { name: "Sold" })).toBeVisible();
};
const size = (page: Page, label: string) => page.getByRole("button", { name: new RegExp(`^Size ${label}, `) });
const second = async (browser: Browser) => {
  const page = await (await browser.newContext({ locale: "en-GB" })).newPage();
  await asCashier(page);
  await counter(page);
  return page;
};

test("the owner sets a PIN and adds a cashier and a salesperson", async ({ page }) => {
  await asOwner(page);
  await page.goto("/account");
  await page.getByLabel("New PIN").fill("12");
  await page.getByLabel("Current password").last().fill("owner-password-2");
  await page.getByRole("button", { name: "Set PIN" }).click();
  await expect(page.getByText("Use 4 to 8 digits.")).toBeVisible();
  await page.getByLabel("New PIN").fill(PIN);
  await page.getByLabel("Current password").last().fill("owner-password-2");
  await page.getByRole("button", { name: "Set PIN" }).click();
  await expect(page.getByText("PIN saved")).toBeVisible();

  await page.goto("/staff");
  for (const [person, role] of [
    [CASHIER, "Cashier"],
    [SELLER, "Salesperson"],
  ] as const) {
    await page.getByRole("button", { name: "Add staff" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Name").fill(person.name);
    await dialog.getByLabel("Email").fill(person.email);
    await dialog.getByLabel("Role").selectOption({ label: role });
    await dialog.getByLabel("Password").fill(person.password);
    await dialog.getByRole("button", { name: "Add staff" }).click();
    await expect(dialog).toBeHidden();
  }
});

test("a cashier opens the drawer and sells one pair with the keyboard only", async ({ page }) => {
  await asCashier(page);
  await counter(page);
  await expect(page.getByText("The cash drawer is closed.")).toBeVisible();
  await page.getByRole("link", { name: "Open the drawer" }).click();
  await page.getByLabel("Cash in the drawer now").fill("২০০০");
  await page.getByRole("button", { name: "Open drawer" }).click();
  await expect(page).toHaveURL(/\/pos$/);
  await expect(page.getByRole("searchbox")).toBeFocused();

  const from = Date.now();
  await page.keyboard.type(BLACK_42);
  await page.keyboard.press("Enter");
  await expect(bill(page)).toContainText("Classic Derby");
  await expect(bill(page)).toContainText("Black, Store");
  await page.keyboard.press("F4");
  await expect(page.getByRole("dialog", { name: "Payment" })).toContainText("৳2,750");
  // The box for the pair check has the focus.
  await page.keyboard.press("Space");
  await page.getByLabel("Cash received").focus();
  await page.keyboard.type("3000");
  await expect(page.getByText("Give back: ৳250")).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog", { name: "Sold" })).toContainText("৳250");
  // PRD section 2: under 20 seconds, with the receipt.
  expect(Date.now() - from).toBeLessThan(20_000);

  const printed = await page.waitForFunction(() => (window as unknown as { printed?: string[] }).printed?.[0]);
  const paper = String(await printed.jsonValue());
  expect(paper).toMatch(/@page ?\{ ?size: ?80mm \d+mm/);
  expect(paper).toContain("Nila Akter");
  expect(paper).not.toContain("DUPLICATE");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("searchbox")).toBeFocused();
  await page.keyboard.press("F9");
  const again = await page.waitForFunction(() => (window as unknown as { printed?: string[] }).printed?.[1]);
  expect(String(await again.jsonValue())).toContain("DUPLICATE");
});

test("the Size Shelf: the last pair is sold once, and other colours are offered", async ({ page, browser }) => {
  await asCashier(page);
  await counter(page);
  const other = await second(browser);
  for (const p of [page, other]) {
    await p.getByRole("searchbox").fill("derby 42");
    await p.keyboard.press("Enter");
    await p.getByRole("button", { name: "Cognac" }).click();
    await expect(size(p, "42")).toHaveAccessibleName("Size 42, last pair");
  }
  await page.getByRole("button", { name: "Add pair" }).click();
  await pay(page, "৳2,990");
  await finish(page);

  // The other counter still shows one pair.
  await other.getByRole("button", { name: "Add pair" }).click();
  await expect(other.getByRole("alert").filter({ hasText: "Just sold: Classic Derby 42" })).toBeVisible();
  await expect(size(other, "42")).toHaveAccessibleName("Size 42, sold out");
  await expect(bill(other)).toContainText("Scan a barcode or choose a size.");
  await other.getByRole("button", { name: /^Black 42, \d+ pairs/ }).click();
  await expect(other.getByRole("button", { name: "Black", exact: true })).toHaveAttribute("aria-pressed", "true");
  // Arrow keys walk along the shelf, and Enter adds.
  await size(other, "42").focus();
  await other.keyboard.press("ArrowLeft");
  await other.keyboard.press("Enter");
  await expect(bill(other)).toContainText("41");
  await other.context().close();
});

test("search and filters show only shoes that have the size", async ({ page }) => {
  await asCashier(page);
  await counter(page);
  const card = (name: string) => page.getByRole("button", { name: new RegExp(`${name}.*৳`) });
  await page.getByRole("searchbox").fill("37");
  await expect(card("Party Heel")).toBeVisible();
  await expect(card("Classic Derby")).toHaveCount(0);
  await page.getByRole("searchbox").fill("");
  await page.getByRole("button", { name: "Women" }).click();
  await expect(card("Summer Sandal")).toBeVisible();
  await page.getByRole("button", { name: "Filters" }).click();
  await page.getByLabel("Price from").fill("2000");
  await expect(card("Summer Sandal")).toHaveCount(0);
  await expect(card("Party Heel")).toBeVisible();
  await page.getByLabel("Size in stock").selectOption("40");
  await expect(page.getByText("No shoe found.")).toBeVisible();
  // Nothing about cost or the lowest price reaches a cashier.
  const answer = page.waitForResponse((r) => r.request().method() === "POST" && r.url().endsWith("/pos"));
  await page.getByRole("button", { name: "Clear filters" }).click();
  const texts = [await (await answer).text(), await (await page.request.get("/pos")).text()];
  for (const text of texts) {
    expect(text).toContain("Classic Derby");
    expect(text.match(/(minPrice|purchasePrice|cost)\\*":\\*"?\d/i)).toBeNull();
  }
});

test("a discount above the limit needs a manager's PIN", async ({ page }) => {
  await asCashier(page);
  await counter(page);
  await scan(page, BLACK_42);
  await expect(bill(page)).toContainText("Classic Derby");
  await page.keyboard.press("F6");
  await page.getByRole("dialog").getByRole("textbox").fill("10");
  await page.getByRole("button", { name: "Apply" }).click();
  await pay(page, "৳2,475");
  const dialog = page.getByRole("dialog", { name: "A manager must approve" });
  await expect(dialog).toContainText("The discount is above your limit.");
  await expect(dialog).toContainText("The price is below the lowest price of this shoe.");
  await dialog.getByLabel("PIN").fill("0000");
  await dialog.getByRole("button", { name: "Approve" }).click();
  await expect(dialog.getByText("Wrong PIN.")).toBeVisible();
  await dialog.getByLabel("PIN").fill(PIN);
  await dialog.getByRole("button", { name: "Approve" }).click();

  // Cash and bKash together.
  const payment = page.getByRole("dialog", { name: "Payment" });
  await payment.getByRole("button", { name: "Add bKash" }).click();
  await payment.getByLabel("Cash, amount").fill("1000");
  await expect(payment.getByLabel("bKash, amount")).toHaveValue("1475");
  await payment.getByLabel("Left and right").check();
  await payment.getByRole("button", { name: "Finish sale" }).click();
  await expect(payment.getByText("Type the transaction ID.")).toBeVisible();
  await payment.getByLabel("Transaction ID").fill("9AB7XK");
  await payment.getByRole("button", { name: "Finish sale" }).click();
  await expect(page.getByRole("dialog", { name: "Sold" })).toBeVisible();
  await page.getByRole("button", { name: "Next customer" }).click();

  await page.goto("/sales?q=9AB7XK");
  await page.getByRole("link", { name: /^Open PG-R1-/ }).click();
  await expect(page.getByText(`Approved by ${OWNER.name}`)).toBeVisible();
  await expect(page.getByText("Profit on this bill")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Void this bill" })).toHaveCount(0);
});

test("the open bill survives a reload and a change of language, and can be held", async ({ page, browser }) => {
  await asCashier(page);
  await counter(page);
  await scan(page, BLACK_42);
  await expect(bill(page)).toContainText("Classic Derby");
  await scan(page, BLACK_42);
  await expect(page.getByRole("button", { name: "Pay ৳5,500" })).toBeVisible();
  await page.getByRole("button", { name: "বাংলা" }).click();
  await expect(page.getByRole("button", { name: "৳৫,৫০০ নিন" })).toBeVisible();
  await expect(page.getByRole("region", { name: "বিল" })).toContainText("42");
  await page.getByRole("button", { name: "English" }).click();
  await expect(page.getByRole("button", { name: "Pay ৳5,500" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", { name: "Pay ৳5,500" })).toBeVisible();

  await page.keyboard.press("F3");
  await page.getByLabel("Mobile number or name").fill("01811000222");
  await expect(page.getByText("Nobody found")).toBeVisible();
  await page.getByRole("button", { name: "New customer" }).click();
  await page.getByRole("dialog").getByLabel("Name", { exact: true }).fill("Rumana Haque");
  await expect(page.getByRole("dialog").getByLabel("Mobile number", { exact: true })).toHaveValue("01811000222");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(bill(page)).toContainText("Rumana Haque");
  await page.getByRole("button", { name: "Hold" }).click();
  await expect(page.getByRole("button", { name: "Held bills (1)" })).toBeVisible();

  // The salesperson sees the held bill, can open it, and cannot take money.
  const seller = await (await browser.newContext({ locale: "en-GB" })).newPage();
  await login(seller, SELLER.email, SELLER.password);
  await counter(seller);
  await expect(seller.getByRole("button", { name: /^Pay/ })).toHaveCount(0);
  await seller.getByRole("button", { name: "Held bills (1)" }).click();
  await seller.getByRole("button", { name: "Open", exact: true }).click();
  await expect(bill(seller)).toContainText("Rumana Haque");
  await seller.getByRole("button", { name: "Hold" }).click();
  await expect(seller.getByRole("button", { name: "Held bills (1)" })).toBeVisible();
  await seller.context().close();

  await page.reload();
  await page.getByRole("button", { name: "Held bills (1)" }).click();
  await page.getByRole("button", { name: "Open", exact: true }).click();
  await pay(page, "৳5,500");
  await finish(page);
});

test("the owner voids a bill, and its pairs come back", async ({ page }) => {
  await asOwner(page);
  await page.goto("/stock?q=derby");
  await page.getByRole("link", { name: "Open the stock of Classic Derby" }).click();
  // 12 before, then 1 + 1 + 2 sold.
  await expect(page.getByRole("button", { name: /^Black 42: / })).toHaveAccessibleName("Black 42: 8 pairs");
  await page.goto("/sales?q=01811000222");
  await page.getByRole("link", { name: /^Open PG-R1-/ }).click();
  await expect(page.getByText("Profit on this bill")).toBeVisible();
  await page.getByRole("button", { name: "Void this bill" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("2 pairs go back to the rack");
  await dialog.getByRole("button", { name: "Void this bill" }).click();
  await expect(dialog.getByText("This is needed.")).toBeVisible();
  await dialog.getByLabel("Reason").fill("Customer changed his mind");
  await dialog.getByRole("button", { name: "Void this bill" }).click();
  await expect(page.getByText("Voided by")).toContainText("Customer changed his mind");
  await expect(page.locator("article")).toContainText("VOID");
  await page.goto("/stock?q=derby");
  await page.getByRole("link", { name: "Open the stock of Classic Derby" }).click();
  await expect(page.getByRole("button", { name: /^Black 42: / })).toHaveAccessibleName("Black 42: 10 pairs");
});

test("the drawer is counted before the expected cash is shown", async ({ page }) => {
  await asCashier(page);
  await page.goto("/cash");
  await page.getByRole("button", { name: "Take cash out" }).click();
  await page.getByLabel("Amount").fill("100");
  await page.getByLabel("Reason").fill("Tea");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("−৳100")).toBeVisible();
  // 2,000 + 2,750 + 2,990 + 1,000 − 100 = 8,640. It must not be anywhere yet.
  expect((await (await page.request.get("/cash")).text()).includes("8,640")).toBe(false);
  await page.getByRole("button", { name: "Count and close" }).click();
  await page.getByLabel("1,000 taka notes").fill("8");
  await page.getByLabel("500 taka notes").fill("1");
  await page.getByLabel("100 taka notes").fill("1");
  await page.getByRole("button", { name: "Close the drawer" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Drawer of");
  await expect(page.locator("dl > div", { hasText: "Should be there" })).toContainText("৳8,640");
  await expect(page.getByText("৳40 too little")).toBeVisible();
  await page.getByLabel("Why is there a difference?").fill("Gave wrong change");
  await page.getByRole("button", { name: "Save reason" }).click();
  await expect(page.getByText("Gave wrong change")).toBeVisible();
  await expect(page.getByRole("button", { name: "Save reason" })).toHaveCount(0);
});

test("VAT and other selling rules come from Settings", async ({ page }) => {
  await asOwner(page);
  await page.goto("/settings");
  await page.getByLabel("VAT", { exact: true }).selectOption({ label: "Added to the bill" });
  await page.getByRole("button", { name: "Save selling rules" }).click();
  await expect(page.getByText("Type a number from 0 to 100.")).toBeVisible();
  await page.getByLabel("VAT in %").fill("7.5");
  await page.getByLabel("Compare left and right before payment").uncheck();
  await page.getByLabel("Receipt paper").selectOption({ label: "58 mm roll" });
  await page.getByRole("button", { name: "Save selling rules" }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await page.goto("/cash");
  await page.getByLabel("Cash in the drawer now").fill("500");
  await page.getByRole("button", { name: "Open drawer" }).click();
  await expect(page).toHaveURL(/\/pos$/);
  await counter(page);
  await scan(page, BLACK_42);
  await pay(page, "৳2,956.25");
  await page.getByRole("button", { name: "Finish sale" }).click();
  await expect(page.getByRole("dialog", { name: "Sold" })).toBeVisible();
  const printed = await page.waitForFunction(() => (window as unknown as { printed?: string[] }).printed?.[0]);
  expect(String(await printed.jsonValue())).toMatch(/size: ?58mm/);
});

test("the counter screens open in Bangla without errors", async ({ page }) => {
  await asOwner(page);
  await page.getByRole("button", { name: "বাংলা" }).click();
  await expect(page.getByRole("navigation")).toContainText("বিক্রি");
  const problems: string[] = [];
  page.on("console", (m) => m.type() === "error" && problems.push(m.text()));
  page.on("pageerror", (e) => problems.push(String(e)));
  for (const path of ["/pos", "/sales", "/cash", "/settings", "/account", "/audit"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  }
  expect(problems).toEqual([]);
  await page.getByRole("button", { name: "English" }).click();
  await expect(page.getByRole("navigation")).toContainText("Sell");
});
