// frontend/scripts/pollsDevApi.ts
//
// Serves /api/polls during `npm run dev` with the deployed handler
// (api/polls.ts). Ballots are JSON files in the repository's gitignored
// .polls-dev/ folder instead of Vercel Blob, and polls.json is re-read on
// each request so edits show up at once. Not part of any build.

import { readFileSync } from 'node:fs';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { dirname, join, resolve, sep } from 'node:path';
import type { Plugin } from 'vite';
import {
  ballotKey,
  createPollsHandler,
  parseBallotKey,
  validatePolls,
  type BallotFile,
  type BallotStore,
  type StoredBallot,
} from '../../api/polls.ts';

function fileStore(dir: string): BallotStore {
  let saved = 0;
  return {
    async save(ballot) {
      // A suffix, like Blob's, keeps two saves in one millisecond apart.
      const key = ballotKey(ballot).replace(/\.json$/, `-${(saved++).toString(36)}.json`);
      const path = join(dir, key);
      await mkdir(dirname(path), { recursive: true });
      await writeFile(path, `${JSON.stringify(ballot, null, 2)}\n`);
    },
    async list(pollId) {
      const names = await readdir(join(dir, 'polls'), { recursive: true }).catch(() => []);
      return names
        .map((name) => parseBallotKey(`polls/${name.split(sep).join('/')}`))
        .filter((file): file is BallotFile => file !== null && (!pollId || file.pollId === pollId));
    },
    async read(file) {
      return JSON.parse(await readFile(join(dir, file.key), 'utf8')) as StoredBallot;
    },
  };
}

export function pollsDevApi(): Plugin {
  return {
    name: 'grundle-ball-polls-dev-api',
    apply: 'serve',
    configureServer(server) {
      const repoRoot = resolve(server.config.root, '..');
      const handle = createPollsHandler({
        polls: () =>
          validatePolls(
            JSON.parse(readFileSync(join(repoRoot, 'frontend/src/content/polls.json'), 'utf8')),
          ),
        store: fileStore(join(repoRoot, '.polls-dev')),
      });

      server.middlewares.use('/api/polls', (req, res, next) => {
        void (async () => {
          const chunks: Buffer[] = [];
          for await (const chunk of req) chunks.push(chunk as Buffer);
          const hasBody = req.method !== 'GET' && req.method !== 'HEAD';
          const response = await handle(
            new Request(new URL(req.originalUrl ?? '/api/polls', 'http://localhost'), {
              method: req.method,
              headers: { 'Content-Type': req.headers['content-type'] ?? 'application/json' },
              body: hasBody ? Buffer.concat(chunks) : undefined,
            }),
          );
          res.statusCode = response.status;
          response.headers.forEach((value, name) => {
            res.setHeader(name, value);
          });
          res.end(await response.text());
        })().catch(next);
      });
    },
  };
}
