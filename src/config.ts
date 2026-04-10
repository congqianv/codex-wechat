import { readFile } from "node:fs/promises";

export type AppConfig = {
  dataDir: string;
  defaultCwd: string;
  workspaces: { name: string; path: string }[];
  codexBin: string;
  codexTimeoutMs: number;
  codexModel?: string;
  codexSandbox: "read-only" | "workspace-write" | "danger-full-access";
};

export async function loadEnvFile(filePath: string): Promise<Record<string, string>> {
  try {
    const raw = await readFile(filePath, "utf8");
    return parseEnv(raw);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return {};
    }
    throw error;
  }
}

export function readConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const defaultCwd = env.DEFAULT_CWD ?? process.cwd();
  return {
    dataDir: env.DATA_DIR ?? ".data",
    defaultCwd,
    workspaces: parseWorkspaces(env.WORKSPACES, defaultCwd),
    codexBin: env.CODEX_BIN ?? "codex",
    codexTimeoutMs: Number(env.CODEX_TIMEOUT_MS ?? 120000),
    codexModel: env.CODEX_MODEL || undefined,
    codexSandbox:
      (env.CODEX_SANDBOX as AppConfig["codexSandbox"] | undefined) ?? "read-only",
  };
}

function parseEnv(raw: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) {
      continue;
    }
    const eqIndex = trimmed.indexOf("=");
    if (eqIndex <= 0) {
      continue;
    }
    const key = trimmed.slice(0, eqIndex).trim();
    const value = trimmed.slice(eqIndex + 1).trim();
    out[key] = stripQuotes(value);
  }
  return out;
}

function stripQuotes(value: string): string {
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    return value.slice(1, -1);
  }
  return value;
}

function parseWorkspaces(raw: string | undefined, defaultCwd: string) {
  if (!raw?.trim()) {
    return [{ name: "default", path: defaultCwd }];
  }

  return raw
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry, index) => {
      const [name, ...pathParts] = entry.split(":");
      const workspacePath = pathParts.join(":").trim();
      if (!workspacePath) {
        return { name: `workspace-${index + 1}`, path: name.trim() };
      }
      return { name: name.trim(), path: workspacePath };
    });
}
