# Prime Gellery: Shoe Showroom ERP & POS

**Product Requirements Document (PRD)**

| | |
|---|---|
| Business | Prime Gellery, a shoe showroom in Bangladesh |
| Product | Web-based POS + ERP, made only for footwear retail |
| Version | 1.3 final (Delete All and full admin edit/delete in 6.17; language and light/dark mode in 6.18; extra showroom features in 6.19; designed screens in 9.9) |
| Date | 17 December 2026 |
| Reference | BizeaseBD POS demo (`bizeasebd.com/demo/pos`), reviewed screen by screen on 17 December 2026 |
| Currency / timezone | BDT (৳) / Asia/Dhaka |
| Languages | English and Bangla, switchable per user |

---

## 1. Summary

Prime Gellery needs one system that runs the whole showroom: selling, size-wise stock, buying, exchange, warranty, customer due, supplier due, staff, cash and profit.

The reference demo is a general shop POS. It covers the basics well, but it treats a product as one item with one stock number. A shoe is not one item. One article in 3 colours and 7 sizes is 21 separate stocks, and a customer who wants size 42 cannot use size 41. This product therefore keeps **every module of the demo** (one exception, section 4) and rebuilds the core around **Article → Colour → Size → Pair**.

**The one thing people will remember: the Size Shelf.** Tap a shoe, and its sizes appear as shoe boxes on a shelf. A full stack means plenty of stock, one box means the last pair, and an empty slot means sold out. Tap a box and it slides into the cart.

## 2. Goals and success measures

| Goal | How we measure it | Target |
|---|---|---|
| Fast billing | Time from first scan to printed receipt, 1 pair, cash | Under 20 seconds |
| Find any size fast | Time to answer "42 ache?" for any article | Under 5 seconds |
| Correct stock | Pairs that match in a monthly count | 98% or more |
| Fast exchange | Time for a same-price size exchange | Under 60 seconds |
| Cash control | Days where counted cash equals expected cash | 95% or more |
| Easy to learn | Time for a new cashier to bill alone | Under 1 hour |

These are starting targets. Review them after the first month of real use.

**Not goals for version 1:** manufacturing, a public e-commerce website, full double-entry accounting, selling this software to other shops.

## 3. Users

| Role | Main work | Must not see or do |
|---|---|---|
| **Admin (Owner)** | Everything: view, add, **edit and delete any record**, profit, approvals | – |
| **Manager** | Daily running, approvals, stock, staff | Change Owner's account |
| **Cashier** | Billing, exchange, own cash shift | Cost, profit, other shifts |
| **Salesperson** | Find sizes, request pairs, build a cart | Take payment, cost, reports |
| **Stock keeper** | Receive, label, rack, count, bring pairs | Sales totals, profit |
| **Accountant** | Expenses, dues, supplier payment, reports | Change sales or stock |
| **Auditor** | Read-only reports and audit log | Change anything |

In this document "Owner" and "Admin" are the same role. The Admin can create more roles with any mix of permissions (section 6.12).

## 4. What we take from the demo

Every menu in the demo was opened and mapped. ✅ = kept, ➕ = kept and extended for shoes.

| Demo module | What the demo has | In Prime Gellery |
|---|---|---|
| Dashboard | Today's sales, month revenue, estimated profit, orders, customers, inventory value, register status, customer credit, supplier payables, quick actions, sales chart, top selling, recent orders, low stock | ➕ plus pairs sold, broken sizes, exchange rate, size heatmap |
| POS Terminal | Search, barcode scan, category chips, customer, cart, discount, VAT, hold, note, pay, shortcut keys | ➕ plus Size Shelf, pair check, salesperson, exchange in cart |
| Returns | Look up by invoice, return items | ➕ plus one-step size/colour exchange and condition check |
| Cash Register | Open shift, opening cash, note, cash in/out, all shifts | ➕ plus note-count sheet and difference reason |
| Products | List/grid, image, category, unit, SKU, barcode, price, cost, opening stock, reorder level, available for sale | ➕ article → colour → size matrix |
| Categories | Name, parent | ➕ shoe category tree ready on day one |
| Inventory | Stock value, low stock, movements, receive purchase | ➕ plus rack location, stock count, pair condition |
| Suppliers | List, balance, ledger | ➕ plus article list, supplier claims |
| Purchases | Reference, supplier, line items, discount, tax, paid amount, notes | ➕ plus carton / size-run entry |
| Customers | Phone, loyalty, credit, orders | ➕ plus foot size, preferred brand, size history |
| Users, Roles | Staff, 9 roles, 20 permissions | ➕ extra permissions for shoe modules |
| Audit Log | Who, what, when, entity, IP, filters | ✅ |
| Sales / Purchase / Returns / Financial reports | Date range, totals, trend, top items, history, CSV | ➕ plus size, colour, brand and season reports |
| Settings: POS & tax | Tax %, max discount %, costing method, shift required, payment reference, refund confirmation | ✅ plus exchange and warranty rules |
| Settings: Branding | Name, colours, logo, address, phone, receipt footer | ✅ |
| Light / dark mode, collapsible sidebar, global search, notifications | – | ✅ |
| Billing (subscription plan) | Pay the software vendor monthly | ❌ Left out. Prime Gellery owns this system, so there is no subscription to manage |

### Problems seen in the demo that we must not repeat

| Seen in the demo | Our rule |
|---|---|
| The Financial Report page failed and showed raw database code to the user | Friendly error page with a reference number. Debug output off in production. Every report has an automated test |
| The low-stock page was nearly unreadable in dark mode (pale text on pale rows) | Every screen is checked in light and dark before release |
| 5,009 items "need attention" at once | Alerts only for items marked active, grouped by article, best sellers first |
| Stock shown as `0.000 pcs` | Pairs are whole numbers. Show `3 pairs`, never decimals |
| Broken images in the product list | If there is no photo, show a clean shoe icon |
| Product form has no size or colour | Size and colour are the core of the product |

## 5. Shoe showroom rules (core concepts)

### 5.1 Article structure

```
Article      PG-M-1042  "Classic Derby"   brand, category, gender, material, sole, season
  └ Colour   Black / Tan / Brown          own photos, own colour code
      └ Size 39 40 41 42 43 44            own SKU, barcode, stock, cost, reorder level
```

- The sellable unit is one **variant** = article + colour + size. It is counted in **pairs**.
- Price is normally set on the article. It can be overridden by colour or size.
- SKU format: `{ARTICLE}-{COLOUR}-{SIZE}`, for example `PG-M-1042-BLK-42`. It is created automatically and can be edited.
- Barcode: use the maker's barcode if the box has one; otherwise the system creates a Code 128 barcode.

