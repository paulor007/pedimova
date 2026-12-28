/*
 * The Compose project the end-to-end tests may change: some of them stop a
 * container for a moment, to see what the others do without it.
 */
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

export const PROJECT = process.env.E2E_COMPOSE_PROJECT ?? "";
assert.ok(PROJECT, "E2E_COMPOSE_PROJECT names the stack this test may change");

export const run = promisify(execFile);

export async function compose(...args: string[]): Promise<string> {
  const { stdout, stderr } = await run(
    "docker",
    ["compose", "-p", PROJECT, ...args],
    { cwd: new URL("../..", import.meta.url), maxBuffer: 64 * 1024 * 1024 },
  );
  return stdout + stderr;
}

export type Container = Readonly<{
  Service: string;
  Health: string;
  Publishers: { URL: string; PublishedPort: number }[] | null;
}>;

export async function containers(): Promise<Container[]> {
  const { stdout } = await run("docker", [
    ...["compose", "-p", PROJECT, "ps", "--format", "json"],
  ]);
  return stdout
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line) as Container);
}

/** Does something with a container stopped, and brings it back whatever happens. */
export async function without<Result>(
  service: string,
  action: () => Promise<Result>,
): Promise<Result> {
  await compose("stop", service);
  try {
    return await action();
  } finally {
    await compose("up", "-d", "--no-build", "--wait", service);
  }
}

/** Asks until the answer is the one expected: news take a moment to arrive. */
export async function eventually<T>(
  what: string,
  ask: () => Promise<T | undefined>,
  seconds = 60,
): Promise<T> {
  const deadline = Date.now() + seconds * 1000;
  for (;;) {
    const answer = await ask();
    if (answer !== undefined) return answer;
    assert.ok(Date.now() < deadline, `${what}: not in ${seconds} s`);
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
}
