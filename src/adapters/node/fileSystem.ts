import * as fs from 'fs';
import * as path from 'path';
import * as chokidar from 'chokidar';
import fastGlob = require('fast-glob');
import { AdrFileSystem, FsDisposable, FsWatchEvent, ADR_IGNORE_PATTERNS, resolveAdrGlobs } from '../../core/fileSystem';

/**
 * Node-backed AdrFileSystem for the CLI/web target. Discovery uses fast-glob;
 * watching uses chokidar (POSIX + Windows reliable). All paths returned are
 * absolute so they round-trip through the rest of the pipeline.
 */
export class NodeFileSystem implements AdrFileSystem {
  private customGlobs: string[];
  private patterns: string[];

  constructor(customGlobs: string[] = []) {
    this.customGlobs = customGlobs;
    this.patterns = resolveAdrGlobs(customGlobs);
  }

  setCustomGlobs(globs: string[]): void {
    this.customGlobs = globs;
    this.patterns = resolveAdrGlobs(globs);
  }

  getCustomGlobs(): string[] {
    return this.customGlobs;
  }

  async listSubdirectories(absDir: string): Promise<string[]> {
    try {
      const entries = await fs.promises.readdir(absDir, { withFileTypes: true });
      return entries
        .filter(e => e.isDirectory() && !e.name.startsWith('.') && e.name !== 'node_modules')
        .map(e => path.join(absDir, e.name))
        .sort((a, b) => a.localeCompare(b));
    } catch {
      return [];
    }
  }

  async findAdrFiles(rootDir: string): Promise<string[]> {
    const matches = await fastGlob(this.patterns, {
      cwd: rootDir,
      absolute: true,
      ignore: ADR_IGNORE_PATTERNS,
      onlyFiles: true,
      dot: false,
    });
    // Normalize separators to OS-native (chokidar emits OS-native paths too).
    return matches.map(p => path.resolve(p));
  }

  readFile(filePath: string): Promise<string> {
    return fs.promises.readFile(filePath, 'utf-8');
  }

  writeFile(filePath: string, content: string): Promise<void> {
    return fs.promises.writeFile(filePath, content, 'utf-8');
  }

  watch(rootDir: string, onChange: (event: FsWatchEvent) => void): FsDisposable {
    const watcher = chokidar.watch(this.patterns, {
      cwd: rootDir,
      ignored: ADR_IGNORE_PATTERNS,
      ignoreInitial: true,
      persistent: true,
      awaitWriteFinish: { stabilityThreshold: 100, pollInterval: 50 },
    });

    const toAbs = (p: string) => path.isAbsolute(p) ? p : path.resolve(rootDir, p);

    watcher.on('add', p => onChange({ kind: 'create', path: toAbs(p) }));
    watcher.on('change', p => onChange({ kind: 'change', path: toAbs(p) }));
    watcher.on('unlink', p => onChange({ kind: 'delete', path: toAbs(p) }));

    return { dispose: () => { watcher.close().catch(() => {}); } };
  }
}
