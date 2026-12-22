import path from "node:path";
import { readMarkdownFile } from "./readMarkdownFile.js";

/**
 * Serves one Markdown file chosen on the command line.
 *
 * The file is read per request, so saving the file and refreshing the browser
 * shows the current content.
 */
export class SingleFileMarkdownSource {
  constructor(absolutePath) {
    this.absolutePath = absolutePath;
  }

  async get() {
    const markdown = await readMarkdownFile(this.absolutePath, { label: this.absolutePath });
    return { markdown, location: this.absolutePath };
  }

  async list() {
    return [
      {
        repository: path.dirname(this.absolutePath),
        branch: "",
        filePath: path.basename(this.absolutePath),
        href: "/",
      },
    ];
  }
}
