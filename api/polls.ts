// api/polls.ts
//
// The league's polls, as a Vercel function (docs/polls.md).
//
//   GET  /api/polls           every poll, its status, and which teams have voted
//   GET  /api/polls?id=<id>   one poll and each team's latest ballot; how teams
//                             voted is included once results are visible
//   POST /api/polls           { pollId, rosterId, answers } records a ballot
//
// Poll definitions are the checked-in frontend/src/content/polls.json. Each
// ballot is its own private Vercel Blob file, and a team's later ballot
// replaces its earlier one in the count without deleting it, so every
// submission stays on record. Teams are picked on trust; the page shows who
// has voted and when, so a ballot cast for the wrong team gets noticed.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { get, list, put } from '@vercel/blob';
import type {
  Ballot,
  Poll,
  PollAnswers,
  PollDetailResponse,
  PollQuestion,
  PollsResponse,
  PollStatus,
  PollThreshold,
  VoteResponse,
} from '../frontend/src/polls/types';

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
// A date and time with an explicit UTC offset, so a poll closes when its author meant.
const ISO_WITH_OFFSET = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/;
const THRESHOLDS: readonly PollThreshold[] = ['majority', 'three-quarters', 'unanimous'];
// Sleeper roster ids run 1..total_rosters. Without a poll's teamCount the
// function accepts any league size, and the page ignores ids outside the league.
const MAX_ROSTER_ID = 32;
const MAX_BODY_LENGTH = 10_000;

// --- Poll definitions -------------------------------------------------------

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const nonEmptyString = (value: unknown): value is string =>
  typeof value === 'string' && value.trim() !== '';

function checkKeys(where: string, value: Record<string, unknown>, allowed: readonly string[]) {
  const extra = Object.keys(value).filter((key) => !allowed.includes(key));
  if (extra.length > 0) throw new Error(`${where}: unknown field ${extra.join(', ')}`);
}

function checkQuestion(where: string, value: unknown): PollQuestion {
  if (!isRecord(value)) throw new Error(`${where}: must be an object`);
  if (typeof value.id !== 'string' || !SLUG.test(value.id)) {
    throw new Error(`${where}: id must be lowercase words joined by dashes`);
  }
  if (!nonEmptyString(value.prompt)) throw new Error(`${where}: prompt is required`);
  if (value.detail !== undefined && typeof value.detail !== 'string') {
    throw new Error(`${where}: detail must be text`);
  }
  if (value.type === 'yes-no') {
    checkKeys(where, value, ['id', 'type', 'prompt', 'detail', 'threshold', 'withMajority']);
    if (!THRESHOLDS.includes(value.threshold as PollThreshold)) {
      throw new Error(`${where}: threshold must be one of ${THRESHOLDS.join(', ')}`);
    }
    if (value.withMajority !== undefined && typeof value.withMajority !== 'boolean') {
      throw new Error(`${where}: withMajority must be true or false`);
    }
  } else if (value.type === 'choice') {
    checkKeys(where, value, ['id', 'type', 'prompt', 'detail', 'options', 'maxChoices']);
    if (!Array.isArray(value.options) || value.options.length < 2) {
      throw new Error(`${where}: a choice question needs at least two options`);
    }
    const optionIds = new Set<string>();
    value.options.forEach((option: unknown, index) => {
      const at = `${where} option ${String(index + 1)}`;
      if (!isRecord(option)) throw new Error(`${at}: must be an object`);
      checkKeys(at, option, ['id', 'label']);
      if (typeof option.id !== 'string' || !SLUG.test(option.id)) {
        throw new Error(`${at}: id must be lowercase words joined by dashes`);
      }
      if (optionIds.has(option.id)) throw new Error(`${at}: duplicate id ${option.id}`);
      optionIds.add(option.id);
      if (!nonEmptyString(option.label)) throw new Error(`${at}: label is required`);
    });
    if (
      value.maxChoices !== undefined &&
      (typeof value.maxChoices !== 'number' ||
        !Number.isInteger(value.maxChoices) ||
        value.maxChoices < 1 ||
        value.maxChoices > value.options.length)
    ) {
      throw new Error(`${where}: maxChoices must be a whole number from 1 to the option count`);
    }
  } else {
    throw new Error(`${where}: type must be yes-no or choice`);
  }
  return value as PollQuestion;
}

