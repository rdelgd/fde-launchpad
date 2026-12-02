# FDE Launchpad

FDE Launchpad helps Servco Forward Deployed Engineers verify that the applications they build meet the organization’s engineering expectations.

The planned product is a **Databricks application with an MCP server that automatically validates FDE applications created using the `databricks-app-provisioning` agent skill**. It will give engineers and their agents a consistent answer to three questions:

- Were the expected application and infrastructure artifacts created correctly?
- Does the application conform to the required architecture, identity, data, and quality controls?
- What evidence, permissions, or deployment steps are still needed before the application can move forward?

The current Launchpad website provides the onboarding guide, verification rules, local agent prompts, and report viewer that establish the foundation for that service.

[Open FDE Launchpad](https://servco-fde-launchpad.servco.chatgpt.site/)

## Why this app exists

An agent can scaffold a repository, generate infrastructure configuration, and prepare deployment pipelines quickly. Those outputs still need verification.

A generated Entra registration template does not establish that the registration exists. A pipeline definition does not prove that a deployment ran. A successful personal login does not establish that the deployment identity has the required permissions.

Launchpad makes these distinctions explicit. It turns engineering expectations into versioned checks with identifiable evidence, findings, and next actions.

## Relationship to the provisioning skill

The provisioning skill creates and prepares FDE applications. Launchpad verifies the resulting artifacts and, when authorized evidence is available, their deployed configuration.

The validation model covers two complementary reviews:

| Review | What it evaluates |
| --- | --- |
| Provisioning verification | Azure DevOps repositories and protections, local AppKit scaffolding, delegated Entra Bicep, variable groups, pipeline configuration, PR handoff, and administrator requirements. |
| Application conformance | Application structure, runtime configuration, identity, secret handling, governed data access, application state, API behavior, tests, and operations. |

Metric View Hub supplies concrete reference patterns for application conformance. Applications may differ in functionality and implementation when they preserve the controls’ intent and provide supporting evidence.

## Planned Databricks experience

An FDE or their agent will request an assessment of a specific application and commit through the Databricks app or its MCP tools.

The intended service will:

1. Select the applicable versioned verification rules.
2. Obtain application evidence through an explicitly authorized access path.
3. Run the checks supported by that evidence.
4. Distinguish confirmed failures from checks that need additional evidence or access.
5. Produce findings with stable check IDs, evidence references, owners, and next actions.
6. Make the assessment available to the FDE and their agent, including a portable JSONL export.

Repository access, evidence transfer, execution location, service identity, authentication, and report storage for the Databricks service remain design decisions. The current local assessment model is the starting point; moving validation into Databricks must make any new access boundary explicit.

## Verify each stage independently

Provisioning readiness and deployment readiness are separate outcomes.

| Stage | Evidence |
| --- | --- |
| Scaffold | Repository and branch policies, application files, Bicep, variable declarations, pipeline YAML and definitions, and handoff documentation. |
| Runtime | Administrator grants, infrastructure run results, actual Entra registration, deployment identity, workspace authorization, deployed commit, app URL, and redirect URIs. |
| Deferred scope | Requirements outside the current delegated-permission provisioning path, including app-only credentials and Key Vault integration. |

The provisioning contract currently defines **20 checks**: twelve for scaffold outputs (including partially implemented phases), seven for administrator/runtime gates, and one for deferred scope. Contract version `2026.12.01` reflects the November 30 implementation update and its admin-consent blocker, HELP-71482. Its implementation labels reflect the provisioning workflow reported in [REQ-1895](https://servco.atlassian.net/browse/REQ-1895); they do not automatically mark any individual application as passing.

The separate application conformance specification currently defines **21 controls** against a pinned Metric View Hub reference commit.

## What works today

The current implementation is hosted on ChatGPT Sites as a Cloudflare Worker application. FDEs can:

1. Follow the access, environment, and Databricks setup guide.
2. Download the provisioning verification rules or application conformance specification.
3. Run the supplied assessment prompt in Codex with the application repository open locally.
4. Record provisioning evidence and unresolved runtime gates.
5. Generate an application conformance JSONL report locally.
6. Import the conformance report into Launchpad to check its structure, review status counts and blockers, and download it.
7. Save and share onboarding progress through a separate JSONL progress file.

The provisioning rules JSON, application conformance JSONL, and onboarding progress JSONL serve different purposes. The current conformance viewer does not import arbitrary provisioning results as conformance reports.

The Databricks application and its automatic validation service are planned; this repository currently contains the Sites implementation and the starting verification contract.

## Assessment principles

- A pass requires evidence for the assessed application, commit, and environment.
- Missing access or unavailable runtime evidence should remain visible as `needs_review` or `not_run`.
- Provisioning checks distinguish generated configuration from successful execution.
- Assessments inspect and report; provisioning, permission changes, pipeline execution, and deployment are separate actions.
- The current workflow keeps source inspection and command execution in the FDE’s local environment.
- Reports use concise evidence references and redacted outcomes. Credentials and secrets must not enter reports.
- Conformance results support engineering review. They do not grant security approval or production release authorization.

## Current integration constraint

The Sites backend includes MCP report tools and D1 storage, but its private plugin has not been provisioned because of workspace permission restrictions encountered during dogfooding. The published user workflow therefore uses local assessment and browser import.

This limitation concerns the current Sites integration. The planned Databricks app/MCP server will need its own verified hosting, identity, authorization, and connection design.

## Repository guide

| Path | Purpose |
| --- | --- |
| `site/app.js` | Onboarding, provisioning verification, local assessment prompts, and report review UI. |
| `site/provisioning-verification.json` | Versioned provisioning checks and expected evidence; starting contract for the planned validator. |
| `site/conformance-spec.js` | Application conformance controls, report rules, and pinned Metric View Hub reference. |
| `site/progress-store.js` | JSONL onboarding progress format and normalization. |
| `worker/index.js` | Sites Worker routes, MCP tools, and report APIs. |
| `drizzle/` | D1 report-storage migration. |
| `scripts/` | Build and verification scripts. |
| `site/toolkit/` | Screenshots used in the FDE toolkit guide. |
| `site/FDE-Launchpad.html` | Generated portable HTML application. |
| `dist/` | Generated Sites deployment output. |
| `docs/seed.md` | Historical project context and the reasoning behind the conformance pivot. |

## Build and verify the current implementation

Run from the repository root with Node.js:

```bash
node scripts/build-portable.cjs
node scripts/check-provisioning.cjs
node scripts/check-progress.cjs
node scripts/check-local-save.cjs
node scripts/build-worker.cjs
node scripts/validate-worker.cjs
node scripts/check-worker-mcp.mjs
```

Build the portable app before building the Worker so its embedded downloadable HTML is current. Sites hosting configuration lives in `.openai/hosting.json`.

## Next development milestone

Turn the documented verification contract into executable checks within a Databricks app/MCP server. Establish the authorized evidence inputs and execution model, implement the checks with repeatable fixtures, and dogfood against Metric View Hub and applications generated by the provisioning skill.

The goal is a reusable validation service for FDE applications, with findings that an engineer or agent can inspect, act on, and verify again.
