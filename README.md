# FDE Launchpad

FDE Launchpad is an **agent plugin for coding harnesses**, including Codex and Claude Code. It guides Servco FDE onboarding, verifies apps produced by the provisioning skill, reviews application conformance against Metric View Hub, and manages the resulting evidence locally.

Install the plugin in your harness, open your application repository, and ask:

> Use FDE Launchpad to verify this app. Start with readiness, review provisioning outputs, then assess application conformance and save the reports locally.

The agent uses its normal file and terminal capabilities. Launchpad packages the workflows, versioned rules, and deterministic report tools. There is no hosted runtime, Databricks application, OAuth registration, or Launchpad MCP connection to configure.

## Workflows

| Skill | What it does |
| --- | --- |
| `fde-onboarding` | Walk through approved access, local environment, and Databricks setup; resume portable progress. |
| `fde-preflight` | Verify local tools, repo identity, selected workspace/profile, and available skills. |
| `fde-provisioning-review` | Assess 20 provisioning checks across scaffold outputs, runtime gates, and deferred scope. |
| `fde-conformance-review` | Assess 21 application controls against the pinned Metric View Hub reference. |
| `fde-reports` | Validate, save, list, review, export, and hand off JSONL reports and onboarding progress. |

The separate `databricks-app-provisioning` skill creates apps and resources. Launchpad verifies its outputs. Both can be installed in the same harness. Provider CLIs and account access are needed only for the checks that use them.

## Install

Requires Node.js 20+ and a harness version supporting plugins and Agent Skills. No npm dependencies are required to use the plugin.

### Codex

Register this private GitHub repo as a marketplace, using your existing GitHub access:

```bash
codex plugin marketplace add rdelgd/fde-launchpad
codex plugin add fde-launchpad@servco-fde
```

If your Codex surface manages installs through its Plugins UI, register the marketplace and select **FDE Launchpad** there. Start a new session in the application repo and ask it to use `fde-onboarding`. CLI availability varies by installed version; use `codex plugin --help` to inspect it.

For local development, register the cloned repository root:

```bash
codex plugin marketplace add /absolute/path/to/fde-launchpad
```

### Claude Code

```bash
claude plugin marketplace add rdelgd/fde-launchpad
claude plugin install fde-launchpad@servco-fde
```

For a session using a local checkout:

```bash
claude --plugin-dir /absolute/path/to/fde-launchpad/plugins/fde-launchpad
```

Then invoke a workflow such as `/fde-launchpad:fde-provisioning-review` or ask for it in conversation.

### Other Agent Plugins clients

Load `plugins/fde-launchpad/`, the self-contained package containing `plugin.json` and `skills/`. The root manifest follows [Agent Plugins 1.0](https://agent-plugins.org/). Client-specific installation and permission controls still apply. Codex and Claude Code adapters use the same skill and runtime files.

See [installation and verification](docs/installation.md) for a first-run check and troubleshooting.

## An assessment in practice

1. Open the app repo and identify its commit, dirty state, and approved environment.
2. Run preflight; distinguish installed tools from authenticated access and deployment grants.
3. Review the applicable rules with the local agent. It inspects source and authorized metadata, records evidence, and uses `needs_review` when it cannot verify a check.
4. Generate separate provisioning and application-conformance JSONL reports.
5. Validate report structure and consistency with the local CLI.
6. Save immutable report snapshots under the application repo’s `.fde-launchpad/reports/`.
7. Review history and findings in the harness. Export JSONL, a remediation plan, or a handoff when needed.

A generated artifact, successful deployment, and release approval are different outcomes. Validation does not silently provision, deploy, grant access, or repair source. The agent must inspect scripts before running checks and follow the harness’s normal execution controls.

## Rules and evidence

- `rules/provisioning.json`: 20 checks, version `2026.12.01`, incorporating the November 30 REQ-1895 implementation table.
- `rules/conformance.json`: 21 application controls, version `2026.11`, referencing a pinned Metric View Hub commit.
- `rules/onboarding.json`: access, environment, and Databricks readiness checks.

Paths above are relative to `plugins/fde-launchpad/`.

Provisioning records use `check_id` and a stage; conformance records use `control_id`. Every report records project, commit, rule version, evidence, findings, and a summary. Existing check IDs remain stable.

A pass requires evidence. Partially implemented provisioning phases may produce `needs_review`; secret exposure is a failure. Runtime gates need runtime evidence, including current admin consent, deployment identity and actual app state. Historical ticket references are context to verify, not proof of current approval.

Report validation checks completeness and internal consistency. The agent and engineering reviewer remain responsible for the truth and adequacy of evidence.

## Local CLI

From the cloned repo root:

```bash
node plugins/fde-launchpad/bin/launchpad.mjs help
node plugins/fde-launchpad/bin/launchpad.mjs spec --kind provisioning
node plugins/fde-launchpad/bin/launchpad.mjs draft --repo /absolute/app --kind provisioning --out /absolute/app/provisioning-draft.jsonl
node plugins/fde-launchpad/bin/launchpad.mjs validate --file /absolute/app/provisioning-draft.jsonl
node plugins/fde-launchpad/bin/launchpad.mjs save --repo /absolute/app --file /absolute/app/provisioning-draft.jsonl
node plugins/fde-launchpad/bin/launchpad.mjs list --repo /absolute/app
```

A draft contains `not_run` checks; saving it records an unassessed report, not a pass. Use the corresponding review skill to fill findings and evidence. CLI exit codes: `0` success/valid structure, `1` invalid report, `2` usage or I/O error. A structurally valid report may contain failures.

Quote paths containing spaces. The same Node entrypoint works in PowerShell; use absolute Windows paths there. Output files are created exclusively and never overwrite existing files. Report IDs are SHA-256 content hashes. See the [execution contract](plugins/fde-launchpad/references/workflow.md) for all commands.

## Data and portability

Everything stays in the selected application repository unless the user separately shares an export. No automatic upload, telemetry, or server storage is configured.

Onboarding progress remains compatible with the former website’s JSONL format. Import it into a repo without an existing progress store; confirmations, notes, and participant IDs survive. Assessment reports and onboarding progress use separate formats.

Keep `.fde-launchpad/` out of application source control. Review exported reports before sharing them through an approved channel. Basic secret-pattern checks are a guard, not a guarantee that prose is sanitized.

## Repository

```text
plugins/fde-launchpad/  Portable plugin, harness adapters, skills, local CLI, rules
.agents/plugins/       Codex marketplace
.claude-plugin/        Claude Code marketplace
tests/                 Assessment, storage, migration, and CLI regression tests
scripts/               Package validation and release packaging
docs/                  Installation, migration, and historical context
legacy/sites/          Archived website / Worker source and build outputs
```

The deployed Sites website is historical and is not needed to use the plugin. The standalone Databricks app/MCP server direction has been superseded. [Migration notes](docs/plugin-migration.md) explain how the website’s functionality maps to the plugin.

## Development

```bash
npm test
npm run check
npm run package
```

Tests and manifest checks require no dependency installation. Packaging uses `tar` and writes `release/fde-launchpad-0.1.0.tar.gz`, containing only the plugin. Node tests cover both report kinds, missing and duplicate checks, version drift, summary validation, exceptions, secret-like input, path isolation, output protection, content-addressed storage, website progress migration, and CLI execution outside the plugin directory.

Actual skill reasoning still needs a dogfood run inside your installed harness against an application. Package/runtime tests do not prove model judgment or remote platform permissions.
