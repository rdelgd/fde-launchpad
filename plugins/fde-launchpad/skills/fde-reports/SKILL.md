---
name: fde-reports
description: Validate, save, list, review, export, or hand off local FDE JSONL assessments and onboarding progress.
---

Read ../../references/workflow.md. Identify the absolute application repo and whether this is a provisioning report, conformance report, or onboarding progress.
Use validate on assessment JSONL. Preserve evidence: do not change fail/needs_review to pass just to satisfy validation. Explain missing/duplicate IDs, versions, summary errors, or credential-like fields and fix report structure only when requested.
Use save for a requested local report import. It validates and records an immutable content-addressed snapshot under .fde-launchpad/reports; return its full ID and path. list and show provide the harness-native report viewer. Present counts and findings with owners and next actions.
Export uses --out to a new file and never overwrites existing files. No transmission happens. Ask for an explicit authorized destination before any separate external sharing.
Use progress-import for a website progress JSONL in a repo without a local progress store. Existing history must not be replaced. progress-show, progress-set, and progress-export preserve the website-compatible format.
Use artifact --name remediation or handoff for templates, then fill with actual evidence. A new assessment after fixes gets a new report ID. Release approval is not inferred from assessment status.
