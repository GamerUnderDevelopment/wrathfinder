# Development

## Setup

1. Install Node.js 22 or newer and pnpm.
2. Run `pnpm install`.
3. Copy `.env.example` to `.env` and fill it in.
4. Run `pnpm db:migrate` to create the tables.
5. Run `pnpm dev` and open http://localhost:3000.

## Databases

Each environment uses its own Neon branch.

| Where                         | Neon branch |
| ----------------------------- | ----------- |
| Vercel Production             | main (prod) |
| Vercel Preview, Development   | `dev`       |
| `DATABASE_URL` in `.env`      | `dev`       |
| `TEST_DATABASE_URL` in `.env` | `test`      |

The database tests delete data, so they only run against `TEST_DATABASE_URL`.
They are skipped when it isn't set, which includes the checks on GitHub.

## Changing a table

1. Edit `src/server/db/schema.ts`.
2. Run `pnpm db:generate`, then read the new SQL file in `drizzle/`.
3. Run `pnpm db:migrate` to update `dev`.
4. Run it again with `DATABASE_URL` set to the `test` address.
5. Update prod the same way when the change is released. Deploying does not do it.

Never edit a migration file that has already been applied. Don't use
`drizzle-kit push`, because it changes tables without recording it.

## Checks

GitHub runs these on every pull request:

- `pnpm test run`
- `pnpm lint`
- `pnpm typecheck`
- `pnpm build`
