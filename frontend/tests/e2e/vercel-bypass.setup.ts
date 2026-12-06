import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { request, type FullConfig } from '@playwright/test';

// Trades the Vercel protection bypass secret for Vercel's bypass cookie, once,
// before the tests run. The cookie belongs to the deployment's host, so the
// browser sends it to the deployment and never to Sleeper, ESPN, or any other
// site the pages call. Sending the secret itself as a header on every request
// would hand it to all of them.
export default async function vercelBypassSetup(config: FullConfig): Promise<void> {
  const { baseURL, storageState } = config.projects[0].use;
  const secret = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
  if (!baseURL || typeof storageState !== 'string' || !secret) return;

  const context = await request.newContext({
    baseURL,
    extraHTTPHeaders: {
      'x-vercel-protection-bypass': secret,
      'x-vercel-set-bypass-cookie': 'true',
    },
  });
  try {
    const response = await context.get('/');
    if (!response.ok()) {
      throw new Error(
        `Vercel protection bypass failed for ${baseURL}: HTTP ${response.status().toString()}`,
      );
    }
    await mkdir(path.dirname(storageState), { recursive: true });
    await context.storageState({ path: storageState });
  } finally {
    await context.dispose();
  }
}
