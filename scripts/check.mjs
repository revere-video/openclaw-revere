// Repository checks: the manifest parses and is what we mean to publish, every skill is well formed, the licences are
// there, versions agree, and nothing looks like a credential. No dependencies. Exits 1 with the problems.
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

/** JSON5's comments are all the manifest uses: strip // and block comments outside strings, then JSON.parse. */
export function parseManifest(text) {
  let out = '', i = 0, inString = false;
  while (i < text.length) {
    const c = text[i], n = text[i + 1];
    if (inString) { out += c; if (c === '\\') { out += n; i += 2; continue; } if (c === '"') inString = false; i++; continue; }
    if (c === '"') { inString = true; out += c; i++; continue; }
    if (c === '/' && n === '/') { while (i < text.length && text[i] !== '\n') i++; continue; }
    if (c === '/' && n === '*') { i += 2; while (i < text.length && !(text[i] === '*' && text[i + 1] === '/')) i++; i += 2; continue; }
    out += c; i++;
  }
  return JSON.parse(out);
}

export function frontmatter(text) {
  const m = /^---\n([\s\S]*?)\n---\n/.exec(text);
  if (!m) return null;
  const fm = {};
  for (const line of m[1].split('\n')) { const kv = /^([A-Za-z][\w-]*):\s*(.*)$/.exec(line); if (kv) fm[kv[1]] = kv[2].trim(); }
  return fm;
}

// The category slugs OpenClaw 2026.11.10's documentation lists for a manifest (at most three of them; it also still
// accepts three older ones, which a new plugin does not use).
export const OPENCLAW_CATEGORIES = ['channels', 'models', 'agent-runtimes', 'memory', 'context', 'voice', 'web', 'computer-use', 'media', 'security', 'integrations', 'developer-tools', 'infrastructure', 'documents-files', 'inbox-collaboration', 'productivity', 'scheduling', 'finance-payments', 'sales-marketing', 'data-analytics', 'agent-orchestration', 'research', 'other'];

const CREDENTIAL = /\b(rvpat_[0-9A-Za-z]{20,}|bfry_mcp_[0-9a-f]{20,}|sk-[A-Za-z0-9]{20,}|-----BEGIN [A-Z ]*PRIVATE KEY-----)/;

