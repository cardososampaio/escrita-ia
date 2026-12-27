import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const manifest = JSON.parse(readFileSync(resolve(process.cwd(), 'manifest.json'), 'utf8')) as {
  name: string;
  description: string;
  permissions: string[];
  optional_permissions?: string[];
  host_permissions?: string[];
  content_scripts?: Array<{ matches: string[] }>;
  commands?: Record<string, unknown>;
};

describe('extension manifest permission boundary', () => {
  it('requests only the minimal stable permission set', () => {
    expect([...manifest.permissions].sort()).toEqual(['activeTab', 'contextMenus', 'declarativeNetRequestWithHostAccess', 'scripting', 'sidePanel', 'storage']);
  });

  it('keeps high-power and account permissions out of the default install', () => {
    expect(manifest.permissions).not.toContain('debugger');
    expect(manifest.permissions).not.toContain('clipboardRead');
    expect(manifest.permissions).not.toContain('clipboardWrite');
    expect(manifest.permissions).not.toContain('identity');
    expect(manifest.optional_permissions).toEqual(['identity']);
    expect(manifest.host_permissions).toEqual(['https://docs.google.com/document/*']);
  });

  it('runs on Google Docs documents without manual activation', () => {
    expect(manifest.content_scripts?.[0]?.matches).toEqual(['https://docs.google.com/document/*']);
  });

  it('declares the keyboard shortcut for the assistant', () => {
    expect(manifest.commands).toHaveProperty('open-assistant');
  });

  it('fits the Chrome Web Store limits, which reject the upload when exceeded', () => {
    expect(manifest.name.length).toBeLessThanOrEqual(75);
    expect(manifest.description.length).toBeLessThanOrEqual(132);
  });
});
