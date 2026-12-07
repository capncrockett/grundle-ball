import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { request, type FullConfig } from '@playwright/test';

// Trades the Vercel protection bypass secret for Vercel's bypass cookie, once,
// before the tests run. The cookie belongs to the deployment's host, so the
// browser sends it to the deployment and never to Sleeper, ESPN, or any other
// site the pages call. Sending the secret itself as a header on every request
// would hand it to all of them.
//
// Vercel answers the secret with a redirect that sets the cookie
// (https://vercel.com/docs/deployment-protection/methods-to-bypass-deployment-protection/protection-bypass-automation).
// Playwright sends a request's headers on to every redirect it follows,
// whatever the origin, so the secret goes on one request with redirects off.
// A second context with no secret then opens the deployment on the cookie
// alone: that proves the cookie works, and only that context's state is saved.
// It follows no redirect either. A protected deployment can turn a request
// away by redirecting to a sign-in page, and that page answers 200, so only
// the deployment's own 2xx counts.

const SECRET_HEADER = 'x-vercel-protection-bypass';

/** Saves to storageStatePath a state whose cookies open the protected deployment at baseURL. */
export async function saveVercelBypassState(
  baseURL: string,
  secret: string,
  storageStatePath: string,
): Promise<void> {
  // No cookies to start: inside a test, request contexts take the project's
  // storageState by default, and only the deployment's cookie belongs here.
  const capture = await request.newContext({
    baseURL,
    storageState: { cookies: [], origins: [] },
  });
  let withCookie: Awaited<ReturnType<typeof capture.storageState>>;
  try {
    const response = await capture.get('/', {
      headers: { [SECRET_HEADER]: secret, 'x-vercel-set-bypass-cookie': 'true' },
      maxRedirects: 0,
    });
    // A redirect is the expected answer; an error status means the secret was refused.
    if (response.status() >= 400) {
      throw new Error(
        `Vercel protection bypass failed for ${baseURL}: HTTP ${response.status().toString()}`,
      );
    }
    withCookie = await capture.storageState();
  } finally {
    await capture.dispose();
  }

  const check = await request.newContext({ baseURL, storageState: withCookie });
  try {
    const response = await check.get('/', { maxRedirects: 0 });
    if (!response.ok()) {
      throw new Error(
        `Vercel's bypass cookie did not open ${baseURL}: HTTP ${response.status().toString()}`,
      );
    }
    await mkdir(path.dirname(storageStatePath), { recursive: true });
    await check.storageState({ path: storageStatePath });
  } finally {
    await check.dispose();
  }
}

export default async function vercelBypassSetup(config: FullConfig): Promise<void> {
  const { baseURL, storageState } = config.projects[0].use;
  const secret = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
  if (!baseURL || typeof storageState !== 'string' || !secret) return;
  await saveVercelBypassState(baseURL, secret, storageState);
}
