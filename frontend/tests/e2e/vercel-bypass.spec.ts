import { createServer, type IncomingHttpHeaders, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { saveVercelBypassState } from './vercel-bypass.setup';

// SYNTHETIC: two local servers stand in for a protected Vercel deployment and
// for another site it redirects to. No real secret or deployment is used.
const SECRET = 'synthetic-bypass-secret';
const COOKIE = '_vercel_jwt=granted';

type Seen = { path: string; headers: IncomingHttpHeaders };

async function listen(
  handler: (seen: Seen) => { status: number; headers?: Record<string, string> },
) {
  const seen: Seen[] = [];
  const server: Server = createServer((req, res) => {
    const entry = { path: req.url ?? '', headers: req.headers };
    seen.push(entry);
    const { status, headers = {} } = handler(entry);
    res.writeHead(status, headers).end(status < 300 ? 'ok' : '');
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return {
    origin: `http://127.0.0.1:${port.toString()}`,
    seen,
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => {
          resolve();
        });
      }),
  };
}

/**
 * A fake protected deployment. Given the secret, it redirects elsewhere and
 * sets the cookie. A request without the cookie is turned away with a 401, or
 * with a redirect to a sign-in page on the other site that answers 200.
 */
async function deployment(
  elsewhere: string,
  {
    setsCookie = true,
    refusal = 'status',
  }: { setsCookie?: boolean; refusal?: 'status' | 'sign-in' } = {},
) {
  return listen(({ headers }) => {
    if (
      headers['x-vercel-protection-bypass'] === SECRET &&
      headers['x-vercel-set-bypass-cookie'] === 'true'
    ) {
      return {
        status: 307,
        headers: {
          Location: `${elsewhere}/landing`,
          ...(setsCookie ? { 'Set-Cookie': `${COOKIE}; Path=/; HttpOnly; SameSite=Lax` } : {}),
        },
      };
    }
    if ((headers.cookie ?? '').includes(COOKIE)) return { status: 200 };
    return refusal === 'sign-in'
      ? { status: 307, headers: { Location: `${elsewhere}/sign-in` } }
      : { status: 401 };
  });
}

test.describe('Vercel protection bypass setup', () => {
  // A preview run gives every test the real bypass state, and request
  // contexts made inside a test take it by default. This stands in for it
  // locally, so the setup must leave another host's cookie out.
  test.use({
    storageState: {
      cookies: [
        {
          name: '_vercel_jwt',
          value: 'synthetic-inherited',
          domain: 'preview.example.test',
          path: '/',
          expires: -1,
          httpOnly: true,
          secure: true,
          sameSite: 'Lax',
        },
      ],
      origins: [],
    },
  });

  test.beforeEach(() => {
    test.skip(
      test.info().project.name !== 'chromium-desktop',
      'Runs in Node; one project is enough',
    );
  });

  test('sends the secret to the deployment once, follows no redirect with it, and saves a cookie that works', async () => {
    const other = await listen(() => ({ status: 200 }));
    const site = await deployment(other.origin);
    const statePath = test.info().outputPath('vercel-bypass.json');
    try {
      await saveVercelBypassState(site.origin, SECRET, statePath);

      // The redirect target never sees the secret.
      expect(other.seen.filter((entry) => 'x-vercel-protection-bypass' in entry.headers)).toEqual(
        [],
      );
      // The deployment sees it once; the check after it uses the cookie alone.
      expect(site.seen.map((entry) => entry.headers['x-vercel-protection-bypass'])).toEqual([
        SECRET,
        undefined,
      ]);
      expect(site.seen[1].headers.cookie).toContain(COOKIE);

      const saved = await readFile(statePath, 'utf8');
      expect(saved).not.toContain(SECRET);
      const { cookies } = JSON.parse(saved) as { cookies: { name: string; domain: string }[] };
      expect(cookies.map((cookie) => [cookie.name, cookie.domain])).toEqual([
        ['_vercel_jwt', '127.0.0.1'],
      ]);
    } finally {
      await site.close();
      await other.close();
    }
  });

  test('fails with the status, never the secret, when the deployment refuses it', async () => {
    const other = await listen(() => ({ status: 200 }));
    const site = await deployment(other.origin);
    try {
      const failure = saveVercelBypassState(
        site.origin,
        'wrong-secret',
        test.info().outputPath('state.json'),
      );
      await expect(failure).rejects.toThrow(
        `Vercel protection bypass failed for ${site.origin}: HTTP 401`,
      );
      await expect(failure).rejects.not.toThrow(/wrong-secret/);
    } finally {
      await site.close();
      await other.close();
    }
  });

  test('fails when the cookie it was given does not open the deployment', async () => {
    const other = await listen(() => ({ status: 200 }));
    const site = await deployment(other.origin, { setsCookie: false });
    try {
      await expect(
        saveVercelBypassState(site.origin, SECRET, test.info().outputPath('state.json')),
      ).rejects.toThrow(`Vercel's bypass cookie did not open ${site.origin}: HTTP 401`);
    } finally {
      await site.close();
      await other.close();
    }
  });

  test('fails when the deployment sends the cookie to a sign-in page instead of opening', async () => {
    const other = await listen(() => ({ status: 200 }));
    const site = await deployment(other.origin, { setsCookie: false, refusal: 'sign-in' });
    const statePath = test.info().outputPath('state.json');
    try {
      await expect(saveVercelBypassState(site.origin, SECRET, statePath)).rejects.toThrow(
        `Vercel's bypass cookie did not open ${site.origin}: HTTP 307`,
      );
      // The sign-in page's 200 is never reached, and no state is saved.
      expect(other.seen).toEqual([]);
      await expect(readFile(statePath, 'utf8')).rejects.toThrow(/ENOENT/);
    } finally {
      await site.close();
      await other.close();
    }
  });
});
