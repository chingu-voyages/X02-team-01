import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { audit, report } from './audit-architecture.mjs';

function fixture(files, callback) {
  const root = mkdtempSync(path.join(tmpdir(), 'jhep-architecture-'));
  try {
    writeFileSync(path.join(root, 'tsconfig.json'), JSON.stringify({ compilerOptions: { module: 'esnext', moduleResolution: 'bundler', paths: { '@/*': ['./src/*'] }, jsx: 'react-jsx' } }));
    for (const [name, value] of Object.entries(files)) {
      const target = path.join(root, name);
      mkdirSync(path.dirname(target), { recursive: true });
      writeFileSync(target, value);
    }
    callback(audit(root, Object.keys(files)));
  } finally { rmSync(root, { recursive: true, force: true }); }
}

test('follows route aliases, re-exports, relative imports and type edges', () => {
  fixture({
    'src/app/page.tsx': 'import { Screen } from "@/features/example"; export default Screen;',
    'src/features/example/index.ts': 'export { Screen } from "./Screen";',
    'src/features/example/Screen.tsx': 'import type { Value } from "./types"; export const Screen = (v: Value) => v;',
    'src/features/example/types.ts': 'export type Value = string;',
  }, (result) => {
    assert.equal(result.production.size, 4);
    assert.deepEqual(result.unresolved, []);
    assert.deepEqual(result.candidates, []);
  });
});

test('keeps test-only imports distinct from application reachability', () => {
  fixture({
    'src/app/page.tsx': 'export default function Page() { return null; }',
    'src/features/legacy/Widget.tsx': 'export default function Widget() {}',
    'src/features/legacy/Widget.test.tsx': 'vi.mock("./Widget");',
    'src/features/current/Widget.tsx': 'export const current = true;',
    'src/features/unused.ts': 'export const unused = true;',
    'e2e/example.e2e.ts': 'import "../src/features/current/Widget";',
  }, (result) => {
    assert.equal(result.production.has('src/features/legacy/Widget.tsx'), false);
    assert.equal(result.tests.has('src/features/legacy/Widget.tsx'), true);
    assert.equal(result.tests.has('src/features/current/Widget.tsx'), true);
    assert.equal(result.duplicates.length, 1);
    assert.equal(result.candidates.length, 3);
    assert.match(report(result, 'fixture'), /NOT proof of dead code/);
  });
});

test('detects unresolved and computed references without inventing targets', () => {
  fixture({
    'src/app/page.tsx': 'import "@/missing"; import("./present"); import(name);',
    'src/app/present.ts': 'export const present = true;',
  }, (result) => {
    assert.equal(result.unresolved.length, 1);
    assert.equal(result.unresolved[0].name, '@/missing');
    assert.equal(result.computed.length, 1);
    assert.equal(result.production.has('src/app/present.ts'), true);
  });
});
