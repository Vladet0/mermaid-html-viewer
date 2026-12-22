# CLAUDE.md

Guidance for Claude Code when working in this repository.

## Git: the user runs every command

**Never run git commands against this repository. The user runs all of them.**

- This covers every git command: add, commit, branch, checkout, stash, merge, rebase, pull, push, tag, reset, and so on.
- Do not change the repository through GitHub either (`gh`, the API, or any other tool): no merging, auto-merge, closing, approving, or commenting on PRs, no creating PRs or releases, no dismissing alerts.
- Reading GitHub state (listing PRs, viewing diffs and security alerts) is fine.
- Make changes as file edits in the working tree, then give the user the exact git commands to run and stop there.
- A request such as "merge the PRs" or "ship it" means: check that it is safe, then hand over the commands.

## Project

Read-only Markdown viewer with Mermaid support. Express 5, plain JavaScript ES modules, no build step, no database. See `README.md` for usage and the file layout.

```bash
npm ci              # install exactly what the lockfile pins
npm start           # serve ./content on http://localhost:3000
npm run dev         # same, restarting on changes
npm start -- --file ./doc.md --port 4000
npm test            # node:test, no extra packages
```

`.github/workflows/test.yml` runs the tests on Ubuntu, macOS, Windows, and Debian. The tests do not cover the browser, so check changes to `src/public/` or `mermaid` by opening a document.

## Portability

The app must work on macOS, Windows, and Ubuntu/Debian.

- Build paths with `node:path`, never by joining strings with `/`. Only URLs always use `/`.
- Keep npm scripts free of shell syntax (`VAR=x`, `rm`, `&&` chains with Unix tools).
- Expect CRLF line endings and byte order marks in Markdown files. Read them through `readMarkdownFile`.
- File errors have different codes per system. Map them in `src/sources/readMarkdownFile.js`.
- Tests write only to `os.tmpdir()`, and skip permission checks on Windows and as root.

## How rendering works

1. `src/render/markdown.js` turns Markdown into HTML. `mermaid` fences become `<pre class="mermaid">`, after `normalizeMermaidSource` repairs entities, escapes, and old `gitGraph` syntax.
2. `src/render/sanitize.js` reduces that HTML to an allowlist of tags and attributes.
3. `src/public/js/viewer.js` draws the diagrams in the browser, using `node_modules/mermaid/dist/mermaid.min.js` served at `/vendor/mermaid.min.js`.

## Security rules to keep

Markdown is untrusted input.

- Keep `html: false` in markdown-it, and pass all rendered HTML through `sanitizeRenderedHtml`.
- Keep Mermaid's `securityLevel: "strict"`.
- Do not loosen the CSP in `src/app.js`. Inline scripts are blocked, so client code goes in `src/public/js/`.
- `layout()` in `src/views.js` expects `title` and `pathLabel` already escaped with `escapeHtml`.
- Keep the path checks in `src/sources/localSource.js`, the 2 MB limit, and the rate limiters.

## Dependencies

- Dependabot opens the update PRs (`.github/dependabot.yml`). Routine updates wait 3 days after release, majors 14. Security fixes do not wait.
- `mermaid.min.js` contains its own copies of DOMPurify and KaTeX. Updating those in `package-lock.json` clears the alert but does not change what the browser runs; only a newer `mermaid` does.
- Review Mermaid majors separately, since they can change diagram syntax.
- After an update, run `npm audit` and `npm test`, then open a document with several diagram types and confirm they all draw.
