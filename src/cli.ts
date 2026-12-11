import { parseArgs } from "node:util";
import { FixtureError, loadFixtures, type FixtureSet } from "./fixtures.ts";
import { createStubServer } from "./server.ts";

const HELP = `stubllm - deterministic LLM stub

Usage: stubllm --fixtures <file> [--port 8787] [--host 127.0.0.1] [--latency 0]

Flags:
  --fixtures  path to the JSON fixture file (required)
  --port      port to bind, 0 picks a free port (default 8787)
  --host      bind address (default 127.0.0.1)
  --latency   milliseconds to wait before each stub answer (default 0)
  --help      print this text
`;

type CliValues = {
  fixtures?: string;
  port: string;
  host: string;
  latency: string;
  help: boolean;
};

export const run = async (argv: string[]): Promise<number> => {
  let values: CliValues;
  try {
    const parsed = parseArgs({
      args: argv,
      options: {
        fixtures: { type: "string" },
        port: { type: "string", default: "8787" },
        host: { type: "string", default: "127.0.0.1" },
        latency: { type: "string", default: "0" },
        help: { type: "boolean", default: false },
      },
    });
    values = parsed.values as CliValues;
  } catch (error) {
    console.error(`stubllm: ${(error as Error).message}`);
    return 2;
  }
  if (values.help) {
    console.log(HELP);
    return 0;
  }
  if (values.fixtures === undefined) {
    console.error("stubllm: --fixtures is required");
    return 2;
  }
  const port = Number(values.port);
  const host = values.host ?? "127.0.0.1";
  const latency = Number(values.latency);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    console.error("stubllm: --port must be an integer between 0 and 65535");
    return 2;
  }
  if (!Number.isFinite(latency) || latency < 0) {
    console.error("stubllm: --latency must be a non-negative number");
    return 2;
  }
  let fixtures: FixtureSet;
  try {
    fixtures = await loadFixtures(values.fixtures);
  } catch (error) {
    if (error instanceof FixtureError) {
      console.error(`stubllm: ${error.message}`);
      return 2;
    }
    throw error;
  }
  const server = createStubServer({ fixtures, latencyMs: latency });
  await new Promise<void>((resolve) => {
    const stop = () => {
      server.close(() => resolve());
    };
    process.once("SIGINT", stop);
    process.once("SIGTERM", stop);
    server.listen(port, host, () => {
      const address = server.address();
      const shown = typeof address === "object" && address !== null ? address.port : port;
      console.log(`stubllm listening on http://${host}:${shown} (${fixtures.fixtures.length} fixtures)`);
    });
  });
  return 0;
};

const code = await run(process.argv.slice(2));
if (code !== 0) {
  process.exitCode = code;
}
