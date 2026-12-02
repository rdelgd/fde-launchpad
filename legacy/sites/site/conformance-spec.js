globalThis.FDE_CONFORMANCE_SPEC={
  format:"servco-fde-conformance-spec",
  schemaVersion:"1.0",
  specVersion:"2026.11",
  publishedAt:"2026-11-23T00:00:00-10:00",
  profile:"databricks-app",
  title:"Servco FDE Databricks App Conformance",
  reference:{
    name:"Metric View Collaboration Hub",
    repository:"rdelgd/dapps-poc/metric-view-hub",
    commit:"29681973b275f2a642ee174a0909d6c75207cc26",
    url:"https://github.com/rdelgd/dapps-poc/tree/29681973b275f2a642ee174a0909d6c75207cc26/metric-view-hub",
    role:"Pattern library, not a source-code similarity target"
  },
  trustBoundary:{
    launchpad:"Publishes versioned controls, schemas, reference patterns, and report validation.",
    agent:"Reads the local repository, runs approved local checks, and creates evidence.",
    repository:"Remains inside the FDE development environment.",
    report:"Contains file references, command outcomes, hashes, findings, and approved excerpts—not repository credentials or wholesale source code."
  },
  statuses:["pass","fail","needs_review","not_applicable","accepted_exception","not_run"],
  severities:["blocker","required","recommended"],
  safeExecution:{
    sourceMutation:"Do not modify tracked source files.",
    externalMutation:"Do not deploy, provision, change access, or mutate shared resources.",
    secrets:"Never print or include credentials, tokens, secret values, or personal identifiers.",
    commands:"Run only repository-defined local checks and explicitly read-only Databricks commands.",
    dependencyInstall:"Do not install or update dependencies unless the FDE explicitly authorizes it."
  },
  dimensions:[
    {
      id:"structure",
      title:"Application structure",
      intent:"Make local and deployed behavior understandable and reproducible.",
      controls:[
        {id:"FDE-STRUCT-001",severity:"required",title:"Documented application entry points",requirement:"README or equivalent documentation identifies local development, production start, build, test, and deployment entry points.",evidence:["Documentation path and line references","Commands defined by the repository"],automatedChecks:["Inspect README files and package scripts"],acceptedAlternatives:"Equivalent documentation may live in an engineering guide linked from the repository."},
        {id:"FDE-STRUCT-002",severity:"required",title:"Explicit runtime boundaries",requirement:"Client, server, shared types, configuration, and generated output have clear ownership and do not expose server credentials to browser code.",evidence:["Relevant directory paths","Build configuration","Server-only environment access"],automatedChecks:["Inspect source tree and build inputs"],acceptedAlternatives:"A monolithic structure is acceptable when the browser/server boundary remains demonstrably enforced."}
      ]
    },
    {
      id:"bundle",
      title:"Databricks bundle & runtime",
      intent:"Make deployment targets, resources, and runtime behavior explicit.",
      controls:[
        {id:"FDE-BUNDLE-001",severity:"blocker",title:"Valid Databricks App resource",requirement:"The bundle declares the application resource, source path, lifecycle, command, and required resource bindings.",evidence:["databricks.yml and app.yaml references","databricks bundle validate result"],automatedChecks:["Run databricks bundle validate against the approved development target when safe"],acceptedAlternatives:"Equivalent modular bundle files are acceptable when they resolve into the required application resource."},
        {id:"FDE-BUNDLE-002",severity:"required",title:"Explicit environment targets",requirement:"Development and release targets identify the intended workspace and target-specific variables without embedding credentials.",evidence:["Target definitions","Variable declarations","Environment binding references"],automatedChecks:["Inspect resolved bundle configuration without deploying"],acceptedAlternatives:"Externally supplied target configuration is acceptable when its owner and resolution path are documented."}
      ]
    },
    {
      id:"identity",
      title:"Identity & least privilege",
      intent:"Use the intended identity for each data path and minimize resource authority.",
      controls:[
        {id:"FDE-IDENTITY-001",severity:"blocker",title:"Intended user or application identity",requirement:"Every protected data path documents whether it runs as the signed-in user, on behalf of the user, or as the application identity.",evidence:["User API scopes","Authentication middleware","Data-client initialization"],automatedChecks:["Inspect identity configuration and server routes"],acceptedAlternatives:"A service identity is acceptable when required by the use case and its authorization boundary is documented."},
        {id:"FDE-IDENTITY-002",severity:"blocker",title:"Least-privilege resource permissions",requirement:"App resources request only the permissions needed for documented behavior.",evidence:["Bundle resource permissions","Read/write boundary","Permission rationale"],automatedChecks:["Compare declared permissions with exercised operations"],acceptedAlternatives:"Broader development permissions require an accepted exception and may not be carried into production."},
        {id:"FDE-IDENTITY-003",severity:"blocker",title:"Server-side secret handling",requirement:"Secrets and provider credentials remain in approved server-side bindings and never enter browser bundles, tracked files, logs, or reports.",evidence:["Secret bindings","Environment access location","Secret-scan outcome"],automatedChecks:["Inspect tracked configuration and browser build inputs; redact all discovered values"],acceptedAlternatives:"None for exposing secret values to browser code or source control."}
      ]
    },
    {
      id:"data",
      title:"Data boundaries & persistence",
      intent:"Separate governed company-data access from durable application state.",
      controls:[
        {id:"FDE-DATA-001",severity:"blocker",title:"Governed-read and app-state separation",requirement:"Company data reads and application-owned writes use explicit, separately authorized paths.",evidence:["Data client paths","Resource bindings","Write destinations"],automatedChecks:["Trace read and write initialization"],acceptedAlternatives:"A single platform resource may be used only when schemas, grants, and write boundaries remain explicit."},
        {id:"FDE-DATA-002",severity:"required",title:"Durable schema lifecycle",requirement:"Application state has an owned schema, repeatable initialization or migrations, and documented environment isolation.",evidence:["Schema or migration files","Initialization path","Developer isolation strategy"],automatedChecks:["Inspect schema lifecycle artifacts"],acceptedAlternatives:"AppKit-managed lifecycle is acceptable when the plugin configuration and ownership are documented."},
        {id:"FDE-DATA-003",severity:"blocker",title:"Concurrency and transactional integrity",requirement:"Stateful workflows prevent stale updates and group related writes atomically.",evidence:["Version checks","Transaction boundaries","Concurrency tests"],automatedChecks:["Inspect workflow transitions and tests for optimistic concurrency"],acceptedAlternatives:"Another concurrency-control strategy is acceptable when its guarantees and failure behavior are evidenced."}
      ]
    },
    {
      id:"api",
      title:"API contracts & workflow integrity",
      intent:"Treat every server boundary as validated and authorized.",
      controls:[
        {id:"FDE-API-001",severity:"blocker",title:"Server-side validation and authorization",requirement:"Every protected route validates untrusted input and enforces authorization on the server.",evidence:["Route schemas","Authorization checks","Negative tests"],automatedChecks:["Inspect route handlers and validation tests"],acceptedAlternatives:"Framework-native validation is acceptable when failures are consistent and test-covered."},
        {id:"FDE-API-002",severity:"required",title:"Stable errors and contracts",requirement:"API responses use documented contracts and distinguish validation, authentication, authorization, not-found, conflict, and server failures.",evidence:["Shared types or schemas","Error mapping","Client error handling"],automatedChecks:["Inspect response paths and contract tests"],acceptedAlternatives:"Generated contracts are acceptable when their source and regeneration workflow are documented."}
      ]
    },
    {
      id:"experience",
      title:"User experience & documentation",
      intent:"Provide usable states and maintainable app-specific guidance.",
      controls:[
        {id:"FDE-UX-001",severity:"required",title:"Complete interaction states",requirement:"Primary workflows expose loading, empty, success, validation, permission, and recoverable error states.",evidence:["Component paths","State handling","UI or end-to-end tests"],automatedChecks:["Inspect primary pages and error boundaries"],acceptedAlternatives:"Some states may share a component when their user action remains clear."},
        {id:"FDE-UX-002",severity:"required",title:"Accessible primary workflows",requirement:"Primary workflows use semantic controls, labels, keyboard access, visible focus, and meaningful status messages.",evidence:["Component references","Accessibility test or review notes"],automatedChecks:["Run repository-defined accessibility checks when present"],acceptedAlternatives:"Documented exceptions require a remediation owner and target."},
        {id:"FDE-UX-003",severity:"recommended",title:"User and FDE guidance",requirement:"Version-controlled guidance explains app purpose, roles, environment bindings, adaptation points, and known limitations.",evidence:["Guide paths","Documented customization points"],automatedChecks:["Inspect repository documentation"],acceptedAlternatives:"A maintained linked handbook is acceptable when its version is pinned."}
      ]
    },
    {
      id:"quality",
      title:"Automated quality gates",
      intent:"Make correctness checks reproducible before deployment.",
      controls:[
        {id:"FDE-QUALITY-001",severity:"required",title:"Static and production-build checks",requirement:"Type checking, linting, formatting validation, and production build commands are defined and reproducible.",evidence:["Package scripts","Command exit codes","Tool versions"],automatedChecks:["Run existing non-mutating repository commands"],acceptedAlternatives:"Language-appropriate equivalents are acceptable."},
        {id:"FDE-QUALITY-002",severity:"required",title:"Behavioral test coverage",requirement:"Critical server, authorization, data-integrity, and user workflows have automated tests appropriate to their risk.",evidence:["Test paths","Passing command results","Uncovered critical behavior"],automatedChecks:["Run repository-defined unit and integration tests"],acceptedAlternatives:"A documented manual verification may temporarily satisfy a non-blocking control but must be marked needs_review."},
        {id:"FDE-QUALITY-003",severity:"required",title:"Deployment smoke test",requirement:"A bounded smoke test verifies the deployed application without mutating production data unexpectedly.",evidence:["Smoke-test definition","Target restrictions","Last recorded outcome"],automatedChecks:["Inspect the test; do not run against a shared target without explicit authorization"],acceptedAlternatives:"An approved post-deploy checklist is acceptable when automation is not yet available."}
      ]
    },
    {
      id:"operations",
      title:"Release & operations",
      intent:"Make ownership, deployment, support, and recovery explicit.",
      controls:[
        {id:"FDE-OPS-001",severity:"blocker",title:"Controlled deployment path",requirement:"The approved pipeline, deployment identity, target, release approval, and artifact provenance are documented.",evidence:["Pipeline configuration","Source commit","Target and approval evidence"],automatedChecks:["Inspect pipeline and bundle configuration; do not deploy"],acceptedAlternatives:"A manual development deployment is not production conformance."},
        {id:"FDE-OPS-002",severity:"required",title:"Support and observability",requirement:"The application identifies an owner, support route, useful logs, monitoring expectations, and data/resource owners.",evidence:["Runbook or handoff","Logging locations","Support owner"],automatedChecks:["Inspect operational documentation"],acceptedAlternatives:"Central platform monitoring is acceptable when the application linkage is documented."},
        {id:"FDE-OPS-003",severity:"blocker",title:"Rollback and recovery",requirement:"A tested or reviewable rollback path identifies the last known good artifact, configuration implications, and recovery owner.",evidence:["Rollback steps","Artifact/version reference","Recovery verification"],automatedChecks:["Inspect release documentation; do not execute rollback"],acceptedAlternatives:"Forward-fix-only operation requires an explicit accepted exception and recovery plan."}
      ]
    }
  ],
  reportSchema:{
    format:"fde-conformance-report",
    schemaVersion:"1.0",
    recordTypes:["assessment","control","command","exception","summary"],
    repositoryIdentity:"Use a local project name and commit SHA. A remote URL is optional and should not be required.",
    evidencePolicy:"Prefer file paths, line ranges, command outcomes, hashes, and concise findings. Exclude credentials and wholesale source code."
  }
};
