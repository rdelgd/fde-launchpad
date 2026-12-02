---
name: fde-onboarding
description: Guide an FDE through approved access, local tools, Databricks setup, and next verification steps; use for starting or resuming FDE onboarding.
---

Read ../../references/workflow.md and ../../references/toolkit.md. Load ../../rules/onboarding.json.
Ask whether the FDE is starting or resuming, identify the absolute application repo, and run progress-show if they want to resume existing local progress.
Walk through access, environment, and Databricks groups. Keep approval ownership explicit: TIS (Entra group/laptop), DVAA (workspace), App Dev (Azure DevOps and approved harness account). Accept Codex or Claude Code; OpenAI API access is relevant only when the chosen harness requires it.
Show a compact status table with evidence and blockers. An installed file does not prove the current agent loaded the skill. Documentation MCP is optional; record unavailable tooling and use official documentation. This plugin itself requires no remote MCP.
If asked to track progress, use progress-set with actual evidence; preserve imported website progress. Explain the local path.
Next select fde-preflight, fde-provisioning-review, or fde-conformance-review according to their task. Do not automatically provision resources.
