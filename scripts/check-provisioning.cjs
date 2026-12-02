const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
require('../site/progress-store.js');

const contract = JSON.parse(fs.readFileSync('site/provisioning-verification.json', 'utf8'));
const ids = Array.from({length: 20}, (_, i) => 'FDE-PROV-' + String(i + 1).padStart(3, '0'));
assert.deepEqual(contract.rules.map(rule => rule.id).sort(), ids);
assert.equal(contract.version, '2026.12.01');
assert.equal(contract.source.commentId, '327210');
assert.equal(contract.rules.filter(rule => rule.stage === 'scaffold').length, 12);
assert.equal(contract.rules.filter(rule => rule.stage === 'runtime').length, 7);
assert.equal(contract.rules.filter(rule => rule.stage === 'deferred').length, 1);

function inspectApplication(text) {
  const start = text.indexOf('const provisioningVerification=');
  const end = text.indexOf('const conformanceDimensions=', start);
  assert.ok(start >= 0 && end > start);
  const context = {
    groups: [{items: []}, {items: []}, {items: []}, {items: []}],
    navs: [['verification', '', 'Agent preflight']], total: 0,
    document: {addEventListener() {}}, state: {checks: {}, notes: {}},
    heading: () => '', esc: String, completed: () => 0,
    checks: group => group.items.map(item => '<input data-check="' + item[0] + '">').join('')
  };
  vm.createContext(context);
  vm.runInContext(text.slice(start, end) + ';globalThis.contract=provisioningVerification;globalThis.markup=verification();', context);
  assert.deepEqual(JSON.parse(JSON.stringify(context.contract)), contract);
  assert.equal(context.groups[3].items.length, 15);
  assert.equal(context.total, 15);
  for (const rule of contract.rules) {
    assert.ok(context.markup.includes(rule.id), 'Rule not rendered: ' + rule.id);
    assert.equal(context.markup.includes('data-check="' + rule.id + '"'), rule.stage === 'scaffold');
  }
  assert.match(context.markup, /class="pill">Partial/);
}
inspectApplication(fs.readFileSync('site/app.js', 'utf8'));
inspectApplication(fs.readFileSync('site/FDE-Launchpad.html', 'utf8'));

// Existing confirmations survive the schema expansion; newly introduced checks start unchecked.
const old = ProgressLog.normalize({participant: {id: 'migration-test'}, checks: {'FDE-PROV-001': true}, notes: {'FDE-PROV-001': 'Existing evidence'}});
const imported = ProgressLog.parse(ProgressLog.serialize([ProgressLog.record(old)])).state;
assert.equal(imported.checks['FDE-PROV-001'], true);
assert.equal(imported.notes['FDE-PROV-001'], 'Existing evidence');
for (const id of ['FDE-PROV-011', 'FDE-PROV-018', 'FDE-PROV-019']) assert.equal(imported.checks[id], false);
for (const id of ids) { imported.checks[id] = true; imported.notes[id] = 'Evidence for ' + id; }
const restored = ProgressLog.parse(ProgressLog.serialize([ProgressLog.record(imported)])).state;
for (const id of ids) { assert.equal(restored.checks[id], true); assert.equal(restored.notes[id], 'Evidence for ' + id); }
console.log('PASS: provisioning contract parity, stage-specific rendering, and progress migration / persistence.');
