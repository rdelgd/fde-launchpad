import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import * as lp from '../plugins/fde-launchpad/lib/launchpad.mjs';

const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'fde-plugin-test-'));
const cli = fileURLToPath(new URL('../plugins/fde-launchpad/bin/launchpad.mjs', import.meta.url));
function report(kind, status = 'pass') {
  const rows = lp.parse(lp.draft(repo, kind));
  for (const r of rows.filter(r => ['check', 'control'].includes(r.type))) {
    r.status = status; r.finding = 'Fixture evidence reviewed';
    r.evidence = [{path: 'README.md', lines: '1-5', finding: 'Test fixture only'}];
  }
  Object.assign(rows.at(-1), lp.summarize(rows, kind));
  return rows;
}
function valid(rows, kind) { return lp.validate(lp.serialize(rows), kind); }

test('bundled contracts preserve the current 20 and 21 stable IDs', () => {
  const ids = lp.controlSet('provisioning').map(c => c.id).sort();
  assert.deepEqual(ids, Array.from({length: 20}, (_, i) => 'FDE-PROV-' + String(i + 1).padStart(3, '0')));
  assert.equal(lp.controlSet('conformance').length, 21);
  assert.equal(lp.spec('provisioning').source.commentId, '327210');
});

for (const kind of ['provisioning', 'conformance']) {
  test(kind + ': draft is complete and explicitly not assessed', () => {
    const r = lp.validate(lp.draft(repo, kind));
    assert.equal(r.valid, true); assert.equal(r.verdict, 'needs_review');
    assert.equal(r.counts.pass, 0); assert.equal(r.counts.not_run, lp.controlSet(kind).length);
  });
  test(kind + ': validates complete evidence, rejects duplicates/missing IDs and drift', () => {
    const rows = report(kind); assert.equal(valid(rows).valid, true);
    const duplicate = structuredClone(rows); duplicate.splice(1, 0, duplicate[1]);
    assert.equal(valid(duplicate).valid, false);
    assert.equal(valid(rows.filter((r, i) => i !== 1)).valid, false);
    const wrong = structuredClone(rows); wrong[1][kind === 'provisioning' ? 'rules_version' : 'spec_version'] = 'old';
    assert.equal(valid(wrong).valid, false);
    const emptyEvidence = structuredClone(rows); emptyEvidence[1].evidence = [];
    assert.equal(valid(emptyEvidence).valid, false);
    const badSummary = structuredClone(rows); badSummary.at(-1).counts.pass = 0;
    assert.equal(valid(badSummary).valid, false);
  });
}

test('schema validity is independent from failed and unverified findings', () => {
  const rows = report('provisioning', 'fail'), r = valid(rows);
  assert.equal(r.valid, true); assert.equal(r.verdict, 'nonconformant');
  assert.equal(r.stages.scaffold.counts.fail, 12); assert.equal(r.stages.runtime.counts.fail, 7);
  const stored = lp.saveReport(repo, lp.serialize(rows));
  assert.equal(stored.id, lp.saveReport(repo, lp.serialize(rows)).id);
  assert.equal(lp.getReport(repo, stored.id), lp.serialize(rows));
  assert.ok(lp.listReports(repo).some(r => r.id === stored.id));
  assert.throws(() => lp.getReport(repo, '../outside'), /Assessment ID/);
});

test('not_applicable and accepted_exception require justification', () => {
  const rows = report('conformance'); rows[1].status = 'not_applicable';
  Object.assign(rows.at(-1), lp.summarize(rows, 'conformance'));
  assert.equal(valid(rows).valid, false);
  rows[1].rationale = 'No application-owned state'; assert.equal(valid(rows).valid, true);
  rows[1].status = 'accepted_exception'; rows[1].exception_id = 'EX-1';
  Object.assign(rows.at(-1), lp.summarize(rows, 'conformance'));
  assert.equal(valid(rows).valid, false);
  rows.splice(-1, 0, {...rows[0], type: 'exception', exception_id: 'EX-1', owner: 'Team', rationale: 'Approved alternative', approval_reference: 'REQ-example'});
  assert.equal(valid(rows).valid, true);
});

test('invalid/secret-bearing reports are not persisted', () => {
  const rows = report('provisioning'); rows[0].access_token = 'hidden';
  assert.equal(valid(rows).valid, false);
  assert.throws(() => lp.saveReport(repo, lp.serialize(rows)), /credential/);
  delete rows[0].access_token; rows[1].finding = 'Bearer ' + 'a'.repeat(32);
  assert.equal(valid(rows).valid, false);
});

test('local store rejects symbolic link redirection including dangling links', {skip: process.platform === 'win32'}, () => {
  const target = fs.mkdtempSync(path.join(os.tmpdir(), 'fde-plugin-links-'));
  fs.symlinkSync(path.join(target, 'absent'), path.join(target, '.fde-launchpad'));
  assert.throws(() => lp.saveReport(target, lp.serialize(report('conformance'))), /Symlink/);
});

test('file outputs never overwrite existing content', () => {
  const out = path.join(repo, 'export.jsonl'); lp.writeOutput(out, 'first');
  assert.throws(() => lp.writeOutput(out, 'second'), /EEXIST/);
  assert.equal(fs.readFileSync(out, 'utf8'), 'first');
});

test('website progress imports, survives updates and exports without ID loss', () => {
  const target = fs.mkdtempSync(path.join(os.tmpdir(), 'fde-plugin-progress-'));
  const state = ProgressLog.normalize({participant: {id: 'fde-test'}, checks: {'FDE-PROV-001': true}, notes: {'FDE-PROV-001': 'Legacy evidence'}});
  const text = ProgressLog.serialize([ProgressLog.record(state)]);
  lp.importProgress(target, text);
  lp.setProgress(target, 'FDE-PROV-019', true, 'Pipeline authorization checked');
  const restored = ProgressLog.parse(lp.exportProgress(target));
  assert.equal(restored.state.checks['FDE-PROV-001'], true);
  assert.equal(restored.state.checks['FDE-PROV-019'], true);
  assert.equal(restored.state.notes['FDE-PROV-001'], 'Legacy evidence');
  assert.equal(restored.records.length, 2);
  assert.throws(() => lp.importProgress(target, text), /EEXIST/);
  assert.throws(() => lp.setProgress(target, 'unknown', true, 'value'), /Unknown/);
});

test('CLI runs from another working directory and uses useful exit codes', () => {
  let r = spawnSync(process.execPath, [cli, 'draft', '--repo', repo, '--kind', 'conformance'], {cwd: os.tmpdir(), encoding: 'utf8'});
  assert.equal(r.status, 0); assert.equal(lp.validate(r.stdout).valid, true);
  const bad = path.join(repo, 'invalid.jsonl'); fs.writeFileSync(bad, '{bad');
  r = spawnSync(process.execPath, [cli, 'validate', '--file', bad], {encoding: 'utf8'});
  assert.equal(r.status, 1); assert.equal(JSON.parse(r.stdout).valid, false);
  r = spawnSync(process.execPath, [cli, 'list', '--repo', repo, '--unsafe', 'x'], {encoding: 'utf8'});
  assert.equal(r.status, 2);
});
