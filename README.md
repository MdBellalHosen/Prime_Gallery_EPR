# Prime Gellery: Shoe Showroom ERP & POS

A web-based POS and ERP made for one kind of shop: a shoe showroom. It tracks every shoe by **article, colour, size and pair**, and runs sales, exchange, stock, buying, dues, cash and profit in one place.

> **Status: planning.** The full plan is in [PRD.md](./PRD.md). No code has been written yet. The setup steps below describe the target project and will work once milestone M0 is finished.

## Why not a normal POS?

A normal POS has one stock number per product. One shoe in 3 colours and 7 sizes is 21 stocks. If size 42 is sold out, stock in size 39 does not help the customer. Here, size is the centre of every screen.

## Main features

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
| Language / mode | next-intl (English, Bangla), next-themes (light, dark) |
| Files | S3-compatible storage (for example Cloudflare R2) |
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

**You need:** a current Node.js LTS version, pnpm, Docker, Git.

```bash
# 1. Get the code
git clone https://github.com/MdBellalHosen/Prime_Gallery_EPR.git
cd Prime_Gallery_EPR

# 2. Install packages
pnpm install

# 3. Create your settings file, then fill it in
cp .env.example .env

# 4. Start the database
docker compose up -d db

# 5. Create the tables
pnpm prisma migrate dev

# 6. Add size charts, categories, colours and roles
pnpm db:seed

# 7. Create the owner account (asks for email and password)
pnpm owner:create

# 8. Start
pnpm dev
```

Open `http://localhost:3000`.

There is no default login. To try the system with sample shoes, run `pnpm db:seed:demo` on a **development** database only.

## Environment variables

| Name | Needed | Meaning |
|---|---|---|
| `DATABASE_URL` | Yes | PostgreSQL connection |
| `BETTER_AUTH_SECRET` | Yes | Long random text. Create with `openssl rand -base64 32` |
| `BETTER_AUTH_URL` | Yes | Site address, for example `http://localhost:3000` |
| `APP_TIMEZONE` | Yes | `Asia/Dhaka` |
| `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | For photos | File storage |
| `SMS_API_URL`, `SMS_API_KEY` | Phase 2 | SMS provider |
| `SENTRY_DSN` | Production | Error tracking |

Never commit `.env`. Shop name, logo, VAT and exchange rules are changed in **Settings** inside the app, not here.

## Commands

| Command | Does |
|---|---|
| `pnpm dev` | Start for development |
| `pnpm build` / `pnpm start` | Build and run for production |
| `pnpm lint` / `pnpm typecheck` | Check the code |
| `pnpm i18n:check` | Find text missing in English or Bangla |
| `pnpm test` | Unit and integration tests |
| `pnpm test:e2e` | Browser tests |
| `pnpm prisma studio` | Look at the database |
| `pnpm owner:create` | Create the owner account |

## Project structure

```
prime-gellery/
├── prisma/                 Database schema, migrations, seed
├── public/                 Icons, sounds
├── src/
│   ├── app/
│   │   ├── (auth)/         Login
│   │   ├── (pos)/          POS terminal, full screen
│   │   ├── (admin)/        Dashboard, stock, reports, settings
│   │   └── api/            API routes
│   ├── components/
│   │   ├── ui/             Buttons, inputs, tables
│   │   └── size-shelf/     The Size Shelf
│   ├── modules/            One folder per business area
│   │   ├── catalog/        Articles, colours, sizes
│   │   ├── inventory/      Stock ledger, count, racks
│   │   ├── sales/          Billing, payment, exchange
│   │   ├── purchasing/     Suppliers, cartons, receiving
│   │   ├── customers/      Profile, due, loyalty
│   │   ├── accounts/       Shift, expenses, profit
│   │   └── access/         Users, roles, audit log
│   ├── lib/                Money, dates, printing
│   └── messages/           en.json, bn.json
├── tests/
├── docs/design/            Exported design screens
├── docker-compose.yml
├── .env.example
├── PRD.md
└── README.md
```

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

```bash
docker compose -f docker-compose.prod.yml up -d --build
docker compose -f docker-compose.prod.yml exec app pnpm prisma migrate deploy
```

Before opening the shop with it:

- [ ] HTTPS works and debug output is off
- [ ] Daily backup runs, and one restore has been tested
- [ ] Owner has two-step login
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
