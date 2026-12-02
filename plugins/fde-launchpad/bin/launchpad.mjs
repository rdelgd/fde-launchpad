#!/usr/bin/env node
import * as lp from '../lib/launchpad.mjs';

const [command = 'help', ...rest] = process.argv.slice(2);
const flags = {};
try {
  for (let i = 0; i < rest.length; i += 2) {
    if (!/^--[a-z-]+$/.test(rest[i]) || rest[i + 1] === undefined || rest[i + 1].startsWith('--')) throw Error('Use --name value pairs.');
    if (rest[i] in flags) throw Error('Duplicate option: ' + rest[i]);
    flags[rest[i]] = rest[i + 1];
  }
  const allowed = {help: [], spec: ['kind', 'out'], preflight: ['repo', 'out'], draft: ['repo', 'kind', 'out'], validate: ['file', 'kind', 'out'], save: ['repo', 'file'], list: ['repo'], show: ['repo', 'id', 'out'], export: ['repo', 'id', 'out'], 'progress-show': ['repo', 'out'], 'progress-set': ['repo', 'id', 'checked', 'evidence'], 'progress-import': ['repo', 'file'], 'progress-export': ['repo', 'out'], artifact: ['name', 'out']};
  if (!(command in allowed)) throw Error('Unknown command: ' + command);
  for (const key of Object.keys(flags)) if (!allowed[command].includes(key.slice(2))) throw Error('Unknown option: ' + key);
  const need = key => { const v = flags['--' + key]; if (!v) throw Error('--' + key + ' is required.'); return v; };
  let result, exitCode = 0;
  switch (command) {
    case 'help': result = 'FDE Launchpad (Node.js 20+)\nCommands: spec, preflight, draft, validate, save, list, show, export, progress-show, progress-set, progress-import, progress-export, artifact.\nUse --kind provisioning|conformance|onboarding for spec; provisioning|conformance for draft.\nRepository operations require --repo ABSOLUTE_PATH. Input reports use --file ABSOLUTE_PATH.\nOutputs print to stdout unless --out ABSOLUTE_PATH is supplied; existing files are never overwritten.\nSee the reports skill and references/workflow.md for examples.\n'; break;
    case 'spec': result = lp.spec(need('kind')); break;
    case 'preflight': result = lp.preflight(need('repo')); break;
    case 'draft': result = lp.draft(need('repo'), need('kind')); break;
    case 'validate': result = lp.validate(lp.readText(need('file')), flags['--kind']); exitCode = result.valid ? 0 : 1; break;
    case 'save': result = lp.saveReport(need('repo'), lp.readText(need('file'))); break;
    case 'list': result = lp.listReports(need('repo')); break;
    case 'show': case 'export': result = lp.getReport(need('repo'), need('id')); if (command === 'export') need('out'); break;
    case 'progress-show': result = lp.readProgress(need('repo')).state; break;
    case 'progress-set': if (!['true', 'false'].includes(need('checked'))) throw Error('--checked must be true or false.'); result = lp.setProgress(need('repo'), need('id'), flags['--checked'] === 'true', flags['--evidence']); break;
    case 'progress-import': result = lp.importProgress(need('repo'), lp.readText(need('file'))); break;
    case 'progress-export': result = lp.exportProgress(need('repo')); break;
    case 'artifact': result = lp.artifact(need('name')); break;
  }
  const text = typeof result === 'string' ? result : JSON.stringify(result, null, 2) + '\n';
  if (flags['--out']) { lp.writeOutput(flags['--out'], text); process.stdout.write(JSON.stringify({path: flags['--out'], valid: exitCode === 0}) + '\n'); }
  else process.stdout.write(text);
  process.exitCode = exitCode;
} catch (e) { process.stderr.write(JSON.stringify({error: e.message}) + '\n'); process.exitCode = 2; }