### 5.2 Sizes

- Each article uses one **size chart**. Ready-made charts (editable): Men 39–45, Women 35–41, Boys/Girls 28–38, Kids 18–27, Free size.
- Sizes are stored as EU, with UK, US and foot length in cm shown beside them. **Conversion differs by brand**, so the owner can edit the chart per brand. The software must not assume one fixed conversion.
- Half sizes (for example 41.5) and an optional width (narrow, regular, wide) are supported.

### 5.3 Pair status

Every pair is in exactly one status:

| Status | Meaning | Can be sold? |
|---|---|---|
| Available | In the box, on a rack | Yes |
| Display | One or both shoes are on the showroom shelf | Yes, with the reminder "bring the display shoe" |
| Reserved | Held bill, booking or online order | Only for that order |
| Damaged | Scratch, glue, stain | Only as a clearance item with a reason |
| Mismatched / single | Left and right do not match, or one is missing | No |
| In repair | With the cobbler or supplier | No |
| Supplier claim | Waiting for supplier replacement or credit | No |

`On hand = all statuses in the shop`  
`Sellable = Available + Display`

### 5.4 Location

Stock has a place: **Zone → Rack → Shelf** (for example `Store-R2-S4`). The POS shows the location, so staff can go directly to the box.

### 5.5 Ready category tree

- **Men:** Formal, Loafer, Casual, Sneaker, Sports, Sandal, Slipper, Boot, Nagra
- **Women:** Heel, Flat, Pump, Sandal, Sneaker, Slipper, Nagra, Boot, Bridal
- **Kids:** School shoe, Sneaker, Sandal, Baby shoe, Party
- **Accessories:** Socks, Insole, Lace, Polish, Brush, Shoe tree, Belt, Wallet, Bag

Accessories can be sold without a size.

## 6. Functional requirements

**Priority:** M = must, S = should, C = could. **Phase:** see section 12.

### 6.1 Dashboard

| ID | Requirement | Priority | Phase |
|---|---|---|---|
| DSH-01 | Cards: today's sales, pairs sold, month revenue, estimated profit, bills, average bill, customers, stock value | M | 1 |
| DSH-02 | Register status, customer due, supplier due, each linked to its list | M | 1 |
| DSH-03 | Sales trend (14 / 30 / 90 days), top articles, recent bills | M | 1 |
| DSH-04 | Quick actions: New Sale, Exchange, Add Article, Receive Stock, Add Customer | M | 1 |
| DSH-05 | **Broken size alert:** good sellers whose main sizes are missing | M | 1 |
| DSH-06 | **Size heatmap:** pairs sold against pairs in stock, by size | S | 2 |
| DSH-07 | Cost and profit cards hidden from users without permission | M | 1 |
| DSH-08 | Each role opens its own home screen (cashier → POS, stock keeper → requests) | S | 2 |
| DSH-09 | Global search in the top bar: articles, SKU, barcode, bills, customers | M | 1 |
| DSH-10 | Notifications: low stock, approval needed, cash difference, due date | M | 1 |

### 6.2 POS Terminal

| ID | Requirement | Priority | Phase |
|---|---|---|---|
| POS-01 | Scan a barcode and the exact size/colour enters the cart without opening another screen | M | 1 |
| POS-02 | Search by article number, name, brand, SKU, or size (`1042 42` finds article 1042, size 42) | M | 1 |
| POS-03 | Filter by category, brand, gender, size, colour, price. The size filter shows only shoes **in stock in that size** | M | 1 |
| POS-04 | **Size Shelf:** tap an article → pick colour → sizes as boxes with stock count and rack location | M | 1 |
| POS-05 | If the size is out of stock, show the same size in other colours, then similar articles in that size | M | 1 |
| POS-06 | Cart line shows photo, article, colour, size, rack, price, discount, quantity | M | 1 |
| POS-07 | **Pair check:** before payment, cashier confirms left and right are the same size and colour. Can be turned off in settings | M | 1 |
| POS-08 | Customer: walk-in, search by phone, or quick add (name + phone) | M | 1 |
| POS-09 | Salesperson selected per bill or per line | M | 1 |
| POS-10 | Discount by line or bill, in % or ৳. Above the role's limit, a manager PIN is needed | M | 1 |
| POS-11 | **Minimum price:** for bargaining, each article has a floor price. Below it, approval is needed. The cashier sees "approval needed", not the cost | M | 1 |
| POS-12 | Payment: cash, card, bKash, Nagad, Rocket, bank, customer due, store credit, and **split** between them | M | 1 |
| POS-13 | Cash received → change calculated, with quick note buttons (৳500, ৳1,000) | M | 1 |
| POS-14 | Transaction ID required for the payment methods selected in settings | M | 1 |
| POS-15 | Hold a bill and recall it. Held pairs are reserved for 30 minutes (editable) | M | 1 |
| POS-16 | Print 80 mm or 58 mm receipt, or A4/A5 invoice. Reprints are marked "Duplicate" | M | 1 |
| POS-17 | Add-on suggestion at checkout: socks, polish, insole | S | 2 |
| POS-18 | Send the receipt by SMS or WhatsApp link | S | 2 |
| POS-19 | **Offline billing:** cash sales continue without internet and sync later (section 10.3) | S | 2 |
| POS-20 | Customer-facing second display with cart and total | C | 3 |
| POS-21 | Void a completed bill with permission and a reason; stock and payment are reversed, the bill stays visible as "Void" | M | 1 |

**Keyboard shortcuts** (can be changed in settings): `F1` search, `F2` hold, `F3` customer, `F4` pay, `F6` discount, `F7` exchange, `F8` request pair, `F9` reprint last, `Esc` close.

**Acceptance: Size Shelf**

- Given article 1042 Black has 0 pairs of 42 and Tan has 2, when the cashier opens Black, then 42 is shown as an empty slot and "Tan 42 · 2 pairs" is offered.
- Given the last pair of a size was just sold at another counter, when the cashier taps that size, then the cart refuses it with "Just sold" and the shelf updates.

### 6.3 Exchange and return

Exchange is the most common after-sale job in a shoe shop, so it is one flow, not a return plus a new sale.

```mermaid
flowchart LR
  A[Scan receipt or find by phone] --> B[Pick the pair]
  B --> C{Within time and unused?}
  C -- No --> M[Manager approval]
  C -- Yes --> D{Exchange or return?}
  M --> D
  D -- Exchange --> E[Pick new size, colour or article]
  E --> F[Collect or give back the difference]
  D -- Return --> G[Refund or store credit]
  F --> H[Old pair gets a status]
  G --> H
  H --> I[Print slip]
```

