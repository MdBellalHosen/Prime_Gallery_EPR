# Prime Gellery: Shoe Showroom ERP & POS

A web-based POS and ERP made for one kind of shop: a shoe showroom. It tracks every shoe by **article, colour, size and pair**, and runs sales, exchange, stock, buying, dues, cash and profit in one place.

> **Status: in development.** Milestones **M0 Base**, **M1 Shoes**, **M2 Stock in** and **M3 Sell** are ready. The full plan is in [PRD.md](./PRD.md).

| Milestone | State |
|---|---|
| M0 Base: login, staff, roles, English/Bangla, light/dark, Delete all, Trash, audit log | Ready |
| M1 Shoes: articles, colour × size stock, size charts, photos, Excel import and export, barcode labels | Ready |
| M2 Stock in: suppliers and dues, purchases, carton entry, returns, racks, stock movements, low stock | Ready |
| M3 Sell: counter with the Size Shelf, barcode billing, payments, receipt, held bills, void, cash drawer | Ready |
| M4 After sale: exchange, returns, customer dues, loyalty, Admin edit and delete of bills | Next |
| M5 to M7 | Planned |

## Why not a normal POS?

A normal POS has one stock number per product. One shoe in 3 colours and 7 sizes is 21 stocks. If size 42 is sold out, stock in size 39 does not help the customer. Here, size is the centre of every screen.

## Main features

This is the plan for the whole product. The table above shows what works today.

**Sell**
- Barcode billing with keyboard shortcuts
- **Size Shelf:** sizes shown as shoe boxes with live stock and rack location
- Cash, card, bKash, Nagad, Rocket, due and split payment
- Hold bill, discount limits, minimum price, manager approval
- One-step size, colour or article exchange

**Stock**
- Colour × size grid for each article
- Carton entry: "3 cartons" fills every size
- Box and shoe labels with a large size number
- Rack location, stock count, damaged and mismatched pairs
- Broken size and low-stock alerts

**People and money**
- Customer foot size, history, due and loyalty points
- Supplier ledger and payments
- Cash shift, expenses, daily closing, profit and loss
- Roles, permissions and an audit log that cannot be edited

**Language and look**
- Full English and Bangla, switched from the top bar without losing the open bill
- Light and dark mode on every screen, saved for each user
- Works on desktop, tablet and phone

**Edit, delete and reset**
- Admin can edit and delete any record, including completed sales; stock, cash, dues and profit recalculate
- Delete selected or Delete all in every list, with a 30-day Trash and restore
- Owner-only Reset shop data to clear test data before opening, with an automatic backup first

**Next phases**
- Pair request from showroom to store room, lost demand, warranty and repair, booking, offers, commission, offline billing, SMS
- More branches, payroll, online orders with courier

