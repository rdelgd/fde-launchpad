# FDE engineering toolkit

| Tool | Purpose | Verification |
| --- | --- | --- |
| Terminal / PowerShell | Run local commands and inspect repo state | Confirm OS, shell, working directory, and execution permissions. |
| VS Code or approved editor | Read code, use source control, and work with the agent | Open the intended application folder. |
| Codex / Claude Code | Execute Launchpad skills inside the working repo | Confirm the skill was loaded and the agent can read the folder. |
| Node and package manager | Run local tools and app checks | Node.js 20+ for Launchpad; use the app's own pinned Node and npm/pnpm version for app checks. |
| Databricks CLI / Apps | Verify workspace identity, app resources and runtime | Explicitly select an approved workspace/profile; personal login does not prove deployment authority. |
| Azure CLI / Azure DevOps | Inspect repo permissions, PRs, variable groups, pipeline definitions and run results | Confirm organization, project and resource IDs; use approved read access. |
| Databricks docs / agent skills | Supply platform-specific guidance | Load installed skills; use a configured docs MCP or current official docs and record unavailable tooling. |

Installation or account setup is a separate action when needed. Do not print API keys or tokens, embed them in shell history, or paste them into chat.

Official starting points:
- VS Code: https://code.visualstudio.com/download
- Codex: https://developers.openai.com/codex/
- Claude Code: https://code.claude.com/docs/
- Databricks CLI: https://developers.databricks.com/docs/tools/databricks-cli
- Databricks agent skills: https://developers.databricks.com/docs/tools/ai-tools/agent-skills
- Databricks docs MCP: https://developers.databricks.com/docs/tools/ai-tools/docs-mcp-server
- Azure DevOps: https://dev.azure.com/
- Servco FDE provisioning resources: https://github.com/servco-fde/servco-fde-plugin

Use provider documentation for current install commands. A private repo link requires authorized access; do not assume it is installed.
