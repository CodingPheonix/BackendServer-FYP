import { betterAuth, type BetterAuthOptions } from "better-auth";
import { MongoClient } from "mongodb";
import { mongodbAdapter } from "@better-auth/mongo-adapter";
import 'dotenv/config'

export function parseTrustedOrigins(frontendUrl?: string): string[] {
  const configuredOrigins = (frontendUrl || "")
    .split(",")
    .map((url) => url.trim().replace(/\/+$/, ""))
    .filter(Boolean);

  return Array.from(new Set([...configuredOrigins, "http://localhost:5173"]));
}

export function buildBetterAuthConfig(env: NodeJS.ProcessEnv): Omit<BetterAuthOptions, "database"> {
  const trustedOrigins = parseTrustedOrigins(env.FRONTEND_URL);
  const isHttpsEnv = trustedOrigins.some((origin) => origin.startsWith("https://"));
  const googleClientId = env.GOOGLE_CLIENT_ID?.trim();
  const googleClientSecret = env.GOOGLE_CLIENT_SECRET?.trim();
  const hasGoogleOAuth = Boolean(googleClientId && googleClientSecret);

  return {
    ...(env.BETTER_AUTH_URL ? { baseURL: env.BETTER_AUTH_URL.trim().replace(/\/+$/, "") } : {}),
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: false,
      minPasswordLength: 1
    },
    ...(hasGoogleOAuth
      ? {
          socialProviders: {
            google: {
              clientId: googleClientId as string,
              clientSecret: googleClientSecret as string
            }
          }
        }
      : {}),
    trustedOrigins,
    ...(isHttpsEnv
      ? {
          advanced: {
            defaultCookieAttributes: {
              sameSite: "none",
              secure: true
            }
          }
        }
      : {})
  };
}

const mongoUrl = process.env.MONGO_URL;
if (!mongoUrl) {
  throw new Error("MONGO_URL environment variable is required for auth");
}

const client = new MongoClient(mongoUrl);
// Better Auth connects to the primary database
const db = client.db();

export const auth = betterAuth({
  database: mongodbAdapter(db, { client }),
  ...buildBetterAuthConfig(process.env)
});
