import assert from "node:assert/strict";
import worker from "../dist/server/index.js";

const origin = "https://launchpad.example";
const rows = [];
const DB = {
  prepare(sql) {
    return {
      bind(...args) {
        return {
          async run() {
            assert.match(sql, /^INSERT INTO conformance_reports/);
            const [id, user_id, project_name, commit_sha, spec_version, verdict, report_jsonl, validation_json, created_at, updated_at] = args;
            rows.push({ id, user_id, project_name, commit_sha, spec_version, verdict, report_jsonl, validation_json, created_at, updated_at });
            return { success: true };
          },
          async all() {
            assert.match(sql, /^SELECT id, project_name/);
            const [userId, limit] = args;
            return { results: rows.filter((row) => row.user_id === userId).slice(0, limit).map(({ report_jsonl, validation_json, user_id, ...row }) => row) };
          },
          async first() {
            const [id, userId] = args;
            const row = rows.find((item) => item.id === id && item.user_id === userId);
            if (!row) return null;
            const { user_id, ...visible } = row;
            return visible;
          },
        };
      },
    };
  },
};

const mcp = async (body, userId = "fde-user-1") => {
  const response = await worker.fetch(new Request(origin + "/mcp", {
    method: "POST",
    headers: { "content-type": "application/json", "oai-authenticated-user-id": userId },
    body: JSON.stringify(body),
  }), { DB });
  return { response, body: await response.json() };
};

const page = await worker.fetch(new Request(origin + "/"), { DB });
assert.equal(page.status, 200);
assert.match(await page.text(), /conformance-spec\.js/);
const appScript = await worker.fetch(new Request(origin + "/app.js"), { DB });
const appScriptText = await appScript.text();
assert.match(appScriptText, /offlineAgentConformancePage/);
assert.match(appScriptText, /Assess locally\. Import the evidence\./);
assert.match(appScriptText, /No MCP required/);
assert.match(appScriptText, /Do not upload or submit the report/);
assert.match(appScriptText, /FDE Launchpad MCP verified/);

const specification = await worker.fetch(new Request(origin + "/conformance/spec.json"), { DB });
assert.equal(specification.status, 200);
const spec = await specification.json();
const controls = spec.dimensions.flatMap((dimension) => dimension.controls);
assert.equal(spec.specVersion, "2026.11");
assert.equal(controls.length, 21);

const discovery = await mcp({ jsonrpc: "2.0", id: 1, method: "server/discover", params: {} });
assert.equal(discovery.body.result.supportedVersions[0], "2026-07-28");
const list = await mcp({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} });
assert.deepEqual(list.body.result.tools.map((tool) => tool.name), [
  "get_conformance_spec", "get_control_details", "get_agent_instructions", "validate_conformance_report",
  "submit_conformance_report", "get_my_conformance_reports", "get_conformance_report",
]);

const control = await mcp({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "get_control_details", arguments: { control_id: "FDE-IDENTITY-003" } } });
assert.equal(control.body.result.structuredContent.severity, "blocker");

const timestamp = new Date().toISOString();
const common = { format: "fde-conformance-report", schema_version: "1.0", spec_version: spec.specVersion, timestamp };
const records = [
  { ...common, type: "assessment", project: "sample", commit: "abc123" },
  ...controls.map((item) => ({ ...common, type: "control", control_id: item.id, severity: item.severity, status: "pass", evidence: [{ path: "README.md", lines: "1-5", finding: "Test evidence" }] })),
  { ...common, type: "command", command: "npm test", exit_code: 0 },
  { ...common, type: "summary", verdict: "conformant" },
];
const report = records.map((record) => JSON.stringify(record)).join("\n") + "\n";
const validation = await mcp({ jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "validate_conformance_report", arguments: { report_jsonl: report } } });
assert.equal(validation.body.result.structuredContent.valid, true);
assert.equal(validation.body.result.structuredContent.controlCount, controls.length);

const submitted = await mcp({ jsonrpc: "2.0", id: 5, method: "tools/call", params: { name: "submit_conformance_report", arguments: { report_jsonl: report } } });
assert.equal(submitted.body.result.isError, false);
assert.match(submitted.body.result.structuredContent.report_url, /\?assessment=[0-9a-f-]{36}#build$/);
const assessmentId = submitted.body.result.structuredContent.assessment_id;

const mine = await mcp({ jsonrpc: "2.0", id: 6, method: "tools/call", params: { name: "get_my_conformance_reports", arguments: {} } });
assert.equal(mine.body.result.structuredContent.reports.length, 1);
assert.equal(mine.body.result.structuredContent.reports[0].project_name, "sample");

const fetched = await mcp({ jsonrpc: "2.0", id: 7, method: "tools/call", params: { name: "get_conformance_report", arguments: { assessment_id: assessmentId } } });
assert.equal(fetched.body.result.structuredContent.report_jsonl, report);
const hidden = await mcp({ jsonrpc: "2.0", id: 8, method: "tools/call", params: { name: "get_conformance_report", arguments: { assessment_id: assessmentId } } }, "fde-user-2");
assert.equal(hidden.body.result.isError, true);

const apiResponse = await worker.fetch(new Request(origin + "/api/assessments/" + assessmentId, { headers: { "oai-authenticated-user-id": "fde-user-1" } }), { DB });
assert.equal(apiResponse.status, 200);
assert.equal((await apiResponse.json()).report.report_jsonl, report);

const invalidRecords = records.filter((record) => record.control_id !== controls[0].id);
const invalid = await mcp({ jsonrpc: "2.0", id: 9, method: "tools/call", params: { name: "validate_conformance_report", arguments: { report_jsonl: invalidRecords.map((record) => JSON.stringify(record)).join("\n") } } });
assert.equal(invalid.body.result.structuredContent.valid, false);
assert.match(invalid.body.result.structuredContent.errors.join("\n"), /Missing control record/);

const unsafe = records.map((record, index) => index === 0 ? { ...record, access_token: "do-not-store" } : record).map((record) => JSON.stringify(record)).join("\n");
const rejected = await mcp({ jsonrpc: "2.0", id: 10, method: "tools/call", params: { name: "submit_conformance_report", arguments: { report_jsonl: unsafe } } });
assert.equal(rejected.body.result.isError, true);
assert.match(rejected.body.result.content[0].text, /credential-like field/);

console.log("PASS: MCP specification, validation, user-scoped submission, retrieval, API loading, and secret-field rejection validated.");
