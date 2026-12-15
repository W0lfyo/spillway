/**
 * Loads `.env` from the repository root when it exists (see `.env.example`).
 * `npm run demo` needs no variable at all; `.env` only overrides defaults.
 */
import { existsSync } from "node:fs";
import { join } from "node:path";
import { REPO_ROOT } from "./artifacts.ts";

const envFile = join(REPO_ROOT, ".env");
if (existsSync(envFile)) process.loadEnvFile(envFile);
