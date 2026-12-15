import { describe, it, expect, afterEach, vi } from 'vitest';

describe('env', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it('refuses weak or missing session secrets in production', async () => {
    vi.resetModules();
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('COOKIE_SECRET', '');
    vi.stubEnv('JWT_SECRET', '');

    await expect(import('../src/env')).rejects.toThrow(
      /COOKIE_SECRET and JWT_SECRET/
    );
  });

  it('refuses reusing the same secret for cookies and JWTs', async () => {
    vi.resetModules();
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('COOKIE_SECRET', 'a'.repeat(40));
    vi.stubEnv('JWT_SECRET', 'a'.repeat(40));

    await expect(import('../src/env')).rejects.toThrow(
      /different random values/
    );
  });

  it('accepts strong distinct secrets in production', async () => {
    vi.resetModules();
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('COOKIE_SECRET', 'a'.repeat(40));
    vi.stubEnv('JWT_SECRET', 'b'.repeat(40));

    const envModule = await import('../src/env');
    expect(envModule.default.cookieSecret).toBe('a'.repeat(40));
    expect(envModule.default.jwtSecret).toBe('b'.repeat(40));
  });
});
