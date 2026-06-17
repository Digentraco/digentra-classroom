import fs from "node:fs/promises";
import path from "node:path";
import process from "node:process";

const rootDir = process.cwd();
const checkMode = process.argv.includes("--check");
const serverApiDir = path.join(rootDir, "server", "api");
const clientScanDirs = [
  path.join(rootDir, "src", "features", "enterprise"),
  path.join(rootDir, "src", "features", "resource-generation")
];
const openApiFilePath = path.join(rootDir, "docs", "openapi", "enterprise-api.openapi.json");
const coveragePath = path.join(rootDir, "docs", "enterprise-api-coverage.md");
const generatedContractPath = path.join(
  rootDir,
  "src",
  "features",
  "enterprise",
  "enterpriseApiContract.ts"
);

const routePattern = /app\.(get|post|patch|put|delete)\(\s*["`]([^"`]+)["`]/g;
const clientPathPattern = /(\/api\/(?:enterprise|generate-resource)[^`"']*)/g;
const methodOrder = ["GET", "POST", "PUT", "PATCH", "DELETE"];

async function readPackageVersion() {
  const packageJson = JSON.parse(await fs.readFile(path.join(rootDir, "package.json"), "utf8"));
  return packageJson.version ?? "0.0.0";
}

async function listFiles(dir, predicate) {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const files = [];

  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);

    if (entry.isDirectory()) {
      if (entry.name === "node_modules" || entry.name.startsWith(".")) {
        continue;
      }

      files.push(...await listFiles(fullPath, predicate));
      continue;
    }

    if (entry.isFile() && predicate(fullPath)) {
      files.push(fullPath);
    }
  }

  return files;
}

function relativePath(filePath) {
  return path.relative(rootDir, filePath).split(path.sep).join("/");
}

function lineNumberForIndex(source, index) {
  return source.slice(0, index).split("\n").length;
}

function routeBody(source, matchIndex, nextIndex) {
  return source.slice(matchIndex, nextIndex ?? source.length);
}

function routeTag(routePath) {
  if (routePath === "/health" || routePath === "/metrics" || routePath === "/ready") {
    return "Operations";
  }

  if (routePath === "/api/generate-resource") {
    return "Resource Generation";
  }

  if (
    routePath.includes("/auth/") ||
    routePath.includes("/access-control/") ||
    routePath.includes("/idp-directory") ||
    routePath.includes("/invitations") ||
    routePath.includes("/users/")
  ) {
    return "Identity and Access";
  }

  if (
    routePath.includes("/roster/") ||
    routePath.includes("/teacher-seats") ||
    routePath.includes("/classrooms") ||
    routePath.includes("/students")
  ) {
    return "Roster";
  }

  if (
    routePath.includes("/assignments") ||
    routePath.includes("/submissions") ||
    routePath.includes("/lms") ||
    routePath.includes("/curriculum") ||
    routePath.includes("/templates") ||
    routePath.includes("/approvals") ||
    routePath.includes("/review-tasks")
  ) {
    return "Learning Operations";
  }

  if (
    routePath.includes("/launch") ||
    routePath.includes("/implementation") ||
    routePath.includes("/adoption") ||
    routePath.includes("/renewal") ||
    routePath.includes("/incidents") ||
    routePath.includes("/customer-success")
  ) {
    return "Launch Operations";
  }

  if (
    routePath.includes("/data-governance") ||
    routePath.includes("/compliance") ||
    routePath.includes("/security") ||
    routePath.includes("/risk-register") ||
    routePath.includes("/audit-log") ||
    routePath.includes("/reports") ||
    routePath.includes("/legal-privacy") ||
    routePath.includes("/export-policy")
  ) {
    return "Security and Governance";
  }

  if (routePath.includes("/ai")) {
    return "AI Operations";
  }

  return "Enterprise";
}

function serverOnlyReason(routePath) {
  if (routePath === "/health" || routePath === "/metrics" || routePath === "/ready") {
    return "Operations probe consumed by infrastructure, not web/mobile clients.";
  }

  if (routePath === "/api/enterprise/ai/webhooks/fal") {
    return "fal.ai provider callback endpoint consumed by external webhook delivery.";
  }

  if (routePath === "/api/enterprise/security/idp-directory-sync/webhook/:jobId") {
    return "Identity provider directory sync callback consumed by external webhook delivery.";
  }

  return undefined;
}

function pascalCase(value) {
  return value
    .replace(/^:/, "by-")
    .split(/[^a-zA-Z0-9]+/)
    .filter(Boolean)
    .map((part) => `${part.charAt(0).toUpperCase()}${part.slice(1)}`)
    .join("");
}

function operationId(method, routePath) {
  const suffix = routePath
    .split("/")
    .filter(Boolean)
    .map((segment) => pascalCase(segment))
    .join("");

  return `${method.toLowerCase()}${suffix || "Root"}`;
}

function openApiPath(routePath) {
  return routePath.replace(/:([A-Za-z0-9_]+)/g, "{$1}");
}

function pathParameters(routePath) {
  const params = [...routePath.matchAll(/:([A-Za-z0-9_]+)/g)].map((match) => match[1]);

  return params.map((name) => ({
    in: "path",
    name,
    required: true,
    schema: {
      type: "string"
    }
  }));
}

function successStatusCodes(method, body) {
  const explicitCodes = [...body.matchAll(/response\.status\((\d{3})\)\.json/g)]
    .map((match) => Number(match[1]))
    .filter((code) => code >= 200 && code < 300);

  if (explicitCodes.length) {
    return [...new Set(explicitCodes)].sort((a, b) => a - b);
  }

  return [method === "DELETE" ? 204 : 200];
}

function compareEndpoints(left, right) {
  const pathCompare = left.path.localeCompare(right.path);

  if (pathCompare !== 0) {
    return pathCompare;
  }

  return methodOrder.indexOf(left.method) - methodOrder.indexOf(right.method);
}

async function extractServerEndpoints() {
  const files = await listFiles(
    serverApiDir,
    (filePath) => filePath.endsWith(".ts") && !filePath.endsWith(".test.ts")
  );
  const endpoints = [];
  const seen = new Map();

  for (const filePath of files) {
    const source = await fs.readFile(filePath, "utf8");
    const matches = [...source.matchAll(routePattern)];

    for (const [index, match] of matches.entries()) {
      const method = match[1].toUpperCase();
      const routePath = match[2];
      const key = `${method} ${routePath}`;
      const duplicate = seen.get(key);

      if (duplicate) {
        throw new Error(`Duplicate route ${key} in ${relativePath(filePath)} and ${duplicate}`);
      }

      seen.set(key, relativePath(filePath));

      endpoints.push({
        method,
        operationId: operationId(method, routePath),
        path: routePath,
        serverOnlyReason: serverOnlyReason(routePath),
        source: relativePath(filePath),
        sourceLine: lineNumberForIndex(source, match.index),
        successStatusCodes: successStatusCodes(
          method,
          routeBody(source, match.index, matches[index + 1]?.index)
        ),
        tag: routeTag(routePath)
      });
    }
  }

  return endpoints.sort(compareEndpoints);
}

function normalizeClientPath(rawPath) {
  const withoutQuery = rawPath
    .replace(/\$\{queryString.*$/, "")
    .split("?")[0];
  const normalized = withoutQuery
    .replace(/\$\{[^}]+\}/g, ":param")
    .replace(/\/+/g, "/")
    .trim();

  return normalized.endsWith("/") && normalized.length > 1
    ? normalized.slice(0, -1)
    : normalized;
}

function findEnclosingFetchCall(source, matchIndex) {
  const callCandidates = [
    source.lastIndexOf("enterpriseFetch(", matchIndex),
    source.lastIndexOf("globalThis.fetch(", matchIndex),
    source.lastIndexOf("fetch(", matchIndex)
  ].filter((index) => index >= 0);
  const callIndex = Math.max(...callCandidates, -1);

  if (callIndex < 0) {
    return "";
  }

  const openParenIndex = source.indexOf("(", callIndex);
  let depth = 0;

  for (let index = openParenIndex; index < source.length; index += 1) {
    const character = source[index];

    if (character === "(") {
      depth += 1;
    }

    if (character === ")") {
      depth -= 1;
    }

    if (depth === 0) {
      return source.slice(callIndex, index + 1);
    }
  }

  return source.slice(callIndex);
}

function inferClientReferenceMethod(source, matchIndex) {
  const fetchCall = findEnclosingFetchCall(source, matchIndex);

  if (!fetchCall) {
    return undefined;
  }

  const method = fetchCall.match(/\bmethod\s*:\s*["`](GET|POST|PUT|PATCH|DELETE)["`]/i)?.[1];

  return method ? method.toUpperCase() : "GET";
}

async function extractClientReferences() {
  const files = (
    await Promise.all(
      clientScanDirs.map((dir) =>
        listFiles(
          dir,
          (filePath) =>
            /\.(ts|tsx)$/.test(filePath) &&
            !filePath.endsWith(".test.ts") &&
            !filePath.endsWith("enterpriseApiContract.ts")
        )
      )
    )
  ).flat();
  const references = [];

  for (const filePath of files) {
    const source = await fs.readFile(filePath, "utf8");
    const lines = source.split("\n");

    let lineStartIndex = 0;

    lines.forEach((line, index) => {
      if (!line.includes("/api/enterprise") && !line.includes("/api/generate-resource")) {
        lineStartIndex += line.length + 1;
        return;
      }

      for (const match of line.matchAll(clientPathPattern)) {
        const matchIndex = lineStartIndex + match.index;
        const method = inferClientReferenceMethod(source, matchIndex);

        if (!method) {
          continue;
        }

        references.push({
          file: relativePath(filePath),
          line: index + 1,
          method,
          path: normalizeClientPath(match[1]),
          raw: match[1]
        });
      }

      lineStartIndex += line.length + 1;
    });
  }

  return references.sort((left, right) => {
    const pathCompare = left.path.localeCompare(right.path);

    if (pathCompare !== 0) {
      return pathCompare;
    }

    return left.file.localeCompare(right.file) || left.line - right.line;
  });
}

function routeRegex(routePath) {
  const escaped = routePath
    .split("/")
    .map((segment) => {
      if (!segment) {
        return "";
      }

      return segment.startsWith(":")
        ? "[^/]+"
        : segment.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    })
    .join("/");

  return new RegExp(`^${escaped}$`);
}

function attachClientReferences(endpoints, clientReferences) {
  const endpointMatchers = endpoints.map((endpoint) => ({
    endpoint,
    regex: routeRegex(endpoint.path)
  }));
  const unknownClientReferences = [];

  for (const reference of clientReferences) {
    const match = endpointMatchers.find(
      ({ endpoint, regex }) => endpoint.method === reference.method && regex.test(reference.path)
    );

    if (!match) {
      unknownClientReferences.push(reference);
      continue;
    }

    match.endpoint.clientReferences ??= [];
    match.endpoint.clientReferences.push({
      file: reference.file,
      line: reference.line,
      method: reference.method,
      path: reference.path
    });
  }

  return unknownClientReferences;
}

function buildOpenApi(endpoints, version) {
  const paths = {};

  for (const endpoint of endpoints) {
    const specPath = openApiPath(endpoint.path);
    paths[specPath] ??= {};
    paths[specPath][endpoint.method.toLowerCase()] = {
      operationId: endpoint.operationId,
      parameters: pathParameters(endpoint.path),
      responses: {
        ...Object.fromEntries(
          endpoint.successStatusCodes.map((status) => [
            String(status),
            {
              content: {
                "application/json": {
                  schema: {
                    $ref: "#/components/schemas/EnterpriseSuccessEnvelope"
                  }
                }
              },
              description: status === 204 ? "No content" : "Successful response"
            }
          ])
        ),
        "400": {
          content: {
            "application/json": {
              schema: {
                $ref: "#/components/schemas/EnterpriseErrorEnvelope"
              }
            }
          },
          description: "Validation or malformed request"
        },
        "401": {
          content: {
            "application/json": {
              schema: {
                $ref: "#/components/schemas/EnterpriseErrorEnvelope"
              }
            }
          },
          description: "Missing or inactive enterprise session"
        },
        "403": {
          content: {
            "application/json": {
              schema: {
                $ref: "#/components/schemas/EnterpriseErrorEnvelope"
              }
            }
          },
          description: "Actor is not authorized for the requested enterprise action"
        },
        "500": {
          content: {
            "application/json": {
              schema: {
                $ref: "#/components/schemas/EnterpriseErrorEnvelope"
              }
            }
          },
          description: "Unexpected server error"
        }
      },
      summary: endpoint.operationId,
      tags: [endpoint.tag],
      ...(endpoint.method !== "GET" && endpoint.method !== "DELETE"
        ? {
            requestBody: {
              content: {
                "application/json": {
                  schema: {
                    type: "object"
                  }
                }
              },
              required: false
            }
          }
        : {}),
      "x-digentra-source": {
        clientReferenceCount: endpoint.clientReferences?.length ?? 0,
        file: endpoint.source,
        line: endpoint.sourceLine,
        ...(endpoint.serverOnlyReason ? { serverOnlyReason: endpoint.serverOnlyReason } : {})
      }
    };
  }

  return {
    openapi: "3.1.0",
    info: {
      description:
        "Generated from Express route registrations in server/api. Run npm run contract:enterprise-api after changing API routes.",
      title: "Digentra Classroom Enterprise API",
      version
    },
    servers: [
      {
        url: "http://127.0.0.1:8787"
      }
    ],
    tags: [...new Set(endpoints.map((endpoint) => endpoint.tag))]
      .sort()
      .map((name) => ({ name })),
    paths,
    components: {
      schemas: {
        EnterpriseErrorEnvelope: {
          additionalProperties: true,
          properties: {
            error: {
              type: "string"
            },
            errorInfo: {
              properties: {
                code: {
                  type: "string"
                },
                details: {
                  items: {
                    properties: {
                      code: {
                        type: "string"
                      },
                      field: {
                        type: "string"
                      },
                      message: {
                        type: "string"
                      }
                    },
                    required: ["field", "message", "code"],
                    type: "object"
                  },
                  type: "array"
                },
                message: {
                  type: "string"
                },
                requestId: {
                  type: "string"
                },
                status: {
                  type: "integer"
                }
              },
              required: ["code", "message", "requestId", "status"],
              type: "object"
            },
            requestId: {
              type: "string"
            },
            success: {
              const: false
            }
          },
          required: ["success", "error", "requestId", "errorInfo"],
          type: "object"
        },
        EnterpriseSuccessEnvelope: {
          additionalProperties: true,
          properties: {
            success: {
              const: true
            }
          },
          required: ["success"],
          type: "object"
        }
      }
    }
  };
}

function buildGeneratedContract(endpoints) {
  const endpointRows = endpoints.map((endpoint) => ({
    clientReferenceCount: endpoint.clientReferences?.length ?? 0,
    method: endpoint.method,
    operationId: endpoint.operationId,
    path: endpoint.path,
    ...(endpoint.serverOnlyReason ? { serverOnlyReason: endpoint.serverOnlyReason } : {}),
    source: endpoint.source,
    tag: endpoint.tag
  }));

  return `// This file is generated by scripts/contracts/generate-enterprise-api-contract.mjs.
// Run npm run contract:enterprise-api after changing server API routes.

export const ENTERPRISE_API_ENDPOINTS = ${JSON.stringify(endpointRows, null, 2)} as const;

export type EnterpriseApiEndpoint = (typeof ENTERPRISE_API_ENDPOINTS)[number];
export type EnterpriseApiMethod = EnterpriseApiEndpoint["method"];
export type EnterpriseApiOperationId = EnterpriseApiEndpoint["operationId"];
export type EnterpriseApiPath = EnterpriseApiEndpoint["path"];

export const ENTERPRISE_API_OPERATION_IDS = ENTERPRISE_API_ENDPOINTS.map(
  (endpoint) => endpoint.operationId
) as EnterpriseApiOperationId[];

const enterpriseApiPaths = new Set<string>(
  ENTERPRISE_API_ENDPOINTS.map((endpoint) => endpoint.path)
);

export function isEnterpriseApiPath(path: string): path is EnterpriseApiPath {
  return enterpriseApiPaths.has(path);
}
`;
}

function clientFacingEndpointsWithoutReferences(endpoints) {
  return endpoints.filter(
    (endpoint) => !endpoint.serverOnlyReason && (endpoint.clientReferences?.length ?? 0) === 0
  );
}

function buildCoverageMarkdown(endpoints, unknownClientReferences, missingClientReferences) {
  const serverOnlyEndpoints = endpoints.filter((endpoint) => endpoint.serverOnlyReason);
  const lines = [
    "# Enterprise API Coverage",
    "",
    "Generated from `server/api` route registrations and enterprise/resource client calls.",
    "",
    `- Server endpoints: ${endpoints.length}`,
    `- Client references matched: ${endpoints.reduce(
      (count, endpoint) => count + (endpoint.clientReferences?.length ?? 0),
      0
    )}`,
    `- Server-only endpoints: ${serverOnlyEndpoints.length}`,
    `- Client-facing endpoints without client references: ${missingClientReferences.length}`,
    `- Unknown client references: ${unknownClientReferences.length}`,
    "",
    "| Method | Path | Operation | Tag | Client refs | Notes | Source |",
    "| --- | --- | --- | --- | ---: | --- | --- |"
  ];

  for (const endpoint of endpoints) {
    lines.push(
      `| ${endpoint.method} | \`${endpoint.path}\` | \`${endpoint.operationId}\` | ${endpoint.tag} | ${endpoint.clientReferences?.length ?? 0} | ${endpoint.serverOnlyReason ?? ""} | \`${endpoint.source}:${endpoint.sourceLine}\` |`
    );
  }

  if (missingClientReferences.length) {
    lines.push("", "## Client-Facing Endpoints Without Client References", "");
    lines.push("| Method | Path | Source |", "| --- | --- | --- |");

    for (const endpoint of missingClientReferences) {
      lines.push(
        `| ${endpoint.method} | \`${endpoint.path}\` | \`${endpoint.source}:${endpoint.sourceLine}\` |`
      );
    }
  }

  if (unknownClientReferences.length) {
    lines.push("", "## Unknown Client References", "");
    lines.push("| Method | Path | Source |", "| --- | --- | --- |");

    for (const reference of unknownClientReferences) {
      lines.push(
        `| ${reference.method} | \`${reference.path}\` | \`${reference.file}:${reference.line}\` |`
      );
    }
  }

  return `${lines.join("\n")}\n`;
}

async function writeOrCheck(filePath, content) {
  if (!checkMode) {
    await fs.mkdir(path.dirname(filePath), { recursive: true });
    await fs.writeFile(filePath, content, "utf8");
    return true;
  }

  let existing = "";

  try {
    existing = await fs.readFile(filePath, "utf8");
  } catch {
    console.error(`Missing generated contract file: ${relativePath(filePath)}`);
    return false;
  }

  if (existing !== content) {
    console.error(`Generated contract is out of date: ${relativePath(filePath)}`);
    return false;
  }

  return true;
}

async function main() {
  const version = await readPackageVersion();
  const endpoints = await extractServerEndpoints();
  const clientReferences = await extractClientReferences();
  const unknownClientReferences = attachClientReferences(endpoints, clientReferences);
  const missingClientReferences = clientFacingEndpointsWithoutReferences(endpoints);

  if (unknownClientReferences.length) {
    for (const reference of unknownClientReferences) {
      console.error(
        `Unknown client API reference ${reference.method} ${reference.path} in ${reference.file}:${reference.line}`
      );
    }
  }

  if (missingClientReferences.length) {
    for (const endpoint of missingClientReferences) {
      console.error(
        `Client-facing endpoint without client API reference ${endpoint.method} ${endpoint.path} in ${endpoint.source}:${endpoint.sourceLine}`
      );
    }
  }

  const openApi = `${JSON.stringify(buildOpenApi(endpoints, version), null, 2)}\n`;
  const generatedContract = buildGeneratedContract(endpoints);
  const coverage = buildCoverageMarkdown(
    endpoints,
    unknownClientReferences,
    missingClientReferences
  );
  const results = await Promise.all([
    writeOrCheck(openApiFilePath, openApi),
    writeOrCheck(generatedContractPath, generatedContract),
    writeOrCheck(coveragePath, coverage)
  ]);
  const ok =
    results.every(Boolean) &&
    unknownClientReferences.length === 0 &&
    missingClientReferences.length === 0;

  console.log(
    JSON.stringify(
      {
        ok,
        endpoints: endpoints.length,
        clientReferences: clientReferences.length,
        serverOnlyEndpoints: endpoints.filter((endpoint) => endpoint.serverOnlyReason).length,
        missingClientReferences: missingClientReferences.length,
        unknownClientReferences: unknownClientReferences.length,
        files: [openApiFilePath, generatedContractPath, coveragePath].map(relativePath)
      },
      null,
      2
    )
  );

  if (!ok) {
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
