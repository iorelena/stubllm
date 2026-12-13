# stubllm

Deterministic LLM stub for local prompt tests. Point it at a JSON fixture file, POST a prompt, get a canned answer back over HTTP. No model, no network, no surprises in CI.

## Quick start

    node --experimental-strip-types src/cli.ts --port 8787 --fixtures fixtures.json

```
$ curl -s localhost:8787/v1/stub -d '{"prompt":"summarize the changelog"}'
{"response":"Changelog summary pending review.","match":"changelog"}
```

The server prints the address it bound to, which matters when `--port 0` is used:

```
stubllm listening on http://127.0.0.1:8787 (3 fixtures)
```

## Fixture file

```json
{
  "defaults": { "status": 200, "headers": { "x-stub": "1" } },
  "fixtures": [
    { "match": "changelog", "response": "Changelog summary pending review." },
    { "match": "changelog v2", "response": "Second draft.", "status": 201 }
  ]
}
```

`match` is a case-insensitive substring of the prompt. When several fixtures match, the longest `match` wins, so narrow cases can sit next to broad ones. Status and headers fall back to `defaults`, and per-fixture headers merge over the defaults.

## Endpoints

| Method | Path | Body | Response |
|--------|------|------|----------|
| POST | /v1/stub | `{"prompt": "..."}` | fixture body as `{"response", "match"}` |
| GET | /healthz | none | `{"ok": true, "fixtures": n}` |

Errors come back as JSON with `error` and `detail`: `bad_json` (400), `bad_prompt` (400), `body_too_large` (413), `no_fixture` (404).

## Options

| Flag | Default | Notes |
|------|---------|-------|
| `--fixtures` | required | path to the JSON fixture file |
| `--port` | `8787` | 0 picks a free port |
| `--host` | `127.0.0.1` | bind address |
| `--latency` | `0` | milliseconds to wait before each stub answer |
| `--help` | | print usage and exit |

Invalid fixtures (missing `match`, non-string `response`, status outside 100..599) fail at startup with a `FixtureError` message and exit code 2.

## Development

    git clone https://github.com/iorelena/stubllm
    cd stubllm
    node --experimental-strip-types --test tests/*.test.ts

The tests start the server on an ephemeral port and cover matching, header merging, the health endpoint, and the 404 path.

## Limits

Single process, in-memory fixtures, no streaming, no auth. Bodies over 1 MiB are rejected. Fine for prompt-shape tests, not for load testing.
