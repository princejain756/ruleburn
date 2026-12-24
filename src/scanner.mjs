import fs from "node:fs";
import path from "node:path";

const SKIP_DIRS = new Set([
  ".git",
  "node_modules",
  "dist",
  "build",
  ".next",
  ".nuxt",
  ".svelte-kit",
  ".turbo",
  ".cache",
  "coverage",
  "vendor",
  "target",
  "__pycache__",
  ".venv",
  "venv",
  ".pytest_cache",
]);

const EXACT_RULE_FILES = new Set([
  "CLAUDE.md",
  "CLAUDE.local.md",
  "AGENTS.md",
  "AGENTS.override.md",
  ".cursorrules",
  ".windsurfrules",
  ".clinerules",
  ".roorules",
  "CONVENTIONS.md",
]);

const RULE_PREFIX_DIRS = [
  ".claude/rules",
  ".cursor/rules",
  ".windsurf/rules",
  ".github/instructions",
];

const SPECIAL_RELATIVE_PATHS = [
  ".claude/CLAUDE.md",
  ".github/copilot-instructions.md",
  ".cursor/rules",
  ".claude/rules",
  ".windsurf/rules",
  ".github/instructions",
];

const KNOWN_EXTENSIONS = new Set([
  "js", "mjs", "cjs", "jsx",
  "ts", "mts", "cts", "tsx",
  "py", "rb", "go", "rs", "java", "kt", "swift", "cs", "php",
  "json", "yaml", "yml", "toml", "ini", "xml",
  "md", "mdx", "txt", "csv",
  "sh", "bash", "zsh", "fish",
  "sql", "prisma", "graphql", "gql", "proto",
  "css", "scss", "sass", "less", "html", "vue", "svelte", "astro",
  "env", "lock", "dockerfile", "makefile",
]);

const BUILTIN_SCRIPT_CMDS = new Set([
  "install", "i", "ci", "add", "remove", "rm", "uninstall", "un",
  "update", "up", "upgrade", "outdated", "audit", "fund", "ls", "list",
  "view", "info", "init", "create", "exec", "dlx", "x", "run", "test",
  "t", "start", "stop", "restart", "publish", "pack", "version", "link",
  "unlink", "rebuild", "prune", "dedupe", "cache", "config", "login",
  "logout", "whoami", "help", "why", "patch", "fetch", "store", "setup",
  "env", "node", "npx", "tsc", "eslint", "prettier", "vitest", "jest",
  "vite", "next", "playwright", "prisma", "biome", "ruff", "pytest",
]);

