// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { auth } from "~/server/auth";
import { db } from "~/server/db";
import { accounts, users } from "~/server/db/schema";

vi.hoisted(() => {
  process.env.AUTH_SECRET = "a-secret-used-only-by-the-automated-tests";
  process.env.AUTH_DISCORD_ID = "test-client-id";
  process.env.AUTH_DISCORD_SECRET = "test-client-secret";
});

const baseUrl = "http://localhost:3000";
const discordId = "100000000000000001";
const email = "sign-in-test@example.com";
const placeholderEmail = `${discordId}@discord.placeholder.invalid`;

const cookiesFrom = (response: Response) =>
  response.headers
    .getSetCookie()
    .map((cookie) => cookie.split(";")[0])
    .join("; ");

/** Goes through a whole Discord sign-in, with Discord's replies faked. */
const signIn = async (discordEmail: string | null) => {
  vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
    const url = decodeURIComponent(
      input instanceof Request ? input.url : input.toString(),
    );
    if (url.includes("/oauth2/token")) {
      return Response.json({
        access_token: "plain-access-token",
        token_type: "Bearer",
        expires_in: 3600,
        scope: "identify email",
      });
    }
    if (url.includes("/users/@me")) {
      return Response.json({
        id: discordId,
        username: "aldric",
        global_name: "Aldric",
        discriminator: "0",
        avatar: null,
        email: discordEmail,
        verified: discordEmail !== null,
      });
    }
    throw new Error(`Unexpected request to ${url}`);
  });

  const start = await auth.handler(
    new Request(`${baseUrl}/api/auth/sign-in/social`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: baseUrl },
      body: JSON.stringify({ provider: "discord", callbackURL: "/" }),
    }),
  );
  const { url } = (await start.json()) as { url: string };
  const discordUrl = new URL(url);

  const callback = await auth.handler(
    new Request(
      `${baseUrl}/api/auth/callback/discord?code=abc&state=${discordUrl.searchParams.get("state")}`,
      { headers: { cookie: cookiesFrom(start) } },
    ),
  );
  return { discordUrl, callback };
};

// Writes to the database, so it needs its own: see vitest.config.ts.
describe.skipIf(!process.env.TEST_DATABASE_URL)("Discord sign-in", () => {
  afterEach(async () => {
    vi.unstubAllGlobals();
    // Accounts and sessions are removed along with their user.
    await db.delete(users).where(eq(users.email, email));
    await db.delete(users).where(eq(users.email, placeholderEmail));
  });

  it("should send the player to Discord with our app's details", async () => {
    const { discordUrl } = await signIn(email);

    expect(discordUrl.host).toBe("discord.com");
    expect(discordUrl.searchParams.get("client_id")).toBe("test-client-id");
    expect(discordUrl.searchParams.get("redirect_uri")).toBe(
      `${baseUrl}/api/auth/callback/discord`,
    );
  });

  it("should save the player and recognise them on the next request", async () => {
    const { callback } = await signIn(email);

    const session = await auth.api.getSession({
      headers: new Headers({ cookie: cookiesFrom(callback) }),
    });

    expect(session?.user).toMatchObject({ name: "Aldric", email });
  });

  it("should not store the Discord access token in plain text", async () => {
    await signIn(email);

    const [account] = await db
      .select()
      .from(accounts)
      .where(eq(accounts.accountId, discordId));

    expect(account?.accessToken).toBeTruthy();
    expect(account?.accessToken).not.toContain("plain-access-token");
  });

  it("should let in a player whose Discord account has no email", async () => {
    const { callback } = await signIn(null);

    const session = await auth.api.getSession({
      headers: new Headers({ cookie: cookiesFrom(callback) }),
    });

    expect(session?.user.email).toBe(placeholderEmail);
  });

  it("should not recognise a visitor without a session", async () => {
    expect(await auth.api.getSession({ headers: new Headers() })).toBeNull();
  });
});
