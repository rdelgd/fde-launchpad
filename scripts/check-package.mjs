import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../', import.meta.url));
const plugin = path.join(root, 'plugins', 'fde-launchpad');
const json = name => JSON.parse(fs.readFileSync(path.join(plugin, name), 'utf8'));
const manifest = json('plugin.json');
assert.equal(manifest.$schema, 'https://agent-plugins.org/schemas/1.0.0/plugin.schema.json');
assert.match(manifest.name, /^(?!.*(?:--|\.\.))[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/);
assert.match(manifest.version, /^\d+\.\d+\.\d+$/);
for (const adapter of ['.codex-plugin/plugin.json', '.claude-plugin/plugin.json']) {
  const m = json(adapter); assert.equal(m.name, manifest.name); assert.equal(m.version, manifest.version);
}
for (const name of ['.agents/plugins/marketplace.json', '.claude-plugin/marketplace.json']) {
  const m = JSON.parse(fs.readFileSync(path.join(root, name), 'utf8'));
  assert.equal(m.plugins[0].name, manifest.name);
  const location = typeof m.plugins[0].source === 'string' ? m.plugins[0].source : m.plugins[0].source.path;
  assert.equal(path.resolve(root, location), plugin);
}
const skills = fs.readdirSync(path.join(plugin, 'skills')); assert.equal(skills.length, 5);
for (const name of skills) {
  const text = fs.readFileSync(path.join(plugin, 'skills', name, 'SKILL.md'), 'utf8');
  assert.ok(text.startsWith('---\nname: ' + name + '\ndescription: '));
  for (const ref of text.matchAll(/\.\.\/\.\.\/(?:references|rules)\/[\w-]+\.(?:md|json)/g)) assert.ok(fs.existsSync(path.resolve(plugin, 'skills', name, ref[0])));
}
function walk(dir) { return fs.readdirSync(dir, {withFileTypes: true}).flatMap(e => {
  const f = path.join(dir, e.name); assert.ok(!e.isSymbolicLink(), 'No symlinks in plugin');
  return e.isDirectory() ? walk(f) : [f];
}); }
for (const file of walk(plugin)) if (file.endsWith('.json')) JSON.parse(fs.readFileSync(file, 'utf8'));
assert.ok(!fs.existsSync(path.join(plugin, '.mcp.json')));
assert.ok(!fs.existsSync(path.join(plugin, 'mcp.json')));
console.log('PASS: portable package, compatibility manifests, marketplaces, skill references, and JSON resources.');