export function check(dir = root) {
  const problems = [];
  const read = f => readFileSync(join(dir, f), 'utf8');
  let manifest, pkg;
  try { manifest = parseManifest(read('openclaw.plugin.json')); } catch (e) { return [`openclaw.plugin.json does not parse (${e.message})`]; }
  try { pkg = JSON.parse(read('package.json')); } catch (e) { return [`package.json does not parse (${e.message})`]; }

  if (manifest.id !== 'revere') problems.push('the manifest id must be "revere"');
  for (const f of ['name', 'description', 'version', 'configSchema']) if (!manifest[f]) problems.push(`the manifest has no ${f}`);
  if (manifest.version !== pkg.version) problems.push(`versions differ: manifest ${manifest.version}, package.json ${pkg.version}`);
  const schema = manifest.configSchema ?? {};
  if (schema.additionalProperties !== false) problems.push('configSchema must set additionalProperties to false');
  if (!schema.required?.includes('token')) problems.push('configSchema must require token');
  if (manifest.uiHints?.token?.sensitive !== true) problems.push('uiHints must mark token sensitive');
  if (!/\^https:/.test(schema.properties?.apiUrl?.pattern ?? '')) problems.push('apiUrl must be restricted to https');
  if ((manifest.recommendedPrompts ?? []).length > 3) problems.push('recommendedPrompts is at most three');
  // No tools of its own; the entry loads at startup, and the key may be a SecretRef.
  if (manifest.contracts?.tools) problems.push('v1 has no tools: no contracts.tools');
  if (JSON.stringify(manifest.activation) !== '{"onStartup":true}') problems.push('activation must be exactly { onStartup: true }: OpenClaw loads the entry at startup only if the manifest says so');
  if (!manifest.configContracts?.secretInputs?.paths?.some(p => p.path === 'token')) problems.push('token must accept a SecretRef: configContracts.secretInputs');
  if (![].concat(schema.properties?.token?.type).includes('string') || ![].concat(schema.properties?.token?.type).includes('object')) problems.push('token must accept a SecretRef: type ["string", "object"]');
  if (JSON.stringify(manifest.mcpServers ?? {}).includes('http://')) problems.push('the MCP server must be https');
  if (JSON.stringify(manifest.mcpServers ?? {}).includes('${config')) problems.push('OpenClaw does not fill ${config.*} into mcpServers: the entry does (src/index.js)');
  if (!manifest.categories?.length || manifest.categories.length > 3 || manifest.categories.some(c => !OPENCLAW_CATEGORIES.includes(c))) problems.push('categories must be one to three that OpenClaw accepts');
  // The one file of code runs in the gateway as trusted code: it is kept to what it must do.
  const ext = pkg.openclaw?.extensions;
  if (!Array.isArray(ext) || ext.length !== 1) problems.push('package.json openclaw.extensions must name the one entry');
  else if (!existsSync(join(dir, ext[0]))) problems.push(`the entry ${ext[0]} is missing`);
  else {
    // The raw source, comments and all: stripping comments by pattern also eats code after a "https://".
    const code = read(ext[0]);
    if (/^\s*import\s/m.test(code) || /\brequire\s*\(/.test(code)) problems.push('the entry imports nothing');
    if (/\bconsole\./.test(code) || /\blogger\b/.test(code)) problems.push('the entry does not log');
    if (/\bprocess\.env\b/.test(code) || /\bfetch\s*\(/.test(code) || /node:(http|https|net|child_process|fs)/.test(code)) problems.push('the entry does not read the environment or use the network');
  }
  if ((pkg.dependencies && Object.keys(pkg.dependencies).length) || pkg.scripts?.install || pkg.scripts?.postinstall || pkg.scripts?.preinstall) problems.push('no dependencies and no install-time scripts');

  const skills = readdirSync(join(dir, 'skills')).filter(n => statSync(join(dir, 'skills', n)).isDirectory());
  if (!skills.includes('revere')) problems.push('the base skill revere is missing');
  const recipes = skills.filter(n => n !== 'revere');
  if (recipes.length !== 5) problems.push(`expected five recipe skills, found ${recipes.length}`);
  for (const n of skills) {
    const file = join('skills', n, 'SKILL.md');
    if (!existsSync(join(dir, file))) { problems.push(`${file} is missing`); continue; }
    const text = read(file), fm = frontmatter(text);
    if (!fm) { problems.push(`${file} has no frontmatter`); continue; }
    if (fm.name !== n) problems.push(`${file}: name must be ${n}`);
    if (!fm.description) problems.push(`${file}: no description`);
    if (fm.version !== manifest.version) problems.push(`${file}: version ${fm.version} differs from the manifest's`);
    if (n !== 'revere' && !text.includes('Load the `revere` skill first')) problems.push(`${file}: a recipe must load the base skill first`);
  }
  if (!/MIT No Attribution/.test(read('skills/LICENSE'))) problems.push('skills/LICENSE must be MIT-0 (MIT No Attribution)');
  if (!/^MIT License/.test(read('LICENSE'))) problems.push('LICENSE must be MIT');

  const walk = d => readdirSync(join(dir, d)).flatMap(n => {
    const rel = join(d, n);
    if (['node_modules', '.git', '.wrangler'].includes(n)) return [];
    return statSync(join(dir, rel)).isDirectory() ? walk(rel) : [rel];
  });
  for (const f of [...walk('.'), ].filter(f => !f.endsWith('.test.mjs'))) {
    if (CREDENTIAL.test(read(f))) problems.push(`${f} looks like it holds a credential`);
  }
  return problems;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const problems = check();
  if (problems.length) { console.error(problems.map(p => `- ${p}`).join('\n')); process.exit(1); }
  console.log('Checks pass.');
}
