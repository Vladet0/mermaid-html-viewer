import express from "express";
import { rateLimit } from "express-rate-limit";
import path from "node:path";
import { APP_ROOT, config } from "./config.js";
import { AppError } from "./errors.js";
import { escapeHtml } from "./html.js";
import { extractTitle, renderMarkdown } from "./render/markdown.js";
import { sanitizeRenderedHtml } from "./render/sanitize.js";
import { createMarkdownSource } from "./sources/createSource.js";
import { renderDocumentPage, renderErrorPage, renderIndexPage } from "./views.js";

const mermaidDist = path.join(APP_ROOT, "node_modules/mermaid/dist");
const MAX_DROPPED_FILE_SIZE = "2mb";

function splatToPath(value) {
  if (Array.isArray(value)) {
    return value.filter(Boolean).join("/");
  }
  return typeof value === "string" ? value : "";
}

function setSecurityHeaders(_req, res, next) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("X-DNS-Prefetch-Control", "off");
  res.setHeader(
    "Content-Security-Policy",
    [
      "default-src 'none'",
      "base-uri 'none'",
      "frame-ancestors 'none'",
      "form-action 'none'",
      "script-src 'self'",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data:",
      "font-src 'self'",
      "connect-src 'self'",
      "object-src 'none'",
    ].join("; "),
  );
  next();
}

function sendDocument(res, { markdown, fallbackTitle, pathLabel }) {
  const html = sanitizeRenderedHtml(renderMarkdown(markdown));
  res.type("html").send(
    renderDocumentPage({
      title: escapeHtml(extractTitle(markdown, fallbackTitle)),
      pathLabel: escapeHtml(pathLabel),
      html,
    }),
  );
}

/** Turn any error into the status and message that are safe to show. */
function describeError(error) {
  if (error.type === "entity.too.large") {
    return {
      status: 413,
      message: `File is too large to preview (limit ${MAX_DROPPED_FILE_SIZE})`,
    };
  }
  if (error instanceof AppError) {
    return { status: error.status, message: error.message };
  }
  // Express and body-parser mark malformed requests with a 4xx status.
  if (error.status >= 400 && error.status < 500) {
    return { status: error.status, message: "The request could not be processed." };
  }
  return {
    status: 500,
    message: "An unexpected error occurred while rendering this document.",
  };
}

function sendRateLimited(req, res, _next, options) {
  const status = options.statusCode;
  const message = "Too many requests, try again shortly.";
  if (req.path === "/render") {
    res.status(status).json({ error: message });
    return;
  }
  res.status(status).type("html").send(renderErrorPage({ status, message }));
}

function createReadLimiter() {
  return rateLimit({
    windowMs: 60_000,
    limit: 120,
    standardHeaders: true,
    legacyHeaders: false,
    handler: sendRateLimited,
    validate: { xForwardedForHeader: false },
  });
}

function createRenderLimiter() {
  return rateLimit({
    windowMs: 60_000,
    limit: 40,
    standardHeaders: true,
    legacyHeaders: false,
    handler: sendRateLimited,
    validate: { xForwardedForHeader: false },
  });
}

export function createApp(appConfig = config) {
  const source = createMarkdownSource(appConfig);
  const app = express();
  app.disable("x-powered-by");
  app.use(setSecurityHeaders);
  const readLimiter = createReadLimiter();
  app.use("/css", express.static(path.join(APP_ROOT, "src/public/css"), { index: false }));
  app.use("/js", express.static(path.join(APP_ROOT, "src/public/js"), { index: false }));
  app.get("/vendor/mermaid.min.js", readLimiter, (_req, res) => {
    res.type("application/javascript");
    // With `root`, a dot folder in the install path (~/.apps/...) is not refused.
    res.sendFile("mermaid.min.js", { root: mermaidDist });
  });

  if (appConfig.singleFile) {
    const fileName = path.basename(appConfig.singleFile);
    app.get("/", readLimiter, async (_req, res, next) => {
      try {
        const { markdown } = await source.get();
        sendDocument(res, {
          markdown,
          fallbackTitle: fileName,
          pathLabel: appConfig.singleFile,
        });
      } catch (error) {
        next(error);
      }
    });
  } else {
    app.get("/", readLimiter, async (_req, res, next) => {
      try {
        const files = await source.list();
        res.type("html").send(renderIndexPage(files));
      } catch (error) {
        next(error);
      }
    });

    app.get("/docs/:repository/:branch/*filePath", readLimiter, async (req, res, next) => {
      try {
        const filePath = splatToPath(req.params.filePath);
        const { repository, branch } = req.params;
        const { markdown } = await source.get({ repository, branch, filePath });
        sendDocument(res, {
          markdown,
          fallbackTitle: filePath,
          pathLabel: `${repository} / ${branch} / ${filePath}`,
        });
      } catch (error) {
        next(error);
      }
    });
  }

  app.post(
    "/render",
    createRenderLimiter(),
    express.text({ type: "*/*", limit: MAX_DROPPED_FILE_SIZE }),
    (req, res, next) => {
      try {
        const markdown = typeof req.body === "string" ? req.body : "";
        if (markdown.trim() === "") {
          throw new AppError(400, "No Markdown content received");
        }
        res.json({
          title: extractTitle(markdown, ""),
          html: sanitizeRenderedHtml(renderMarkdown(markdown)),
        });
      } catch (error) {
        next(error);
      }
    },
  );

  app.use((_req, res) => {
    res.status(404).type("html").send(renderErrorPage({ status: 404, message: "Page not found" }));
  });

  app.use((error, req, res, next) => {
    if (res.headersSent) {
      next(error);
      return;
    }
    const { status, message } = describeError(error);
    if (status >= 500) {
      console.error(error);
    }
    if (req.path === "/render") {
      res.status(status).json({ error: message });
      return;
    }
    res.status(status).type("html").send(renderErrorPage({ status, message }));
  });

  return app;
}
