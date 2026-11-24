const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const source = path.join(root, "site");
const output = path.join(root, "dist");
const server = path.join(output, "server");
const mime = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".json": "application/json; charset=utf-8",
};

function walk(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(directory, entry.name);
    return entry.isDirectory() ? walk(full) : [full];
  });
}

fs.rmSync(output, { recursive: true, force: true });
fs.mkdirSync(server, { recursive: true });
const assets = {};
for (const file of walk(source)) {
  const relative = "/" + path.relative(source, file).split(path.sep).join("/");
  const extension = path.extname(file).toLowerCase();
  const binary = [".webp"].includes(extension);
  let text = binary ? null : fs.readFileSync(file, "utf8");
  if (relative === "/index.html") {
    text = text.replace("Servco FDE cohort guide: learn the engineering toolkit, prepare your environment, verify access, and build your first internal application.", "Servco FDE cohort guide: prepare your environment and verify Databricks application conformance against Metric View Hub.");
    text = text.replace('<script src="app.js"></script>', '<script src="conformance-spec.js"></script><script src="app.js"></script>');
  }
  assets[relative] = {
    type: mime[extension] || "application/octet-stream",
    encoding: binary ? "base64" : "text",
    body: binary ? fs.readFileSync(file).toString("base64") : text,
  };
}
fs.copyFileSync(path.join(root, "worker", "index.js"), path.join(server, "index.js"));
fs.writeFileSync(path.join(server, "assets.js"), "export const ASSETS=" + JSON.stringify(assets) + ";\n");
const specContext = {};
vm.createContext(specContext);
vm.runInContext(fs.readFileSync(path.join(source, "conformance-spec.js"), "utf8"), specContext);
if (!specContext.FDE_CONFORMANCE_SPEC) throw new Error("Conformance specification was not defined.");
fs.writeFileSync(path.join(server, "spec.js"), "export const SPEC=" + JSON.stringify(specContext.FDE_CONFORMANCE_SPEC) + ";\n");
fs.mkdirSync(path.join(output, ".openai"), { recursive: true });
fs.copyFileSync(path.join(root, ".openai", "hosting.json"), path.join(output, ".openai", "hosting.json"));
console.log(`Built Worker with ${Object.keys(assets).length} embedded assets.`);
