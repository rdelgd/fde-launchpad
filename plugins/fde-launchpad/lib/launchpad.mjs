import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash, randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import './progress-store.cjs';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const MAX_BYTES = 5 * 1024 * 1024;
const progress = globalThis.ProgressLog;
export const kinds = ['provisioning', 'conformance', 'onboarding'];
export function spec(kind) {
  if (!kinds.includes(kind)) throw Error('Choose provisioning, conformance, or onboarding.');
  return JSON.parse(fs.readFileSync(path.join(ROOT, 'rules', kind + '.json'), 'utf8'));
}
export function controlSet(kind) {
  const s = spec(kind);
  if (kind === 'provisioning') return s.rules;
  if (kind === 'conformance') return s.dimensions.flatMap(d => d.controls.map(c => ({...c, dimension: d.id})));
  throw Error('Onboarding uses progress records, not assessment reports.');
}
function version(kind) { const s = spec(kind); return s.version || s.specVersion; }
function format(kind) { return kind === 'provisioning' ? 'fde-provisioning-report' : 'fde-conformance-report'; }
function field(kind) { return kind === 'provisioning' ? 'rules_version' : 'spec_version'; }
function identifier(kind) { return kind === 'provisioning' ? 'check_id' : 'control_id'; }
export function serialize(records) { return records.map(r => JSON.stringify(r)).join('\n') + '\n'; }
export function parse(text) {
  if (typeof text !== 'string' || Buffer.byteLength(text) > MAX_BYTES) throw Error('Report must be UTF-8 JSONL, 5 MB or smaller.');
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter(l => l.trim());
  if (!lines.length || lines.length > 5000) throw Error('Report needs 1–5000 records.');
  return lines.map((l, i) => {
    try { const r = JSON.parse(l); if (!r || Array.isArray(r) || typeof r !== 'object') throw Error(); return r; }
    catch { throw Error('Invalid JSON object on line ' + (i + 1)); }
  });
}
export function readText(file) {
  const st = fs.statSync(file);
  if (!st.isFile() || st.size > MAX_BYTES) throw Error('Input must be a regular file, 5 MB or smaller.');
  return fs.readFileSync(file, 'utf8');
}
function secretIssue(value) {
  if (typeof value === 'string') return /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|dapi[a-f0-9]{24,})\b|\bBearer\s+[A-Za-z0-9._~+/-]{16,}/i.test(value);
  if (!value || typeof value !== 'object') return false;
  return Object.entries(value).some(([key, val]) => (/^(password|access[_-]?token|refresh[_-]?token|api[_-]?key|client[_-]?secret|authorization|token)$/i.test(key) && typeof val === 'string' && val.trim()) || secretIssue(val));
}
function verdict(counts) {
  if (counts.fail) return 'nonconformant';
  if (counts.needs_review || counts.not_run) return 'needs_review';
  return 'conformant';
}
export function summarize(records, kind) {
  const statuses = spec(kind).statuses;
  const counts = Object.fromEntries(statuses.map(s => [s, 0]));
  const type = kind === 'provisioning' ? 'check' : 'control';
  for (const r of records.filter(r => r.type === type)) if (Object.hasOwn(counts, r.status)) counts[r.status]++;
  return {counts, verdict: verdict(counts)};
}
export function validate(text, requestedKind) {
  let records;
  try { records = parse(text); } catch (e) { return {valid: false, errors: [e.message], warnings: []}; }
  const kind = requestedKind || ({'fde-provisioning-report': 'provisioning', 'fde-conformance-report': 'conformance'}[records[0].format]);
  if (!['provisioning', 'conformance'].includes(kind)) return {valid: false, errors: ['Unrecognized assessment format. Progress JSONL is a separate format.'], warnings: []};
  const rules = new Map(controlSet(kind).map(c => [c.id, c]));
  const idField = identifier(kind), recordType = kind === 'provisioning' ? 'check' : 'control';
  const errors = [], warnings = [], seen = new Set(), exceptions = new Map();
  const assessments = records.filter(r => r.type === 'assessment'), summaries = records.filter(r => r.type === 'summary');
  if (assessments.length !== 1 || records[0].type !== 'assessment') errors.push('Exactly one assessment must be the first record.');
  if (summaries.length !== 1 || records.at(-1).type !== 'summary') errors.push('Exactly one summary must be the last record.');
  const assessment = assessments[0] || {};
  if (typeof assessment.project !== 'string' || !assessment.project.trim()) errors.push('Assessment requires project.');
  if (typeof assessment.commit !== 'string' || !/^(?:[a-f0-9]{7,64}|uncommitted)$/i.test(assessment.commit)) errors.push('Assessment requires commit SHA or uncommitted.');
  if (assessment.commit === 'uncommitted' || assessment.dirty === true) warnings.push('Working tree is uncommitted or dirty; evidence is not solely tied to a committed artifact.');
  if (kind === 'conformance' && assessment.reference_commit && assessment.reference_commit !== spec(kind).reference.commit) errors.push('Assessment reference_commit differs from the pinned reference.');
  for (const [i, r] of records.entries()) {
    const at = 'Line ' + (i + 1) + ': ';
    if (r.format !== format(kind) || String(r.schema_version) !== '1.0') errors.push(at + 'wrong format/schema_version.');
    if (r[field(kind)] !== version(kind)) errors.push(at + 'wrong rules/spec version.');
    if (typeof r.timestamp !== 'string' || !Number.isFinite(Date.parse(r.timestamp))) errors.push(at + 'timestamp required.');
    if (!['assessment', recordType, 'command', 'exception', 'summary'].includes(r.type)) errors.push(at + 'unknown record type.');
    if (secretIssue(r)) errors.push(at + 'credential-like field or secret pattern; redact before saving.');
    if (r.type === 'exception') {
      if (!r.exception_id || exceptions.has(r.exception_id) || !r.owner || !r.rationale || !r.approval_reference) errors.push(at + 'exception requires unique exception_id, owner, rationale, approval_reference.');
      else exceptions.set(r.exception_id, r);
    }
    if (r.type !== recordType) continue;
    const id = r[idField], rule = rules.get(id);
    if (!rule) errors.push(at + 'unknown check/control ID.');
    if (seen.has(id)) errors.push(at + 'duplicate check/control ' + id);
    seen.add(id);
    if (!spec(kind).statuses.includes(r.status)) errors.push(at + 'invalid status.');
    if (kind === 'provisioning' && rule && r.stage !== rule.stage) errors.push(at + 'stage does not match rule.');
    if (r.status === 'pass' && (!Array.isArray(r.evidence) || !r.evidence.length || !r.evidence.every(e => (typeof e === 'string' && e.trim()) || (e && typeof e === 'object' && (e.path || e.command || e.reference) && (e.finding || e.result || e.hash))))) errors.push(at + 'pass requires evidence references and findings.');
    if (r.status === 'not_applicable' && (typeof r.rationale !== 'string' || !r.rationale.trim())) errors.push(at + 'not_applicable requires rationale.');
    if (r.status === 'accepted_exception' && !r.exception_id) errors.push(at + 'accepted_exception requires exception_id.');
    if (typeof r.finding !== 'string' || !r.finding.trim()) errors.push(at + 'finding required.');
  }
  for (const id of rules.keys()) if (!seen.has(id)) errors.push('Missing check/control: ' + id);
  for (const r of records) if (r.status === 'accepted_exception' && !exceptions.has(r.exception_id)) errors.push('Exception record not found: ' + r.exception_id);
  const result = summarize(records, kind), summary = summaries[0];
  if (summary) {
    for (const [status, count] of Object.entries(result.counts)) if (summary.counts?.[status] !== count) errors.push('Summary count mismatch: ' + status);
    if (summary.verdict !== result.verdict) errors.push('Summary verdict must be ' + result.verdict);
  }
  const unresolved = records.filter(r => r.type === recordType && ['fail', 'needs_review', 'not_run'].includes(r.status));
  if (unresolved.length) warnings.push('Valid format does not mean conformant: unresolved checks remain.');
  return {valid: errors.length === 0, kind, version: version(kind), project: assessment.project, commit: assessment.commit, ...result, stages: kind === 'provisioning' ? Object.fromEntries(['scaffold', 'runtime', 'deferred'].map(stage => [stage, summarize(records.filter(r => r.stage === stage), kind)])) : undefined, unresolved: unresolved.map(r => ({id: r[idField], stage: rules.get(r[idField])?.stage, severity: rules.get(r[idField])?.severity, status: r.status, finding: r.finding, owner: r.owner, next_action: r.next_action})), errors, warnings};
}
function repository(repo) {
  if (!repo || !path.isAbsolute(repo)) throw Error('--repo must be the absolute application directory.');
  const real = fs.realpathSync(repo);
  if (!fs.statSync(real).isDirectory()) throw Error('Repository path is not a directory.');
  return real;
}
function run(command, args, cwd) {
  const r = spawnSync(command, args, {cwd, encoding: 'utf8', timeout: 10000, maxBuffer: 262144, shell: false, windowsHide: true});
  return {exit_code: r.status, error: r.error?.message, output: (r.stdout || '').trim().slice(0, 2000)};
}
export function preflight(repo) {
  repo = repository(repo);
  const git = run('git', ['rev-parse', 'HEAD'], repo);
  const status = run('git', ['status', '--porcelain'], repo);
  const checks = [['node', process.execPath, ['--version']], ['git', 'git', ['--version']], ['npm', 'npm', ['--version']], ['pnpm', 'pnpm', ['--version']], ['databricks', 'databricks', ['--version']], ['azure', 'az', ['version']]].map(([id, cmd, args]) => ({id, ...run(cmd, args, repo)}));
  // Presence checks are observations; no evidence of cloud access or deployment grants is inferred.
  return {repository: repo, project: path.basename(repo), commit: git.exit_code === 0 ? git.output : 'uncommitted', dirty: status.exit_code === 0 ? Boolean(status.output) : null, checks, cloud_identity: 'not_run', note: 'Version probes only. On Windows, CLI shims may need verification in the native terminal. Read the preflight skill for identity and remote access checks.'};
}
export function draft(repo, kind) {
  if (!['provisioning', 'conformance'].includes(kind)) throw Error('Draft kind must be provisioning or conformance.');
  repo = repository(repo);
  const git = run('git', ['rev-parse', 'HEAD'], repo), status = run('git', ['status', '--porcelain'], repo);
  const common = {format: format(kind), schema_version: '1.0', [field(kind)]: version(kind), timestamp: new Date().toISOString()};
  const records = [{...common, type: 'assessment', project: path.basename(repo), commit: git.exit_code === 0 ? git.output : 'uncommitted', dirty: status.exit_code === 0 ? Boolean(status.output) : true, ...(kind === 'conformance' ? {reference_commit: spec(kind).reference.commit} : {})}];
  for (const rule of controlSet(kind)) records.push({...common, type: kind === 'provisioning' ? 'check' : 'control', [identifier(kind)]: rule.id, ...(kind === 'provisioning' ? {stage: rule.stage, owner: rule.owner} : {dimension: rule.dimension, severity: rule.severity}), status: 'not_run', evidence: [], finding: 'Assessment not yet performed.', next_action: 'Inspect the required evidence.'});
  records.push({...common, type: 'summary', ...summarize(records, kind)});
  return serialize(records);
}
function safePath(base, ...parts) {
  let current = base;
  for (const part of parts) {
    if (!part || part === '..' || part === '.' || /[/\\]/.test(part)) throw Error('Invalid storage path.');
    current = path.join(current, part);
    try { if (fs.lstatSync(current).isSymbolicLink()) throw Error('Symlink storage paths are not supported.'); }
    catch (e) { if (e.code !== 'ENOENT') throw e; }
  }
  return current;
}
function stateDir(repo, create = false) {
  const dir = safePath(repository(repo), '.fde-launchpad');
  if (create) fs.mkdirSync(dir, {recursive: true, mode: 0o700});
  return dir;
}
function reportsDir(repo, create = false) {
  const dir = safePath(stateDir(repo, create), 'reports');
  if (create) fs.mkdirSync(dir, {recursive: true, mode: 0o700});
  return dir;
}
function reportPath(repo, id) {
  if (!/^[a-f0-9]{64}$/.test(id || '')) throw Error('Assessment ID must be the full SHA-256 report ID.');
  return safePath(reportsDir(repo), id + '.jsonl');
}
export function saveReport(repo, text) {
  const validation = validate(text);
  if (!validation.valid) throw Error(validation.errors.join('\n'));
  text = serialize(parse(text));
  const id = createHash('sha256').update(text).digest('hex');
  const dir = reportsDir(repo, true), file = safePath(dir, id + '.jsonl');
  try { fs.writeFileSync(file, text, {flag: 'wx', mode: 0o600}); }
  catch (e) { if (e.code !== 'EEXIST' || readText(file) !== text) throw e; }
  return {id, path: file, validation};
}
export function getReport(repo, id) {
  const text = readText(reportPath(repo, id));
  if (createHash('sha256').update(text).digest('hex') !== id) throw Error('Stored report integrity check failed.');
  return text;
}
export function listReports(repo) {
  const dir = reportsDir(repo);
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter(n => /^[a-f0-9]{64}\.jsonl$/.test(n)).map(n => {
    const id = n.slice(0, -6);
    try { const v = validate(getReport(repo, id)); return {id, kind: v.kind, project: v.project, commit: v.commit, verdict: v.verdict, valid: v.valid}; }
    catch { return {id, valid: false, error: 'Unreadable or modified report'}; }
  });
}
export function writeOutput(file, text) {
  if (!path.isAbsolute(file)) throw Error('--out must be an absolute path.');
  const parent = fs.realpathSync(path.dirname(file));
  if (parent !== path.dirname(path.resolve(file))) throw Error('Output parent must not contain symlinks.');
  fs.writeFileSync(file, text, {flag: 'wx', mode: 0o600});
}
export function readProgress(repo) {
  const file = safePath(stateDir(repo), 'progress.jsonl');
  return fs.existsSync(file) ? progress.parse(readText(file)) : {records: [], state: progress.normalize({participant: {id: randomUUID()}})};
}
export function setProgress(repo, id, checked, evidence) {
  const allowed = [...spec('onboarding').groups.flatMap(g => g.checks.map(c => c[0])), ...controlSet('provisioning').map(c => c.id)];
  if (!allowed.includes(id)) throw Error('Unknown onboarding/provisioning check ID.');
  if (checked && (typeof evidence !== 'string' || !evidence.trim())) throw Error('Confirmation requires evidence.');
  if (secretIssue(evidence)) throw Error('Evidence contains a secret pattern.');
  const dir = stateDir(repo, true), lock = safePath(dir, 'progress.lock');
  const fd = fs.openSync(lock, 'wx', 0o600);
  try {
    const old = readProgress(repo), state = old.state;
    state.checks[id] = checked; state.notes[id] = evidence || '';
    const record = progress.record(state, 'plugin-update');
    fs.appendFileSync(safePath(dir, 'progress.jsonl'), progress.serialize([record]), {mode: 0o600});
    return record;
  } finally { fs.closeSync(fd); fs.unlinkSync(lock); }
}
export function importProgress(repo, text) {
  const parsed = progress.parse(text);
  if (secretIssue(parsed)) throw Error('Progress includes credential-like content.');
  fs.writeFileSync(safePath(stateDir(repo, true), 'progress.jsonl'), progress.serialize(parsed.records), {flag: 'wx', mode: 0o600});
  return {records: parsed.records.length, participant: parsed.state.participant.id};
}
export function exportProgress(repo) {
  const p = readProgress(repo);
  if (!p.records.length) throw Error('No saved progress.');
  return progress.serialize(p.records);
}
export function artifact(name) {
  if (!['remediation', 'handoff'].includes(name)) throw Error('Choose remediation or handoff.');
  return name === 'remediation' ? '# FDE remediation plan\n\nProject / commit:\nAssessment IDs / rule versions:\n\n| Check ID | Finding | Evidence | Owner | Next action | Verification |\n| --- | --- | --- | --- | --- | --- |\n| | | | | | |\n\n## Runtime blockers\n\n## Accepted exceptions and approval references\n' : '# FDE assessment handoff\n\nProject / commit / environment:\nProvisioning report ID:\nConformance report ID:\nScaffold readiness:\nRuntime readiness:\nUnresolved blockers and owners:\nExceptions / approvals:\nChecks not run and reason:\nRelease decision / approver:\nRecovery owner:\n';
}
