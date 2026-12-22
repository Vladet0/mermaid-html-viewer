import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs, parsePort } from "./cli.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const APP_ROOT = path.resolve(__dirname, "..");

// An optional .env file works the same in every shell. Real environment variables win.
function loadEnvFile() {
  try {
    process.loadEnvFile(path.join(APP_ROOT, ".env"));
  } catch (error) {
    if (error.code !== "ENOENT") {
      throw error;
    }
  }
}

function env(name, fallback) {
  const value = process.env[name];
  return value === undefined || value === "" ? fallback : value;
}

export function createConfig(argv = process.argv.slice(2)) {
  let args;
  let port;
  try {
    args = parseArgs(argv);
    port = args.port ?? parsePort(env("PORT", "3000"), "PORT");
  } catch (error) {
    return { argError: error.message };
  }

  const contentRoot = args.contentRoot ?? env("CONTENT_ROOT", "./content");

  return {
    help: args.help === true,
    port,
    host: env("HOST", "0.0.0.0"),
    contentRoot: path.resolve(APP_ROOT, contentRoot),
    singleFile: args.file ? path.resolve(process.cwd(), args.file) : null,
  };
}

loadEnvFile();
export const config = createConfig();
