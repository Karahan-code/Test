// Pre-build secret & runtime-data guard (runs on prebuild, prepack, predist).
// Aborts the build if any API keys or local data/env files exist in the project tree.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SELF = path.resolve(fileURLToPath(import.meta.url));

const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'release']);
const FORBIDDEN_DIRS = new Set(['userdata']);
const FORBIDDEN_FILE_RES = [
  /^\.env(?:\..+)?$/i,
  /^data\.json$/i,
  /^settings\.json$/i,
  /\.key$/i,
  /\.pem$/i,
];

const TEXT_EXTS = new Set([
  '.js', '.jsx', '.ts', '.tsx', '.mjs', '.cjs', '.json', '.html', '.css', '.md', '.txt', '.yml', '.yaml', '.ps1', '.bat',
]);

const SECRET_PATTERNS = [
  { name: 'Google Gemini API key', re: /AIza[0-9A-Za-z_-]{20,}/g },
  { name: 'OpenRouter API key', re: /sk-or-v1-[A-Za-z0-9_-]{16,}/g },
  { name: 'OpenAI API key', re: /\bsk-(?:proj-)?[A-Za-z0-9_-]{20,}/g },
  { name: 'Groq API key', re: /\bgsk_[A-Za-z0-9_-]{20,}/g },
];

const violations = [];

function walk(dir) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }

  for (const ent of entries) {
    const full = path.join(dir, ent.name);
    const rel = path.relative(ROOT, full);

    if (ent.isDirectory()) {
      if (SKIP_DIRS.has(ent.name)) continue;
      if (FORBIDDEN_DIRS.has(ent.name.toLowerCase())) {
        violations.push(`Forbidden runtime directory found in project: ${rel}`);
        continue;
      }
      walk(full);
      continue;
    }

    if (FORBIDDEN_FILE_RES.some((re) => re.test(ent.name))) {
      violations.push(`Forbidden runtime/secret file found in project: ${rel}`);
      continue;
    }

    if (full === SELF) continue;
    const ext = path.extname(ent.name).toLowerCase();
    if (!TEXT_EXTS.has(ext)) continue;

    // Skip huge lockfiles
    if (ent.name === 'package-lock.json') continue;

    let content = '';
    try {
      content = fs.readFileSync(full, 'utf8');
    } catch {
      continue;
    }

    const lines = content.split(/\r?\n/);
    lines.forEach((line, idx) => {
      for (const pat of SECRET_PATTERNS) {
        pat.re.lastIndex = 0;
        if (pat.re.test(line)) {
          violations.push(`Possible ${pat.name} detected in ${rel}:${idx + 1}`);
        }
      }
    });
  }
}

walk(ROOT);

if (violations.length > 0) {
  console.error('\n[check-clean-build] BUILD ABORTED — secrets or runtime data detected:\n');
  for (const v of violations) console.error('  ✖ ' + v);
  console.error('\nRemove these files/keys before building or packaging.\n');
  process.exit(1);
}

console.log('[check-clean-build] OK — zero API keys or runtime data files found.');