| ID | Requirement | Priority | Phase |
|---|---|---|---|
| RET-01 | Find the sale by invoice barcode, invoice number, or customer phone | M | 1 |
| RET-02 | Exchange size, colour or article in one screen; the price difference is calculated automatically | M | 1 |
| RET-03 | Condition check: sole used? box present? tag present? damage? | M | 1 |
| RET-04 | Rules in settings: exchange days (default 7), return allowed or not, sale items excluded or not | M | 1 |
| RET-05 | Returned pair goes to Available, Damaged or Supplier claim, chosen by staff | M | 1 |
| RET-06 | Refund by the original method, or as store credit with a code and expiry | M | 1 |
| RET-07 | The refund uses the price the customer **really paid** after discount | M | 1 |
| RET-08 | A pair cannot be returned twice | M | 1 |
| RET-09 | Reasons: too small, too big, defect, colour, changed mind. Used in reports | M | 1 |

**Example:** the customer paid ৳2,490 and exchanges for a ৳2,890 pair. The system collects ৳400, adds the old pair back, and removes the new pair, all under one exchange number.

### 6.4 Articles, categories and labels

| ID | Requirement | Priority | Phase |
|---|---|---|---|
| CAT-01 | Article form: name, article no., brand, category, gender, upper material, sole, heel height, occasion, season, size chart, purchase price, MRP, sale price, minimum price, photos | M | 1 |
| CAT-02 | **Matrix entry:** choose colours and sizes, and all variants are created at once; type opening stock in the colour × size grid | M | 1 |
| CAT-03 | Copy an existing article to make a new one | M | 1 |
| CAT-04 | Several photos per colour; resized automatically | M | 1 |
| CAT-05 | Brands, colours, size charts, materials and seasons are managed lists | M | 1 |
| CAT-06 | Category tree with sub-categories | M | 1 |
| CAT-07 | Print labels for box and shoe: shop name, article, colour, **large size number**, price, barcode. Default 50 × 25 mm, size editable | M | 1 |
| CAT-08 | Label quantity filled automatically from a purchase | M | 1 |
| CAT-09 | Import and export with Excel/CSV, with an error list before saving | M | 1 |
| CAT-10 | Bulk price change by brand, category or season, with preview | S | 2 |
| CAT-11 | For other roles, an article with sales can only be archived. The Admin can delete it (section 6.17) | M | 1 |

### 6.5 Inventory

| ID | Requirement | Priority | Phase |
|---|---|---|---|
| INV-01 | Stock grid, colour × size, per article, with rack location | M | 1 |
| INV-02 | Every change writes a movement: receive, sale, return, exchange, adjust, damage, display, transfer, count | M | 1 |
| INV-03 | Change pair status (section 5.3) with a reason | M | 1 |
| INV-04 | Low-stock level per size, with a default by category | M | 1 |
| INV-05 | **Stock count:** count by rack with scanner or phone, see differences, approve, adjust | M | 1 |
| INV-06 | **Broken size report:** articles where main sizes are missing while other sizes remain | M | 1 |
| INV-07 | **Slow stock:** no sale in 60 / 90 / 180 days, with money blocked | S | 2 |
| INV-08 | **Mismatched pair list:** record a single or wrong-size pair; the system suggests a matching one | S | 2 |
| INV-09 | Sales cannot make stock negative unless a user has permission | M | 1 |
| INV-10 | Transfer between branches: send → in transit → receive | C | 3 |

### 6.6 Pair request (showroom to store room)

The salesperson stays with the customer while the stock keeper brings the box.

| ID | Requirement | Priority | Phase |
|---|---|---|---|
| REQ-01 | Salesperson taps a size and sends a request with seat or name | S | 2 |
| REQ-02 | Stock keeper's screen shows article, colour, large size number, rack, waiting time, with a sound | S | 2 |
| REQ-03 | Status: Requested → Bringing → Delivered → Sold or Put back | S | 2 |
| REQ-04 | Report: requests that did not become a sale, by article and size | S | 2 |

### 6.7 Lost demand

| ID | Requirement | Priority | Phase |
|---|---|---|---|
| LST-01 | When a size is missing, one tap records "customer asked for this" | S | 2 |
| LST-02 | Optional phone number; tell the customer when the size arrives | S | 2 |
| LST-03 | Lost demand is shown on the purchase screen | S | 2 |

### 6.8 Suppliers and purchases

| ID | Requirement | Priority | Phase |
|---|---|---|---|
| PUR-01 | Supplier profile, balance, ledger, payments | M | 1 |
| PUR-02 | Purchase: reference, supplier, lines, discount, VAT, transport cost, paid amount, note, bill photo | M | 1 |
| PUR-03 | **Carton entry:** save a size run and enter only the number of cartons | M | 1 |
| PUR-04 | Purchase order → receive all or part → due created | M | 1 |
| PUR-05 | Transport cost is shared across pairs, so cost is correct | M | 1 |
| PUR-06 | Return to supplier, with credit | M | 1 |
| PUR-07 | Supplier claim for defects found after sale | S | 2 |
| PUR-08 | Reorder suggestion by size (formula in section 8) | S | 2 |

**Example size run:** one 12-pair carton = 39×1, 40×2, 41×3, 42×3, 43×2, 44×1. Enter "3 cartons, Black" and 36 pairs are placed in the right sizes.

### 6.9 Customers and loyalty

| ID | Requirement | Priority | Phase |
|---|---|---|---|
| CUS-01 | Name, phone (unique), address, birthday (optional), note | M | 1 |
| CUS-02 | **Foot profile:** size per family member, width, preferred brand | M | 1 |
| CUS-03 | Purchase history with article and size | M | 1 |
| CUS-04 | Due ledger with credit limit and due date | M | 1 |
| CUS-05 | Loyalty points: earn and redeem, rules in settings | M | 1 |
| CUS-06 | SMS for due, new arrival or size available; only to customers who agreed | S | 2 |
| CUS-07 | Customer groups: regular, VIP, wholesale, with a price list each | S | 2 |

### 6.10 Booking, warranty and repair

