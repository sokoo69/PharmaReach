# PharmaReach

Field-force software for pharmaceutical companies in Bangladesh. Medical promotion officers (MPOs)
record GPS-checked doctor visits, samples and pharmacy orders on their phone, also without a
connection. Managers follow the work live, depots process the orders, and head office sees targets,
incentives, expenses and reports. Many companies share one installation, each seeing only its own data.

Built with Next.js, TypeScript, PostgreSQL (Prisma), Redis (BullMQ) and Tailwind. Bangla and English.

## Run it with Docker

Needs Docker with Compose v2.

1. Create the settings file:

   ```sh
   cp .env.example .env
   ```

2. Fill in these four values in `.env`. The rest can stay as they are.

   | Setting             | Value                                                          |
   | ------------------- | -------------------------------------------------------------- |
   | `POSTGRES_PASSWORD` | output of `openssl rand -hex 24`                               |
   | `AUTH_SECRET`       | output of `openssl rand -base64 32`                            |
   | `ENCRYPTION_KEY`    | output of `openssl rand -base64 32` (a different one)          |
   | `AUTH_URL`          | `http://localhost:3000`, or the address people will really use |

3. Start everything. The first build takes a few minutes.

   ```sh
   docker compose up -d --build
   ```

4. Read the super admin's password. It is printed once, on the first start:

   ```sh
   docker compose logs migrate
   ```

5. Optional: fill the demo company with six months of example data. The command lists the accounts
   and their password.

   ```sh
   docker compose run --rm worker npm run demo:seed
   ```

6. Open <http://localhost:3000>.

## Run it for development

Needs Node.js 22 and Redis (macOS: `brew install redis && brew services start redis`). PostgreSQL is
optional: Prisma can run a local one.

1. Install the packages with `npm ci`.
2. Start a database. Without PostgreSQL, `npx prisma dev --name pharmareach --detach` prints an
   address to use.
3. Copy `.env.example` to `.env` and fill in `DATABASE_URL`, `REDIS_URL`
   (`redis://localhost:6379`), `AUTH_SECRET` and `ENCRYPTION_KEY`. With `prisma dev`, also set
   `SHADOW_DATABASE_URL` and `DATABASE_POOL_MAX=1`.
4. Create the tables and the super admin. The password is printed once.

   ```sh
   npx prisma migrate dev
   npx prisma db seed
   ```

5. Optional: `npm run demo:seed` for example data.
6. Start the app and, in a second terminal, the worker:

   ```sh
   npm run dev
   npm run worker
   ```

The worker does imports, large exports, notifications, reminders and stock alerts. The app runs without
it, but those jobs then wait.

## Demo accounts

`npm run demo:seed` prints all 19. The most useful ones, all `@demo.pharmareach.local`:

| Account       | Sees                                               |
| ------------- | -------------------------------------------------- |
| `admin`       | everything in the company, settings, users         |
| `nsm`         | national sales: live view, targets, incentives     |
| `am.south`    | one area: live team, approvals                     |
| `mpo`         | the phone app at `/m`, for the territory Dhanmondi |
| `product`     | product manager: marketing dashboard, samples      |
| `depot.dhaka` | orders and stock of the Dhaka depot                |
| `distributor` | the distributor portal at `/portal`                |
| `accounts`    | dues, expenses, incentive payout                   |

An MPO can use one phone or browser. The first one to sign in becomes theirs; an admin approves any
other under Devices.

Set `DEMO_PASSWORD` to choose the password. `npm run demo:seed -- --reset` deletes the demo company's
data and writes it again; other companies are not touched.

## Commands

| Command             | Does                                                         |
| ------------------- | ------------------------------------------------------------ |
| `npm run dev`       | development server on port 3000                              |
| `npm run worker`    | background jobs                                              |
| `npm run build`     | production build, then `npm start`                           |
| `npm test`          | unit tests, no database needed                               |
| `npm run test:int`  | tests against the database in `.env`; they remove their data |
| `npm run typecheck` | TypeScript                                                   |
| `npm run lint`      | ESLint, and a check for untranslated interface text          |
| `npm run db:deploy` | applies new migrations on a server                           |
| `npm run demo:seed` | demo data                                                    |

## Documentation

- [Deployment](docs/DEPLOYMENT.md): a VPS, or Vercel with Neon; backups and updates
- [Smoke test](docs/SMOKE_TEST.md): what to click through after each release
- [Architecture](docs/ARCHITECTURE.md), [database](docs/DATABASE.md), [modules](docs/MODULES.md),
  [conventions](docs/CONVENTIONS.md), [progress](docs/PROGRESS.md)
- [.env.example](.env.example): every setting, explained
