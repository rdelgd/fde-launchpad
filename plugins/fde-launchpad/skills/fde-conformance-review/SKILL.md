---
name: fde-conformance-review
description: Review a Databricks application's code and tests against the pinned Metric View Hub reference and 21 FDE conformance controls.
---

Read ../../references/workflow.md and the complete ../../rules/conformance.json.
Confirm local repo/commit, dirty state, approved workspace/profile, and the pinned reference commit. Retrieve reference code only through authorized local files or a user-approved repository integration if the control needs it.
Run draft with --kind conformance and --out for an explicit new JSONL file.
Evaluate every control, citing file paths/line ranges, concise findings, and safe command results. Read scripts before executing repository-defined checks, honor harness controls, and do not install dependencies or change tracked output without authorization.
Check identity, server-side secrets, governed read/app-state boundaries, API authorization/validation, concurrency, quality gates, and recovery as defined by the controls. Treat alternatives according to their intent; Metric View Hub is not a cloning target.
Record unavailable runtime evidence as needs_review/not_run. not_applicable needs a rationale; accepted_exception needs an owner, rationale, and approval reference in a linked exception record.
Populate all records and computed summary, run validate, and present the verdict, counts, unresolved blockers, and limitations. Report structural validity separately from conformance.
When requested, save the report with the local CLI and return the ID/path. Fixes and releases remain separate actions.
