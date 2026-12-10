import { readFile } from "node:fs/promises";

export type Fixture = {
  match: string;
  response: string;
  status: number;
  headers: Record<string, string>;
};

export type FixtureSet = {
  defaults: { status: number; headers: Record<string, string> };
  fixtures: Fixture[];
};

export class FixtureError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FixtureError";
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const readHeaders = (value: unknown, where: string): Record<string, string> => {
  if (value === undefined) return {};
  if (!isRecord(value)) throw new FixtureError(`${where}: headers must be an object`);
  const out: Record<string, string> = {};
  for (const [key, raw] of Object.entries(value)) {
    if (typeof raw !== "string") {
      throw new FixtureError(`${where}: header ${key} must be a string`);
    }
    out[key.toLowerCase()] = raw;
  }
  return out;
};

const readStatus = (value: unknown, where: string): number => {
  if (value === undefined) return 200;
  if (typeof value !== "number" || !Number.isInteger(value) || value < 100 || value > 599) {
    throw new FixtureError(`${where}: status must be an integer between 100 and 599`);
  }
  return value;
};

export const parseFixtures = (raw: unknown): FixtureSet => {
  if (!isRecord(raw)) throw new FixtureError("fixtures file must contain an object");
  const defaultsRaw = isRecord(raw.defaults) ? raw.defaults : {};
  const defaults = {
    status: readStatus(defaultsRaw.status, "defaults"),
    headers: readHeaders(defaultsRaw.headers, "defaults"),
  };
  const list = raw.fixtures;
  if (!Array.isArray(list) || list.length === 0) {
    throw new FixtureError("fixtures must be a non-empty array");
  }
  const fixtures: Fixture[] = list.map((entry, index) => {
    const where = `fixtures[${index}]`;
    if (!isRecord(entry)) throw new FixtureError(`${where}: must be an object`);
    if (typeof entry.match !== "string" || entry.match.length === 0) {
      throw new FixtureError(`${where}: match must be a non-empty string`);
    }
    if (typeof entry.response !== "string") {
      throw new FixtureError(`${where}: response must be a string`);
    }
    return {
      match: entry.match,
      response: entry.response,
      status: entry.status === undefined ? defaults.status : readStatus(entry.status, where),
      headers: { ...defaults.headers, ...readHeaders(entry.headers, where) },
    };
  });
  return { defaults, fixtures };
};

export const loadFixtures = async (path: string): Promise<FixtureSet> => {
  const text = await readFile(path, "utf8");
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new FixtureError(`${path}: not valid JSON`);
  }
  return parseFixtures(raw);
};