/** The checked-in poll definitions, or an error naming the first problem. */
export function validatePolls(value: unknown): Poll[] {
  if (!Array.isArray(value)) throw new Error('polls.json must be a list of polls');
  const pollIds = new Set<string>();
  return value.map((poll: unknown, index) => {
    let where = `Poll ${String(index + 1)}`;
    if (!isRecord(poll)) throw new Error(`${where}: must be an object`);
    if (typeof poll.id !== 'string' || !SLUG.test(poll.id)) {
      throw new Error(`${where}: id must be lowercase words joined by dashes`);
    }
    where = `Poll ${poll.id}`;
    if (pollIds.has(poll.id)) throw new Error(`${where}: duplicate id`);
    pollIds.add(poll.id);
    checkKeys(where, poll, [
      'id',
      'title',
      'description',
      'opensAt',
      'closesAt',
      'teamCount',
      'resultsWhileOpen',
      'questions',
    ]);
    if (!nonEmptyString(poll.title)) throw new Error(`${where}: title is required`);
    if (poll.description !== undefined && typeof poll.description !== 'string') {
      throw new Error(`${where}: description must be text`);
    }
    for (const field of ['opensAt', 'closesAt'] as const) {
      const time = poll[field];
      if (field === 'closesAt' && time === undefined) continue;
      if (
        typeof time !== 'string' ||
        !ISO_WITH_OFFSET.test(time) ||
        Number.isNaN(Date.parse(time))
      ) {
        throw new Error(`${where}: ${field} must be a date and time with an offset`);
      }
    }
    if (
      poll.closesAt !== undefined &&
      Date.parse(poll.opensAt as string) >= Date.parse(poll.closesAt as string)
    ) {
      throw new Error(`${where}: closesAt must be after opensAt`);
    }
    if (
      poll.teamCount !== undefined &&
      (typeof poll.teamCount !== 'number' ||
        !Number.isInteger(poll.teamCount) ||
        poll.teamCount < 2 ||
        poll.teamCount > MAX_ROSTER_ID)
    ) {
      throw new Error(
        `${where}: teamCount must be a whole number from 2 to ${String(MAX_ROSTER_ID)}`,
      );
    }
    if (poll.closesAt === undefined && poll.teamCount === undefined) {
      throw new Error(
        `${where}: a poll without closesAt needs teamCount, to know when every team has voted`,
      );
    }
    if (poll.resultsWhileOpen !== undefined && typeof poll.resultsWhileOpen !== 'boolean') {
      throw new Error(`${where}: resultsWhileOpen must be true or false`);
    }
    if (!Array.isArray(poll.questions) || poll.questions.length === 0) {
      throw new Error(`${where}: at least one question is required`);
    }
    const questionIds = new Set<string>();
    poll.questions.forEach((question: unknown, questionIndex) => {
      const checked = checkQuestion(`${where} question ${String(questionIndex + 1)}`, question);
      if (questionIds.has(checked.id))
        throw new Error(`${where}: duplicate question ${checked.id}`);
      questionIds.add(checked.id);
    });
    return poll as Poll;
  });
}

/**
 * When the last team voted in a poll with no closesAt: the latest of the
 * teams' first ballots, once every roster up to teamCount has one.
 */
function lastTeamVotedAt(poll: Poll, files: readonly BallotFile[]): string | undefined {
  if (poll.teamCount === undefined) return undefined;
  const firstVote = new Map<number, number>();
  for (const file of files) {
    if (file.pollId !== poll.id || file.rosterId < 1 || file.rosterId > poll.teamCount) continue;
    const at = Date.parse(file.votedAt);
    firstVote.set(file.rosterId, Math.min(firstVote.get(file.rosterId) ?? at, at));
  }
  if (firstVote.size < poll.teamCount) return undefined;
  return new Date(Math.max(...firstVote.values())).toISOString();
}

export type PollState = { status: PollStatus; closedAt?: string };

/**
 * Upcoming before opensAt. A poll with closesAt closes then; one without
 * closes as soon as every team has voted, which needs its ballot files.
 */
export function pollStatus(poll: Poll, now: Date, files: readonly BallotFile[] = []): PollState {
  if (now.getTime() < Date.parse(poll.opensAt)) return { status: 'upcoming' };
  if (poll.closesAt !== undefined) {
    return now.getTime() >= Date.parse(poll.closesAt)
      ? { status: 'closed', closedAt: poll.closesAt }
      : { status: 'open' };
  }
  const closedAt = lastTeamVotedAt(poll, files);
  return closedAt === undefined ? { status: 'open' } : { status: 'closed', closedAt };
}

/** The ballots that count: none submitted after the poll closed. */
const countedFiles = (files: BallotFile[], state: PollState): BallotFile[] =>
  state.closedAt === undefined
    ? files
    : files.filter((file) => Date.parse(file.votedAt) <= Date.parse(state.closedAt as string));

