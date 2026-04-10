import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import type { SessionRecord } from "./types.js";

export class SessionStore {
  private readonly sessions = new Map<string, SessionRecord>();
  private readonly filePath: string;

  constructor(dataDir: string, seedSessions: SessionRecord[] = []) {
    this.filePath = path.join(dataDir, "sessions.json");
    for (const session of seedSessions) {
      this.sessions.set(session.conversationId, session);
    }
  }

  async load(): Promise<void> {
    await mkdir(path.dirname(this.filePath), { recursive: true });
    try {
      const raw = await readFile(this.filePath, "utf8");
      const parsed = JSON.parse(raw) as SessionRecord[];
      for (const session of parsed) {
        this.sessions.set(session.conversationId, session);
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
        throw error;
      }
      await this.flush();
    }
  }

  get(conversationId: string): SessionRecord | undefined {
    return this.sessions.get(conversationId);
  }

  async upsert(session: SessionRecord): Promise<void> {
    this.sessions.set(session.conversationId, session);
    await this.flush();
  }

  async delete(conversationId: string): Promise<void> {
    this.sessions.delete(conversationId);
    await this.flush();
  }

  private async flush(): Promise<void> {
    const payload = JSON.stringify([...this.sessions.values()], null, 2);
    await writeFile(this.filePath, payload, "utf8");
  }
}
