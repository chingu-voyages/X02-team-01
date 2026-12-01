/** Read-only dependency inventory. Uses the project's existing TypeScript dependency. */
import { execFileSync } from 'node:child_process';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import ts from 'typescript';
const sourcePattern = /\.(?:[cm]?[jt]sx?|json)$/i;
const codePattern = /\.[cm]?[jt]sx?$/i;
const testPattern = /(?:^|\/)(?:__tests__|__mocks__|e2e)(?:\/|$)|\.(?:test|spec|e2e|fixture)\.[^/]+$/i;
const slash = (value) => value.split(path.sep).join('/');
const relative = (root, value) => slash(path.relative(root, value));
const isTest = (file) => file.endsWith(".check.mjs") || testPattern.test(file) || /(?:^|\/)(?:jest|vitest)\.setup\./.test(file);
const isLocal = (name) => name.startsWith('.') || name.startsWith('@/');
const isApp = (file) => file.startsWith('src/app/') && !isTest(file);
const isEntry = (file) => isApp(file) || /^(?:src\/)?(?:middleware|proxy|instrumentation(?:-client)?)\.[cm]?[jt]sx?$/.test(file) || file.startsWith('public/');

function readReferences(filename, source) {
  const ast = ts.createSourceFile(filename, source, ts.ScriptTarget.Latest, true);
  const references = [];
  const computed = [];
  const add = (node, kind) => {
    if (node && ts.isStringLiteralLike(node)) {
      references.push({ name: node.text, kind });
    } else if (node) {
      const line = ast.getLineAndCharacterOfPosition(node.getStart(ast)).line + 1;
      computed.push(`${filename}:${line} (${kind})`);
    }
  };
  function visit(node) {
    if (ts.isImportDeclaration(node)) add(node.moduleSpecifier, node.importClause?.isTypeOnly ? 'type' : 'import');
    else if (ts.isExportDeclaration(node) && node.moduleSpecifier) add(node.moduleSpecifier, node.isTypeOnly ? 'type' : 'export');
    else if (ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference)) add(node.moduleReference.expression, 'require');
    else if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) add(node.argument.literal, 'type');
    else if (ts.isCallExpression(node)) {
      const callee = node.expression;
      if (callee.kind === ts.SyntaxKind.ImportKeyword) add(node.arguments[0], 'dynamic import');
      else if (ts.isIdentifier(callee) && callee.text === 'require') add(node.arguments[0], 'require');
      else if (ts.isPropertyAccessExpression(callee) && ts.isIdentifier(callee.expression) && /^(vi|jest)$/.test(callee.expression.text) && /^(mock|doMock|unmock|doUnmock|importActual|importMock|requireActual|requireMock)$/.test(callee.name.text)) add(node.arguments[0], 'test mock');
    }
    ts.forEachChild(node, visit);
  }
  visit(ast);
  return { references, computed };
}

function reachable(graph, roots) {
  const visited = new Set();
  const pending = [...roots];
  while (pending.length) {
    const file = pending.pop();
    if (visited.has(file)) continue;
    visited.add(file);
    for (const edge of graph.get(file) ?? []) pending.push(edge.target);
  }
  return visited;
}

export function audit(root, files) {
  const sources = [...new Set(files)].filter((file) => sourcePattern.test(file) && !file.endsWith('.d.ts') && !file.endsWith('package-lock.json') && existsSync(path.join(root, file))).sort();
  const known = new Set(sources);
  const config = ts.readConfigFile(path.join(root, 'tsconfig.json'), ts.sys.readFile);
  if (config.error) throw new Error(ts.flattenDiagnosticMessageText(config.error.messageText, '\n'));
  const { options } = ts.parseJsonConfigFileContent(config.config, ts.sys, root);
  const cache = ts.createModuleResolutionCache(root, (name) => name, options);
  const graph = new Map();
  const unresolved = [];
  const computed = [];
  const metrics = new Map();
  for (const file of sources) {
    const source = readFileSync(path.join(root, file), 'utf8');
    metrics.set(file, { lines: source.split(/\r?\n/).length - Number(source.endsWith('\n')), bytes: Buffer.byteLength(source) });
    const edges = [];
    graph.set(file, edges);
    if (!codePattern.test(file)) continue;
    const result = readReferences(file, source);
    computed.push(...result.computed);
    for (const ref of result.references) {
      if (!isLocal(ref.name)) continue;
      const resolved = ts.resolveModuleName(ref.name, path.join(root, file), options, ts.sys, cache).resolvedModule;
      const target = resolved ? relative(root, resolved.resolvedFileName) : null;
      if (target && known.has(target)) edges.push({ target, kind: ref.kind });
      else if (!/\.(?:css|scss|sass|svg|png|jpe?g|webp|woff2?|ico|gif)(?:\?.*)?$/.test(ref.name)) unresolved.push({ file, ...ref, target });
    }
  }
  const production = reachable(graph, sources.filter(isEntry));
  const tests = reachable(graph, sources.filter(isTest));
  const tooling = reachable(graph, sources.filter((file) => !file.startsWith('src/') && !isTest(file)));
  const incoming = new Map(sources.map((file) => [file, new Set()]));
  for (const [file, edges] of graph) for (const { target } of edges) incoming.get(target).add(file);
  const candidates = sources.filter((file) => file.startsWith('src/') && !isTest(file) && !production.has(file) && !tooling.has(file));
  const basenameGroups = new Map();
  for (const file of sources.filter((f) => f.startsWith('src/') && !isTest(f) && codePattern.test(f))) {
    const basename = path.basename(file);
    if (!basenameGroups.has(basename)) basenameGroups.set(basename, []);
    basenameGroups.get(basename).push(file);
  }
  const duplicates = [...basenameGroups.values()].filter((group) => group.length > 1 && !/^(page|layout|route|index|loading|error|not-found|template|default)\./.test(path.basename(group[0])));
  return { sources, graph, incoming, metrics, production, tests, tooling, candidates, duplicates, unresolved, computed };
}