Every requirement, with its ID and phase, is in [PRD.md, section 6](./PRD.md#6-functional-requirements).

## Tech stack

| Part | Choice |
|---|---|
| App | Next.js (App Router), TypeScript |
| UI | Tailwind CSS, shadcn/ui, Motion |
| Database | PostgreSQL, Prisma |
| Login | Better Auth |
| Language / mode | next-intl (English, Bangla), CSS `light-dark()` with a cookie |
| Photos | A folder on the server, made smaller with sharp |
| Tests | Vitest, Playwright |
| Deploy | Docker Compose, Nginx |

## Design

The look is a modern shoe showroom: navy, cool white, and one shoebox orange used only for the selected size and the main button. Colours, fonts, spacing and animation are in [PRD.md, section 9](./PRD.md#9-ui-and-design-system).

Designed screens: Sell with the Size Shelf, Dashboard, Exchange, Shoes, Receive, Settings, and phone. Export them as images into `docs/design/` so every developer sees the same reference.

| | Light | Dark |
|---|---|---|
| Page | `#F4F6F9` | `#0E1420` |
| Card | `#FFFFFF` | `#172033` |
| Text | `#121826` | `#E8ECF4` |
| Primary | `#1D3461` | `#8FB2FF` |
| Accent | `#F47B20` | `#FF9142` |

Fonts: Anek Latin and Anek Bangla.

## Language

- Text lives in `src/messages/en.json` and `src/messages/bn.json`. Add every new text to **both** files.
- In Bangla, money, dates and quantities use Bangla digits (৳২,৮৯০).
- Size, article, SKU, barcode and invoice numbers always use English digits, so they match the box and the scanner.
- `pnpm i18n:check` stops the build if a text is missing in one language.

## Getting started

**You need:** Node.js 22.18 or newer, pnpm 10, Docker, Git.

```bash
# 1. Get the code
git clone https://github.com/MdBellalHosen/Prime_Gallery_EPR.git
cd Prime_Gallery_EPR

# 2. Install packages
pnpm install

# 3. Create your settings file, then fill in BETTER_AUTH_SECRET
cp .env.example .env

# 4. Start the database
docker compose up -d db

# 5. Create the tables
pnpm db:migrate

# 6. Create the owner account (asks for name, email, mobile and password)
pnpm owner:create

# 7. Start
pnpm dev
```

Open `http://localhost:3000` and log in with the email or mobile number from step 6.

There is no default login. Step 6 also adds the shop settings, seven ready roles, and starting lists of categories, colours, size charts and materials. On a computer without pnpm, run `corepack enable` first.

### After pulling new code

```bash
git pull
pnpm install
pnpm db:migrate
pnpm db:seed
pnpm dev
```

`pnpm db:seed` only fills what is missing. It does not bring back a list you have changed.

### Adding your shoes

- **One by one:** Shoes → Add shoe. Choose colours and sizes, type the pairs, save.
- **From Excel:** Shoes → Import. Download the template, fill one row per colour and size, upload it. Mistakes are listed with their row number, and nothing is saved until every row is right.
- **Labels:** open a shoe → Print labels. The sticker size is in Settings (50 × 25 mm at first). In the print window choose the label printer, 100% scale and no margins.

### Buying shoes

1. **Stock → Racks:** add your racks once, for example Store, 4 racks, 5 shelves.
2. **Purchases → New purchase:** choose the supplier, find or scan the shoe, choose the carton set and type the number of cartons. "3 cartons" fills every size.
3. **Save and receive** puts the pairs in stock and the amount in the supplier's due. **Save as order** waits until the shoes arrive. A delivery can also be received in parts.
4. **Print labels** on the delivery gives one label for every pair that came.

Transport, discount and VAT are shared over the pairs, so the cost of a pair is the real one. After the first delivery only the Admin can edit or delete a purchase; stock, cost and due follow by themselves.

### Selling shoes

1. **Settings → Selling:** choose the payment methods, the receipt paper (80 mm, 58 mm, A5 or A4) and VAT.
2. **Cash drawer → Open drawer:** count the cash and type it. Cash cannot be taken while the drawer is closed.
3. **Sell:** scan the box, or find the shoe and choose its size on the Size Shelf. `derby 42` finds a shoe that has size 42. A sold-out size offers other colours and other shoes in the same size.
4. **Pay:** type the cash received to see the change, or pay in two ways, such as cash and bKash. The receipt then prints.
5. **Cash drawer → Count and close** in the evening. What should be there is shown only after the count.

| Key | Does | Key | Does |
|---|---|---|---|
| F1 | Search | F4 | Pay |
| F2 | Hold the bill | F6 | Discount |
| F3 | Customer | F9 | Last receipt again |

Each role has a discount limit (Roles → Edit). Above it, or below the lowest price of a shoe, a manager approves with a PIN, which is set in **My account**. The cashier never receives the cost or the lowest price. A held bill keeps its pairs for 30 minutes.

In the print window choose the receipt printer, 100% scale and no headers or footers.

## Environment variables

| Name | Needed | Meaning |
|---|---|---|
| `DATABASE_URL` | Yes | PostgreSQL connection |
| `BETTER_AUTH_SECRET` | Yes | Long random text. `.env.example` shows how to create it |
| `BETTER_AUTH_URL` | Yes | Site address, for example `http://localhost:3000` |
| `TEST_DATABASE_URL` | For tests | A separate database whose name ends in `test`. The tests empty it |
| `UPLOAD_DIR` | No | Folder for shoe photos. Normally `data/uploads`. Include it in the backup |
| `SMS_API_URL`, `SMS_API_KEY` | Phase 2 | SMS provider |
| `SENTRY_DSN` | Before go-live | Error tracking |

Never commit `.env`. Shop name, logo, VAT and exchange rules are changed in **Settings** inside the app, not here.

## Commands

| Command | Does |
|---|---|
| `pnpm dev` | Start for development |
| `pnpm build` / `pnpm start` | Build and run for production |
| `pnpm lint` / `pnpm typecheck` | Check the code |
| `pnpm i18n:check` | Find text missing in English or Bangla |
| `pnpm test` | Unit and integration tests |
| `pnpm test:e2e` | Browser tests, after `pnpm build`. First time: `pnpm exec playwright install chromium` |
| `pnpm db:migrate` | Bring the database up to date |
| `pnpm db:seed` | Add missing default roles, shop settings and shoe lists |
| `pnpm prisma migrate dev` | Make a migration after changing `schema.prisma` |
| `pnpm prisma studio` | Look at the database |
| `pnpm owner:create` | Create an owner account |
| `pnpm trash:purge` | Delete what has been in Trash for 30 days, with its photos. Run it once a day |

## Project structure

```
Prime_Gallery_EPR/
├── prisma/                 Database schema, migrations, seed
├── scripts/                Owner account, language check, Trash clean-up
├── src/
│   ├── app/
│   │   ├── (auth)/login/   Login
│   │   └── (admin)/        Dashboard, sell, bills, cash drawer, shoes, stock, purchases, suppliers, lists, staff, roles, trash, audit, settings, account
│   ├── components/
│   │   ├── ui/             Buttons, fields, dialogs
│   │   ├── layout/         Menu, top bar, language and theme switches
│   │   └── data-list/      The shared list: search, select, Delete all, Undo
│   ├── modules/            One folder per business area
│   │   ├── access/         Login, staff, roles, permissions
│   │   ├── cash/           Cash drawer, count, cash in and out
│   │   ├── catalog/        Shoes, colours, sizes, lists, photos, import
│   │   ├── inventory/      Stock balance, movements, racks, low stock
│   │   ├── purchasing/     Suppliers, purchases, returns, payments, supplier ledger
│   │   ├── selling/        Counter, bills, payments, held bills, receipt, void
│   │   ├── shop/           Shop settings
│   │   └── system/         Audit log, Trash
│   ├── i18n/               Language settings
│   ├── lib/                Database, dates, numbers
│   └── messages/           en.json, bn.json
├── tests/                  unit, integration, e2e
├── docker-compose.yml      Database for development
├── PRD.md
└── README.md
```

New areas (exchange, accounts, reports) get their own folder in `src/modules/` with their milestone.

## Rules for developers

1. **Money is decimal, pairs are whole numbers.** Never use floating point for money.
2. **Change stock only through the inventory module.** Every change writes a stock movement.
3. **Sale, payment and stock are one database transaction.** Lock the stock row, so the last pair cannot be sold twice.
4. **Only the Admin can edit or delete a completed sale.** Do it with a reverse entry and a new revision, never a direct database update or delete. Follow PRD section 6.17.
5. **Check permissions on the server.** Hiding a button is not security. Do not send cost or profit to users who may not see it.
6. **All text comes from `messages/`**, in English and Bangla.
7. **Use the design tokens** in PRD section 9. Orange is only for the selected size and the main action, with dark text on it.
8. **Check English and Bangla, light and dark mode, and reduced motion** before opening a pull request.

## Git workflow

- `main` is always ready to release. Nobody pushes to it directly.
- `develop` collects finished work. It goes into `main` through a pull request, so after each merge both branches hold the same code.
- One branch per task, made from `develop`: `feat/size-shelf`, `fix/exchange-refund`. When its checks pass, it goes into `develop`.
- Put the requirement ID in the pull request, for example `POS-04`.
- Lint, type check, language check and tests must pass before merging.

## Production

The server files (app image, Nginx, HTTPS, backup) come with milestone M7. Before opening the shop with it:

- [ ] HTTPS works and debug output is off
- [ ] Daily backup of the database and the photo folder runs, and one restore has been tested
- [ ] Owner has two-step login (not built yet)
- [ ] VAT setting confirmed with a VAT consultant or NBR
- [ ] Scanner, receipt printer and label printer tested in the showroom
- [ ] Test data cleared with Reset shop data
- [ ] Full stock count finished

## Roadmap

| Phase | Focus |
|---|---|
| 1 | Shoe catalogue, stock, POS, exchange, purchases, dues, cash, reports |
| 2 | Pair request, warranty, booking, offers, commission, offline billing, SMS |
| 3 | Branches, payroll, online orders, owner mobile view |

Milestones M0 to M7 for Phase 1 are in [PRD.md, section 12](./PRD.md#12-delivery-plan).

## License

Private software of Prime Gellery. All rights reserved.
