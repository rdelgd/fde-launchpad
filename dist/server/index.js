import { ASSETS } from "./assets.js";
import { SPEC } from "./spec.js";

const MCP_VERSION = "2026-07-28";
const jsonHeaders = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "private, no-store",
  "x-content-type-options": "nosniff",
};

const json = (value, status = 200) => new Response(JSON.stringify(value), { status, headers: jsonHeaders });

function assetResponse(pathname) {
  const key = pathname === "/" ? "/index.html" : pathname;
  const asset = ASSETS[key];
  if (!asset) return null;
  const body = asset.encoding === "base64"
    ? Uint8Array.from(atob(asset.body), (character) => character.charCodeAt(0))
    : asset.body;
  return new Response(body, {
    headers: {
      "content-type": asset.type,
      "cache-control": key === "/index.html" ? "no-cache" : "public, max-age=300",
      "x-content-type-options": "nosniff",
    },
  });
}

function controls() {
  return SPEC.dimensions.flatMap((dimension) =>
    dimension.controls.map((control) => ({
      ...control,
      dimension: dimension.id,
      dimensionTitle: dimension.title,
      dimensionIntent: dimension.intent,
    }))
  );
}

function agentInstructions(origin) {
  return `# Servco FDE application conformance assessment

Assess the application in the currently open local repository against FDE Launchpad specification ${SPEC.specVersion}.

Authoritative specification: ${origin}/conformance/spec.json
Reference implementation: ${SPEC.reference.url}

## Trust boundary

- Read the application repository only through the local development environment.
- Do not send repository contents, credentials, or secret values to FDE Launchpad.
- Do not deploy, provision resources, change access, or mutate shared systems.
- Do not modify tracked source files during the assessment.
- Do not install or update dependencies without explicit FDE authorization.

## Procedure

1. Record the local project name, current branch, and commit SHA. A remote repository URL is optional.
2. Load the complete conformance specification and evaluate every control.
3. Inspect local files and configuration. Cite file paths and line ranges rather than copying source.
4. Run only existing repository-defined checks and explicitly read-only Databricks commands. Record command, exit code, duration, and a redacted summary.
5. Use only these statuses: ${SPEC.statuses.join(", ")}.
6. A pass requires evidence. Use needs_review when safe verification is unavailable. Use accepted_exception only when an owner, rationale, and approval reference are recorded.
7. Produce UTF-8 JSONL named fde-conformance-<project>-<commit>.jsonl.
8. Include one assessment record, one control record for every control, zero or more command and exception records, and one summary record.
9. Validate every record locally against the report rules in the specification.
10. Show the FDE the verdict, counts, blockers, and local output path.
11. Do not upload or submit the report. The FDE will import the JSONL into Launchpad in their browser.

The JSONL report must contain evidence, outcomes, and remediation—not credentials or wholesale source code.`;
}

function parseReport(reportJsonl) {
  if (typeof reportJsonl !== "string") throw new Error("report_jsonl must be a string.");
  if (new TextEncoder().encode(reportJsonl).length > 5 * 1024 * 1024) throw new Error("The report must be 5 MB or smaller.");
  const lines = reportJsonl.replace(/^\uFEFF/, "").split(/\r?\n/).filter((line) => line.trim());
  if (!lines.length) throw new Error("The report is empty.");
  if (lines.length > 5000) throw new Error("The report contains too many records.");
  const records = lines.map((line, index) => {
    try {
      const record = JSON.parse(line);
      if (!record || typeof record !== "object" || Array.isArray(record)) throw new Error();
      return record;
    } catch {
      throw new Error(`Invalid JSON object on line ${index + 1}.`);
    }
  });
  return records;
}

