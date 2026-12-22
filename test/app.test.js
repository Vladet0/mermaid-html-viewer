import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { createApp } from "../src/app.js";
import { LocalMarkdownSource } from "../src/sources/localSource.js";

const directory = fs.mkdtempSync(path.join(os.tmpdir(), "viewer app "));
const contentRoot = path.join(directory, "content");
const branch = path.join(contentRoot, "repo", "main");
let server;
let base;

before(async () => {
  fs.mkdirSync(path.join(branch, "folder.md"), { recursive: true });
  fs.mkdirSync(path.join(branch, "sub dir"));
  fs.writeFileSync(path.join(branch, "sub dir", "é.md"), "# Nested\n");
  fs.writeFileSync(path.join(branch, "bom.md"), "\uFEFF# From Notepad\r\n\r\ntext\r\n");
  fs.writeFileSync(path.join(branch, "notes.txt"), "no");
  fs.writeFileSync(path.join(directory, "outside.md"), "# Outside\n");
  server = createApp({ contentRoot, singleFile: null }).listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
  fs.rmSync(directory, { recursive: true, force: true });
});

// Unlike fetch, http.get sends the path exactly as written.
const rawStatus = (target) =>
  new Promise((resolve, reject) => {
    http
      .get(base + target, (response) => {
        response.resume();
        resolve(response.statusCode);
      })
      .on("error", reject);
  });

const render = (body, headers = {}) => fetch(`${base}/render`, { method: "POST", body, headers });

test("lists documents with links that open", async () => {
  const response = await fetch(base);
  assert.match(response.headers.get("content-security-policy"), /script-src 'self'/u);
  const html = await response.text();
  assert.doesNotMatch(html, /notes\.txt|folder\.md|outside\.md/u);
  const links = [...html.matchAll(/href="(\/docs\/[^"]+)"/gu)].map((match) => match[1]);
  assert.equal(links.length, 2);
  for (const link of links) {
    assert.equal(await rawStatus(link), 200);
  }
});

test("reads files saved with a byte order mark", async () => {
  const html = await (await fetch(`${base}/docs/repo/main/bom.md`)).text();
  assert.match(html, /<title>From Notepad<\/title>/u);
  assert.match(html, /<h1>From Notepad<\/h1>/u);
});

test("answers bad document paths with 4xx", async () => {
  assert.equal(await rawStatus("/docs/repo/main/missing.md"), 404);
  assert.equal(await rawStatus("/docs/repo/main/folder.md"), 404);
  assert.equal(await rawStatus("/docs/repo/main/notes.txt"), 400);
  assert.equal(await rawStatus("/docs/repo/main/%E0%A4%A.md"), 400);
  // Windows reports a path below a file as missing; so must every other system.
  assert.equal(await rawStatus("/docs/repo/main/bom.md/x.md"), 404);
});

test("never serves files outside the content root", async () => {
  for (const target of [
    "/docs/repo/main/..%2f..%2f..%2foutside.md",
    "/docs/repo/main/..%5c..%5c..%5coutside.md",
    "/docs/..%2f..%2frepo/main/outside.md",
    "/docs/repo/..%5c..%5c../outside.md",
  ]) {
    const status = await rawStatus(target);
    assert.ok(status === 400 || status === 404, `${target} returned ${status}`);
  }
});

test("serves documents when the content root is the filesystem root", async () => {
  const { root } = path.parse(branch);
  const [repository, name, ...rest] = path.relative(root, path.join(branch, "bom.md")).split(path.sep);
  const source = new LocalMarkdownSource(root);
  const { markdown } = await source.get({ repository, branch: name, filePath: rest.join("/") });
  assert.match(markdown, /^# From Notepad/u);
});

const canTestPermissions = process.platform !== "win32" && process.getuid() !== 0;
test("skips folders it may not read", { skip: !canTestPermissions }, async () => {
  const locked = path.join(contentRoot, "lost+found");
  fs.mkdirSync(locked, { mode: 0o000 });
  try {
    assert.equal(await rawStatus("/"), 200);
  } finally {
    fs.chmodSync(locked, 0o755);
    fs.rmdirSync(locked);
  }
});

test("renders posted Markdown and rejects bad input", async () => {
  const response = await render("# Dropped\r\n");
  assert.deepEqual(await response.json(), { title: "Dropped", html: "<h1>Dropped</h1>\n" });
  assert.equal((await render(" ")).status, 400);
  assert.equal((await render("junk", { "Content-Encoding": "gzip" })).status, 400);
  assert.equal((await render("a".repeat(2 * 1024 * 1024 + 1))).status, 413);
});

test("serves the Mermaid library", async () => {
  const response = await fetch(`${base}/vendor/mermaid.min.js`);
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type"), /javascript/u);
  assert.ok((await response.text()).length > 1_000_000);
});