| ID | Requirement | Priority | Phase |
|---|---|---|---|
| SRV-01 | Booking with advance payment; the pair is reserved until a date | S | 2 |
| SRV-02 | Special order for a size not in stock | S | 2 |
| SRV-03 | Warranty period by brand or article, printed on the receipt | S | 2 |
| SRV-04 | Warranty ticket: problem (sole, stitching, colour, heel), photos, decision (repair, replace, credit, reject) | S | 2 |
| SRV-05 | Repair job: sent to, cost, expected date, customer charge, SMS when ready | S | 2 |
| SRV-06 | Defect report by brand and supplier | S | 2 |

### 6.11 Cash, expense and accounts

| ID | Requirement | Priority | Phase |
|---|---|---|---|
| ACC-01 | Open shift with opening cash; cash in and cash out with reason | M | 1 |
| ACC-02 | Close shift: count notes (৳1,000, 500, 200, 100 …), see expected, counted and difference | M | 1 |
| ACC-03 | The cashier types the counted cash **before** seeing the expected cash | M | 1 |
| ACC-04 | Expenses: rent, electricity, salary, transport, tea, repair, with bill photo | M | 1 |
| ACC-05 | Balances: cash, bank, bKash, Nagad, Rocket, card; transfer between them, with charges | M | 1 |
| ACC-06 | Daily closing report, printable | M | 1 |
| ACC-07 | Profit and loss by day, month and year | M | 1 |
| ACC-08 | Receive customer due and pay supplier due, full or partial, with a receipt | M | 1 |

### 6.12 Staff, roles and audit

| ID | Requirement | Priority | Phase |
|---|---|---|---|
| USR-01 | Users with role, phone, PIN for quick POS switching, active or inactive | M | 1 |
| USR-02 | Role editor with permission checkboxes | M | 1 |
| USR-03 | Audit log: who, what, old value, new value, when, device. Cannot be edited or deleted | M | 1 |
| USR-04 | Sales target and commission per pair, % or brand; reversed when the pair is returned | S | 2 |
| USR-05 | Attendance, leave, salary, advance | C | 3 |

**Permissions from the demo (20):** manage settings & branding · users · roles · categories · products · suppliers · inventory · customers · view reports & exports · access POS · apply discount · approve discount above limit · override price · process returns · open/close own shift · manage all shifts · void sales · view cost & profit · manage ledgers · view audit log.

**Added for Prime Gellery (11):** sell below minimum price · approve late exchange · approve stock count · sell with negative stock · change pair status · manage warranty & repair · manage expenses · manage offers · view own commission · view all commissions · bulk delete and restore.

Empty Trash and Reset shop data are for the Owner only and cannot be given to another role.

### 6.13 Offers

| ID | Requirement | Priority | Phase |
|---|---|---|---|
| OFR-01 | % or ৳ off by article, brand, category, season or size, with start and end date | S | 2 |
| OFR-02 | Buy X get Y, combo price, coupon code | S | 2 |
| OFR-03 | **Last-size clearance:** suggest a discount for broken size runs | S | 2 |
| OFR-04 | Eid, Puja, winter and back-to-school campaigns, each with its own report | S | 2 |

### 6.14 Reports

All reports have a date range, filters, totals, a chart where useful, and export to Excel/CSV and PDF.

| Report | Shows | Phase |
|---|---|---|
| Sales | Gross, discount, returns, net, VAT, bills, average bill, by day, hour, cashier and payment method | 1 |
| **Size-wise sales** | Pairs sold, stock and sell-through per size | 1 |
| Article, brand, category, colour | Pairs, revenue, profit | 1 |
| Purchase | By supplier, article and period | 1 |
| Exchange and return | Reasons, top returned articles, "too small / too big" by article | 1 |
| Financial | Sales, cost of goods, gross profit, expenses, net profit | 1 |
| Stock value and movement | By category, brand and rack | 1 |
| Customer due / supplier due | Amount and age | 1 |
| Shift and cash difference | By cashier | 1 |
| Broken size, slow stock, lost demand | What to buy, what to clear | 1 (broken size), 2 |
| Salesperson | Pairs, revenue, commission, returns | 2 |
| Season comparison | This Eid against last Eid | 3 |

"Too small" returns for one article usually mean it runs small. When enough such returns exist, the POS shows the note "Runs small, suggest one size up".

### 6.15 Settings

Shop profile and branding · receipt and invoice layout · label size · VAT · max discount per role · costing method · shift rules · payment methods and reference rules · exchange, return and warranty rules · size charts · loyalty · SMS provider · printers · language (screen and receipt) · light/dark mode · backup · data export · trash and data reset · users and roles.

### 6.16 Online orders (Phase 3)

Manual entry of Facebook and phone orders, COD, delivery charge, courier booking and status, returned-parcel handling. Online and showroom sales use the same stock.

### 6.17 Admin edit and delete, Delete all, data reset

The Admin can edit and delete everything. Other roles can do only what their permissions allow, and follow the safer rules in part B.

**A. Admin can edit and delete any record**

| ID | Requirement | Priority | Phase |
|---|---|---|---|
| ADM-01 | Admin sees **Edit** and **Delete** on every record: articles, stock, sales, returns, purchases, payments, dues, expenses, shifts, customers, suppliers, staff, offers, settings | M | 1 |
| ADM-02 | Admin can edit a **completed sale**: pair, size, price, discount, customer, salesperson, payment, date | M | 1 |
| ADM-03 | After an edit or delete, stock, dues, cash, loyalty points, commission, profit and reports are **recalculated automatically** | M | 1 |
| ADM-04 | Before saving, a short "What will change" box is shown, for example: `Stock +1 pair (42 Black) · Cash −৳2,490 · Profit −৳890` | M | 1 |
| ADM-05 | If other records are linked (a sale with an exchange, a purchase with a payment), they are listed and deleted or changed together | M | 1 |
| ADM-06 | Deleted records go to Trash for 30 days and can be restored with their stock and money effect | M | 1 |
| ADM-07 | Changing a bill from a closed shift is allowed. The shift is marked "Changed after closing"; the cash counted that day stays as it was | M | 1 |
| ADM-08 | An edited bill prints with "Revised" and the date. Its invoice number does not change, and a deleted number is never used again | M | 1 |

Only two things are protected, even from the Admin:

1. **The audit log.** It records every edit and delete with old value, new value, name and time. If it could be edited, nobody could find out what happened when a staff member uses the Admin login.
2. **The last Admin account.** It cannot be deleted, or nobody could log in.

**Acceptance: Admin deletes a sale**

- Given a completed cash sale of 1 pair, Black 42, at ৳2,490, when the Admin deletes it, then stock of Black 42 goes up by 1, that day's sales and expected cash go down by ৳2,490, the bill is in Trash, and the audit log shows who deleted it. When the Admin restores it, all numbers return to what they were.