function validateReport(reportJsonl) {
  const records = parseReport(reportJsonl);
  const knownControls = new Map(controls().map((control) => [control.id, control]));
  const errors = [];
  const warnings = [];
  const counts = Object.fromEntries(SPEC.statuses.map((status) => [status, 0]));
  const seenControls = new Set();
  const typeCounts = {};

  records.forEach((record, index) => {
    const line = index + 1;
    typeCounts[record.type] = (typeCounts[record.type] || 0) + 1;
    if (record.format !== SPEC.reportSchema.format) errors.push(`Line ${line}: unsupported format.`);
    if (String(record.schema_version || record.schemaVersion || "") !== SPEC.reportSchema.schemaVersion) errors.push(`Line ${line}: unsupported schema version.`);
    if (!SPEC.reportSchema.recordTypes.includes(record.type)) warnings.push(`Line ${line}: unrecognized record type ${String(record.type)}.`);
    if (record.type === "control") {
      if (!knownControls.has(record.control_id)) errors.push(`Line ${line}: unknown control_id ${String(record.control_id)}.`);
      else seenControls.add(record.control_id);
      if (!SPEC.statuses.includes(record.status)) errors.push(`Line ${line}: invalid control status.`);
      else counts[record.status]++;
      if (record.status === "pass" && (!Array.isArray(record.evidence) || record.evidence.length === 0)) errors.push(`Line ${line}: pass requires evidence.`);
      if (record.status === "accepted_exception" && !record.exception_id) errors.push(`Line ${line}: accepted_exception requires exception_id.`);
    }
  });

  for (const type of ["assessment", "summary"]) {
    if ((typeCounts[type] || 0) !== 1) errors.push(`Report must contain exactly one ${type} record.`);
  }
  for (const control of knownControls.values()) {
    if (!seenControls.has(control.id)) errors.push(`Missing control record: ${control.id}.`);
  }
  if (!typeCounts.command) warnings.push("No command execution records were supplied.");
  return {
    valid: errors.length === 0,
    specVersion: SPEC.specVersion,
    recordCount: records.length,
    controlCount: seenControls.size,
    expectedControlCount: knownControls.size,
    counts,
    errors: errors.slice(0, 100),
    warnings: warnings.slice(0, 100),
  };
}

function requestUserId(request) {
  const userId = request.headers.get("oai-authenticated-user-id");
  if (!userId) throw new Error("Authenticated user identity is required.");
  return userId;
}

function requireDatabase(env) {
  if (!env?.DB) throw new Error("Conformance report storage is unavailable.");
  return env.DB;
}

function containsSensitiveKey(value) {
  if (!value || typeof value !== "object") return false;
  if (Array.isArray(value)) return value.some(containsSensitiveKey);
  return Object.entries(value).some(([key, child]) =>
    /password|access[_-]?token|refresh[_-]?token|authorization|api[_-]?key|credential|secret[_-]?value/i.test(key) || containsSensitiveKey(child)
  );
}

function reportMetadata(reportJsonl) {
  const records = parseReport(reportJsonl);
  if (records.some(containsSensitiveKey)) throw new Error("The report contains a credential-like field. Remove secrets and validate again.");
  const assessment = records.find((record) => record.type === "assessment") || {};
  const summary = records.find((record) => record.type === "summary") || {};
  const projectName = String(assessment.project || assessment.application || "").trim().slice(0, 200);
  const commitSha = String(assessment.commit || assessment.commit_sha || "").trim().slice(0, 100);
  if (!projectName) throw new Error("The assessment record must include project.");
  if (!commitSha) throw new Error("The assessment record must include commit.");
  return { records, assessment, summary, projectName, commitSha, verdict: String(summary.verdict || "needs_review").slice(0, 100) };
}

