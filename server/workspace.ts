import { mkdirSync, existsSync, readdirSync, readFileSync, writeFileSync, statSync } from "node:fs";
import { join, normalize, resolve, relative } from "node:path";

export class WorkspaceStore {
  readonly rootDir: string;

  constructor(rootDir = resolve(process.cwd(), "workspace")) {
    this.rootDir = rootDir;
    mkdirSync(this.rootDir, { recursive: true });
  }

  private safePath(relPath: string): string {
    const cleaned = normalize(relPath).replace(/^(\.\.(\/|\\|$))+/, "").replace(/^\/+/, "");
    const abs = resolve(this.rootDir, cleaned);
    if (!abs.startsWith(this.rootDir)) {
      throw new Error("Path escapes workspace directory");
    }
    return abs;
  }

  writeArtifact(relPath: string, content: string): string {
    const abs = this.safePath(relPath);
    const parent = resolve(abs, "..");
    mkdirSync(parent, { recursive: true });
    writeFileSync(abs, content, "utf8");
    return relative(this.rootDir, abs).replace(/\\/g, "/");
  }

  readArtifact(relPath: string): string | null {
    try {
      const abs = this.safePath(relPath);
      if (!existsSync(abs) || !statSync(abs).isFile()) return null;
      return readFileSync(abs, "utf8");
    } catch {
      return null;
    }
  }

  listFiles(subDir = ""): string[] {
    const start = subDir ? this.safePath(subDir) : this.rootDir;
    if (!existsSync(start)) return [];
    const results: string[] = [];

    const walk = (dir: string) => {
      for (const entry of readdirSync(dir)) {
        const full = join(dir, entry);
        const st = statSync(full);
        if (st.isDirectory()) {
          walk(full);
        } else {
          results.push(relative(this.rootDir, full).replace(/\\/g, "/"));
        }
      }
    };

    walk(start);
    return results.sort();
  }
}
