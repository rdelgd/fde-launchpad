---
name: fde-provisioning-review
description: Assess outputs of the FDE app provisioning skill against the versioned Azure DevOps, AppKit, Entra, and pipeline verification contract.
---

Read ../../references/workflow.md and the complete ../../rules/provisioning.json.
Confirm the application repo/commit and approved cloud targets. Run draft with --kind provisioning and --out pointing to an explicit new report file in the repo.
Evaluate all 20 rules. Use the harness to inspect files and authorized integrations for remote metadata. Distinguish Azure DevOps security permissions from branch policies, variable-group pipeline use from Administrator grants, YAML definitions from executions, and placeholders from live registrations. PR policy bypass is fail.
Read phase-specific implementation notes. Partially implemented auth configuration missing due to the unfinished helper is needs_review, with the pending skill work as next action. Any discovered secret exposure is fail; never copy the value.
Inspect all five expected .env.example keys and matching app.yaml placeholders. Record Windows npm script compatibility when applicable. Confirm current TIS consent evidence before treating an infra run as available; HELP-71482 is the historical reference.
Evaluate runtime checks independently, including redirect URI match and Entra sign-in enforcement. If an approved manual auth gate exists, reference its conformance evidence. Do not queue pipelines, create resources, or execute a deployment to obtain evidence.
Complete the JSONL evidence and summary, run validate until structurally valid, and explain all unresolved findings. A valid report can still contain failures.
When requested, save the report locally and return its ID/path. Use fde-reports to review history or prepare remediation. Never silently submit to a server.
