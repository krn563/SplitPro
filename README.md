# SplitPro

Full-Stack Expense Splitting, Shared Finance & Settlement Management Platform built with **Next.js (App Router)**, **React**, **TypeScript**, **Tailwind CSS**, **MongoDB + Mongoose**, **Recharts**, and **Vitest**.

## Key Features

- **Authentication & Security**: Registration, login, remember-me JWT sessions (`jose` + `bcryptjs`), session revocation (logout all devices), password reset & email verification tokens, rate limiting, and Zod input validation.
- **Group Management**: Create groups (trips, roommates, family, couples, households), role-based access control (`owner`, `admin`, `member`), member management, and secure invitations.
- **7-Mode Splitting Engine**: Equal, Unequal, Percentage, Shares, Exact, Itemized (quantities, per-item & shared tax/tip/discounts), and Custom splits — computed server-side in integer minor currency units with deterministic largest-remainder rounding.
- **Multiple Payers & Balance Engine**: Full support for multiple payers, payers who are not participants, and real-time net balance + deterministic debt simplification.
- **Individual Expense & Partial Settlements**: Settle any single expense independently, make multiple partial payments toward one expense, confirm or cancel pending payments, and track remaining balances.
- **Combined Settlement & Daily Consolidation**: Bundle multiple expenses (or same-day expenses via Smart Daily Consolidation suggestions) into a single traceable `SettlementTransaction` with chronological or manual per-expense `ExpenseSettlementAllocation` records.
- **Personal Finance, Budgets & Recurring**: Private personal expense/income tracking, category/monthly budgets with progress alerts, and scheduled recurring expenses.
- **Analytics, Exports & Admin**: Recharts category/monthly visualizations, CSV & JSON exports, in-app notifications, expense comments, and a protected Admin Console with audit logs.

## Local Development Setup

### 1. Configure Environment Variables

Copy `.env.example` to `.env.local` and set your MongoDB Atlas URI and `AUTH_SECRET`:

```bash
cp .env.example .env.local
```

Required variables in `.env.local`:
- `MONGODB_URI`: Your MongoDB Atlas connection string (e.g. `mongodb+srv://...`)
- `AUTH_SECRET`: Random string (at least 16 characters, 32+ recommended)
- `APP_URL`: `http://localhost:3000`

### 2. Install Dependencies & Run

```bash
npm install
npm run dev
```

Open `http://localhost:3000`.

### 3. Optional: Seed Demo Data

```bash
npm run seed
```

Demo accounts:
- User: `alice@splitpro.demo` / `DemoPass123!`
- Admin: `admin@splitpro.demo` / `DemoPass123!`

## Testing

Unit & MongoDB integration tests (uses `mongodb-memory-server`, no external DB required):

```bash
npm test
```

Type-checking & production build:

```bash
npm run typecheck
npm run build
```

## Docker Deployment

```bash
docker compose up --build
```