**B. Delete All in a list** (daily use)

| ID | Requirement | Priority | Phase |
|---|---|---|---|
| DEL-01 | Checkbox on each row, "Select all", and the buttons **Delete selected** and **Delete all** on every list. Non-admin users see them only on articles, categories, brands, customers, suppliers, held bills and notifications, and only with permission | M | 1 |
| DEL-02 | If a filter or search is on, Delete all removes only the matching rows, and the button shows the number: "Delete all 48 matching" | M | 1 |
| DEL-03 | Before deleting, a summary shows what will happen: how many move to Trash, how many are archived, how many are skipped, and why | M | 1 |
| DEL-04 | For Delete all, or for more than 10 rows, the user types `DELETE` to confirm | M | 1 |
| DEL-05 | Deleted rows stay in **Trash** for 30 days and can be restored, one by one or all together. An Undo button shows for 10 seconds after deleting | M | 1 |
| DEL-06 | "Empty Trash" deletes permanently. Owner only, with password | M | 1 |
| DEL-07 | Needs the "Bulk delete" permission. Every use is written to the audit log with the number of rows | M | 1 |

What happens to each row:

| Row | Other roles | Admin |
|---|---|---|
| Never used in a sale, purchase or stock movement | Moves to Trash | Moves to Trash |
| Used before, now no stock and no due | Archived: hidden from lists and POS | Chooses Archive or Delete. Old bills keep the saved name, size and price |
| Article with pairs in stock | Skipped. Clear the stock first | Can delete; the stock is removed too |
| Customer or supplier with a due balance | Skipped. Settle the due first | Can delete; the due is written off |
| Category or brand that still has articles | Skipped. Move the articles first | Can delete; articles move to "Uncategorised" |
| Sales, purchases, payments, expenses | No delete button | Can delete one, selected or all; totals recalculate (part A) |

Other roles correct sales and payments with void, return or a reverse entry.

**C. Reset shop data** (Settings → Data; for clearing test data before opening)

| ID | Requirement | Priority | Phase |
|---|---|---|---|
| DEL-08 | **Clear transactions:** removes sales, purchases, payments, expenses, shifts, dues, loyalty points and stock. Keeps articles, customers, suppliers, staff and settings | M | 1 |
| DEL-09 | **Delete everything:** also removes articles, customers, suppliers and all staff except the Owner. Keeps the Owner account, settings and audit log | M | 1 |
| DEL-10 | Owner only. Steps: see the number of records → password and two-step code → type the shop name → confirm | M | 1 |
| DEL-11 | A full backup is made first. If the backup fails, nothing is deleted. The Owner can restore it for 30 days | M | 1 |
| DEL-12 | Cannot start while a cash shift is open or a register has unsynced bills | M | 1 |

**Acceptance: Delete all**

- Given a Manager with the bulk delete permission and 50 articles of which 30 were never used, 15 were sold before and have no stock, and 5 have stock, when the user presses Delete all and confirms, then 30 go to Trash, 15 are archived, 5 are skipped with the reason, and last month's sales report does not change.

### 6.18 Language and light/dark mode

| ID | Requirement | Priority | Phase |
|---|---|---|---|
| UI-01 | Full **English** and **Bangla**: menus, buttons, forms, messages, errors, reports, printed receipts, SMS | M | 1 |
| UI-02 | The language switch is in the top bar of every screen. It changes the screen at once, without a reload and without losing the open bill | M | 1 |
| UI-03 | In Bangla, money, dates and quantities use Bangla digits: ৳২,৮৯০, ১৭ ডিসেম্বর ২০২৬, ৩ জোড়া | M | 1 |
| UI-04 | **Size, article, SKU, barcode and invoice numbers stay in English digits in both languages**, because they must match the box, the label and the scanner | M | 1 |
| UI-05 | Number boxes accept both Bangla and English digits. Values are saved the same way in the database | M | 1 |
| UI-06 | Articles, categories, colours and expense types have an English name and an optional Bangla name. If one is missing, the other is shown | M | 1 |
| UI-07 | The receipt language is chosen in Settings: English, Bangla or both. It does not depend on the cashier's screen language | M | 1 |
| UI-08 | Search works with either name: `derby` and `ডার্বি` find the same shoe | M | 1 |
| UI-09 | **Light and dark mode** on every screen, with the switch in the top bar. The first visit follows the device setting | M | 1 |
| UI-10 | Language and mode are saved per user, so they follow the user to another computer. The login page remembers the last choice on that device | M | 1 |
| UI-11 | Printed receipts, invoices, labels and PDF reports are always black on white, also when the screen is dark | M | 1 |
| UI-12 | No word is written directly in the code. A test fails if a text exists in one language only | M | 1 |

**Acceptance: language**

- Given a cashier has 2 pairs in an open bill of ৳5,500 in English, when they press বাংলা, then the total shows ৳৫,৫০০, the sizes still show 41 and 42, and both pairs are still in the bill.

### 6.19 Extra features for a shoe showroom

| ID | Requirement | Priority | Phase |
|---|---|---|---|
| EXT-01 | Scan barcodes with a phone camera for stock check and stock count | S | 2 |
| EXT-02 | Daily summary to the Admin by SMS or WhatsApp at closing: sales, pairs, cash, due, broken sizes | S | 2 |
| EXT-03 | Gift receipt without price, which still allows a size exchange | S | 2 |
| EXT-04 | Gift voucher: sell, redeem, balance, expiry | C | 3 |
| EXT-05 | Price tag and "Sale" tag printing for the display shelf | S | 2 |
| EXT-06 | Display list: which article and size is on the showroom shelf, and since when | S | 2 |
| EXT-07 | Shoe-care add-ons suggested by material: polish for leather, cleaner for sneakers, spray for suede | C | 3 |
| EXT-08 | School and office group orders with a size list and one bill | C | 3 |
| EXT-09 | Automatic screen lock after some minutes without use; the open bill stays safe | M | 1 |
| EXT-10 | Download all shop data as Excel files from Settings | M | 1 |
| EXT-11 | Short help on each screen in both languages, and a practice mode with sample data for new staff | S | 2 |

## 7. Main screens

1. **Login:** email/phone + password; PIN switch inside the POS
2. **Dashboard**
3. **POS Terminal:** left = search, filters, articles; right = cart and payment
4. **Size Shelf** (panel inside the POS)
5. **Payment** and success
6. **Exchange & Return**
7. **Cash Register**
8. **Articles:** list, form with matrix, label printing
9. **Inventory:** grid, movements, count, broken sizes
10. **Purchases:** order, receive, carton entry
11. **Suppliers** and **Customers:** list, profile, ledger
12. **Store room screen:** pair requests
13. **Bookings, Warranty & Repair**
14. **Expenses & Accounts**
15. **Offers**
16. **Reports**
17. **Staff, Roles, Audit Log**
18. **Settings**, including Trash and Reset shop data

