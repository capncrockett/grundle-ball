// api/polls.ts
//
// The league's polls, as a Vercel function (docs/polls.md).
//
//   GET  /api/polls           every poll, its status, and how many teams have voted
//   GET  /api/polls?id=<id>   one poll, how many teams have voted, and the
//                             answer totals once results are visible
//   POST /api/polls           { pollId, rosterId, answers } records a ballot
//
// Poll definitions are the checked-in frontend/src/content/polls.json. Each
// ballot is its own private Vercel Blob file, and a team's later ballot
// replaces its earlier one in the count without deleting it, so every
// submission stays on record. Votes are anonymous to the league: responses
// never say which teams voted, when, or how; only how many, and totals. The
// Blob store keeps each ballot under its team, for the Commissioner.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { get, list, put } from '@vercel/blob';
import type {
  Poll,
  PollAnswers,
  PollCounts,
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

// Node 26 has Temporal built in; TypeScript 5.9 has no types for it yet.
const { Temporal } = globalThis as unknown as {
  Temporal: { Instant: { from(text: string): unknown } };
};

/**
 * Whether a time is a real moment that this file can compare. Date.parse
 * quietly moves an impossible date (2027-02-29 becomes March 1) where Temporal
 * refuses it. Temporal in turn reads a leap second (23:59:60) as 23:59:59
 * where Date.parse gives NaN, and every comparison here uses Date.parse, so
 * both have to accept the time.
 */
function isRealTime(text: string): boolean {
  if (!Number.isFinite(Date.parse(text))) return false;
  try {
    Temporal.Instant.from(text);
    return true;
  } catch {
    return false;
  }
}
const THRESHOLDS: readonly PollThreshold[] = ['majority', 'three-quarters', 'unanimous'];
// Sleeper roster ids run 1..total_rosters; a poll's teamCount is its league's total_rosters.
const MAX_ROSTER_ID = 32;
const MAX_BODY_LENGTH = 10_000;

// --- Poll definitions -------------------------------------------------------

/**
 * The record's own value for a key. Ids such as constructor or toString are
 * valid, and a plain lookup would find the inherited built-in instead.
 */
const own = <T>(record: Readonly<Partial<Record<string, T>>>, key: string): T | undefined =>
  Object.hasOwn(record, key) ? record[key] : undefined;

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
      'questions',
    ]);
    if (!nonEmptyString(poll.title)) throw new Error(`${where}: title is required`);
    if (poll.description !== undefined && typeof poll.description !== 'string') {
      throw new Error(`${where}: description must be text`);
    }
    for (const field of ['opensAt', 'closesAt'] as const) {
      const time = poll[field];
      if (field === 'closesAt' && time === undefined) continue;
      if (typeof time !== 'string' || !ISO_WITH_OFFSET.test(time) || !isRealTime(time)) {
        throw new Error(`${where}: ${field} must be a real date and time with an offset`);
      }
    }
    if (
      poll.closesAt !== undefined &&
      Date.parse(poll.opensAt as string) >= Date.parse(poll.closesAt as string)
    ) {
      throw new Error(`${where}: closesAt must be after opensAt`);
    }
    if (
      typeof poll.teamCount !== 'number' ||
      !Number.isInteger(poll.teamCount) ||
      poll.teamCount < 2 ||
      poll.teamCount > MAX_ROSTER_ID
    ) {
      throw new Error(
        `${where}: teamCount must be a whole number from 2 to ${String(MAX_ROSTER_ID)}`,
      );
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

const inLeague = (poll: Poll, file: BallotFile): boolean =>
  file.pollId === poll.id && file.rosterId >= 1 && file.rosterId <= poll.teamCount;

/** Stored before closesAt. A vote at exactly closesAt is refused, so one stored then does not count. */
const beforeClosesAt = (poll: Poll, file: BallotFile): boolean =>
  poll.closesAt === undefined || Date.parse(file.votedAt) < Date.parse(poll.closesAt);

/**
 * When the last team cast its first ballot, once every roster 1..teamCount
 * has one before closesAt; undefined while any team has not voted.
 */
function everyTeamVotedAt(poll: Poll, files: readonly BallotFile[]): number | undefined {
  const firstVote = new Map<number, number>();
  for (const file of files) {
    if (!inLeague(poll, file) || !beforeClosesAt(poll, file)) continue;
    const at = Date.parse(file.votedAt);
    firstVote.set(file.rosterId, Math.min(firstVote.get(file.rosterId) ?? at, at));
  }
  return firstVote.size < poll.teamCount ? undefined : Math.max(...firstVote.values());
}

export type PollState = { status: PollStatus; closedAt?: string };

/**
 * Upcoming before opensAt. Then open until every team has voted or until
 * closesAt, whichever comes first: the vote that completes the league is the
 * last one taken. Whether every team has voted needs the poll's ballot files.
 */
export function pollStatus(poll: Poll, now: Date, files: readonly BallotFile[] = []): PollState {
  if (now.getTime() < Date.parse(poll.opensAt)) return { status: 'upcoming' };
  const everyTeam = everyTeamVotedAt(poll, files);
  if (everyTeam !== undefined) {
    return { status: 'closed', closedAt: new Date(everyTeam).toISOString() };
  }
  if (poll.closesAt !== undefined && now.getTime() >= Date.parse(poll.closesAt)) {
    return { status: 'closed', closedAt: poll.closesAt };
  }
  return { status: 'open' };
}

/**
 * The ballots that count: from the league's rosters, before closesAt, and none
 * after the poll closed. A Commissioner can close a poll early by adding
 * closesAt, which can be a time already past by the time the change deploys.
 */
const countedFiles = (poll: Poll, files: BallotFile[], state: PollState): BallotFile[] =>
  files.filter(
    (file) =>
      inLeague(poll, file) &&
      beforeClosesAt(poll, file) &&
      (state.closedAt === undefined || Date.parse(file.votedAt) <= Date.parse(state.closedAt)),
  );

/** The answers a question accepts: its option ids, or a yes-no question's answers. */
const answerIds = (question: PollQuestion): string[] =>
  question.type === 'yes-no'
    ? ['yes', 'no', ...(question.withMajority ? ['with-majority'] : [])]
    : question.options.map((option) => option.id);

/** Why these answers are not a complete ballot for the poll, or null when they are. */
export function ballotProblem(poll: Poll, answers: unknown): string | null {
  if (!isRecord(answers)) return 'Answers are missing.';
  const questionIds = poll.questions.map((question) => question.id);
  const unknown = Object.keys(answers).filter((key) => !questionIds.includes(key));
  if (unknown.length > 0) return `Unknown question: ${unknown.join(', ')}.`;
  for (const question of poll.questions) {
    const chosen = own(answers, question.id);
    if (!Array.isArray(chosen) || chosen.length === 0) {
      return `Answer every question ("${question.prompt}").`;
    }
    if (
      !chosen.every((value) => typeof value === 'string') ||
      new Set(chosen).size !== chosen.length
    ) {
      return `"${question.prompt}" has an invalid answer.`;
    }
    const allowed = answerIds(question);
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
  /**
   * The voter's IP address, kept for the Commissioner's audit of the honor
   * system. Only the private ballot file holds it: no response includes it.
   * Null when the request carried none; absent on ballots saved before it was kept.
   */
  ip?: string | null;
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

/** Longer than any IPv6 address, so a junk header cannot fill a ballot file. */
const MAX_IP_LENGTH = 64;

/**
 * The client's public IP address as Vercel reports it. Vercel documents
 * x-vercel-forwarded-for as the client IP even behind another proxy, and
 * x-real-ip and x-forwarded-for as the same value; the first one present
 * wins, and a list keeps its first (client) entry.
 */
export function clientIp(request: Request): string | null {
  for (const name of ['x-vercel-forwarded-for', 'x-real-ip', 'x-forwarded-for']) {
    const first = (request.headers.get(name) ?? '').split(',')[0].trim();
    if (first) return first.slice(0, MAX_IP_LENGTH);
  }
  return null;
}

const isLater = (a: BallotFile, b: BallotFile): boolean =>
  (Date.parse(a.votedAt) - Date.parse(b.votedAt) || a.key.localeCompare(b.key)) > 0;

/** Each team's latest submission, the one that counts. */
function latestByTeam(files: BallotFile[]): BallotFile[] {
  const latest = new Map<number, BallotFile>();
  for (const file of files) {
    const current = latest.get(file.rosterId);
    if (!current || isLater(file, current)) latest.set(file.rosterId, file);
  }
  return [...latest.values()];
}

/** How many teams chose each answer, every answer listed from zero. */
export function countAnswers(poll: Poll, ballots: readonly StoredBallot[]): PollCounts {
  const counts: PollCounts = {};
  for (const question of poll.questions) {
    counts[question.id] = Object.fromEntries(answerIds(question).map((id) => [id, 0]));
  }
  for (const ballot of ballots) {
    for (const question of poll.questions) {
      const tally = counts[question.id];
      // A ballot from before a question was added has no answer for it.
      for (const answer of own(ballot.answers, question.id) ?? []) {
        if (Object.hasOwn(tally, answer)) tally[answer] += 1;
      }
    }
  }
  return counts;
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
          voteCount: latestByTeam(countedFiles(poll, pollFiles, state)).length,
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
    // Totals only once the poll closes: totals that change as votes come in
    // would show how a team that just voted, voted.
    const resultsVisible = state.status === 'closed';
    const latest = latestByTeam(countedFiles(poll, files, state));
    const body: PollDetailResponse = {
      now: at.toISOString(),
      poll: { ...poll, ...state },
      voteCount: latest.length,
      // Ballots are read only when their totals can be shown.
      results: resultsVisible
        ? countAnswers(poll, await Promise.all(latest.map((file) => store.read(file))))
        : null,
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
    // Every poll closes once every team has voted, which takes its ballots to tell.
    const { status } = pollStatus(poll, at, await store.list(poll.id));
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
      rosterId > poll.teamCount
    ) {
      return json({ error: 'Pick your team.' }, 400);
    }
    const problem = ballotProblem(poll, body.answers);
    if (problem) return json({ error: problem }, 400);

    const votedAt = at.toISOString();
    await store.save({
      pollId: poll.id,
      rosterId,
      votedAt,
      answers: body.answers as PollAnswers,
      ip: clientIp(request),
    });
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
