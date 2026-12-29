import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { deviceAuthorization } from "better-auth/plugins";
import { eq } from "drizzle-orm";
import type { BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import { user } from "./db/auth-schema.js";

export const COLLECTOR_CLIENT_ID = "gumball-collector";

export interface AuthConfig {
  baseUrl: string;
  secret: string;
  googleClientId: string;
  googleClientSecret: string;
  /** Google Workspace domain allowed to sign in. Omit to allow any Google account. */
  googleHostedDomain?: string;
  /** Set only by scripts/dev.ts, which is never part of a production build. */
  passwordSignInForDevelopment?: boolean;
}

interface LinkedAccount {
  providerId?: string;
  userId?: string;
  idToken?: string | null;
}

export function createAuth(database: BetterSQLite3Database<any>, config: AuthConfig) {
  /**
   * Better Auth never copies provider data into fields users cannot edit, so the
   * domain is taken from the ID token, which Google sent directly to this server.
   */
  const recordHostedDomain = async (account: LinkedAccount) => {
    if (account.providerId !== "google" || !account.userId || !account.idToken) return;
    const payload = account.idToken.split(".")[1] ?? "";
    const claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { hd?: string };
    database
      .update(user)
      .set({ hostedDomain: claims.hd ?? null })
      .where(eq(user.id, account.userId))
      .run();
  };

  return betterAuth({
    baseURL: config.baseUrl,
    secret: config.secret,
    database: drizzleAdapter(database, { provider: "sqlite" }),
    user: {
      additionalFields: {
        // The Google Workspace domain confirmed by Google. Users can never set it themselves.
        hostedDomain: { type: "string", required: false, input: false },
      },
    },
    databaseHooks: {
      account: {
        create: { after: recordHostedDomain },
        update: { after: recordHostedDomain },
      },
    },
    emailAndPassword: { enabled: config.passwordSignInForDevelopment ?? false },
    socialProviders: {
      google: {
        clientId: config.googleClientId,
        clientSecret: config.googleClientSecret,
        hd: config.googleHostedDomain,
      },
    },
    // The default of 3 per 10 seconds would lock out coworkers who share an office
    // address. This only starts Google's sign-in, so there is nothing to guess.
    // Starting a collector login stores a row, so that gets a lower limit.
    rateLimit: {
      customRules: { "/sign-in/social": { window: 10, max: 100 }, "/device/code": { window: 60, max: 60 } },
    },
    // Replaced by our own versions under /api/v1/device: the token endpoint would
    // return a full session, and the approval would skip the sharing choices.
    disabledPaths: ["/device/token", "/device/approve"],
    plugins: [
      deviceAuthorization({
        verificationUri: "/device",
        expiresIn: "10m",
        interval: "5s",
        validateClient: (clientId) => clientId === COLLECTOR_CLIENT_ID,
      }),
    ],
  });
}

export type Auth = ReturnType<typeof createAuth>;
