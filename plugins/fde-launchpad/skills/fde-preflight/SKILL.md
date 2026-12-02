---
name: fde-preflight
description: Verify the local coding harness, tool availability, selected repository, and explicit workspace identity before FDE application work.
---

Read ../../references/workflow.md and ../../references/toolkit.md.
Identify the absolute application directory. Run the local preflight CLI with --repo; it probes versions and Git state without writing. Inspect project package files and record the chosen package manager.
Distinguish missing tools from Windows command-shim failures; use the native terminal if the harness can safely verify them. Do not auto-install software.
Confirm the selected workspace URL, Databricks profile, Azure DevOps organization/project, and branch with the FDE. Use explicitly read-only authenticated queries where authorized, for example databricks current-user me with that exact profile. Avoid commands that output credentials.
Verify the provisioning skill/helper scripts, official Databricks skills, and any documentation MCP actually available in this harness.
Return local readiness separately from remote identity and deployment authority. Use pass/fail/needs_review/not_run, evidence, owner, blocker, next action. No live deployment check is inferred from CLI availability.
Save progress or a redacted preflight artifact only if requested.
