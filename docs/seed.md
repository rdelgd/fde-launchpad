# FDE Launchpad — Project Seed and Conversation Handoff

**Status date:** November 23, 2026 (HST)  
**Site:** https://servco-fde-launchpad.servco.chatgpt.site/  
**Site project:** `appgprj_6ada856fe518819199ccacdb43a63b9e`  
**Repository:** https://github.com/rdelgd/fde-launchpad

## Purpose

FDE Launchpad began as an onboarding and artifact hub for new Servco Forward Deployed Engineer cohorts. Its original central exercise was to help an FDE prepare their environment and build a small Databricks TODO application using Servco-approved tools, access paths, and development practices.

Through iteration, the stronger purpose became clear: Launchpad should be the conformance authority for Servco Databricks applications. Instead of asking every FDE to build the same sample application, it should help an FDE evaluate their actual application against a versioned standard, using Metric View Hub as the reference implementation.

The current product direction is therefore:

> Keep application code and repository access local to the FDE. Publish an authoritative, versioned conformance specification through Launchpad. Let a local coding agent assess the repository, generate a portable JSONL evidence report, and let the FDE inspect that report in Launchpad.

## Initial onboarding scope

The earlier Launchpad experience organized the practical steps needed before an FDE could build:

- Entra ID group access approved by TIS
- Databricks access approved by DVAA
- Laptop administrator access approved by TIS
- Azure DevOps access approved by App Dev
- OpenAI API access approved by App Dev
- VS Code, Node.js, npm, and the Codex extension
- Servco FDE plugin installation and onboarding
- Databricks CLI, DevHub, Databricks Apps, and related engineering resources

GitHub was removed from the formal approval checklist, although GitHub remains relevant for selected reference code and personal development mirrors.

The interface was repeatedly refined to use Servco styling, readable typography, black code blocks with copy controls, responsive navigation, and richer toolkit sections. The toolkit became the most visually detailed part of the site, using screenshots for each tool. A specific sequencing decision placed the Visual Studio Code download screenshot before the IDE screenshot.

The Launchpad also adopted a local-first progress model. User progress and notes can be represented as JSONL, exported, and reopened without requiring Launchpad to become the authoritative system of record.

## Pivot from “build a TODO app” to conformance verification

The TODO exercise was ultimately too generic. The conversation shifted toward a more valuable question:

> Can an FDE verify that their own Databricks application conforms to Servco’s application patterns, using Metric View Hub as a concrete reference implementation?

The first design considered allowing an FDE to paste a GitHub or Azure DevOps repository URL into Launchpad. Launchpad would read the repository, run checks, and export JSONL. That approach introduced an unnecessary trust boundary:

- Launchpad would need repository credentials or provider integrations.
- Private repository authorization would become a platform dependency.
- Source code could cross into the hosted Site unnecessarily.
- GitHub and Azure DevOps would require different integration and policy paths.
- The Site would become responsible for executing repository-aware tooling.

The stronger architecture moved repository access back to the FDE’s local agent.

## Trust-boundary decision

The intended responsibilities are now separated deliberately.

### Launchpad owns

- The versioned conformance specification
- Control definitions and severities
- Evidence requirements
- Accepted alternatives
- The pinned Metric View Hub reference commit
- The JSONL report schema
- Browser-side JSONL validation and review
- Documentation explaining how to interpret findings

### The local agent owns

- Access to the FDE’s repository
- File and configuration inspection
- Running existing repository-defined checks
- Explicitly read-only Databricks commands
- Evidence collection
- Findings and remediation
- JSONL report generation

### Launchpad should not require

- Repository credentials
- Source-code upload
- Direct GitHub or Azure DevOps access
- Databricks tokens or profiles
- Permission to deploy or modify the assessed application

Evidence should use concise file paths, line ranges, redacted command outcomes, hashes, findings, and remediation—not wholesale source-code contents.

## Conformance model

The current specification is implemented in `site/conformance-spec.js`.

Key characteristics:

- Specification version: `2026.11`
- Profile: Databricks application
- Reference implementation: Metric View Hub
- Pinned reference commit: `29681973b275f2a642ee174a0909d6c75207cc26`
- Control count: 21
- Output format: UTF-8 JSONL
- Report format identifier: `fde-conformance-report`

The controls span platform structure, identity, governed data access, app-owned state, configuration, quality, deployment, and operational readiness.

Supported statuses include:

- `pass`
- `fail`
- `needs_review`
- `not_applicable`
- `accepted_exception`
- `not_run`

A passing control requires evidence. An accepted exception requires an exception reference. When verification cannot be performed safely, the correct result is `needs_review`, not an assumed pass.

A complete report contains:

1. One assessment record
2. One record for every conformance control
3. Zero or more command records
4. Zero or more exception records
5. One summary record

## Intended MCP-assisted workflow

A more automated experience was implemented and tested:

1. The agent retrieves the current specification and canonical instructions.
2. It assesses the local repository.
3. It validates the generated JSONL.
4. It shows the FDE the verdict, counts, unresolved blockers, and the exact report contents that would be transmitted.
5. It waits for explicit consent.
6. It submits only the sanitized JSONL report.
7. Launchpad stores the report under the authenticated FDE and returns an assessment link.

The backend includes MCP tools for:

- Retrieving the specification
- Retrieving individual control details
- Retrieving canonical agent instructions
- Validating a report
- Submitting a report
- Listing the authenticated FDE’s reports
- Retrieving one owned report

