# Plugin refactor

FDE Launchpad is now a local agent plugin. The user chose a coding harness as the work surface instead of a standalone Databricks app.

| Former website function | Plugin equivalent |
| --- | --- |
| Toolkit and onboarding pages | fde-onboarding + bundled toolkit/reference guide |
| Agent preflight prompt | fde-preflight + local version/Git probes |
| Provisioning verification table | fde-provisioning-review + bundled 20-check JSON contract |
| Metric View Hub conformance | fde-conformance-review + bundled pinned 21-control specification |
| Browser JSONL viewer | CLI validate/list/show and agent-rendered findings |
| Upload / submission concept | Explicit local save; no external transmission |
| Hosted history and returned report links | Immutable repo-local JSONL snapshots and content hashes |
| Local progress and sharing | Compatible progress import, append, show, export |
| Artifact library | Spec exports and remediation/handoff templates |

The plugin uses the harness’s file/shell facilities. An MCP server is optional in the Agent Plugins format and is not needed for these local workflows. There is no hidden dependency on the Sites plugin or its failed OAuth path.

The implementation separates deterministic report checks from semantic assessment. The local CLI validates schema/control coverage, summary consistency and storage invariants; the agent inspects the actual app and collects evidence. It does not claim automated cloud permission verification when those APIs are unavailable.

## Compatibility and preserved evidence

The original provisioning and conformance IDs, rule versions, and reference commit are retained. Progress imports preserve version-1 website JSONL records and confirmations. Assessment validators are stricter than the historical website: duplicate IDs, missing evidence, invalid exception references and inconsistent summaries are rejected. Report these issues when importing an older assessment; do not change its engineering verdict merely to pass validation.

legacy/sites/ preserves the original website, Worker, D1 migration, screenshots, and generated bundles. Its .openai/hosting.json describes the historical Sites project. It is not a hosting manifest for the plugin. Its historical README is docs/history/standalone-app-readme.md. docs/seed.md remains historical conversation context, not the current architecture.

No request was made to take the deployed site offline, so refactoring this repository does not unpublish it. Future development starts with the plugin package.

## Boundaries

No third-party software, cloud resources, access grants, or deployment changes occur on plugin install. Reports remain local. The skill does not replace the app provisioning skill, TIS consent, DVAA workspace authorization, App Dev contribution grants, or release review.
