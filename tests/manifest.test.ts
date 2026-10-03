import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = process.cwd();
const stable = JSON.parse(readFileSync(resolve(root, 'manifest.json'), 'utf8')) as { permissions: string[] };
const docsExperimental = JSON.parse(readFileSync(resolve(root, 'manifest.docs-experimental.json'), 'utf8')) as {
  name: string;
  permissions: string[];
};

describe('extension manifest permission boundary', () => {
  it('keeps debugger out of the stable build', () => {
    expect(stable.permissions).not.toContain('debugger');
  });

  it('adds only debugger to the experimental Docs build', () => {
    expect(docsExperimental.name).toContain('experimental');
    expect(docsExperimental.permissions).toEqual([...stable.permissions, 'debugger']);
  });
});
