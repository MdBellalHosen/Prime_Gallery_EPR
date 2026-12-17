import { expect, test, type Page } from "@playwright/test";
import readExcel from "read-excel-file/node";
import sharp from "sharp";
import writeExcel from "write-excel-file/node";
import { OWNER } from "./people";

// Runs after base.spec.ts, which changes the owner's password.
const PASSWORD = "owner-password-2";
const KEEPER = { name: "Sumon Ali", email: "sumon@example.com", password: "keeper-password-1" };

test.describe.configure({ mode: "serial" });

async function login(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.locator("[name=identifier]").fill(email);
  await page.locator("[name=password]").fill(password);
  await page.locator("form button[type=submit]").click();
  await expect(page.getByRole("navigation")).toBeVisible();
}
const asOwner = (page: Page) => login(page, OWNER.email, PASSWORD);

async function openDerby(page: Page) {
  await page.goto("/shoes?q=derby");
  await page.getByRole("link", { name: "Edit Classic Derby" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Classic Derby");
}

test("one form makes a shoe with 21 sizes", async ({ page }) => {
  await asOwner(page);
  await page.goto("/shoes/new");
  await page.getByRole("button", { name: "Add shoe" }).click();
  await expect(page.getByText("Choose at least one colour and one size.")).toBeVisible();

  await page.getByLabel("Name in English").fill("Classic Derby");
  await page.getByLabel("Name in Bangla").fill("ক্লাসিক ডার্বি");
  await page.getByLabel("Category").selectOption({ label: "Formal" });
  await page.getByLabel("Sale price").fill("২,৮৯০");
  await page.getByLabel("Minimum price").fill("3000");
  await page.getByLabel("Purchase price").fill("1657");
  for (const colour of ["Black", "Tan", "Brown"]) await page.getByRole("button", { name: colour, exact: true }).click();
  await page.getByLabel("Same number in every box").fill("2");
  await page.getByRole("button", { name: "Fill" }).click();
  await page.getByLabel("Black, size 42").fill("৫");
  await expect(page.getByText("21 sizes, 45 pairs")).toBeVisible();

  await page.getByRole("button", { name: "Add shoe" }).click();
  await expect(page.getByText("Must not be higher than the sale price.")).toBeVisible();
  await page.getByLabel("Minimum price").fill("2600");
  await page.getByRole("button", { name: "Add shoe" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Classic Derby");

  await page.goto("/shoes?q=ডার্বি");
  const row = page.getByRole("row", { name: "Classic Derby" });
  await expect(row).toContainText("৳2,890");
  await expect(row).toContainText("45");
});

test("a new brand and colour can be added from inside the form", async ({ page }) => {
  await asOwner(page);
  await openDerby(page);
  await page.getByRole("button", { name: "New brand" }).click();
  await page.getByRole("dialog").getByLabel("Name in English").fill("Step One");
  await page.getByRole("dialog").getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(page.getByLabel("Brand", { exact: true }).locator("option:checked")).toHaveText("Step One");
  await page.getByRole("button", { name: "New colour" }).click();
  await page.getByRole("dialog").getByLabel("Name in English").fill("Cognac");
  await page.getByRole("dialog").getByLabel("Code").fill("blk");
  await page.getByRole("dialog").getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("dialog")).toContainText("Already used by another record.");
  await page.getByRole("dialog").getByLabel("Code").fill("cgn");
  await page.getByRole("dialog").getByRole("button", { name: "Save" }).click();
  await expect(page.getByLabel("Cognac, size 42")).toBeVisible();
  await page.getByLabel("Cognac, size 42").fill("1");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await expect(page.getByText("28 sizes, 46 pairs")).toBeVisible();
});

test("photos are made smaller, and only staff can open them", async ({ page, request }) => {
  await asOwner(page);
  await openDerby(page);
  const photo = await sharp({ create: { width: 3200, height: 2400, channels: 3, background: "#6e432b" } }).jpeg().toBuffer();
  const input = page.locator("input[type=file]").first();
  await input.setInputFiles({ name: "note.jpg", mimeType: "image/jpeg", buffer: Buffer.from("not a picture") });
  await expect(page.getByText("This file is not a picture we can read.")).toBeVisible();
  await input.setInputFiles({ name: "shoe.jpg", mimeType: "image/jpeg", buffer: photo });
  const link = page.getByRole("link", { name: "Classic Derby, Black" });
  await expect(link).toBeVisible();
  const url = (await link.getAttribute("href"))!;
  const file = await page.request.get(url);
  expect(await sharp(await file.body()).metadata()).toMatchObject({ format: "webp", width: 1400, height: 1050 });
  expect((await request.get(url)).status()).toBe(401);
  expect((await page.request.get("/photos/..%2F..%2Fpackage.json")).status()).toBe(404);
});

test("a maker's barcode can be scanned in, but not twice", async ({ page }) => {
  await asOwner(page);
  await openDerby(page);
  await page.getByText("Barcodes and prices", { exact: true }).click();
  await page.getByLabel("Barcode, Black 41").fill("8801234567890");
  await page.getByLabel("Barcode, Black 41").press("Enter");
  await page.getByLabel("Barcode, Black 42").fill("8801234567890");
  await page.getByRole("button", { name: "Save barcodes" }).click();
  await expect(page.getByText("Already used by another record.")).toBeVisible();
  await page.getByLabel("Barcode, Black 42").fill("8801234567891");
  await page.getByLabel("Own price, Black 42").fill("2750");
  await page.getByRole("button", { name: "Save barcodes" }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
});

test("labels: one sticker for every pair, in the paper size", async ({ page }) => {
  await asOwner(page);
  await openDerby(page);
  await page.getByRole("link", { name: "Print labels" }).click();
  await page.evaluate(() => (window.print = () => {}));
  await expect(page.getByRole("button", { name: "Print 46 labels" })).toBeVisible();
  await page.getByLabel("Labels per pair").selectOption("2");
  await page.getByRole("button", { name: "Print 92 labels" }).click();
  await expect(page.locator("#print-labels .label")).toHaveCount(92);
  const pdf = (await page.pdf({ preferCSSPageSize: true })).toString("latin1");
  expect(pdf.match(/\/Type\s*\/Page\b/g)).toHaveLength(92);
  // 50 × 25 mm in points
  expect(pdf).toMatch(/\/MediaBox\s*\[0 0 14[12][.\d]* 7[01][.\d]*\]/);
});

test("a stock keeper works with shoes but never receives the cost", async ({ page, browser }) => {
  await asOwner(page);
  await page.goto("/staff");
  await page.getByRole("button", { name: "Add staff" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Name").fill(KEEPER.name);
  await dialog.getByLabel("Email").fill(KEEPER.email);
  await dialog.getByLabel("Role").selectOption({ label: "Stock keeper" });
  await dialog.getByLabel("Password").fill(KEEPER.password);
  await dialog.getByRole("button", { name: "Add staff" }).click();
  await expect(dialog).toBeHidden();

  const keeper = await (await browser.newContext()).newPage();
  await login(keeper, KEEPER.email, KEEPER.password);
  await openDerby(keeper);
  await expect(keeper.getByLabel("Sale price")).toHaveValue("2890");
  await expect(keeper.getByLabel("Purchase price")).toHaveCount(0);
  // Not hidden on the page: not sent at all.
  expect(await (await keeper.request.get(keeper.url())).text()).not.toContain("1657");
  const sheet = await readExcel(Buffer.from(await (await keeper.request.get("/shoes/export")).body()));
  expect(sheet[0].data[0]).not.toContain("Purchase price");

  await keeper.getByLabel("Sale price").fill("2990");
  await keeper.getByRole("button", { name: "Save", exact: true }).click();
  await expect(keeper.getByText("Saved", { exact: true })).toBeVisible();
  await keeper.goto("/shoes?q=derby");
  await keeper.getByRole("button", { name: /^Delete Classic Derby/ }).click();
  await expect(keeper.getByRole("dialog")).toContainText("Still has pairs in stock");
  await keeper.context().close();

  // The keeper's change did not erase the cost.
  await openDerby(page);
  await expect(page.getByLabel("Purchase price")).toHaveValue("1657");
  await expect(page.getByLabel("Sale price")).toHaveValue("2990");
});

test("import lists mistakes first, then saves the corrected file", async ({ page }) => {
  await asOwner(page);
  await page.goto("/shoes/import");
  const titles = ["Name", "Group", "Category", "Brand", "Size chart", "Sale price", "Colour", "Size", "Pairs"];
  const file = async (...rows: string[][]) => ({
    name: "shoes.xlsx",
    mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    buffer: await writeExcel([titles, ...rows].map((row) => row.map((value) => ({ type: String, value })))).toBuffer(),
  });
  const input = page.getByLabel("Excel or CSV file");
  await input.setInputFiles(await file(["Party Heel", "women", "Heel", "Nova", "Women", "2690", "Purpel", "37", "4"]));
  await expect(page.getByRole("heading", { name: "1 thing to correct" })).toBeVisible();
  await expect(page.getByRole("row", { name: "Purpel" })).toContainText("Not in your lists");

  await input.setInputFiles(
    await file(
      ["Party Heel", "women", "Heel", "Nova", "Women", "2690", "Red", "37", "4"],
      ["Party Heel", "women", "Heel", "Nova", "Women", "2690", "Red", "38", "2"],
      ["Summer Sandal", "women", "Sandal", "", "Women", "1490", "Tan", "36", "3"],
    ),
  );
  await expect(page.getByText("2 shoes, 3 sizes, 9 pairs")).toBeVisible();
  await expect(page.getByText("New brands: Nova")).toBeVisible();
  await page.getByRole("button", { name: "Import 2 shoes" }).click();
  await expect(page).toHaveURL(/\/shoes$/);
  await expect(page.getByRole("row", { name: "Party Heel" })).toContainText("Nova");

  // The exported file has the same columns and can be read again.
  const [{ data }] = await readExcel(Buffer.from(await (await page.request.get("/shoes/export?q=heel")).body()));
  expect(data).toHaveLength(3);
  expect(data[0]).toContain("Purchase price");
});

test("Delete all for shoes says how many pairs go, and Undo brings them back", async ({ page }) => {
  await asOwner(page);
  await page.goto("/shoes?q=women");
  await page.getByRole("button", { name: "Delete all 2 matching" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("9 pairs will leave the stock.");
  await dialog.getByLabel("Type DELETE to confirm").fill("DELETE");
  await dialog.getByRole("button", { name: "Delete 2" }).click();
  await expect(page.getByText("2 moved to Trash")).toBeVisible();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByRole("row", { name: "Summer Sandal" })).toBeVisible();
});

test("a copy starts with the same details, without number and stock", async ({ page }) => {
  await asOwner(page);
  await openDerby(page);
  await page.getByRole("link", { name: "Copy" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("New shoe like Classic Derby");
  await expect(page.getByLabel("Article number")).toHaveValue("");
  await expect(page.getByText("28 sizes, 0 pairs")).toBeVisible();
});

test("a size chart keeps a size that a shoe uses", async ({ page }) => {
  await asOwner(page);
  await page.goto("/lists/sizes");
  await page.getByRole("button", { name: "Edit Men" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Remove size 42" }).click();
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toContainText("Some shoes use a size you removed.");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await page.goto("/lists/unknown");
  await expect(page.getByText("This page does not exist")).toBeVisible();
});