async function submitReport(reportJsonl, request, env) {
  if (new TextEncoder().encode(String(reportJsonl || "")).length > 1024 * 1024) {
    return toolError("Stored reports must be 1 MB or smaller. Keep evidence concise and do not include source-code contents.");
  }
  const validation = validateReport(reportJsonl);
  if (!validation.valid) return toolError("The report is invalid: " + validation.errors.join(" "));
  const metadata = reportMetadata(reportJsonl);
  const userId = requestUserId(request);
  const db = requireDatabase(env);
  const id = crypto.randomUUID();
  const timestamp = new Date().toISOString();
  await db.prepare("INSERT INTO conformance_reports (id, user_id, project_name, commit_sha, spec_version, verdict, report_jsonl, validation_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(id, userId, metadata.projectName, metadata.commitSha, SPEC.specVersion, metadata.verdict, reportJsonl, JSON.stringify(validation), timestamp, timestamp)
    .run();
  const origin = new URL(request.url).origin;
  return toolResult({
    assessment_id: id,
    project: metadata.projectName,
    commit: metadata.commitSha,
    verdict: metadata.verdict,
    counts: validation.counts,
    submitted_at: timestamp,
    report_url: origin + "/?assessment=" + encodeURIComponent(id) + "#build",
    stored_content: "Validated JSONL conformance report only; repository source and credentials were not requested.",
  });
}

async function listReports(request, env, limit = 10) {
  const userId = requestUserId(request);
  const db = requireDatabase(env);
  const bounded = Math.max(1, Math.min(Number(limit) || 10, 20));
  const result = await db.prepare("SELECT id, project_name, commit_sha, spec_version, verdict, created_at, updated_at FROM conformance_reports WHERE user_id = ? ORDER BY updated_at DESC LIMIT ?")
    .bind(userId, bounded)
    .all();
  return result.results || [];
}

async function getReport(assessmentId, request, env) {
  const userId = requestUserId(request);
  const db = requireDatabase(env);
  const id = String(assessmentId || "");
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  return db.prepare("SELECT id, project_name, commit_sha, spec_version, verdict, report_jsonl, validation_json, created_at, updated_at FROM conformance_reports WHERE id = ? AND user_id = ?")
    .bind(id, userId)
    .first();
}

const tools = [
  {
    name: "get_conformance_spec",
    description: "Return the authoritative, versioned Servco FDE Databricks App conformance specification. Repository access remains local to the caller.",
    inputSchema: {
      type: "object",
      properties: { profile: { type: "string", enum: ["databricks-app"] } },
      additionalProperties: false,
    },
  },
  {
    name: "get_control_details",
    description: "Return one conformance control, its severity, evidence requirements, automated checks, and acceptable alternatives.",
    inputSchema: {
      type: "object",
      properties: { control_id: { type: "string", minLength: 1, maxLength: 100 } },
      required: ["control_id"],
      additionalProperties: false,
    },
  },
  {
    name: "get_agent_instructions",
    description: "Return the canonical instructions for a local agent to assess an application and create a portable JSONL report.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "validate_conformance_report",
    description: "Validate a JSONL conformance report against the current schema and control set without reading or receiving repository source code.",
    inputSchema: {
      type: "object",
      properties: { report_jsonl: { type: "string", minLength: 1, maxLength: 5242880 } },
      required: ["report_jsonl"],
      additionalProperties: false,
    },
  },
  {
    name: "submit_conformance_report",
    description: "After the FDE has reviewed and confirmed submission, store a valid sanitized JSONL conformance report for that authenticated FDE and return its Launchpad assessment link. This transmits the report, not repository source code.",
    inputSchema: {
      type: "object",
      properties: { report_jsonl: { type: "string", minLength: 1, maxLength: 1048576 } },
      required: ["report_jsonl"],
      additionalProperties: false,
    },
  },
  {
    name: "get_my_conformance_reports",
    description: "List the authenticated FDE's recent stored conformance assessments without returning report contents.",
    inputSchema: {
      type: "object",
      properties: { limit: { type: "integer", minimum: 1, maximum: 20 } },
      additionalProperties: false,
    },
  },
  {
    name: "get_conformance_report",
    description: "Return one stored JSONL conformance report owned by the authenticated FDE.",
    inputSchema: {
      type: "object",
      properties: { assessment_id: { type: "string", minLength: 36, maxLength: 36 } },
      required: ["assessment_id"],
      additionalProperties: false,
    },
  },
];

function toolResult(data) {
  return {
    content: [{ type: "text", text: JSON.stringify(data) }],
    structuredContent: data,
    isError: false,
  };
}

function toolError(message) {
  return {
    content: [{ type: "text", text: message }],
    isError: true,
  };
}

async function callTool(name, args, request, env) {
  if (!args || typeof args !== "object" || Array.isArray(args)) return toolError("Tool arguments must be an object.");
  if (name === "get_conformance_spec") {
    if (args.profile && args.profile !== "databricks-app") return toolError("Unsupported conformance profile.");
    return toolResult(SPEC);
  }
  if (name === "get_control_details") {
    const control = controls().find((item) => item.id === args.control_id);
    return control ? toolResult(control) : toolError("Unknown control_id.");
  }
  if (name === "get_agent_instructions") return toolResult({ specVersion: SPEC.specVersion, instructions: agentInstructions(new URL(request.url).origin) });
  if (name === "validate_conformance_report") {
    try {
      return toolResult(validateReport(args.report_jsonl));
    } catch (error) {
      return toolError(error.message || "Report validation failed.");
    }
  }
  if (name === "submit_conformance_report") {
    try {
      return await submitReport(args.report_jsonl, request, env);
    } catch (error) {
      return toolError(error.message || "Report submission failed.");
    }
  }
  if (name === "get_my_conformance_reports") {
    try {
      return toolResult({ reports: await listReports(request, env, args.limit) });
    } catch (error) {
      return toolError(error.message || "Reports could not be listed.");
    }
  }
  if (name === "get_conformance_report") {
    try {
      const report = await getReport(args.assessment_id, request, env);
      return report ? toolResult({ ...report, validation: JSON.parse(report.validation_json) }) : toolError("Assessment not found.");
    } catch (error) {
      return toolError(error.message || "Report could not be read.");
    }
  }
  return toolError("Unknown tool.");
}

async function handleMcp(request, env) {
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }, 400);
  }
  const id = body?.id ?? null;
  if (body?.jsonrpc !== "2.0" || typeof body?.method !== "string") {
    return json({ jsonrpc: "2.0", id, error: { code: -32600, message: "Invalid Request" } }, 400);
  }
  if (body.method === "server/discover") {
    return json({ jsonrpc: "2.0", id, result: { supportedVersions: [MCP_VERSION], capabilities: { tools: {} } } });
  }
  if (body.method === "tools/list") return json({ jsonrpc: "2.0", id, result: { tools } });
  if (body.method === "tools/call") {
    const name = body.params?.name;
    const args = body.params?.arguments || {};
    if (typeof name !== "string") return json({ jsonrpc: "2.0", id, error: { code: -32602, message: "Invalid params" } }, 400);
    return json({ jsonrpc: "2.0", id, result: await callTool(name, args, request, env) });
  }
  return json({ jsonrpc: "2.0", id, error: { code: -32601, message: "Method not found" } }, 404);
}

