import fs from "node:fs/promises";
import { AppError } from "../errors.js";

// The same mistake is reported with different codes on Windows, macOS and Linux.
const NOT_FOUND_CODES = new Set(["ENOENT", "ENOTDIR", "EISDIR", "ENAMETOOLONG", "EINVAL"]);
const DENIED_CODES = new Set(["EACCES", "EPERM"]);

export function isAccessDenied(error) {
  return DENIED_CODES.has(error?.code);
}

/** Read a UTF-8 Markdown file, dropping the byte order mark some Windows editors add. */
export async function readMarkdownFile(absolutePath, { label = "" } = {}) {
  const suffix = label ? `: ${label}` : "";
  try {
    const markdown = await fs.readFile(absolutePath, "utf8");
    return markdown.replace(/^\uFEFF/u, "");
  } catch (error) {
    if (NOT_FOUND_CODES.has(error?.code)) {
      throw new AppError(404, `Markdown file not found${suffix}`);
    }
    if (isAccessDenied(error)) {
      throw new AppError(403, `Markdown file is not readable${suffix}`);
    }
    throw error;
  }
}
