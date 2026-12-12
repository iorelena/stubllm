import test from "node:test";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { parseFixtures } from "../src/fixtures.ts";
import { createStubServer, selectFixture } from "../src/server.ts";

const fixtureSet = parseFixtures({
  defaults: { status: 200, headers: { "x-stub": "1" } },
  fixtures: [
    { match: "changelog", response: "Changelog summary pending review." },
    { match: "changelog v2", response: "Second draft.", status: 201 },
  ],
});

const withServer = async (fn: (base: string) => Promise<void>): Promise<void> => {
  const server = createStubServer({ fixtures: fixtureSet });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  try {
    await fn(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
};

test("longest matching fixture wins", () => {
  const picked = selectFixture(fixtureSet.fixtures, "draft the changelog v2 entry");
  assert.equal(picked?.response, "Second draft.");
});

test("health endpoint reports fixture count", async () => {
  await withServer(async (base) => {
    const res = await fetch(`${base}/healthz`);
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { ok: true, fixtures: 2 });
  });
});

test("stub returns canned response with merged headers", async () => {
  await withServer(async (base) => {
    const res = await fetch(`${base}/v1/stub`, {
      method: "POST",
      body: JSON.stringify({ prompt: "changelog for the release" }),
    });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("x-stub"), "1");
    const body = (await res.json()) as { response: string; match: string };
    assert.equal(body.response, "Changelog summary pending review.");
    assert.equal(body.match, "changelog");
  });
});

test("unknown prompt returns no_fixture", async () => {
  await withServer(async (base) => {
    const res = await fetch(`${base}/v1/stub`, {
      method: "POST",
      body: JSON.stringify({ prompt: "weather tomorrow" }),
    });
    assert.equal(res.status, 404);
    const body = (await res.json()) as { error: string };
    assert.equal(body.error, "no_fixture");
  });
});