/** Why these answers are not a complete ballot for the poll, or null when they are. */
export function ballotProblem(poll: Poll, answers: unknown): string | null {
  if (!isRecord(answers)) return 'Answers are missing.';
  const questionIds = poll.questions.map((question) => question.id);
  const unknown = Object.keys(answers).filter((key) => !questionIds.includes(key));
  if (unknown.length > 0) return `Unknown question: ${unknown.join(', ')}.`;
  for (const question of poll.questions) {
    const chosen = answers[question.id];
    if (!Array.isArray(chosen) || chosen.length === 0) {
      return `Answer every question ("${question.prompt}").`;
    }
    if (
      !chosen.every((value) => typeof value === 'string') ||
      new Set(chosen).size !== chosen.length
    ) {
      return `"${question.prompt}" has an invalid answer.`;
    }
    const allowed =
      question.type === 'yes-no'
        ? ['yes', 'no', ...(question.withMajority ? ['with-majority'] : [])]
        : question.options.map((option) => option.id);
    const limit = question.type === 'yes-no' ? 1 : (question.maxChoices ?? 1);
    if (chosen.length > limit || !chosen.every((value) => allowed.includes(value as string))) {
      return `"${question.prompt}" has an invalid answer.`;
    }
  }
  return null;
}

// --- Ballot storage ---------------------------------------------------------

export type StoredBallot = {
  pollId: string;
  rosterId: number;
  votedAt: string;
  answers: PollAnswers;
};

/** One saved submission, as listed without reading its answers. */
export type BallotFile = { key: string; pollId: string; rosterId: number; votedAt: string };

export interface BallotStore {
  /** Saves a submission; earlier ones stay. */
  save(ballot: StoredBallot): Promise<void>;
  /** Every saved submission, for one poll or for all of them. */
  list(pollId?: string): Promise<BallotFile[]>;
  read(file: BallotFile): Promise<StoredBallot>;
}

/** Store keys are polls/<poll id>/<roster id>/<epoch ms>-<suffix>.json. */
export const ballotKey = (ballot: StoredBallot): string =>
  `polls/${ballot.pollId}/${String(ballot.rosterId)}/${String(Date.parse(ballot.votedAt))}.json`;

export function parseBallotKey(key: string): BallotFile | null {
  const match = /^polls\/([a-z0-9-]+)\/(\d+)\/(\d+)[^/]*\.json$/.exec(key);
  if (!match) return null;
  return {
    key,
    pollId: match[1],
    rosterId: Number(match[2]),
    votedAt: new Date(Number(match[3])).toISOString(),
  };
}

/** The Blob SDK calls the store uses; tests pass stand-ins. */
export type BlobClient = { put: typeof put; list: typeof list; get: typeof get };

/** Production and Preview share one store, so other deployments keep their ballots apart. */
export const ballotNamespace = (vercelEnv: string | undefined): string =>
  vercelEnv === 'production' ? '' : 'preview/';

/** Private Vercel Blob storage. On Vercel it signs in with the project's OIDC token. */
export function blobStore(
  namespace = ballotNamespace(process.env.VERCEL_ENV),
  client: BlobClient = { put, list, get },
): BallotStore {
  return {
    async save(ballot) {
      await client.put(`${namespace}${ballotKey(ballot)}`, JSON.stringify(ballot), {
        access: 'private',
        contentType: 'application/json',
        // Two submissions in the same millisecond still get their own files.
        addRandomSuffix: true,
      });
    },
    async list(pollId) {
      const files: BallotFile[] = [];
      let cursor: string | undefined;
      do {
        const prefix = `${namespace}polls/${pollId ? `${pollId}/` : ''}`;
        const page = await client.list({ prefix, cursor });
        for (const blob of page.blobs) {
          const file = parseBallotKey(blob.pathname.slice(namespace.length));
          if (file) files.push({ ...file, key: blob.pathname });
        }
        cursor = page.hasMore ? page.cursor : undefined;
      } while (cursor);
      return files;
    },
    async read(file) {
      const result = await client.get(file.key, { access: 'private', useCache: false });
      if (result?.statusCode !== 200) throw new Error(`Ballot ${file.key} could not be read`);
      return JSON.parse(await new Response(result.stream).text()) as StoredBallot;
    },
  };
}

// --- Requests ---------------------------------------------------------------

const json = (body: unknown, status = 200, headers: Record<string, string> = {}): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers },
  });

