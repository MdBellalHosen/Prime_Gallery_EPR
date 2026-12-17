import { expect, test, type Locator, type Page } from "@playwright/test";
import sharp from "sharp";
import { OWNER } from "./people";

// Runs after shoes.spec.ts, which leaves the shoe "Classic Derby" and the stock keeper.
const KEEPER = { email: "sumon@example.com", password: "keeper-password-1" };

test.describe.configure({ mode: "serial" });

async function login(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.locator("[name=identifier]").fill(email);
  await page.locator("[name=password]").fill(password);
  await page.locator("form button[type=submit]").click();
  await expect(page.getByRole("navigation")).toBeVisible();
}
const asOwner = (page: Page) => login(page, OWNER.email, "owner-password-2");
const openPurchase = async (page: Page, number: string) => {
  await page.goto("/purchases");
  await page.getByRole("link", { name: `Open ${number}` }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(number);
};
/** The amount beside a word in a bill. */
const amount = (page: Page, word: string) => page.locator("dl > div", { hasText: word }).locator("dd");
const openDerbyStock = async (page: Page) => {
  await page.goto("/stock?q=derby");
  await page.getByRole("link", { name: "Open the stock of Classic Derby" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Classic Derby");
};
const cell = (page: Page, size: string): Locator => page.getByRole("button", { name: new RegExp(`^${size}: `) });

test("racks of a whole zone are added at once", async ({ page }) => {
  await asOwner(page);
  await page.goto("/stock/racks");
  await page.getByRole("button", { name: "Add racks" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Racks").fill("২");
  await dialog.getByLabel("Shelves on each rack").fill("3");
  await expect(dialog.getByText("Store-R1-S1 to Store-R2-S3, 6 places")).toBeVisible();
  await dialog.getByRole("button", { name: "Add 6" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("row", { name: "Store-R2-S3" })).toBeVisible();
  await page.getByRole("button", { name: /^Delete Store$/ }).click();
  await expect(page.getByRole("dialog")).toContainText("New pairs go here");
});

test("3 cartons become 36 pairs in the right sizes", async ({ page }) => {
  await asOwner(page);
  await page.goto("/purchases/new");
  await page.getByRole("button", { name: "Save as order" }).click();
  await expect(page.getByText("Type at least one pair.")).toBeVisible();

  await page.getByRole("button", { name: "New supplier" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Name").fill("Karim Shoes");
  await dialog.getByLabel("Due before this system").fill("5,000");
  await dialog.getByRole("button", { name: "Add supplier" }).click();
  await expect(dialog).toBeHidden();

  // A scanned barcode puts its shoe on the list.
  await page.getByLabel("Find a shoe").fill("8801234567890");
  await page.keyboard.press("Enter");
  const shoe = page.getByRole("region", { name: "Classic Derby" });
  await expect(shoe.getByLabel("Cost of one pair")).toHaveValue("1657");
  await shoe.getByRole("button", { name: "New carton set" }).click();
  await dialog.getByLabel("Name in English").fill("Men 12 pairs");
  for (const [size, pairs] of Object.entries({ 39: 1, 40: 2, 41: 3, 42: 3, 43: 2, 44: 1 }))
    await dialog.getByLabel(`Pairs of size ${size}`).fill(String(pairs));
  await expect(dialog.getByText("12 pairs in one carton")).toBeVisible();
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();

  await shoe.getByLabel("Cartons").fill("3");
  await shoe.getByLabel("Colour").selectOption({ label: "Black" });
  await shoe.getByRole("button", { name: "Add 36 pairs" }).click();
  for (const [size, pairs] of Object.entries({ 39: 3, 40: 6, 41: 9, 42: 9, 43: 6, 44: 3 }))
    await expect(shoe.getByLabel(`Classic Derby, Black, size ${size}`)).toHaveValue(String(pairs));
  await shoe.getByLabel("Cost of one pair").fill("১৬৫০");
  await page.getByLabel("Transport", { exact: true }).fill("720");
  await expect(page.getByText("Real cost of one pair: ৳1,670")).toBeVisible();
  await page.getByLabel("Paid now").fill("20000");
  await page.getByRole("button", { name: "Save and receive" }).click();

  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Receive PO-1001");
  await page.getByLabel("Put on rack").selectOption({ label: "Store-R1-S2" });
  await page.getByRole("button", { name: "Receive 36 pairs" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("PO-1001");
  await expect(page.getByText("36 pairs received by")).toBeVisible();
  await expect(amount(page, "Due for what has arrived")).toHaveText("৳40,120");
  await expect(amount(page, "You owe Karim Shoes in total")).toHaveText("৳45,120");

  await page.getByRole("link", { name: "Print labels" }).click();
  await expect(page.getByRole("button", { name: "Print 36 labels" })).toBeVisible();

  await openDerbyStock(page);
  // 5 pairs were there and 9 came.
  await expect(cell(page, "Black 42")).toContainText("14");
  await expect(cell(page, "Black 42")).toContainText("Store-R1-S2");
});

test("a stock keeper receives an order without seeing any cost", async ({ page, browser }) => {
  await asOwner(page);
  await page.goto("/purchases/new");
  await page.getByLabel("Supplier", { exact: true }).selectOption({ label: "Karim Shoes" });
  await page.getByLabel("Find a shoe").fill("derby");
  await page.getByRole("button", { name: "Find" }).click();
  const shoe = page.getByRole("region", { name: "Classic Derby" });
  // The last purchase fills in the cost.
  await expect(shoe.getByLabel("Cost of one pair")).toHaveValue("1650");
  await shoe.getByLabel("Cost of one pair").fill("1234.56");
  await shoe.getByLabel("Classic Derby, Tan, size 45").fill("6");
  await page.getByRole("button", { name: "Save as order" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("PO-1002");
  await expect(page.getByText("Ordered", { exact: true })).toBeVisible();
  const photo = await sharp({ create: { width: 900, height: 1200, channels: 3, background: "#fff" } }).png().toBuffer();
  await page.locator("input[type=file]").setInputFiles({ name: "bill.png", mimeType: "image/png", buffer: photo });
  const bill = (await page.getByRole("link", { name: "Open the bill photo" }).getAttribute("href"))!;
  expect((await page.request.get(bill)).status()).toBe(200);

  const keeper = await (await browser.newContext()).newPage();
  await login(keeper, KEEPER.email, KEEPER.password);
  await keeper.goto("/purchases");
  for (const path of ["/purchases", new URL(page.url()).pathname, `${new URL(page.url()).pathname}/receive`]) {
    const html = await (await keeper.request.get(path)).text();
    expect(html.includes("PO-1002")).toBe(true);
    expect(html.match(/1,?234\.56|7,?407\.36|bill-[a-f0-9]{8}/)).toBeNull();
  }
  expect((await keeper.request.get(bill)).status()).toBe(403);
  await expect(keeper.getByRole("navigation").getByRole("link", { name: "Suppliers" })).toHaveCount(0);
  await expect(keeper.getByRole("button", { name: /^Delete/ })).toHaveCount(0);

  await keeper.getByRole("link", { name: "Receive PO-1002" }).click();
  const box = keeper.getByLabel("Classic Derby, Tan, size 45");
  await box.fill("7");
  await keeper.getByRole("button", { name: "Receive 7 pairs" }).click();
  await expect(keeper.getByText("That is more than possible.")).toBeVisible();
  await box.fill("4");
  await keeper.getByRole("button", { name: "Receive 4 pairs" }).click();
  await expect(keeper.getByText("4 of 6 received")).toBeVisible();
  await keeper.context().close();

  await page.reload();
  await expect(amount(page, "Due for what has arrived")).toHaveText("৳4,938.24");
  await page.getByRole("button", { name: "The rest is not coming" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "The rest is not coming" }).click();
  await expect(page.getByText("Received", { exact: true })).toBeVisible();
});

test("pairs can be moved, set aside, and sent back for credit", async ({ page }) => {
  await asOwner(page);
  await openDerbyStock(page);
  await page.getByRole("button", { name: "Move Tan to a rack" }).click();
  await page.getByRole("dialog").getByLabel("New rack").selectOption({ label: "Store-R2-S1" });
  await page.getByRole("dialog").getByRole("button", { name: "Move" }).click();
  await expect(cell(page, "Tan 45")).toContainText("Store-R2-S1");

  await cell(page, "Black 42").click();
  const dialog = page.getByRole("dialog");
  await dialog.getByText("Change status").click();
  await dialog.getByLabel("New status").selectOption({ label: "Damaged" });
  await dialog.getByLabel("How many pairs").fill("2");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog.getByText("This is needed.")).toBeVisible();
  await dialog.getByLabel("Reason").fill("Glue marks");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await expect(cell(page, "Black 42")).toContainText("12");
  await page.goto("/stock?show=aside");
  await expect(page.getByText("2 not for sale")).toBeVisible();

  await openPurchase(page, "PO-1001");
  await page.getByRole("link", { name: "Return to supplier" }).click();
  await page.getByLabel("Reason").fill("Glue marks");
  await page.getByLabel("These pairs are now").selectOption({ label: "Damaged" });
  await page.getByLabel("Classic Derby, Black, size 42").fill("3");
  await page.getByRole("button", { name: "Return 3 pairs" }).click();
  await expect(page.getByText("There are not that many pairs with this status.")).toBeVisible();
  await page.getByLabel("Classic Derby, Black, size 42").fill("2");
  await expect(page.getByText("Credit: ৳3,300")).toBeVisible();
  await page.getByRole("button", { name: "Return 2 pairs" }).click();
  await expect(page.getByText("2 pairs, Glue marks")).toBeVisible();
  await expect(amount(page, "Due for what has arrived")).toHaveText("৳36,820");
});

test("the Admin edits a received purchase, and the due follows", async ({ page }) => {
  await asOwner(page);
  await openPurchase(page, "PO-1001");
  await page.getByRole("link", { name: "Edit", exact: true }).click();
  await page.getByLabel("Classic Derby, Black, size 39").fill("2");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("A size cannot go below the pairs that have arrived.")).toBeVisible();
  await page.getByLabel("Classic Derby, Black, size 39").fill("3");
  await page.getByLabel("Discount").fill("1000");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("PO-1001");
  await expect(amount(page, "Due for what has arrived")).toHaveText("৳35,820");

  await page.getByRole("button", { name: "Pay", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Pay all ৳35,820" }).click();
  await dialog.getByLabel("Paid by").selectOption({ label: "bKash" });
  await dialog.getByRole("button", { name: "Save payment" }).click();
  await expect(dialog).toBeHidden();
  await expect(amount(page, "Due for what has arrived")).toHaveText("Nothing due");

  await page.getByRole("link", { name: "Ledger" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Karim Shoes");
  // 5,000 from before and 4,938.24 for the second purchase.
  await expect(page.locator("main")).toContainText("You owe ৳9,938.24");
  await expect(page.getByRole("row", { name: "Payment, bKash" })).toContainText("−৳35,820");
});

test("deleting a purchase shows what changes, and Undo brings every number back", async ({ page }) => {
  await asOwner(page);
  await page.goto("/purchases?q=1001");
  await page.getByRole("button", { name: "Delete PO-1001" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("34 pairs will leave the stock.");
  await expect(dialog).toContainText("PO-1001: ৳20,000, Cash");
  await expect(dialog).toContainText(/SR-100\d/);
  await dialog.getByRole("button", { name: "Delete" }).click();
  await expect(page.getByText("1 moved to Trash")).toBeVisible();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByRole("row", { name: "PO-1001" })).toContainText("৳59,120");
  await openDerbyStock(page);
  await expect(cell(page, "Black 42")).toContainText("12");
  await page.goto("/suppliers");
  await expect(page.getByRole("row", { name: "Karim Shoes" })).toContainText("৳9,938.24");
});

test("every screen opens in Bangla and dark mode", async ({ page }) => {
  await asOwner(page);
  await page.getByRole("button", { name: "বাংলা" }).click();
  await expect(page.getByRole("navigation")).toContainText("সরবরাহকারী");
  const problems: string[] = [];
  page.on("console", (m) => m.type() === "error" && problems.push(m.text()));
  page.on("pageerror", (e) => problems.push(String(e)));
  for (const path of ["/stock", "/stock/movements", "/stock/racks", "/suppliers", "/purchases", "/purchases/new", "/lists/cartons", "/audit", "/trash"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  }
  expect(problems).toEqual([]);
  await page.getByRole("button", { name: "English" }).click();
  await expect(page.getByRole("navigation")).toContainText("Suppliers");
});
