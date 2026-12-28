import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { deviceAuthorization } from "better-auth/plugins";
import type { BetterSQLite3Database } from "drizzle-orm/better-sqlite3";

export const COLLECTOR_CLIENT_ID = "tokencount-collector";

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

export function createAuth(database: BetterSQLite3Database<any>, config: AuthConfig) {
  return betterAuth({
    baseURL: config.baseUrl,
    secret: config.secret,
    database: drizzleAdapter(database, { provider: "sqlite" }),
    emailAndPassword: { enabled: config.passwordSignInForDevelopment ?? false },
    socialProviders: {
      google: {
        clientId: config.googleClientId,
        clientSecret: config.googleClientSecret,
        hd: config.googleHostedDomain,
      },
    },
    // This endpoint returns a full session token. Collectors must use our own
    // /api/v1/device/token, which returns an upload-only device token instead.
    disabledPaths: ["/device/token"],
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
