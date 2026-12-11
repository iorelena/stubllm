import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { Fixture, FixtureSet } from "./fixtures.ts";

export type StubOptions = {
  fixtures: FixtureSet;
  latencyMs?: number;
};

const MAX_BODY_BYTES = 1 << 20;

const readBody = (req: IncomingMessage): Promise<string> =>
  new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new Error("request body exceeds 1 MiB"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });

export const selectFixture = (fixtures: Fixture[], prompt: string): Fixture | undefined => {
  const needle = prompt.toLowerCase();
  let best: Fixture | undefined;
  for (const fixture of fixtures) {
    if (!needle.includes(fixture.match.toLowerCase())) continue;
    if (best === undefined || fixture.match.length > best.match.length) {
      best = fixture;
    }
  }
  return best;
};

const respond = (
  res: ServerResponse,
  status: number,
  headers: Record<string, string>,
  body: unknown,
): void => {
  const payload = `${JSON.stringify(body)}\n`;
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(payload),
    ...headers,
  });
  res.end(payload);
};

const delay = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

export const createStubServer = (options: StubOptions): Server => {
  const { fixtures, latencyMs = 0 } = options;
  return createServer(async (req, res) => {
    if (req.method === "GET" && req.url === "/healthz") {
      respond(res, 200, {}, { ok: true, fixtures: fixtures.fixtures.length });
      return;
    }
    if (req.method !== "POST" || req.url !== "/v1/stub") {
      respond(res, 404, {}, { error: "not_found", detail: "use POST /v1/stub or GET /healthz" });
      return;
    }
    let body: string;
    try {
      body = await readBody(req);
    } catch (error) {
      respond(res, 413, {}, { error: "body_too_large", detail: (error as Error).message });
      return;
    }
    let prompt: unknown;
    try {
      prompt = (JSON.parse(body) as { prompt?: unknown }).prompt;
    } catch {
      respond(res, 400, {}, { error: "bad_json", detail: "request body must be JSON" });
      return;
    }
    if (typeof prompt !== "string" || prompt.length === 0) {
      respond(res, 400, {}, { error: "bad_prompt", detail: "prompt must be a non-empty string" });
      return;
    }
    if (latencyMs > 0) await delay(latencyMs);
    const fixture = selectFixture(fixtures.fixtures, prompt);
    if (fixture === undefined) {
      respond(res, 404, {}, { error: "no_fixture", detail: "no fixture matched the prompt" });
      return;
    }
    respond(res, fixture.status, fixture.headers, {
      response: fixture.response,
      match: fixture.match,
    });
  });
};