**Sidebar order:** Dashboard · **Sell** (POS, Exchange & Return, Cash Register, Bookings) · **Shoes & Stock** (Articles, Categories, Inventory, Purchases, Suppliers, Pair Requests) · **People** (Customers, Warranty & Repair, Staff, Roles) · **Money** (Expenses, Accounts, Offers) · **Reports** · **Settings** (Settings, Audit Log).

## 8. Calculations

These must be unit-tested. Money is stored as an exact decimal, never a floating-point number.

| Item | Formula |
|---|---|
| Line total | Price × pairs − line discount |
| Bill total (VAT added on top) | Σ line totals − bill discount + VAT |
| VAT inside price | Amount × rate ÷ (100 + rate) |
| Weighted average cost | (old pairs × old cost + new pairs × new cost) ÷ (old pairs + new pairs) |
| Gross profit | Net sales without VAT − cost of pairs sold |
| Net profit | Gross profit − expenses |
| Expected cash | Opening + cash sales + due collected in cash + booking advance in cash + cash in − cash refunds − cash expenses − supplier paid in cash − cash out |
| Sell-through % | Pairs sold ÷ (pairs sold + pairs on hand) × 100 |
| Reorder pairs per size | Average daily sale × (supplier days + safety days) − sellable − already ordered (not below 0) |

**Cost example:** 4 pairs at ৳1,500 and 8 new pairs at ৳1,650 → ৳19,200 ÷ 12 = **৳1,600** per pair.

**Bill discount** is shared across lines in proportion to their value, so a later return refunds the correct amount. Rounding difference goes to the last line.

**Cost at the time of sale** is saved on each sale line. Later purchases must not change old profit.

## 9. UI and design system

### 9.1 Direction

The look is a modern shoe showroom: cool, clean surfaces, deep navy, and one bright **shoebox orange** used in few places. Photos of shoes bring the rest of the colour.

Rules:

- **Orange has two jobs only:** the selected size and the main action on the screen (Pay). Nothing else is orange.
- Size numbers are the largest thing on the Size Shelf, label and pair request.
- Stock is never shown by colour alone; there is always a number or a word.
- One main button per screen.
- Delete buttons use `danger` with an outline, never orange, and sit away from the main button. On the confirm screen, Cancel is selected by default.
- Simple words on buttons: "Pay ৳2,890", "Exchange pair", "Receive 36 pairs".

### 9.2 Colours

All text pairs below were calculated and are above the WCAG AA level of 4.5:1.

| Token | Light | Dark | Use |
|---|---|---|---|
| `bg` | `#F4F6F9` | `#0E1420` | Page |
| `surface` | `#FFFFFF` | `#172033` | Cards, tables |
| `text` | `#121826` | `#E8ECF4` | Main text |
| `text-muted` | `#586174` | `#9AA6BC` | Secondary text |
| `border-input` | `#858FA3` | `#66738C` | Inputs (3:1 or more) |
| `primary` | `#1D3461` | `#8FB2FF` | Navigation, links, normal buttons |
| `on-primary` | `#FFFFFF` | `#0E1420` | Text on primary |
| `accent` | `#F47B20` | `#FF9142` | Selected size, Pay |
| `on-accent` | `#121826` | `#0E1420` | Text on orange. **Never white:** white on this orange is only 2.7:1 |
| `success` | `#14713D` | `#5FD08F` | Paid, in stock |
| `warning` | `#8A5A00` | `#F0C04A` | Last pair, low stock |
| `danger` | `#B3261E` | `#FF8A80` | Sold out, delete, cash short |
| `info` | `#0B6B8A` | `#6CCBE8` | Reserved, information |

**More tokens used in the designed screens**

| Token | Light | Dark | Use |
|---|---|---|---|
| `surface-2` | `#EAEEF4` | `#212C44` | Switch background, selected row, size cells |
| `line` | `#D9DFE8` | `#2D3954` | Thin dividers |
| `nav` | `#1D3461` | `#090D16` | Side menu |
| `nav-active` | `#2F4B82` | `#26334F` | Open menu item |
| `box` / `box-lid` | `#CBD6EA` / `#A9BADA` | `#3A4B6B` / `#526789` | Shoe boxes on the Size Shelf |
| `accent-lid` | `#D9640C` | `#E0742A` | Lid of the selected box |
| `shelf` | `#1D3461` | `#8FB2FF` | The shelf line under the boxes |
| `stage` | `#E1E8F2` | `#465678` | Background behind a shoe photo, so black shoes stay visible in dark mode |
| `chart` | `#3A68C9` | `#7FA4F5` | Bars in charts, one colour only |

### 9.3 Type, spacing and shape

- **Font:** Anek Latin + Anek Bangla, one family made for both scripts, so English and Bangla sit well together. Fallback: Noto Sans Bengali, system sans.
- **Numbers:** tabular figures in tables, cart and totals.
- **Scale:** 12 / 14 / 16 / 20 / 28 / 40 px. Body 16 px in the POS, 14 px in tables.
- **Spacing:** 4 px steps. **Corner radius:** 6 px inputs, 10 px cards; size boxes 4 px so they look like boxes.
- **Touch targets:** at least 44 × 44 px; size boxes at least 64 × 64 px.

### 9.4 The Size Shelf

```
 Classic Derby · 1042                    ৳2,890
 (●) Black   ( ) Tan   ( ) Brown

  ┌────┐ ┌────┐ ┌────┐ ┏━━━━┓ ┌────┐ ┌╌╌╌╌┐
  │ 39 │ │ 40 │ │ 41 │ ┃ 42 ┃ │ 43 │ ╎ 44 ╎
  │ 2  │ │ 5  │ │ 4  │ ┃ 1  ┃ │ 3  │ ╎ 0  ╎
  └────┘ └────┘ └────┘ ┗━━━━┛ └────┘ └╌╌╌╌┘
 ══════════════════════════════════════════════
  EU 42 · Last pair · Rack R2-S4      [ Add pair ]
```

- The stack behind each box grows with stock: 1, 2, or 3+ boxes.
- Sold out: dashed empty slot, and tapping it offers "Record request".
- Arrow keys move between sizes, Enter adds.

### 9.5 Animation

