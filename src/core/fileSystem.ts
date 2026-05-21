export interface FsWatchEvent {
  kind: 'create' | 'change' | 'delete';
  path: string;
}

export interface FsDisposable {
  dispose(): void;
}

/**
 * Host-neutral file system abstraction sized to what the ADR repository
 * actually needs. Implementations:
 *  - VsCodeFileSystem: wraps vscode.workspace.{findFiles,createFileSystemWatcher,fs}.
 *  - NodeFileSystem: chokidar + fast-glob + fs.promises.
 */
export interface AdrFileSystem {
  /** Glob-search for ADR markdown files under `rootDir`. Returns absolute paths. */
  findAdrFiles(rootDir: string): Promise<string[]>;
  readFile(path: string): Promise<string>;
  writeFile(path: string, content: string): Promise<void>;
  /** Subscribe to create/change/delete events for ADR markdown files under `rootDir`. */
  watch(rootDir: string, onChange: (event: FsWatchEvent) => void): FsDisposable;
  /**
   * Replace the user-configured folders/globs and recompute discovery patterns.
   * Re-run `AdrRepository.initialize()` afterwards to rescan and re-watch.
   */
  setCustomGlobs(globs: string[]): void;
  /** The current user-configured folders/globs (raw, not normalized). */
  getCustomGlobs(): string[];
  /**
   * List immediate child directories of an absolute path, as absolute paths.
   * Hidden folders, `node_modules`, and `.git` are omitted. Powers the CLI
   * folder-picker modal. Returns `[]` if the path can't be read.
   */
  listSubdirectories(absDir: string): Promise<string[]>;
}

/**
 * Built-in ADR folder conventions. A leading `**\/` means these match at any
 * depth, so `**\/adr/*.md` already covers `docs/adr/`, `doc/adr/`,
 * `anything/adr/`, etc. — likewise `**\/decisions/*.md` covers
 * `docs/decisions/`, `architecture/decisions/`, and
 * `docs/architecture/decisions/`. Discovery is also gated by the parser
 * (filenames must start with a number), so a broad net here is safe.
 *
 * Folder names that don't match these conventions (e.g. `architecture-decisions/`)
 * can be added via the `adrExplorer.folders` setting or the CLI `--glob` flag;
 * see {@link resolveAdrGlobs}.
 */
export const ADR_GLOB_PATTERNS = [
  '**/adr/*.md',
  '**/adrs/*.md',
  '**/decisions/*.md',
];

export const ADR_IGNORE_PATTERNS = ['**/node_modules/**'];

/**
 * Normalize a user-supplied folder or glob into a `.md` file glob. Accepts a
 * bare folder name (`architecture-decisions`), a folder glob (`team/decisions/**`),
 * or a full file glob (`team/decisions/**\/*.md`). Backslashes are normalized to
 * forward slashes so Windows-style paths work. Returns `''` for blank input.
 */
export function normalizeAdrGlob(input: string): string {
  const p = input.trim().replace(/\\/g, '/').replace(/\/+$/, '');
  if (p === '') { return ''; }
  if (/\.md$/i.test(p)) { return p; }          // already a file glob
  if (p.endsWith('/**')) { return `${p}/*.md`; }
  return `${p}/**/*.md`;                        // bare folder → match .md anywhere under it
}

/**
 * Combine the built-in conventions with any user-supplied folders/globs.
 * Used by both file-system adapters so discovery and watching stay in sync.
 */
export function resolveAdrGlobs(customGlobs: string[] = []): string[] {
  const extra = customGlobs.map(normalizeAdrGlob).filter(g => g !== '');
  return [...ADR_GLOB_PATTERNS, ...extra];
}
