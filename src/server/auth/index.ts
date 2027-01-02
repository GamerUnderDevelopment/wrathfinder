import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { betterAuth } from "better-auth";

import { env } from "~/env";
import { db } from "~/server/db";
import {
  accounts,
  sessions,
  users,
  verifications,
} from "~/server/db/schema";

/** The site's own address, which Discord sends players back to. */
const getBaseUrl = () => {
  if (env.VERCEL_ENV === "production" && env.VERCEL_PROJECT_PRODUCTION_URL) {
    return `https://${env.VERCEL_PROJECT_PRODUCTION_URL}`;
  }
  if (env.VERCEL_URL) return `https://${env.VERCEL_URL}`;
  return "http://localhost:3000";
};

export const auth = betterAuth({
  baseURL: getBaseUrl(),
  secret: env.AUTH_SECRET,
  database: drizzleAdapter(db, {
    provider: "pg",
    schema: {
      user: users,
      session: sessions,
      account: accounts,
      verification: verifications,
    },
  }),
  account: { encryptOAuthTokens: true },
  socialProviders:
    env.AUTH_DISCORD_ID && env.AUTH_DISCORD_SECRET
      ? {
          discord: {
            clientId: env.AUTH_DISCORD_ID,
            clientSecret: env.AUTH_DISCORD_SECRET,
            mapProfileToUser: (profile) => ({
              // Discord accounts made with a phone number have no email, but
              // every user needs one. ".invalid" addresses never get mail.
              email:
                profile.email ?? `${profile.id}@discord.placeholder.invalid`,
            }),
          },
        }
      : {},
});
