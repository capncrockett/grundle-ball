// frontend/src/polls/own.ts
//
// Answers and totals are plain objects keyed by question and option ids.
// Every plain object inherits names such as constructor and toString, so a
// plain lookup of an id with one of those names finds a built-in function
// instead of nothing. Read ids through own() instead.

/** The record's own value for the key, never one inherited from Object.prototype. */
export const own = <T>(record: Readonly<Partial<Record<string, T>>>, key: string): T | undefined =>
  Object.hasOwn(record, key) ? record[key] : undefined;