Animation explains what happened. It must never make the cashier wait: input works during every animation.

| Moment | Animation | Time |
|---|---|---|
| Open the Size Shelf | Boxes settle onto the shelf, 20 ms apart | 240 ms |
| Change colour | Shoe photo cross-fades; stacks grow or shrink to the new stock | 200 ms |
| Pick a size | The box lifts and turns orange | 120 ms |
| Add to cart | The box slides to the cart; the total counts up | 280 ms |
| Scan | The cart line flashes once; short sound | 150 ms |
| Payment done | The box lid closes, then a tick; the receipt slides out | 500 ms |
| Exchange | Old and new box swap places | 350 ms |
| Page change | Content fades and moves 8 px | 160 ms |
| Dashboard | Numbers count up, once per visit | 500 ms |
| Error | The field shakes 4 px once, with text | 180 ms |

- Easing: `cubic-bezier(0.2, 0.8, 0.2, 1)`. Animate only `transform` and `opacity`.
- Respect "reduce motion": replace movement with a simple fade.
- A setting can turn POS animations off for slow computers.

### 9.6 States and devices

- Every list has a loading skeleton, an empty state with the next step ("No articles yet. Add your first shoe"), an error with Retry, and a no-result state.
- Desktop 1280 px and up: full layout. Tablet 768–1279 px: POS with a slide-over cart. Phone 360 px and up: dashboard, stock check, stock count, pair requests, approvals.
- Full keyboard use, visible focus, screen-reader labels.

### 9.7 Language in the layout

- Bangla words are often longer and taller than English. Buttons grow with the text; no fixed button width, no cut words.
- Line height is at least 1.4 for body text, so Bangla vowel signs are not cut.
- The page sets `lang="en"` or `lang="bn"`, so fonts and screen readers work correctly.
- Every screen is checked in four versions before release: English light, English dark, Bangla light, Bangla dark.

### 9.8 Light and dark mode

- Dark mode has its own colours (section 9.2). It is not an automatic inversion.
- The browser's own controls (checkbox, list, scrollbar) also follow the mode through `color-scheme`.
- The mode is set before the first paint, so a dark screen never flashes white.

### 9.9 Designed screens

The clickable design "Prime Gellery ERP" is the visual reference. It uses sample data only. If the design and this document differ, this document decides.

| Screen | What it shows | Requirements |
|---|---|---|
| Sell | Size Shelf, colours, last pair, sold-out size, bill, payment | POS-01 to POS-15 |
| Dashboard | Sales today, 14 days, size demand, missing main sizes, dues, latest bills | DSH-01 to DSH-06 |
| Exchange | Old pair in, new pair out, condition check, price difference | RET-01 to RET-09 |
| Shoes | Pairs by size, edit price, delete selected, Delete all with confirmation and undo | CAT, INV-01, ADM-01, DEL-01 to DEL-07 |
| Receive | Carton entry, pairs placed by size, transport cost per pair, supplier due | PUR-02, PUR-03, PUR-05 |
| Settings | Language, light/dark mode, Trash, remove shop data | UI-01 to UI-10, DEL-05 to DEL-11 |
| Phone | Dashboard and Sell at 390 px | Section 9.6 |

All screens exist in light English and dark Bangla, and each can be switched. Customers, suppliers, reports, staff and the other screens in section 7 follow the same parts: top bar, side menu, card, table, shelf and confirm window.

## 10. Technical plan

### 10.1 Stack

| Part | Choice |
|---|---|
| App | Next.js (App Router), TypeScript |
| UI | Tailwind CSS, shadcn/ui, Motion for animation |
| Database | PostgreSQL + Prisma |
| Login | Better Auth, role permissions checked on the server |
| Language / mode | next-intl with `en.json` and `bn.json`; CSS `light-dark()`; both saved on the user and in a cookie |
| Files | A folder on the server (`UPLOAD_DIR`), part of the daily backup. S3-compatible storage can replace it when there is more than one server |
| Charts / tables | Recharts / TanStack Table |
| Tests | Vitest, Playwright |
| Run | Docker Compose, Nginx, HTTPS, on one VPS |
| Monitoring | Sentry, Uptime Kuma |

### 10.2 Data model (main tables)

| Group | Tables |
|---|---|
| Shop | `branches`, `locations`, `registers`, `settings` |
| People | `users` (with `locale`, `theme`), `roles`, `permissions`, `role_permissions`, `customers`, `customer_foot_profiles`, `suppliers` |
| Catalogue | `brands`, `categories`, `colours`, `size_charts`, `sizes`, `articles`, `article_colours`, `variants`, `article_images` |
| Stock | `stock_balances`, `stock_movements`, `stock_counts`, `stock_count_lines`, `pair_requests`, `lost_demands` |
| Buying | `size_runs`, `size_run_lines`, `purchases`, `purchase_lines`, `goods_receipts`, `goods_receipt_lines`, `supplier_returns`, `supplier_return_lines`, `supplier_payments`, `supplier_claims` |
| Selling | `sales`, `sale_lines`, `sale_revisions`, `payments`, `returns`, `return_lines`, `store_credits`, `bookings`, `offers` |
| Service | `warranty_tickets`, `repair_jobs` |
| Money | `shifts`, `cash_movements`, `accounts`, `account_transfers`, `expenses`, `customer_ledger`, `supplier_ledger` |
| Staff | `commissions`, `sales_targets` |
| System | `audit_logs`, `notifications`, `idempotency_keys`, `delete_batches`, `data_resets` |

Key rules:

- `variants` is unique on (article_colour, size, width).
- `stock_balances` is unique on (variant, location, status) and holds whole numbers.
- `stock_movements`, the ledgers and `audit_logs` are append-only. An edit or delete on screen writes a reverse entry behind it. The only exception is the Admin's Reset shop data (section 6.17), which never removes `audit_logs`.
- Lists use `deleted_at` (Trash) and `archived_at`. One Delete all is one `delete_batches` row, so it can be restored together.
- Only the Admin can edit or delete a completed sale. The system does it by writing a reverse entry and, for an edit, a new revision (`sale_revisions`), so stock and cash always match.
- Sale lines save the article name, colour, size, price and cost, so old bills stay readable after an article is deleted.
- A purchase changes stock and due only when pairs are received. An edit, delete or restore writes the difference, so the ledgers always add up.
- Sale, payment and stock change are saved in **one database transaction** with the stock rows locked, so the last pair cannot be sold twice.
- `branch_id` exists from day one, even with one showroom.
- Catalogue names are stored as `name_en` and `name_bn`.

