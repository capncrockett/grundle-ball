// frontend/src/polls/types.ts
//
// League polls: definitions checked in at frontend/src/content/polls.json and
// the shapes the polls function (api/polls.ts) sends and receives. Type-only,
// so the function can share it without bundling frontend code. See docs/polls.md.

/** Constitution section 14: the share of all teams a yes-no proposal needs to pass. */
export type PollThreshold = 'majority' | 'three-quarters' | 'unanimous';

export type YesNoQuestion = {
  id: string;
  type: 'yes-no';
  prompt: string;
  detail?: string;
  threshold: PollThreshold;
  /** Offer "I'm with the majority", which joins the winning explicit side. */
  withMajority?: boolean;
};

export type ChoiceOption = { id: string; label: string };

export type ChoiceQuestion = {
  id: string;
  type: 'choice';
  prompt: string;
  detail?: string;
  options: ChoiceOption[];
  /** How many options a team may pick; 1 when omitted. */
  maxChoices?: number;
};

export type PollQuestion = YesNoQuestion | ChoiceQuestion;

export type Poll = {
  id: string;
  title: string;
  /** Plain text; blank lines separate paragraphs. */
  description?: string;
  /** ISO 8601 with a UTC offset, such as 2026-12-06T09:00:00-08:00. */
  opensAt: string;
  /**
   * When voting ends, if every team has not voted by then. Omit to keep the
   * poll open until every team has voted, or until a later change adds it.
   */
  closesAt?: string;
  /**
   * Teams in the league. Sleeper numbers rosters 1 to this count, so ballots
   * for any other roster are refused, and a vote passes against this many.
   */
  teamCount: number;
  /** Show the answer totals while the poll is open. Otherwise they show once it closes. */
  resultsWhileOpen?: boolean;
  questions: PollQuestion[];
};

export type YesNoAnswer = 'yes' | 'no' | 'with-majority';

/** Chosen option ids by question id. A yes-no question's options are its YesNoAnswer values. */
export type PollAnswers = Record<string, string[]>;

export type PollStatus = 'upcoming' | 'open' | 'closed';

/**
 * How many teams chose each answer, by question id and then option id (a
 * yes-no question's options are its YesNoAnswer values). Votes are anonymous,
 * so totals are all the polls function ever reports about them.
 */
export type PollCounts = Record<string, Record<string, number>>;

export type PollWithStatus = Poll & {
  status: PollStatus;
  /** Once closed: closesAt, or when the last team voted. */
  closedAt?: string;
};

/** GET /api/polls */
export type PollsResponse = {
  now: string;
  /** voteCount: how many teams have voted, never which. */
  polls: (PollWithStatus & { voteCount: number })[];
};

/** GET /api/polls?id=<poll id> */
export type PollDetailResponse = {
  now: string;
  poll: PollWithStatus;
  voteCount: number;
  /** The answer totals once the poll closes (or while open with resultsWhileOpen), else null. */
  results: PollCounts | null;
};

/** POST /api/polls */
export type VoteRequest = { pollId: string; rosterId: number; answers: PollAnswers };
export type VoteResponse = { votedAt: string };

/** Any failed request. */
export type PollErrorResponse = { error: string };