const cell = (value) => String(value).replaceAll('|', '\\|').replaceAll('\n', ' ');
const row = (values) => `| ${values.map(cell).join(' | ')} |`;
const code = (value) => `\`${value}\``;

export function report(result, revision) {
  const { sources, graph, incoming, metrics, production, tests, tooling, candidates, duplicates, unresolved, computed } = result;
  const out = ['# Frontend architecture inventory', '', `Revision: ${revision} (working-tree contents, including non-ignored untracked files)`, '', 'Static inventory; no files are changed. Type imports and mock references are included. A candidate is NOT proof of dead code. Review framework conventions, computed imports, scripts and manual usages before deleting.', '', `- Source/config files scanned: ${sources.length}`, `- Reachable from application entries: ${production.size}`, `- Reachable from test entries: ${tests.size}`, `- Candidate source files outside application/tooling reachability: ${candidates.length}`, `- Unresolved local references: ${unresolved.length}`, '', '## Largest production source files', '', row(['File', 'Lines', 'Bytes']), row(['---','---:','---:'])];
  for (const file of sources.filter((f) => f.startsWith('src/') && codePattern.test(f) && !isTest(f)).sort((a,b) => metrics.get(b).lines - metrics.get(a).lines).slice(0,30)) out.push(row([code(file),metrics.get(file).lines,metrics.get(file).bytes]));
  out.push('', '## Same-name modules (review, do not merge automatically)', '');
  if (!duplicates.length) out.push('None found.');
  for (const group of duplicates) {
    out.push(`### ${path.basename(group[0])}`, '');
    for (const file of group) {
      const refs = [...incoming.get(file)].sort();
      out.push(`- ${code(file)} — application reachable: ${production.has(file) ? 'yes' : 'no'}; test reachable: ${tests.has(file) ? 'yes' : 'no'}`);
      for (const ref of refs) out.push(`  - referenced by ${code(ref)}`);
    }
    out.push('');
  }
  out.push('## Candidate modules to investigate', '', row(['File','Test reachable','Direct importers']), row(['---','---','---:']));
  for (const file of candidates) out.push(row([code(file),tests.has(file) ? 'yes' : 'no',incoming.get(file).size]));
  out.push('', '## Feature-specific modules currently outside features/', '', row(['File','Application reachable','Direct importers']), row(['---','---','---']));
  for (const file of sources.filter((f) => /^src\/(hooks|lib|types|components|data)\//.test(f) && !isTest(f))) out.push(row([code(file),production.has(file) ? 'yes' : 'no',[...incoming.get(file)].sort().map(code).join(', ') || 'None']));
  out.push('', '## Unresolved local references', '');
  if (!unresolved.length) out.push('None found.');
  for (const ref of unresolved) out.push(`- ${code(ref.file)} → ${code(ref.name)} (${ref.kind})${ref.target ? `; resolved outside inventory: ${code(ref.target)}` : ''}`);
  out.push('', '## Computed imports / requires / mocks requiring manual review', '');
  if (!computed.length) out.push('None found.');
  for (const item of computed) out.push(`- ${code(item)}`);
  out.push('', '## Complete local dependency graph', '');
  for (const [file, edges] of graph) if (edges.length) out.push(`- ${code(file)}`, ...edges.map(({ target, kind }) => `  - ${code(target)} (${kind})`));
  return out.join('\n') + '\n';
}

function main() {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const revision = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
  const files = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', '.'], { cwd: root, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 }).split('\0').filter(Boolean);
  process.stdout.write(report(audit(root, files), revision));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
