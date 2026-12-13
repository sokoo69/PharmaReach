# Deployment

Use a VPS. The app needs a web process, a background worker and a disk that both can read, and a VPS
gives all three with one `docker compose` file. Vercel with Neon works for the web part only: see
[what is missing there](#vercel-and-neon).

| Part       | Why it is needed                                                            |
| ---------- | --------------------------------------------------------------------------- |
| Web        | pages and API (`next start`)                                                |
| Worker     | imports, large exports, notifications, reminders, stock alerts              |
| PostgreSQL | all data                                                                    |
| Redis      | sign-in limits, codes, live view, job queues. Without it nobody can sign in |
| Disk       | visit photos and finished exports, shared by web and worker                 |
| HTTPS      | phones give the position and install the app only over HTTPS                |

## Before going live

- [ ] `AUTH_URL` is the real `https://` address.
- [ ] `AUTH_SECRET` and `ENCRYPTION_KEY` are new, and a copy is kept outside the server. Without
      `ENCRYPTION_KEY`, nobody with two-factor sign-in can get in after a restore.
- [ ] The super admin has signed in and turned on two-factor sign-in (Security page).
- [ ] No demo data: `npm run demo:seed` was not run here.
- [ ] `ALLOW_CONSOLE_SMS`, `ALLOW_CONSOLE_EMAIL` and `ALLOW_STUB_PAYMENTS` are empty.
- [ ] Backups run, and one has been restored as a test.

Not connected yet, each behind an interface in `src/lib`:

- **SMS**: sign-in by phone code and SMS notifications do not work until a gateway is added in
  `src/lib/sms`. Sign-in by email and password, and Google, do.
- **Email**: no notification emails until a provider is added in `src/lib/email`. The bell in the app works.
- **Payments**: companies cannot pay online until SSLCommerz or bKash is added in `src/lib/payments`. The
  super admin sets a company's plan by hand.

## VPS

Enough to start: 2 CPU cores, 4 GB of memory, 40 GB of disk, Ubuntu LTS, in or near Bangladesh
(Singapore or Mumbai). Photos take most of the disk: at 300 KB each, 50 MPOs with 10 photos a day
need about 4 GB a month.

1. Point the domain's A record at the server. Install Docker. Open only ports 22, 80 and 443.
2. Get the code and create `.env` as in the [README](../README.md), with
   `AUTH_URL=https://app.example.com`.
3. Start it: `docker compose up -d --build`. Note the super admin's password from
   `docker compose logs migrate`.
4. Put HTTPS in front. With [Caddy](https://caddyserver.com), this is the whole `/etc/caddy/Caddyfile`:

   ```
   app.example.com {
       encode zstd gzip
       reverse_proxy 127.0.0.1:3000
   }
   ```

   With nginx, also turn buffering off, or the live view stands still:

   ```nginx
   location / {
       proxy_pass http://127.0.0.1:3000;
       proxy_http_version 1.1;
       proxy_set_header Host $host;
       proxy_set_header X-Forwarded-Proto $scheme;
       proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
       proxy_buffering off;
       proxy_read_timeout 1h;
       client_max_body_size 5m;
   }
   ```

5. Leave `TRUSTED_PROXY_HOPS` empty with one proxy. With Cloudflare's proxy in front as well, set it to 2.
   Caddy must then also be told to keep the address Cloudflare passes on: list Cloudflare's ranges under
   [`trusted_proxies`](https://caddyserver.com/docs/caddyfile/options#trusted-proxies). To check, sign in
   and compare the address in the audit log with your own.
6. Go through the [smoke test](SMOKE_TEST.md).

### Update

```sh
git pull
docker compose up -d --build
```

Migrations run before the new version starts. Make a backup first: a migration cannot be undone by
going back to the old code.

### Backup

The database and the photos belong together. Redis needs no backup.

```sh
docker compose exec -T postgres pg_dump -U pharmareach -Fc pharmareach > db-$(date +%F).dump
docker compose exec -T app tar -C /app/.data -cf - uploads > uploads-$(date +%F).tar
```

Run both every night from cron and copy the files to another place. To restore into an empty
installation:

```sh
docker compose up -d postgres
docker compose exec -T postgres pg_restore -U pharmareach -d pharmareach --clean --if-exists < db-2026-12-13.dump
docker compose up -d
docker compose exec -T app tar -C /app/.data -xf - < uploads-2026-12-13.tar
```

### Without Docker

Node.js 22, PostgreSQL 15 or newer and Redis 7 (with `maxmemory-policy noeviction`):

```sh
npm ci
npm run db:deploy
npx prisma db seed
npm run build
npm start            # web, port 3000
npm run worker       # second service
```

Run the last two as systemd services with `Restart=always` and `NODE_ENV=production`, both in the same
folder so they share `STORAGE_DIR`.

## Vercel and Neon

**Not ready for real use yet.** Vercel keeps no files between requests, and files are stored on local
disk only. Visit photos would be lost, and large exports could not be downloaded. A driver for shared
storage (S3, R2 or similar) has to be added in `src/lib/storage` first. For a trial without photos and
large exports:

1. **Neon**: create a project in Singapore. Copy both addresses: the pooled one (host with `-pooler`) and
   the direct one.
2. **Redis**: one that BullMQ can use, meaning a normal Redis address (`rediss://…`) and no eviction.
   Upstash works on a fixed plan; on a pay-per-request plan, the worker's constant polling costs money.
3. **Tables**, from your own computer, with the direct address:

   ```sh
   DATABASE_URL='<direct address>' npm run db:deploy
   DATABASE_URL='<direct address>' npx prisma db seed
   ```

4. **Vercel**: import the repository and set the region to Singapore. Settings: `DATABASE_URL` (pooled),
   `DATABASE_POOL_MAX=3`, `REDIS_URL`, `AUTH_SECRET`, `ENCRYPTION_KEY`, `AUTH_URL`. Migrations do not run
   on deploy: repeat step 3 before each release that has new ones.
5. **Worker**: Vercel cannot run it. Run the same image elsewhere (a small VPS, Railway, Fly.io) with the
   same settings and this command: `node_modules/.bin/tsx src/worker/index.ts`.

The live view keeps one request open. Vercel ends it at the function's time limit and the page connects
again, so it works but uses function time.

## When something is wrong

| What you see                                  | Look at                                                           |
| --------------------------------------------- | ----------------------------------------------------------------- |
| Nobody can sign in, "unavailable"             | Redis: `docker compose ps`, `REDIS_URL`                           |
| Imports, exports or notifications stay queued | the worker: `docker compose logs worker`                          |
| Everyone is told "too many attempts" at once  | `TRUSTED_PROXY_HOPS` is too low: all visitors share one address   |
| The phone gives no position                   | the address is not HTTPS, or the browser's permission was refused |
| A map or image stays empty                    | its origin is missing in `src/lib/security-headers.ts`            |

The super admin's Health page shows the database, Redis, queues and recent errors.