async function handleAssessmentApi(request, env, pathname) {
  if (request.method !== "GET") return json({ status: "error", message: "Method not allowed." }, 405);
  try {
    if (pathname === "/api/assessments") {
      const limit = new URL(request.url).searchParams.get("limit");
      return json({ status: "success", reports: await listReports(request, env, limit) });
    }
    const match = pathname.match(/^\/api\/assessments\/([0-9a-f-]{36})$/i);
    if (!match) return json({ status: "error", message: "Not found." }, 404);
    const report = await getReport(match[1], request, env);
    if (!report) return json({ status: "error", message: "Assessment not found." }, 404);
    return json({ status: "success", report: { ...report, validation: JSON.parse(report.validation_json) } });
  } catch (error) {
    const message = error.message || "Assessment data is unavailable.";
    return json({ status: "error", message }, message.includes("identity") ? 401 : 503);
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/mcp") {
      if (request.method !== "POST") return new Response("Method not allowed", { status: 405 });
      return handleMcp(request, env);
    }
    if (url.pathname.startsWith("/api/assessments")) return handleAssessmentApi(request, env, url.pathname);
    if (url.pathname === "/conformance/spec.json") return json(SPEC);
    if (url.pathname === "/conformance/agent.md") {
      return new Response(agentInstructions(url.origin), {
        headers: {
          "content-type": "text/markdown; charset=utf-8",
          "cache-control": "private, no-store",
          "x-content-type-options": "nosniff",
        },
      });
    }
    if (request.method !== "GET" && request.method !== "HEAD") return new Response("Method not allowed", { status: 405 });
    return assetResponse(url.pathname) || new Response("Not found", { status: 404 });
  },
};
