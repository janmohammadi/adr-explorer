/**
 * Tests for ADR discovery glob resolution.
 *
 * Verifies that the built-in conventions cover the common folder layouts and
 * that user-supplied folders/globs normalize into sensible `.md` patterns.
 *
 * Run (Node 24+; ts-node's CJS loader no longer works under it):
 *   npx esbuild test/globResolution.test.ts --bundle --platform=node \
 *     --format=cjs --outfile=test/_run.cjs && node test/_run.cjs
 */

// Use require (not import) so this file stays CommonJS: ts-node's require hook
// resolves the extension-less `.ts` source, which Node's ESM loader can't.
const { ADR_GLOB_PATTERNS, normalizeAdrGlob, resolveAdrGlobs } =
  require('../src/core/fileSystem') as typeof import('../src/core/fileSystem');

// micromatch is the engine fast-glob runs under; require it directly so the
// test carries no @types/* dependency.
const micromatch: { isMatch(str: string, pattern: string): boolean } = require('micromatch');

let passed = 0;
let failed = 0;

function assert(condition: boolean, message: string) {
  if (condition) {
    console.log(`  PASS: ${message}`);
    passed++;
  } else {
    console.error(`  FAIL: ${message}`);
    failed++;
  }
}

/** Does any pattern in the set match the given path? Uses micromatch, the
 *  same engine fast-glob runs under, so this mirrors real discovery. */
function matchesAny(patterns: string[], filePath: string): boolean {
  return patterns.some(p => micromatch.isMatch(filePath, p));
}

// ============================
// Test 1: Built-in conventions cover common layouts
// ============================
console.log('--- Test 1: Built-in conventions ---');

const shouldMatch = [
  'adr/0001-foo.md',
  'adrs/0001-foo.md',
  'decisions/0001-foo.md',
  'docs/adr/0001-foo.md',
  'doc/adr/0001-foo.md',          // adr-tools default (singular doc)
  'docs/adrs/0001-foo.md',
  'docs/decisions/0001-foo.md',
  'architecture/decisions/0001-foo.md',
  'docs/architecture/decisions/0001-foo.md',
  'packages/api/docs/adr/0001-foo.md', // monorepo, nested
];

for (const p of shouldMatch) {
  assert(matchesAny(ADR_GLOB_PATTERNS, p), `built-ins match: ${p}`);
}

const shouldNotMatch = [
  'README.md',
  'docs/guide.md',
  'architecture-decisions/0001-foo.md', // custom name → needs --glob
  'adr/0001-foo.txt',                   // not markdown
];

for (const p of shouldNotMatch) {
  assert(!matchesAny(ADR_GLOB_PATTERNS, p), `built-ins do NOT match: ${p}`);
}

// ============================
// Test 2: normalizeAdrGlob shapes
// ============================
console.log('\n--- Test 2: normalizeAdrGlob ---');

assert(normalizeAdrGlob('architecture-decisions') === 'architecture-decisions/**/*.md',
  'bare folder → recursive .md glob');
assert(normalizeAdrGlob('team/decisions/**') === 'team/decisions/**/*.md',
  'folder glob ending in /** → .md glob');
assert(normalizeAdrGlob('team/decisions/**/*.md') === 'team/decisions/**/*.md',
  'full file glob → unchanged');
assert(normalizeAdrGlob('my\\decisions') === 'my/decisions/**/*.md',
  'backslashes normalized to forward slashes');
assert(normalizeAdrGlob('decisions/') === 'decisions/**/*.md',
  'trailing slash stripped');
assert(normalizeAdrGlob('   ') === '',
  'blank input → empty string');

// ============================
// Test 3: resolveAdrGlobs merges + drops blanks
// ============================
console.log('\n--- Test 3: resolveAdrGlobs ---');

const resolved = resolveAdrGlobs(['architecture-decisions', '', '  ']);
assert(resolved.length === ADR_GLOB_PATTERNS.length + 1,
  `defaults + 1 custom (got ${resolved.length})`);
assert(resolved.includes('architecture-decisions/**/*.md'),
  'custom folder present in resolved set');
assert(matchesAny(resolved, 'architecture-decisions/0001-foo.md'),
  'resolved set now matches the custom folder');
assert(resolveAdrGlobs().length === ADR_GLOB_PATTERNS.length,
  'no custom globs → just the defaults');

// ============================
// Summary
// ============================
console.log(`\n${'='.repeat(40)}`);
console.log(`Results: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
