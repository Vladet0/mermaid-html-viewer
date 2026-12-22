import assert from "node:assert/strict";
import { test } from "node:test";
import { extractTitle, normalizeMermaidSource, renderMarkdown } from "../src/render/markdown.js";
import { sanitizeRenderedHtml } from "../src/render/sanitize.js";

const render = (markdown) => sanitizeRenderedHtml(renderMarkdown(markdown));

test("removes unsafe content", () => {
  const html = render(
    "<script>alert(1)</script>\n\n[x](javascript:alert(1)) ![d](data:image/png;base64,AA)",
  );
  assert.doesNotMatch(html, /<script|href="javascript|src="data:/u);
});

test("renders mermaid fences the same with any line ending", () => {
  const markdown = "```mermaid\ngraph TD%% note\n  A --&gt; B\n```\n";
  const expected = '<pre class="mermaid">graph TD\n%% note\n  A --&gt; B</pre>\n';
  for (const newline of ["\n", "\r\n", "\r"]) {
    assert.equal(render(markdown.replaceAll("\n", newline)), expected);
  }
});

test("rewrites legacy gitGraph syntax", () => {
  assert.equal(
    normalizeMermaidSource("gitGraph:\n  commit\n  checkout master"),
    "gitGraph\ncommit\n  checkout main",
  );
});

test("keeps table alignment and ordered list start", () => {
  const html = render("| a | b | c |\n|:--|:-:|---|\n| 1 | 2 | 3 |\n\n3. three\n");
  assert.match(html, /<th align="left">a<\/th>\s*<th align="center">b<\/th>\s*<th>c<\/th>/u);
  assert.match(html, /<td align="center">2<\/td>/u);
  assert.match(html, /<ol start="3">/u);
});

test("takes the title from the first heading", () => {
  assert.equal(extractTitle("intro\r\n# Title\r\n", "file.md"), "Title");
  assert.equal(extractTitle("no heading", "file.md"), "file.md");
});
