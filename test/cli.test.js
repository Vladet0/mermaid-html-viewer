import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { parseArgs, parsePort } from "../src/cli.js";

const entry = fileURLToPath(new URL("../src/index.js", import.meta.url));
const directory = fs.mkdtempSync(path.join(os.tmpdir(), "viewer cli "));
after(() => fs.rmSync(directory, { recursive: true, force: true }));

const run = (args, env = {}) =>
  spawnSync(process.execPath, [entry, ...args], {
    encoding: "utf8",
    env: { ...process.env, ...env },
    timeout: 20_000,
  });

test("parses options", () => {
  assert.deepEqual(parseArgs(["--file=a.md", "-p", "4000"]), { file: "a.md", port: 4000 });
  assert.throws(() => parseArgs(["--nope"]), /Unknown option/u);
  assert.throws(() => parseArgs(["a.md", "b.md"]), /Only one/u);
});

test("rejects invalid ports", () => {
  assert.equal(parsePort("65535", "PORT"), 65535);
  for (const value of ["0", "65536", "80abc", "abc", ""]) {
    assert.throws(() => parsePort(value, "PORT"), /between 1 and 65535/u);
  }
});

test("exits with a clear message on bad input", () => {
  const badPort = run([], { PORT: "abc" });
  assert.equal(badPort.status, 2);
  assert.match(badPort.stderr, /PORT requires a number/u);

  for (const target of [path.join(directory, "missing.md"), directory]) {
    const result = run([target]);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /File not found/u);
  }
});

test("serves a single file whose path has spaces and accents", { timeout: 20_000 }, async () => {
  const file = path.join(directory, "my notes é.md");
  fs.writeFileSync(file, "\uFEFF# Single\r\n");
  const port = 20_000 + (process.pid % 20_000);
  const child = spawn(process.execPath, [entry, "--file", file, "--port", String(port)], {
    env: { ...process.env, HOST: "127.0.0.1" },
    stdio: ["ignore", "pipe", "inherit"],
  });
  const exited = new Promise((resolve) => child.once("exit", resolve));
  try {
    await Promise.race([
      new Promise((resolve) => child.stdout.once("data", resolve)),
      exited.then((code) => assert.fail(`server exited with code ${code}`)),
    ]);
    const response = await fetch(`http://127.0.0.1:${port}/`);
    assert.equal(response.status, 200);
    assert.match(await response.text(), /<title>Single<\/title>/u);
  } finally {
    child.kill();
    await exited;
  }
});