const CONTRADICTION_RULES = [
  {
    id: "pkg-manager",
    topic: "package manager",
    options: [
      { label: "pnpm", re: /\b(?:use|prefer|always\s+use|stick\s+to|run\s+with)\s+pnpm\b/i },
      { label: "npm", re: /\b(?:use|prefer|always\s+use|stick\s+to|run\s+with)\s+npm\b(?!\s+(?:package|registry|version))/i },
      { label: "yarn", re: /\b(?:use|prefer|always\s+use|stick\s+to|run\s+with)\s+yarn\b/i },
      { label: "bun", re: /\b(?:use|prefer|always\s+use|stick\s+to|run\s+with)\s+bun\b/i },
    ],
  },
  {
    id: "quotes",
    topic: "quote style",
    options: [
      { label: "single quotes", re: /\b(?:use|prefer|always\s+use)\s+single\s+quotes?\b/i },
      { label: "double quotes", re: /\b(?:use|prefer|always\s+use)\s+double\s+quotes?\b/i },
    ],
  },
  {
    id: "semicolons",
    topic: "semicolons",
    options: [
      { label: "use semicolons", re: /\b(?:always\s+use|use|include|require)\s+semicolons?\b/i },
      { label: "no semicolons", re: /\b(?:no|never\s+use|omit|avoid|do\s+not\s+use|don't\s+use)\s+semicolons?\b/i },
    ],
  },
  {
    id: "indentation",
    topic: "indentation",
    options: [
      { label: "tabs", re: /\b(?:use|prefer|indent\s+with)\s+tabs?\b/i },
      { label: "spaces", re: /\b(?:use|prefer|indent\s+with)\s+(?:\d+\s+)?spaces?\b/i },
    ],
  },
  {
    id: "module-system",
    topic: "module system",
    options: [
      { label: "ESM", re: /\b(?:use|prefer|always\s+use)\s+(?:esm|es\s+modules?)\b/i },
      { label: "CommonJS", re: /\b(?:use|prefer|always\s+use)\s+(?:commonjs|cjs)\b/i },
    ],
  },
  {
    id: "exports",
    topic: "export style",
    options: [
      { label: "named exports", re: /\b(?:use|prefer|always\s+use)\s+named\s+exports?\b/i },
      { label: "default exports", re: /\b(?:use|prefer|always\s+use)\s+default\s+exports?\b/i },
    ],
  },
  {
    id: "tailwind",
    topic: "Tailwind CSS",
    options: [
      { label: "use Tailwind", re: /\b(?:use|prefer|always\s+use|style\s+with)\s+tailwind(?:\s+css)?\b/i },
      { label: "avoid Tailwind", re: /\b(?:no|never\s+use|avoid|do\s+not\s+use|don't\s+use)\s+tailwind(?:\s+css)?\b/i },
    ],
  },
  {
    id: "js-test-runner",
    topic: "JS test runner",
    options: [
      { label: "Vitest", re: /\b(?:use|prefer|run\s+tests\s+with|write\s+tests\s+in)\s+vitest\b/i },
      { label: "Jest", re: /\b(?:use|prefer|run\s+tests\s+with|write\s+tests\s+in)\s+jest\b/i },
    ],
  },
  {
    id: "py-test-runner",
    topic: "Python test runner",
    options: [
      { label: "pytest", re: /\b(?:use|prefer|run\s+tests\s+with)\s+pytest\b/i },
      { label: "unittest", re: /\b(?:use|prefer|run\s+tests\s+with)\s+unittest\b/i },
    ],
  },
  {
    id: "typescript-strictness",
    topic: "TypeScript vs plain JS",
    options: [
      { label: "TypeScript", re: /\b(?:use|prefer|write\s+(?:all\s+)?(?:new\s+)?(?:code|files)\s+in|always\s+use)\s+typescript\b/i },
      { label: "plain JavaScript", re: /\b(?:use|prefer|stick\s+to)\s+(?:plain|vanilla)\s+javascript\b|\bno\s+typescript\b|\bdo\s+not\s+use\s+typescript\b/i },
    ],
  },
  {
    id: "any-type",
    topic: "TypeScript any usage",
    options: [
      { label: "no any", re: /\b(?:never|no|avoid|do\s+not|don't|ban)\s+(?:use\s+)?`?any`?\s+type\b|\bnever\s+use\s+`any`/i },
      { label: "allow any", re: /\b`?any`?\s+(?:type\s+)?is\s+(?:ok|okay|fine|allowed)\b/i },
    ],
  },
  {
    id: "git-merge-strategy",
    topic: "git integration strategy",
    options: [
      { label: "rebase", re: /\b(?:always\s+rebase|prefer\s+rebase|use\s+rebase)\b/i },
      { label: "merge commits", re: /\b(?:never\s+rebase|use\s+merge\s+commits|prefer\s+merge\s+commits)\b/i },
    ],
  },
];

export function estimateTokens(text) {
  if (!text) return 0;
  const trimmed = text.trim();
  if (!trimmed) return 0;
  const charEst = Math.ceil(trimmed.length / 4);
  const wordCount = trimmed.split(/\s+/).filter(Boolean).length;
  const wordEst = Math.ceil(wordCount * 1.33);
  return Math.round((charEst + wordEst) / 2);
}

export function discoverRuleFiles(rootDir, { maxDepth = 4 } = {}) {
  const absRoot = path.resolve(rootDir);
  const found = new Set();

  for (const rel of SPECIAL_RELATIVE_PATHS) {
    const full = path.join(absRoot, rel);
    if (!fs.existsSync(full)) continue;
    const stat = fs.statSync(full);
    if (stat.isFile()) {
      found.add(path.relative(absRoot, full).split(path.sep).join("/"));
    } else if (stat.isDirectory() && RULE_PREFIX_DIRS.includes(rel)) {
      walkRuleDir(full, absRoot, found, 2);
    }
  }

  function walk(dir, depth) {
    if (depth > maxDepth) return;
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const name = entry.name;
      if (SKIP_DIRS.has(name)) continue;
      const full = path.join(dir, name);
      if (entry.isDirectory()) {
        if (name.startsWith(".") && name !== ".claude" && name !== ".cursor" && name !== ".windsurf" && name !== ".github") {
          continue;
        }
        walk(full, depth + 1);
      } else if (entry.isFile()) {
        if (EXACT_RULE_FILES.has(name)) {
          found.add(path.relative(absRoot, full).split(path.sep).join("/"));
        }
      }
    }
  }

  walk(absRoot, 0);
  return [...found].sort();
}

function walkRuleDir(dir, absRoot, found, depthLeft) {
  if (depthLeft < 0) return;
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkRuleDir(full, absRoot, found, depthLeft - 1);
    } else if (entry.isFile() && /\.(?:md|mdc|txt)$/i.test(entry.name)) {
      found.add(path.relative(absRoot, full).split(path.sep).join("/"));
    }
  }
}

function loadPackageScripts(absRoot) {
  const scriptsByDir = new Map();
  const rootPkg = path.join(absRoot, "package.json");
  if (fs.existsSync(rootPkg)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(rootPkg, "utf8"));
      if (parsed && typeof parsed.scripts === "object" && parsed.scripts !== null) {
        scriptsByDir.set(".", new Set(Object.keys(parsed.scripts)));
      }
    } catch {
      // Ignore malformed package.json
    }
  }
  return scriptsByDir;
}

function loadMakefileTargets(absRoot) {
  const targets = new Set();
  for (const name of ["Makefile", "makefile", "GNUmakefile"]) {
    const full = path.join(absRoot, name);
    if (!fs.existsSync(full)) continue;
    try {
      const content = fs.readFileSync(full, "utf8");
      for (const line of content.split(/\r?\n/)) {
        const m = /^([A-Za-z0-9_.-]+)\s*:(?!=)/.exec(line);
        if (m && !m[1].startsWith(".")) {
          targets.add(m[1]);
        }
      }
    } catch {
      // Ignore unreadable Makefile
    }
  }
  return targets;
}

function shouldIgnorePathCandidate(raw) {
  if (!raw || raw.length < 3 || raw.length > 160) return true;
  if (/^https?:\/\//i.test(raw) || /^mailto:/i.test(raw) || raw.startsWith("//")) return true;
  if (/^[@~$]/.test(raw)) return true;
  if (/[*?<>{}|[\]\\]/.test(raw)) return true;
  if (raw.includes("...") || raw.includes("example/") || raw.includes("path/to/")) return true;
  if (raw.includes("foo/") || raw.includes("bar/") || raw.includes("my-app/")) return true;
  if (raw.startsWith("node_modules/") || raw.startsWith(".git/")) return true;
  if (raw.startsWith("/") && !raw.startsWith("./")) return true;
  if (/\s/.test(raw)) return true;
  // Ignore MIME types, scoped npm packages, version ratios, date strings
  if (/^(?:application|text|image|audio|video|font|multipart)\//.test(raw)) return true;
  if (/^\d{4}\/\d{2}/.test(raw)) return true;
  if (raw.includes("://")) return true;
  if (raw.endsWith("/")) return false;
  const base = path.posix.basename(raw);
  const dotIdx = base.lastIndexOf(".");
  if (dotIdx === -1) return true;
  const ext = base.slice(dotIdx + 1).toLowerCase();
  if (!KNOWN_EXTENSIONS.has(ext)) return true;
  return false;
}

function extractPathCandidates(line) {
  const candidates = [];
  const backtickRe = /`([^`\n]+)`/g;
  let m;
  while ((m = backtickRe.exec(line)) !== null) {
    const token = m[1].trim().replace(/^['"]|['"]$/g, "").replace(/[.,;:)]+$/, "");
    // Strip trailing :line or :line:col
    const cleaned = token.replace(/:\d+(?::\d+)?$/, "");
    if (!cleaned.includes("/")) continue;
    // Skip shell commands that contain spaces or flags
    if (cleaned.startsWith("-")) continue;
    candidates.push(cleaned.replace(/^\.\//, ""));
  }
  return candidates;
}

function normalizeDirective(line) {
  const stripped = line
    .trim()
    .replace(/^[-*+]\s+/, "")
    .replace(/^\d+\.\s+/, "")
    .replace(/\s+/g, " ")
    .replace(/[.!;:]+$/, "")
    .toLowerCase();
  if (stripped.length < 28) return null;
  if (/^#+\s/.test(line.trim())) return null;
  if (/^[|>-]/.test(line.trim()) && line.trim().startsWith("|")) return null;
  return stripped;
}

function computeGrade(score) {
  if (score >= 90) return "A";
  if (score >= 80) return "B";
  if (score >= 70) return "C";
  if (score >= 55) return "D";
  return "F";
}

export function scanRepo(rootDir, options = {}) {
  const started = performance.now();
  const absRoot = path.resolve(rootDir);
  const maxTokens = options.maxTokens ?? 4000;
  const minScore = options.minScore ?? 70;
  const relFiles = discoverRuleFiles(absRoot);

  const packageScripts = loadPackageScripts(absRoot);
  const rootScripts = packageScripts.get(".") ?? null;
  const makeTargets = loadMakefileTargets(absRoot);

  const files = [];
  const findings = [];
  const directiveOwners = new Map();
  const contradictionHits = new Map();

  let totalTokens = 0;
  let totalBytes = 0;
  let totalLines = 0;

  for (const rel of relFiles) {
    const full = path.join(absRoot, rel);
    let content;
    try {
      content = fs.readFileSync(full, "utf8");
    } catch {
      continue;
    }
    const bytes = Buffer.byteLength(content, "utf8");
    const lines = content.split(/\r?\n/);
    const tokens = estimateTokens(content);

    totalTokens += tokens;
    totalBytes += bytes;
    totalLines += lines.length;

    const fileDir = path.posix.dirname(rel);
    let fileFindings = 0;

    if (lines.length > 400 || tokens > 3000) {
      findings.push({
        rule: "file-bloat",
        severity: "warn",
        file: rel,
        line: 1,
        message: `Heavy rule file (${lines.length} lines, ~${tokens} tokens injected every turn)`,
      });
      fileFindings++;
    } else if (lines.length > 200 || tokens > 1500) {
      findings.push({
        rule: "file-size",
        severity: "warn",
        file: rel,
        line: 1,
        message: `Large rule file (${lines.length} lines, ~${tokens} tokens per turn)`,
      });
      fileFindings++;
    }

    let inFence = false;
    let fenceStart = 0;
    let fenceLines = 0;
    const seenDeadInFile = new Set();
    const seenScriptInFile = new Set();

    for (let i = 0; i < lines.length; i++) {
      const lineNo = i + 1;
      const line = lines[i];

      if (/^\s*```/.test(line)) {
        if (!inFence) {
          inFence = true;
          fenceStart = lineNo;
          fenceLines = 0;
        } else {
          if (fenceLines >= 25) {
            findings.push({
              rule: "large-code-block",
              severity: "warn",
              file: rel,
              line: fenceStart,
              message: `Inline fenced code block is ${fenceLines} lines; link to a source file instead`,
            });
            fileFindings++;
          }
          inFence = false;
        }
        continue;
      }

      if (inFence) {
        fenceLines++;
        continue;
      }

      // 1. Dead file paths
      for (const candidate of extractPathCandidates(line)) {
        if (shouldIgnorePathCandidate(candidate)) continue;
        if (seenDeadInFile.has(candidate)) continue;
        const fromRoot = path.join(absRoot, candidate);
        const fromFileDir = path.join(absRoot, fileDir === "." ? "" : fileDir, candidate);
        if (!fs.existsSync(fromRoot) && !fs.existsSync(fromFileDir)) {
          seenDeadInFile.add(candidate);
          findings.push({
            rule: "dead-path",
            severity: "error",
            file: rel,
            line: lineNo,
            target: candidate,
            message: `Referenced path does not exist: ${candidate}`,
          });
          fileFindings++;
        }
      }

      // 2. Stale npm / pnpm / yarn / bun scripts (only when root package.json exists)
      if (rootScripts && rootScripts.size > 0) {
        const scriptRe = /\b(?:npm\s+run|pnpm(?:\s+run)?|yarn(?:\s+run)?|bun\s+run)\s+([a-zA-Z0-9][a-zA-Z0-9:_-]*)/g;
        let sm;
        while ((sm = scriptRe.exec(line)) !== null) {
          const name = sm[1];
          if (BUILTIN_SCRIPT_CMDS.has(name)) continue;
          if (seenScriptInFile.has(`npm:${name}`)) continue;
          if (!rootScripts.has(name)) {
            seenScriptInFile.add(`npm:${name}`);
            findings.push({
              rule: "missing-script",
              severity: "error",
              file: rel,
              line: lineNo,
              target: name,
              message: `Script "${name}" is not defined in package.json`,
            });
            fileFindings++;
          }
        }
      }

      // 3. Stale Makefile targets (only when Makefile exists)
      if (makeTargets.size > 0) {
        const makeRe = /\bmake\s+([A-Za-z0-9][A-Za-z0-9_.-]*)/g;
        let mm;
        while ((mm = makeRe.exec(line)) !== null) {
          const target = mm[1];
          if (target.startsWith("-") || target.includes("=")) continue;
          if (seenScriptInFile.has(`make:${target}`)) continue;
          if (!makeTargets.has(target)) {
            seenScriptInFile.add(`make:${target}`);
            findings.push({
              rule: "missing-make-target",
              severity: "error",
              file: rel,
              line: lineNo,
              target,
              message: `Makefile target "${target}" does not exist`,
            });
            fileFindings++;
          }
        }
      }

      // 4. Duplicate directive tracking (across distinct rule files)
      const norm = normalizeDirective(line);
      if (norm) {
        if (!directiveOwners.has(norm)) {
          directiveOwners.set(norm, [{ file: rel, line: lineNo, raw: line.trim().slice(0, 90) }]);
        } else {
          const owners = directiveOwners.get(norm);
          if (!owners.some((o) => o.file === rel)) {
            owners.push({ file: rel, line: lineNo, raw: line.trim().slice(0, 90) });
          }
        }
      }

      // 5. Contradiction tracking
      for (const rule of CONTRADICTION_RULES) {
        for (const opt of rule.options) {
          if (opt.re.test(line)) {
            if (!contradictionHits.has(rule.id)) {
              contradictionHits.set(rule.id, new Map());
            }
            const byOpt = contradictionHits.get(rule.id);
            if (!byOpt.has(opt.label)) {
              byOpt.set(opt.label, { file: rel, line: lineNo, snippet: line.trim().slice(0, 90) });
            }
          }
        }
      }
    }

    files.push({
      file: rel,
      bytes,
      lines: lines.length,
      tokens,
      findings: fileFindings,
    });
  }

  // Emit cross-file duplicate findings
  for (const [norm, owners] of directiveOwners.entries()) {
    if (owners.length >= 2) {
      const approxTokens = estimateTokens(norm) * (owners.length - 1);
      findings.push({
        rule: "duplicate-rule",
        severity: "warn",
        file: owners[0].file,
        line: owners[0].line,
        files: owners.map((o) => `${o.file}:${o.line}`),
        wastedTokens: approxTokens,
        message: `Duplicate directive across ${owners.length} files (${owners.map((o) => `${o.file}:${o.line}`).join(", ")})`,
      });
    }
  }

  // Emit contradiction findings
  for (const rule of CONTRADICTION_RULES) {
    const byOpt = contradictionHits.get(rule.id);
    if (!byOpt || byOpt.size < 2) continue;
    const entries = [...byOpt.entries()];
    const first = entries[0][1];
    const summary = entries.map(([label, hit]) => `${label} (${hit.file}:${hit.line})`).join(" vs ");
    findings.push({
      rule: "contradiction",
      severity: "error",
      topic: rule.topic,
      file: first.file,
      line: first.line,
      message: `Conflicting ${rule.topic} rule: ${summary}`,
    });
  }

  if (totalTokens > maxTokens) {
    findings.push({
      rule: "total-budget",
      severity: "warn",
      file: ".",
      line: 1,
      message: `Total rule context (~${totalTokens} tokens) exceeds budget (${maxTokens} tokens)`,
    });
  }

  // Deterministic score (starts at 100)
  let penalty = 0;
  for (const f of findings) {
    if (f.rule === "contradiction") penalty += 20;
    else if (f.rule === "dead-path") penalty += 10;
    else if (f.rule === "missing-script" || f.rule === "missing-make-target") penalty += 12;
    else if (f.rule === "duplicate-rule") penalty += 5;
    else if (f.rule === "file-bloat") penalty += 12;
    else if (f.rule === "file-size") penalty += 5;
    else if (f.rule === "large-code-block") penalty += 4;
    else if (f.rule === "total-budget") penalty += 8;
  }
  const score = Math.max(0, 100 - Math.min(100, penalty));
  const grade = computeGrade(score);
  const errorCount = findings.filter((f) => f.severity === "error").length;
  const warnCount = findings.filter((f) => f.severity === "warn").length;

  // Transparent cost estimate at 100 turns/day * 30 days
  const monthlyUncachedUsd = Number((((totalTokens * 3000) / 1_000_000) * 3.0).toFixed(2));
  const monthlyCachedUsd = Number((((totalTokens * 3000) / 1_000_000) * 0.3).toFixed(2));

  const durationMs = Number((performance.now() - started).toFixed(2));
  const failedCi = errorCount > 0 || score < minScore;

  return {
    root: absRoot,
    files,
    findings,
    summary: {
      fileCount: files.length,
      totalBytes,
      totalLines,
      totalTokens,
      errorCount,
      warnCount,
      score,
      grade,
      minScore,
      maxTokens,
      failedCi,
      monthlyUncachedUsd,
      monthlyCachedUsd,
      durationMs,
    },
  };
}
