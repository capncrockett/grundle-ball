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
  /** When voting ends. Omit to keep the poll open until every team has voted. */
  closesAt?: string;
  /**
   * Teams in the league. Sleeper numbers rosters 1 to this count, so ballots
   * for any other roster are refused. Required when closesAt is omitted.
   */
  teamCount?: number;
  /** Show how teams voted while the poll is open. Otherwise votes show once it closes. */
  resultsWhileOpen?: boolean;
  questions: PollQuestion[];
};

export type YesNoAnswer = 'yes' | 'no' | 'with-majority';

/** Chosen option ids by question id. A yes-no question's options are its YesNoAnswer values. */
export type PollAnswers = Record<string, string[]>;

export type PollStatus = 'upcoming' | 'open' | 'closed';

/** A team's latest ballot in a poll. */
export type Ballot = {
  rosterId: number;
  votedAt: string;
  /** How many earlier ballots this team replaced. */
  changes: number;
  /** Present only once results are visible. */
  answers?: PollAnswers;
};

export type PollWithStatus = Poll & {
  status: PollStatus;
  /** Once closed: closesAt, or when the last team voted. */
  closedAt?: string;
};

/** GET /api/polls */
export type PollsResponse = {
  now: string;
  polls: (PollWithStatus & { votedRosterIds: number[] })[];
};

/** GET /api/polls?id=<poll id> */
export type PollDetailResponse = {
  now: string;
  poll: PollWithStatus;
  resultsVisible: boolean;
  ballots: Ballot[];
};

/** POST /api/polls */
export type VoteRequest = { pollId: string; rosterId: number; answers: PollAnswers };
export type VoteResponse = { votedAt: string };

/** Any failed request. */
export type PollErrorResponse = { error: string };