A D1 database migration creates the `conformance_reports` table. Stored records are scoped by the authenticated Site user ID. Submission rejects invalid reports, oversized stored reports, and credential-like fields. The implementation never requests repository source.

## Dogfooding findings and Sites platform constraint

Metric View Hub was selected as the first dogfood target because it is the reference implementation. The expectation was not necessarily a perfect score: runtime identity, deployed permissions, production configuration, and other checks may legitimately require review even when structural patterns are present.

The MCP onboarding flow exposed a platform constraint.

An attempt to add the raw Site MCP URL with:

```bash
codex mcp add fde-launchpad --url https://servco-fde-launchpad.servco.chatgpt.site/mcp
```

failed because the Site authorization service does not support Codex dynamic client registration for that route.

The correct Sites architecture is for publication to provision a canonical private plugin that carries the Site’s MCP tools into ChatGPT and Codex. However, no FDE Launchpad plugin appeared under **Plugins → Personal → Created by you**, and Site metadata did not return a plugin ID.

The deployment warning identified the exact blocker: workspace permissions prevent Site plugin creation. A workspace administrator must grant the Site owner:

- Use plugins
- Upload plugins
- Create plugins with MCPs

After those permissions are granted, the Site owner must publish a new Site version to trigger plugin provisioning.

## Currently supported workflow

Until the workspace permissions and private plugin are available, the **Verify app conformance** page intentionally presents only the workflow that works on the Sites platform today:

1. Download the versioned conformance specification from Launchpad.
2. Make the specification available to Codex inside the application repository.
3. Copy the local-only assessment prompt.
4. Let Codex inspect the repository and run safe local checks.
5. Generate `fde-conformance-<project>-<commit>.jsonl`.
6. Import that JSONL into Launchpad’s browser-based report viewer.
7. Review schema validity, status counts, warnings, and unresolved blockers.

The visible page no longer claims that FDEs can currently:

- Install or connect an FDE Launchpad plugin
- Verify MCP access
- Submit reports through an agent
- Receive persistent report history
- Open a returned assessment link

Those backend capabilities remain in the code so the richer workflow can be restored after the platform permissions are resolved. The UI does not advertise them as currently available.

## Current implementation

The Site is a Cloudflare Worker ES module with embedded frontend assets.

Important paths:

- `.openai/hosting.json` — Sites identity, MCP capability, and D1 binding
- `worker/index.js` — Worker routes, MCP tools, report validation, and assessment APIs
- `site/app.js` — Launchpad application behavior
- `site/style.css` — primary visual system
- `site/conformance-spec.js` — versioned conformance controls and report schema
- `drizzle/0000_conformance_reports.sql` — D1 report-storage migration
- `scripts/build-worker.cjs` — Worker asset build
- `scripts/check-worker-mcp.mjs` — MCP, validation, ownership, API, and secret-field tests
- `site/toolkit/` — toolkit screenshots
- `site/FDE-Launchpad.html` — self-contained portable build
- `dist/` — deployable Worker output

The validation suite covers:

- JSONL round trips
- Local progress state
- Sequential local-file writes
- Worker syntax and embedded assets
- Hosting manifest configuration
- Specification and control count
- MCP tool discovery
- Valid and invalid reports
- User-scoped report storage and retrieval
- Browser assessment APIs
- Credential-like field rejection

## Repository mirroring

The current Launchpad source was mirrored to the private GitHub repository:

https://github.com/rdelgd/fde-launchpad

The mirror includes all 29 tracked files, including generated deployment output and toolkit screenshots. The GitHub integration transferred the complete current snapshot, not the original 28-commit history from the Sites-hosted source repository.

## Product principles established through the conversation

1. **Keep code local by default.** Repository URLs are not worth crossing the trust boundary when the FDE already has a repository-aware agent.
2. **Use Metric View Hub as a reference, not a clone target.** Alternative designs are acceptable when they preserve the control’s intent and include evidence.
3. **Require evidence for conformance.** Structural resemblance alone is insufficient.
4. **Prefer `needs_review` to false confidence.** Runtime and permission checks must not be invented.
5. **Separate assessment from approval.** Conformance evidence does not replace Servco security, access, data, or release approval.
6. **Require explicit consent before transmission.** If agent submission is restored, the FDE must see exactly what will be sent.
7. **Do not advertise unavailable platform capabilities.** The live UX should match what Sites can actually support.
8. **Keep JSONL portable.** The report should work as a local artifact even when hosted integration is unavailable.
9. **Dogfood against the reference implementation first.** Unexpected results may identify problems in the app, the specification, or the platform workflow.

## Recommended next steps

1. Request the three workspace plugin permissions for the Site owner.
2. Republish FDE Launchpad and verify that a canonical private plugin ID is returned.
3. Confirm the plugin appears under **Created by you** and is available in a fresh Codex session.
4. Re-run the read-only MCP preflight against Metric View Hub.
5. Restore the consented submission and persistent-history UI only after end-to-end verification succeeds.
6. Complete the local JSONL dogfood run regardless of the plugin timeline.
7. Review every unexpected Metric View Hub finding to decide whether it represents:
   - an application defect,
   - a missing or overly strict conformance control,
   - an accepted alternative,
   - or evidence that requires runtime verification.
8. Decide whether the GitHub mirror should become the durable development source or remain a snapshot of the Sites-managed source.
