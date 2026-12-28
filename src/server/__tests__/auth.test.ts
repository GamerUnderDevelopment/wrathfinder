// @vitest-environment node
import { afterEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { authConfig } from "~/server/auth/config";
import { db } from "~/server/db";
import { users } from "~/server/db/schema";

const { adapter } = authConfig;
const email = "sign-in-test@example.com";

// Writes to the database, so it needs its own: see vitest.config.ts.
describe.skipIf(!process.env.TEST_DATABASE_URL)("Sign-in storage", () => {
  afterEach(async () => {
    // Accounts and sessions are removed along with their user.
    await db.delete(users).where(eq(users.email, email));
  });

  const createUser = () =>
    adapter.createUser!({
      id: crypto.randomUUID(),
      name: "Aldric",
      email,
      emailVerified: new Date("2026-01-01T00:00:00Z"),
    });

  it("should find a user by their linked Discord account", async () => {
    const user = await createUser();
    await adapter.linkAccount!({
      userId: user.id,
      type: "oauth",
      provider: "discord",
      providerAccountId: user.id,
      expires_at: 1_800_000_000,
    });

    const found = await adapter.getUserByAccount!({
      provider: "discord",
      providerAccountId: user.id,
    });

    expect(found?.id).toBe(user.id);
    expect(found?.emailVerified).toEqual(new Date("2026-01-01T00:00:00Z"));
  });

  it("should return the signed-in user for a session", async () => {
    const user = await createUser();
    const sessionToken = crypto.randomUUID();
    await adapter.createSession!({
      sessionToken,
      userId: user.id,
      expires: new Date(Date.now() + 60_000),
    });

    const found = await adapter.getSessionAndUser!(sessionToken);

    expect(found?.user.id).toBe(user.id);
  });
});