### 10.3 Offline billing (Phase 2)

- The POS is installable and keeps articles, prices and stock on the device.
- Offline: cash sales only. No due sale, store credit, exchange or online payment.
- Each register has its own invoice series, for example `PG-R1-261217-0042`, so numbers never clash.
- Each sale carries a unique key, so syncing twice does not create two sales.
- If two registers sold the same last pair, both sales stay, stock goes to review, and the manager is told.

### 10.4 Hardware

USB or Bluetooth barcode scanner (keyboard mode), 80 mm or 58 mm ESC/POS thermal printer, label printer, cash drawer through the printer. The browser print dialog is always available as a fallback.

## 11. Quality, security and compliance

| Area | Requirement |
|---|---|
| Speed | POS search under 300 ms with 50,000 variants; scan to cart under 200 ms; normal page under 2 seconds on 4G |
| Availability | 99.5% per month during shop hours |
| Backup | Automatic every day, copied off the server, kept 30 days; restore tested every month |
| Passwords | Hashed; minimum 10 characters; login attempts limited; Owner uses two-step login |
| First account | Created by a command that asks for a password. **No default login such as `admin@admin.com` / `password`** |
| Access | Every permission is checked on the server. Cost and profit are not sent to the browser without permission |
| Approvals | Manager PIN is limited to 5 wrong tries and is written to the audit log |
| Errors | No code, query or file path shown to users |
| Payment data | Store only method, amount and transaction ID. Never a card number or wallet PIN |
| Customer data | Collect only what is needed; SMS only with consent |

**VAT.** VAT is off by default and fully editable (rate, inside or on top of price, BIN on the receipt). In June 2026 the Financial Express reported that retail businesses with yearly turnover of Tk 5 million or more must register for VAT, and that a plan for fixed "package VAT" on small shops, including shoe shops, was being withdrawn ([source](https://thefinancialexpress.com.bd/economy/govt-to-drop-package-vat-plan-for-minnows)). **Confirm the current rule and rate for Prime Gellery with a VAT consultant or NBR before going live.**

## 12. Delivery plan

### Phase 1: Open the shop with it

Everything the demo offers, plus the shoe core.

| Milestone | Contents | Done when |
|---|---|---|
| M0 Base | Project, database, login, roles, layout, design tokens, light/dark, English/Bangla, shared list with select, Delete all and Trash | Owner can log in and create a user |
| M1 Shoes | Articles, matrix, categories, size charts, photos, import, labels | 1 article with 21 variants is created in under 2 minutes |
| M2 Stock in | Suppliers, purchases, carton entry, stock ledger, racks | 3 cartons become 36 pairs in the right sizes |
| M3 Sell | POS, Size Shelf, payments, receipt, shift | 1-pair cash sale in under 20 seconds |
| M4 After sale | Exchange, return, customers, due, loyalty, Admin edit and delete of sales | The ৳400 exchange example passes |
| M5 Money | Expenses, accounts, ledgers, daily closing | Expected cash matches a hand calculation |
| M6 Insight | Dashboard, Phase 1 reports, audit log, notifications | Report totals equal the sum of their bills |
| M7 Go live | Reset shop data, data import, stock count, training, backup test | 3 days side by side with the old method, with no unexplained difference |

### Phase 2: Run it better than others

Pair request, lost demand, warranty and repair, booking, offers, commission, offline billing, SMS/WhatsApp, reorder suggestion, slow stock, size heatmap.

### Phase 3: Grow

More branches, HR and payroll, online orders with courier, owner mobile app view, season comparison, second display.

## 13. Testing

- **Unit:** every formula in section 8, including rounding and VAT both ways.
- **Integration:** two registers selling the last pair; returning the same pair twice; Admin edits, deletes and restores a sale and all totals match; Delete all with mixed rows and restore; reset when the backup fails; partial receive; split payment with due.
- **Language and mode:** switch during an open bill; Bangla digits in number boxes; no missing text in either language; receipts stay black on white.
- **End to end:** sale, exchange, purchase, shift close, in both languages.
- **Visual:** main screens in light and dark, at 360, 768, 1280 and 1920 px.
- **Reports:** every report opens with data, with no data, and for a user without cost permission.
- **Real devices:** scanner, receipt printer and label printer in the showroom before go-live.

## 14. Risks

| Risk | Answer |
|---|---|
| Wrong opening stock | Full count by rack before go-live; nothing is sold from uncounted racks |
| Staff avoid the system when busy | Scan-first POS, shortcuts, one hour of practice with sample data |
| Wrong size in the wrong box | Label on both box and shoe, pair check at payment, rack counts |
| Internet or power cut | Phase 2 offline billing; UPS for router and POS; a paper bill book until then |
| Admin login used by someone else to change bills | Two-step login, audit log that cannot be edited, alert to the Admin for every edited or deleted sale |
| Delete all pressed by mistake | Summary and typed confirm, Undo, 30-day Trash, automatic backup before a reset |
| Too much at once | Phase 1 goes live before Phase 2 starts |
| Eid rush | No new release in the two weeks before Eid |

## 15. Decisions needed from the owner

| # | Question | Used until you decide |
|---|---|---|
| 1 | Is the official spelling "Prime **Gellery**" or "Prime **Gallery**"? | Prime Gellery, as given. Editable in Settings |
| 2 | One showroom or more? | One |
| 3 | How many billing counters? | One, can be added later |
| 4 | Exchange days? Cash refund allowed? | 7 days, unused, with receipt; store credit first, cash refund with manager approval |
| 5 | Fixed price or bargaining? | Bargaining allowed down to the minimum price |
| 6 | VAT registered? Which rate? | VAT off |
| 7 | Do you sell wholesale too? | Retail only; wholesale price list in Phase 2 |
| 8 | Commission for salespeople? | Off |
| 9 | Printer and scanner models? | 80 mm thermal, USB scanner |
| 10 | Logo and brand colours? | Colours in section 9.2 |
| 11 | If VAT registered: may issued VAT invoices be edited or deleted? Ask the VAT consultant | Allowed for the Admin, with revision history and audit log |

## 16. Glossary

| Word | Meaning |
|---|---|
| Article | One shoe design, for example 1042 Classic Derby |
| Variant | One article in one colour and one size |
| Size run | The set of sizes and pairs inside a carton |
| Broken size | An article whose main sizes are sold out but odd sizes remain |
| Sell-through | How much of the stock has been sold, in % |
| Due (baki) | Money a customer owes the shop, or the shop owes a supplier |
| Store credit | Money kept for the customer to use on a later bill |