/** Each team's latest submission, with how many it replaced. */
function latestByTeam(files: BallotFile[]): { file: BallotFile; changes: number }[] {
  const byTeam = new Map<number, BallotFile[]>();
  for (const file of files) byTeam.set(file.rosterId, [...(byTeam.get(file.rosterId) ?? []), file]);
  return [...byTeam.values()]
    .map((teamFiles) => {
      const sorted = [...teamFiles].sort(
        (a, b) => Date.parse(a.votedAt) - Date.parse(b.votedAt) || a.key.localeCompare(b.key),
      );
      return { file: sorted[sorted.length - 1], changes: sorted.length - 1 };
    })
    .sort((a, b) => a.file.rosterId - b.file.rosterId);
}

export type PollsHandlerOptions = {
  polls: () => Poll[];
  store: BallotStore;
  now?: () => Date;
};

export function createPollsHandler({ polls, store, now = () => new Date() }: PollsHandlerOptions) {
  async function listPolls(at: Date): Promise<Response> {
    const files = await store.list();
    const body: PollsResponse = {
      now: at.toISOString(),
      polls: polls().map((poll) => {
        const pollFiles = files.filter((file) => file.pollId === poll.id);
        const state = pollStatus(poll, at, pollFiles);
        return {
          ...poll,
          ...state,
          votedRosterIds: latestByTeam(countedFiles(pollFiles, state)).map(
            ({ file }) => file.rosterId,
          ),
        };
      }),
    };
    return json(body);
  }

  async function pollDetail(id: string, at: Date): Promise<Response> {
    const poll = polls().find((candidate) => candidate.id === id);
    if (!poll) return json({ error: 'No poll by that name.' }, 404);
    const files = await store.list(poll.id);
    const state = pollStatus(poll, at, files);
    const { status } = state;
    const resultsVisible =
      status === 'closed' || (status === 'open' && poll.resultsWhileOpen === true);
    const latest = latestByTeam(countedFiles(files, state));
    const ballots: Ballot[] = await Promise.all(
      latest.map(async ({ file, changes }) => ({
        rosterId: file.rosterId,
        votedAt: file.votedAt,
        changes,
        ...(resultsVisible ? { answers: (await store.read(file)).answers } : {}),
      })),
    );
    const body: PollDetailResponse = {
      now: at.toISOString(),
      poll: { ...poll, ...state },
      resultsVisible,
      ballots,
    };
    return json(body);
  }

  async function vote(request: Request, at: Date): Promise<Response> {
    const text = await request.text();
    if (text.length > MAX_BODY_LENGTH) return json({ error: 'That ballot is too large.' }, 413);
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      return json({ error: 'That ballot could not be read.' }, 400);
    }
    if (!isRecord(body)) return json({ error: 'That ballot could not be read.' }, 400);
    const poll = polls().find((candidate) => candidate.id === body.pollId);
    if (!poll) return json({ error: 'No poll by that name.' }, 404);
    // Only a poll without closesAt needs its ballots to know whether it is still open.
    const files = poll.closesAt === undefined ? await store.list(poll.id) : [];
    const { status } = pollStatus(poll, at, files);
    if (status !== 'open') {
      return json(
        { error: status === 'upcoming' ? 'This poll is not open yet.' : 'This poll has closed.' },
        409,
      );
    }
    const { rosterId } = body;
    if (
      typeof rosterId !== 'number' ||
      !Number.isInteger(rosterId) ||
      rosterId < 1 ||
      rosterId > (poll.teamCount ?? MAX_ROSTER_ID)
    ) {
      return json({ error: 'Pick your team.' }, 400);
    }
    const problem = ballotProblem(poll, body.answers);
    if (problem) return json({ error: problem }, 400);

    const votedAt = at.toISOString();
    await store.save({ pollId: poll.id, rosterId, votedAt, answers: body.answers as PollAnswers });
    const response: VoteResponse = { votedAt };
    return json(response, 201);
  }

  return async function handle(request: Request): Promise<Response> {
    try {
      const at = now();
      if (request.method === 'GET') {
        const id = new URL(request.url).searchParams.get('id');
        return id === null ? await listPolls(at) : await pollDetail(id, at);
      }
      if (request.method === 'POST') return await vote(request, at);
      return json({ error: 'Method not allowed.' }, 405, { Allow: 'GET, POST' });
    } catch (error) {
      console.error(error);
      return json({ error: 'Polls are unavailable right now. Try again shortly.' }, 500);
    }
  };
}

// --- Vercel entry point -----------------------------------------------------

// vercel.json includes this file in the function. Read once per instance, and
// validated so a broken definition fails loudly instead of taking votes.
let definitions: Poll[] | undefined;
const loadPolls = (): Poll[] =>
  (definitions ??= validatePolls(
    JSON.parse(readFileSync(join(process.cwd(), 'frontend/src/content/polls.json'), 'utf8')),
  ));

export default { fetch: createPollsHandler({ polls: loadPolls, store: blobStore() }) };
