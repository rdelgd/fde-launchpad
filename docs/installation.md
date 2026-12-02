# Installation and first-run verification

Use the commands in the root README for your harness. This is a private Git-backed plugin; the harness must have authorized access to the repository. Do not paste credentials into chat or add raw Site MCP URLs.

The repository is a marketplace. The installable package is plugins/fde-launchpad/. The portable manifest is plugin.json; Codex and Claude Code compatibility manifests are included inside the package. Five skills are discovered from skills/.

## Verify the package before installing

From the repository root run:

```bash
npm test
npm run check
```

For Claude Code, when its CLI is installed:

```bash
claude plugin validate ./plugins/fde-launchpad
claude plugin validate .
```

These check package loading, not whether the assessment evidence is correct.

## Verify the installed skill

Start a fresh session in a test application repository. Ask:

> Use FDE Launchpad’s fde-preflight skill. Identify the installed skill location and list its five workflows. Read the bundled provisioning specification and return its version, check count, and source comment ID. Run only the local version/Git preflight. Do not change project files or contact cloud resources.

Expected: version 2026.12.01, 20 provisioning checks, source comment 327210; the agent identifies your actual working directory. Conformance has 21 controls at version 2026.11. Missing tool versions are reported, not assumed to pass.

Then ask for a provisioning draft and validation in a new temporary output file. Expect all checks not_run and verdict needs_review. This confirms local runtime use without pretending an assessment has been completed.

## If a skill is unavailable

Confirm the plugin is installed and enabled, private repo access works, and the client supports the selected manifest. Start a new session after installation or updates. On Claude Code local sessions, --plugin-dir points to the plugin folder, not the marketplace root. In Codex use its Plugins UI or codex plugin list --available --json and inspect the marketplace registration.

A root plugin.json alone does not imply every harness can install the portable format without an adapter. Claude Code uses the included .claude-plugin/plugin.json. No MCP or OAuth registration is involved.

## External tools

Local report tooling uses Node.js 20+ only. Remote verification uses your harness’s existing approved integrations or provider CLIs. The preflight reads versions and Git state but does not authenticate, select a cloud profile, run deployments, or install tools.

This repository's automated suite exercises the CLI and package layout. A successful install and skill invocation in each target client must still be verified on the FDE’s machine; do not equate schema checks with a completed native-client dogfood run.
