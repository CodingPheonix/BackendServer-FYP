import { describe, it, expect, vi } from 'vitest';

vi.mock('mongodb', () => ({
  MongoClient: class {
    db() {
      return {};
    }
  },
}));

vi.mock('@better-auth/mongo-adapter', () => ({
  mongodbAdapter: vi.fn(() => ({})),
}));

vi.mock('better-auth', () => ({
  betterAuth: vi.fn((config: any) => config),
}));

import { buildBetterAuthConfig, parseTrustedOrigins } from '../../utils/auth.js';

describe('Better Auth Google OAuth configuration', () => {
  describe('parseTrustedOrigins', () => {
    it('splits comma-separated origins, trims whitespace, strips trailing slashes, and deduplicates', () => {
      const origins = parseTrustedOrigins(
        'https://flora.iamsayan.com/, https://frontendserver-fyp-o1et.onrender.com , http://localhost:5173'
      );

      expect(origins).toEqual([
        'https://flora.iamsayan.com',
        'https://frontendserver-fyp-o1et.onrender.com',
        'http://localhost:5173',
      ]);
    });

    it('defaults to localhost:5173 when FRONTEND_URL is empty or undefined', () => {
      expect(parseTrustedOrigins(undefined)).toEqual(['http://localhost:5173']);
      expect(parseTrustedOrigins('')).toEqual(['http://localhost:5173']);
    });
  });

  describe('buildBetterAuthConfig', () => {
    it('configures Google social provider and cross-site cookies for HTTPS production env', () => {
      const config = buildBetterAuthConfig({
        FRONTEND_URL: 'https://flora.iamsayan.com,https://frontendserver-fyp-o1et.onrender.com',
        BETTER_AUTH_URL: 'https://backendserver-fyp-edri.onrender.com/',
        GOOGLE_CLIENT_ID: 'client-id-123',
        GOOGLE_CLIENT_SECRET: 'client-secret-456',
      } as NodeJS.ProcessEnv);

      expect(config.baseURL).toBe('https://backendserver-fyp-edri.onrender.com');
      expect(config.socialProviders).toEqual({
        google: {
          clientId: 'client-id-123',
          clientSecret: 'client-secret-456',
        },
      });
      expect(config.trustedOrigins).toContain('https://flora.iamsayan.com');
      expect(config.trustedOrigins).toContain('https://frontendserver-fyp-o1et.onrender.com');
      expect(config.advanced?.defaultCookieAttributes).toEqual({
        sameSite: 'none',
        secure: true,
      });
    });

    it('omits Google social provider when either client id or secret is missing', () => {
      const missingSecret = buildBetterAuthConfig({
        GOOGLE_CLIENT_ID: 'client-id-123',
        GOOGLE_CLIENT_SECRET: '   ',
      } as NodeJS.ProcessEnv);
      expect(missingSecret.socialProviders).toBeUndefined();

      const missingBoth = buildBetterAuthConfig({} as NodeJS.ProcessEnv);
      expect(missingBoth.socialProviders).toBeUndefined();
    });

    it('does not force secure cross-site cookies for HTTP-only local origins', () => {
      const config = buildBetterAuthConfig({
        FRONTEND_URL: 'http://localhost:5173',
        GOOGLE_CLIENT_ID: 'client-id-123',
        GOOGLE_CLIENT_SECRET: 'client-secret-456',
      } as NodeJS.ProcessEnv);

      expect(config.advanced).toBeUndefined();
      expect(config.socialProviders?.google).toBeDefined();
    });
  });
});
