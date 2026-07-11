import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import {
  ast,
  compareJson,
  executionEvidence,
  fileDigest,
  fixture,
  mutateTest,
  nodeDigest,
  recordsEqual,
  testDigestEvidence
} from "./lms-sync-run-hydration.mjs";
import { hardenedModuleAccesses } from "./template-governance-primitives.mjs";

const gateName = "cloudflare-api-worker-launch-work-order-update-primitives-boundary";
const moduleFilePath = "cloudflare/api-worker/launchWorkOrderUpdatePrimitives.ts";
const testFilePath = "cloudflare/api-worker/launchWorkOrderUpdatePrimitives.test.ts";
const integrationTestFilePath = "cloudflare/api-worker.test.ts";
const workerFilePath = "cloudflare/api-worker.ts";
const writeModelFilePath = "cloudflare/api-worker/launchWorkOrderWriteModel.ts";
const launchModelFilePath = "cloudflare/api-worker/launchReadinessWriteModel.ts";
const incidentModelFilePath = "cloudflare/api-worker/incidentWriteModel.ts";
const complianceModelFilePath = "cloudflare/api-worker/customerComplianceWriteModel.ts";
const districtModelFilePath = "cloudflare/api-worker/districtLaunchUnitActionWriteModel.ts";
const snapshotModelFilePath = "cloudflare/api-worker/snapshotReadModel.ts";
const routeFilePath = "cloudflare/api-worker/launchWorkOrderUpdateWriteRoutes.ts";
const moduleSpecifier = "./api-worker/launchWorkOrderUpdatePrimitives";
const modelModuleSpecifier = "./launchWorkOrderUpdatePrimitives";

const typeExports = [
  "LaunchWorkOrderPriority",
  "LaunchWorkOrderStatus",
  "WorkerLaunchWorkOrderUpdateInput"
].sort();
const valueExports = [
  "launchWorkOrderPriorities",
  "launchWorkOrderStatuses",
  "launchWorkOrderUpdateInputFromRequest"
].sort();
const privateNames = [
  "launchWorkOrderUpdateBodyKeys",
  "launchWorkOrderUpdateInvalidRequest",
  "launchWorkOrderUpdateTimestamp"
].sort();
const ownedNames = [...typeExports, ...valueExports, ...privateNames].sort();

const expectedModuleFileDigest = "bf29b587f96fd2fad3afdcd9f8a850a18fe2c83644f90055a6c6c9e5729ab992";
const expectedDeclarationDigests = {
  LaunchWorkOrderPriority: "211ee54940d1828580d8675e1668488e9b887f8e290df8ca21ce25f1c4309719",
  LaunchWorkOrderStatus: "27084cb6fd4e8d7635e801d96e458a1c1300487e23897b3665d9d1938263595e",
  WorkerLaunchWorkOrderUpdateInput: "676c7ddbaae1481a3b29563ea387a95d64ca4775259f9c0da36f4d4a3e6a52b6",
  launchWorkOrderPriorities: "b78293116839a3dd09b562626cf1fb5f200b42ed49d2632d5e7eb8b198ac6537",
  launchWorkOrderStatuses: "07e1ac9f067bc638392c56627e497b081f089ee52e73b6233b818703be33eca6",
  launchWorkOrderUpdateBodyKeys: "de535430b238b09620aeb7609044f2b0441d1dcc25921516fe829989dd8d1ac4",
  launchWorkOrderUpdateInputFromRequest: "558708a81eb322717cec626588ebfd0736ba5645245921d0339a83a95ae25864",
  launchWorkOrderUpdateInvalidRequest: "be11dc3ccf6940d96e9bcb359bb8f0ccd9d6a74c3d61f57aed9b8e04476c4078",
  launchWorkOrderUpdateTimestamp: "7499c557dfa3145391d57732d4692d3248f491282538c53825d93b697032dfda"
};
const expectedModuleImports = [
  ["./launchInputPrimitives", "launchInputSafeText", false],
  ["./requestPrimitives", "isRecord", false],
  ["./requestPrimitives", "isoTimestamp", false],
  ["./requestPrimitives", "workerPathParamPattern", false],
  ["./workerErrors", "WorkerAuthorizationError", false]
].sort(compareJson);
const expectedWorkerImportDigest = "1c826f92ffb5ae5b45050a17cf3b426914358aab02bba52a9d2f9b13afdb9fdb";
const expectedRouteCallDigest = "8e5225c6f8ce6609e53810186cbeb73917f4ecceca13e91cad13cac5ee6dc109";
const expectedWorkerValidationDigests = {
  launchWorkOrderPriority: "8ac8929304dd6d38bf4abcdd343deabb944e7d29b7b5b723f51f2595840f5035",
  launchWorkOrderStatus: "fe1bf51d0804fc3a0a90fdf134bd8a5cae2b1ad8bcb472d75ba54dd28ad01cb1"
};
const expectedBridgeDigests = {
  complianceImport: "7e51681f7580a5309c419ec3c3e4ce24349b3f9ab1de890e65b4cd4a804f6e48",
  districtExport: "09acd96fb26f8f6e9a96fbd36de327ab5dd96b29bfdc5407fbcc84509e995328",
  districtImport: "bb1cec6fb64888ace78aa85c7bd5e39f90d5793303fd54f343aa72498ffaa4c4",
  incidentImport: "7e51681f7580a5309c419ec3c3e4ce24349b3f9ab1de890e65b4cd4a804f6e48",
  launchImport: "4b885640ae6598780f4c3edad878e51ec6a64c376fa162473cc0463834c30136",
  writeExport: "7c29440cf1d507b5e8fd2114f0a20bd980cea7be55fb9835c68a0eea5c801911",
  writeImport: "4b885640ae6598780f4c3edad878e51ec6a64c376fa162473cc0463834c30136"
};
const expectedRuntimeEmitDigests = {
  compliance: "a491d4eca02e52be92523cdd7e68c6eb0c5759356af9ca155b71fbc2544325b4",
  district: "33e3697d563acaf5eee7dfdff05e65873329dd348f5389f249c0a29deb8fd931",
  incident: "355f4f2df4e3a8c5ffece7b57c7c4d62d130affe577eb2708a60b6af23410874",
  launch: "01e62d050d745cde9c57518f9fbeaf983df440293061292a920380b098b1b575",
  write: "646ea839d2283d5422a4f8344b3eaa8c4019e718886795f326bead5865d5a5d9"
};
const expectedResolvedCounts = {
  LaunchWorkOrderPriority: 27,
  LaunchWorkOrderStatus: 21,
  WorkerLaunchWorkOrderUpdateInput: 18,
  launchWorkOrderPriorities: 4,
  launchWorkOrderStatuses: 5,
  launchWorkOrderUpdateInputFromRequest: 3
};
const expectedOwnedDeclarationManifest = {
  LaunchWorkOrderPriority: [`${moduleFilePath}:TypeAliasDeclaration`],
  LaunchWorkOrderStatus: [`${moduleFilePath}:TypeAliasDeclaration`],
  WorkerLaunchWorkOrderUpdateInput: [`${moduleFilePath}:TypeAliasDeclaration`],
  launchWorkOrderPriorities: [
    `${moduleFilePath}:VariableDeclaration`,
    `${snapshotModelFilePath}:VariableDeclaration`
  ].sort(),
  launchWorkOrderStatuses: [
    `${moduleFilePath}:VariableDeclaration`,
    `${snapshotModelFilePath}:VariableDeclaration`
  ].sort(),
  launchWorkOrderUpdateBodyKeys: [`${moduleFilePath}:VariableDeclaration`],
  launchWorkOrderUpdateInputFromRequest: [`${moduleFilePath}:FunctionDeclaration`],
  launchWorkOrderUpdateInvalidRequest: [`${moduleFilePath}:FunctionDeclaration`],
  launchWorkOrderUpdateTimestamp: [`${moduleFilePath}:FunctionDeclaration`]
};
const expectedAccesses = [
  [complianceModelFilePath, "static_import", modelModuleSpecifier],
  [districtModelFilePath, "export", modelModuleSpecifier],
  [districtModelFilePath, "static_import", modelModuleSpecifier],
  [incidentModelFilePath, "static_import", modelModuleSpecifier],
  [launchModelFilePath, "static_import", modelModuleSpecifier],
  [workerFilePath, "static_import", moduleSpecifier],
  [writeModelFilePath, "export", modelModuleSpecifier],
  [writeModelFilePath, "static_import", modelModuleSpecifier]
].sort(compareJson);
const expectedValidationUses = [
  [moduleFilePath, "launchWorkOrderUpdateInputFromRequest", "launchWorkOrderPriorities", "has"],
  [moduleFilePath, "launchWorkOrderUpdateInputFromRequest", "launchWorkOrderStatuses", "has"],
  [workerFilePath, "launchWorkOrderPriority", "launchWorkOrderPriorities", "has"],
  [workerFilePath, "launchWorkOrderStatus", "launchWorkOrderStatuses", "has"]
].sort(compareJson);

const expectedDirectTestDigests = {
  "accepts every launch work-order status and priority": "d1f679c08f942058533fa8b673286b100c491633cf7067e24b6d3be2750f563d",
  "classifies invalid due dates with the exact authorization error": "3ddfa6aba1e998b1f28eac4752ba768f9906cc5bda46de147a2f37f1775a668d",
  "enforces content type, JSON syntax, and object-root boundaries": "7150f9e1e6c8fe6249f39be94b42b9fd7b2918b76200298ad127cb390d71b8ac",
  "enforces declared and actual 4096 character ceilings": "f2c0fde5e05807979439400a1fbf1d1dd560ffee6e0300cac84586f9e9a24a27",
  "normalizes owner and due-date updates without mutating inputs": "d5df6a5b10ec2f153835bb08816397deef0690bcfca6be7cf866956b4220283e",
  "rejects invalid status and priority values without normalization": "e45892b7b6a00b5bdb0a66d621075c8e2fa789337a97174ce87cd9db62f4dffd",
  "rejects unknown fields and annotation-only requests": "4dc7decf4eea4c7a5aeb91598d884207763cb913e4a95e770ad01406c5a41fb5",
  "rejects unsafe owner and note fields": "77f45dbc8bf43ccc17b0f5dcec44f8972c2e5c5e47d8991c2e6f837e1bb95667"
};
const expectedDirectExpectCounts = {
  "accepts every launch work-order status and priority": 4,
  "classifies invalid due dates with the exact authorization error": 3,
  "enforces content type, JSON syntax, and object-root boundaries": 3,
  "enforces declared and actual 4096 character ceilings": 3,
  "normalizes owner and due-date updates without mutating inputs": 4,
  "rejects invalid status and priority values without normalization": 1,
  "rejects unknown fields and annotation-only requests": 1,
  "rejects unsafe owner and note fields": 1
};
const expectedDirectTestFileDigest = "389c391c4f3336a667640ac20cbea0b53fc1455b14e371417a34b16252723d7b";
const expectedIntegrationTestDigests = {
  "keeps the launch work-order update write model disabled in production by default": "72b3a20e28f1a4dd9a0c4cb49149a7b94fe2f6f89db4cb68157edc3f881af82c",
  "rate-limits Worker launch work-order updates before work-order, owner, operational, or audit writes": "4dd2b0d95981877fb0ff2e03be47ad94b31ba1153e6e6a89aec94f63f67bac7f",
  "rejects invalid launch work-order due dates as request errors before opening PostgreSQL": "260b381f01197f5ad97a350678676b9eb766d30caa09840bc3418fd58d67a3f2",
  "rejects launch work-order updates when Hyperdrive tenant-data cache is enabled": "6b0165e5f14af3d3e3ea2da0afea220b4de41e6439f5b820cb0efcae288cec0b",
  "rejects launch work-order updates when PostgreSQL marks the session revoked before work-order SQL runs": "33d95012db4937303a0a0e21beadc76a5d44303a47322b65d796446423dedf13",
  "rejects launch work-order updates when spoofed tenant headers conflict with the PostgreSQL session proof": "fe9c9ba194776c1716ea802ca7e59178f5f50fa0db6ce3892bd1230075a21b65",
  "requires a tenant header before launch work-order updates can mutate PostgreSQL": "3144e860e731456d561253cb2a35118d703faa95c8abdfa23b2e49101243ff35",
  "requires implementation.manage before launch work-order updates can persist": "e2fb5ceb79aa86bc0aa258dc0a8e50443119ecc6b62d9d1f6dab9e396c1a65e7",
  "rolls back launch work-order updates when persistence fails": "22341fc33a98a64bdb39daa2d74b687e46b32650f1060ee414bf4bc46e60baf1",
  "updates launch work orders in a tenant-scoped transaction with audit evidence": "14069afbae24b8e81b0e84e3808c52107c177f60f9c9bf98beee347a8f86a7f6",
  "validates launch work-order update bodies before opening PostgreSQL": "43a42019306f5c3e2120bd6af31c514383ae743724c71dfd220b9d1d871d6092"
};

function bindingIdentifiers(name, result = []) {
  if (ts.isIdentifier(name)) result.push(name);
  if (ts.isObjectBindingPattern(name) || ts.isArrayBindingPattern(name)) {
    for (const element of name.elements) {
      if (ts.isBindingElement(element)) bindingIdentifiers(element.name, result);
    }
  }
  return result;
}

function declarations(sourceFile) {
  const result = new Map();
  function record(name, node) {
    const values = result.get(name) ?? [];
    values.push(node);
    result.set(name, values);
  }
  function visit(node) {
    if ((ts.isFunctionDeclaration(node) || ts.isTypeAliasDeclaration(node) ||
        ts.isInterfaceDeclaration(node) || ts.isClassDeclaration(node) ||
        ts.isEnumDeclaration(node)) && node.name) record(node.name.text, node);
    if (ts.isVariableDeclaration(node)) {
      for (const identifier of bindingIdentifiers(node.name)) record(identifier.text, node);
    }
    ts.forEachChild(node, visit);
  }
  visit(sourceFile);
  return result;
}

function exportManifest(sourceFile) {
  const types = [];
  const values = [];
  for (const statement of sourceFile.statements) {
    if (ts.isExportDeclaration(statement)) {
      if (!statement.exportClause || !ts.isNamedExports(statement.exportClause)) {
        values.push("*");
        continue;
      }
      const target = statement.isTypeOnly ? types : values;
      for (const element of statement.exportClause.elements) {
        (element.isTypeOnly ? types : target).push(element.name.text);
      }
      continue;
    }
    if (!statement.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword)) {
      continue;
    }
    if (ts.isTypeAliasDeclaration(statement) || ts.isInterfaceDeclaration(statement)) {
      types.push(statement.name.text);
    }
    if (ts.isFunctionDeclaration(statement) && statement.name) values.push(statement.name.text);
    if (ts.isVariableStatement(statement)) {
      for (const declaration of statement.declarationList.declarations) {
        values.push(...bindingIdentifiers(declaration.name).map((name) => name.text));
      }
    }
  }
  return { types: types.sort(), values: values.sort() };
}

function importRecords(sourceFile) {
  return sourceFile.statements.filter(ts.isImportDeclaration).flatMap((statement) => {
    if (!ts.isStringLiteral(statement.moduleSpecifier) ||
        !statement.importClause?.namedBindings ||
        !ts.isNamedImports(statement.importClause.namedBindings)) return [];
    return statement.importClause.namedBindings.elements.map((element) => [
      statement.moduleSpecifier.text,
      element.propertyName?.text ?? element.name.text,
      Boolean(statement.importClause.isTypeOnly || element.isTypeOnly)
    ]);
  }).sort(compareJson);
}

function namedCallDigest(sourceFile, name) {
  const matches = [];
  function visit(node) {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) &&
        node.expression.text === name) matches.push(node);
    ts.forEachChild(node, visit);
  }
  visit(sourceFile);
  return matches.length === 1 ? nodeDigest(matches[0], sourceFile) : undefined;
}

function namedFunctionDigests(sourceFile, names) {
  const expected = new Set(names);
  const matches = Object.fromEntries(names.map((name) => [name, []]));
  function visit(node) {
    if (ts.isFunctionDeclaration(node) && node.name && expected.has(node.name.text)) {
      matches[node.name.text].push(node);
    }
    ts.forEachChild(node, visit);
  }
  visit(sourceFile);
  return Object.fromEntries(Object.entries(matches).map(([name, nodes]) => [
    name,
    nodes.length === 1 ? nodeDigest(nodes[0], sourceFile) : undefined
  ]));
}

function runtimeEmitDigest(source) {
  const emitted = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 }
  }).outputText;
  return createHash("sha256").update(emitted).digest("hex");
}

function bridgeEvidence(sourceFile) {
  const imports = sourceFile.statements.filter(ts.isImportDeclaration).filter((statement) =>
    ts.isStringLiteral(statement.moduleSpecifier) &&
    statement.moduleSpecifier.text === modelModuleSpecifier);
  const exports = sourceFile.statements.filter(ts.isExportDeclaration).filter((statement) =>
    statement.moduleSpecifier && ts.isStringLiteral(statement.moduleSpecifier) &&
    statement.moduleSpecifier.text === modelModuleSpecifier);
  function names(statement) {
    const elements = statement.importClause?.namedBindings &&
      ts.isNamedImports(statement.importClause.namedBindings)
      ? statement.importClause.namedBindings.elements
      : statement.exportClause && ts.isNamedExports(statement.exportClause)
        ? statement.exportClause.elements
        : [];
    return elements.map((element) => ({
      aliased: Boolean(element.propertyName),
      name: element.name.text,
      typeOnly: Boolean(
        (ts.isImportDeclaration(statement) && statement.importClause?.isTypeOnly) ||
        (ts.isExportDeclaration(statement) && statement.isTypeOnly) ||
        element.isTypeOnly
      )
    })).sort(compareJson);
  }
  return {
    exportDigest: exports.length === 1 ? nodeDigest(exports[0], sourceFile) : undefined,
    exportNames: exports.length === 1 ? names(exports[0]) : [],
    importDigest: imports.length === 1 ? nodeDigest(imports[0], sourceFile) : undefined,
    importNames: imports.length === 1 ? names(imports[0]) : []
  };
}

function workerImportEvidence(sourceFile) {
  const imports = sourceFile.statements.filter(ts.isImportDeclaration).filter((statement) =>
    ts.isStringLiteral(statement.moduleSpecifier) && statement.moduleSpecifier.text === moduleSpecifier);
  if (imports.length !== 1 || !imports[0].importClause?.namedBindings ||
      !ts.isNamedImports(imports[0].importClause.namedBindings)) return {};
  return {
    digest: nodeDigest(imports[0], sourceFile),
    names: imports[0].importClause.namedBindings.elements.map((element) => ({
      aliased: Boolean(element.propertyName),
      name: element.name.text,
      typeOnly: Boolean(imports[0].importClause?.isTypeOnly || element.isTypeOnly)
    })).sort(compareJson)
  };
}

function forbiddenRuntimeLoaderEvidence(sourceFile) {
  const failures = [];
  function visit(node) {
    if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
      failures.push(`${node.getStart(sourceFile)}:dynamic_import`);
    }
    if (ts.isIdentifier(node) && ["createRequire", "require"].includes(node.text)) {
      failures.push(`${node.getStart(sourceFile)}:${node.text}`);
    }
    if ((ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) &&
        accessName(node) === "require") {
      failures.push(`${node.getStart(sourceFile)}:property_require`);
    }
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier) &&
        ["module", "node:module"].includes(node.moduleSpecifier.text)) {
      failures.push(`${node.getStart(sourceFile)}:node_module_import`);
    }
    ts.forEachChild(node, visit);
  }
  function accessName(node) {
    if (ts.isPropertyAccessExpression(node)) return node.name.text;
    const argument = node.argumentExpression;
    return argument && (ts.isStringLiteral(argument) ||
      ts.isNoSubstitutionTemplateLiteral(argument)) ? argument.text : undefined;
  }
  visit(sourceFile);
  return [...new Set(failures)].sort();
}

function sourceEvidence(input) {
  const moduleAst = ast(input.moduleSource, moduleFilePath, input.rootDir);
  const workerAst = ast(input.workerSource, workerFilePath, input.rootDir);
  const writeAst = ast(input.writeModelSource, writeModelFilePath, input.rootDir);
  const launchAst = ast(input.launchModelSource, launchModelFilePath, input.rootDir);
  const incidentAst = ast(input.incidentModelSource, incidentModelFilePath, input.rootDir);
  const complianceAst = ast(input.complianceModelSource, complianceModelFilePath, input.rootDir);
  const districtAst = ast(input.districtModelSource, districtModelFilePath, input.rootDir);
  const moduleDeclarations = declarations(moduleAst);
  const failures = [];
  const declarationDigests = Object.fromEntries(ownedNames.map((name) => {
    const nodes = moduleDeclarations.get(name) ?? [];
    return [name, nodes.length === 1 ? nodeDigest(nodes[0], moduleAst) : undefined];
  }));
  const moduleExports = exportManifest(moduleAst);
  const moduleImports = importRecords(moduleAst);
  const workerImport = workerImportEvidence(workerAst);
  const writeBridge = bridgeEvidence(writeAst);
  const launchBridge = bridgeEvidence(launchAst);
  const incidentBridge = bridgeEvidence(incidentAst);
  const complianceBridge = bridgeEvidence(complianceAst);
  const districtBridge = bridgeEvidence(districtAst);
  const workerValidationDigests = namedFunctionDigests(
    workerAst,
    Object.keys(expectedWorkerValidationDigests)
  );
  const threeTypeNames = typeExports.map((name) => ({ aliased: false, name, typeOnly: true }));
  const twoTypeNames = typeExports.slice(0, 2).map((name) => ({
    aliased: false,
    name,
    typeOnly: true
  }));
  const districtTypeNames = [{
    aliased: true,
    name: "DistrictLaunchWorkOrderPriority",
    typeOnly: true
  }];
  const expectedWorkerNames = [
    ...typeExports.map((name) => ({ aliased: false, name, typeOnly: true })),
    ...valueExports.map((name) => ({ aliased: false, name, typeOnly: false }))
  ].sort(compareJson);
  const localOwnerFailures = [];
  const touchedSources = [
    [workerFilePath, workerAst],
    [writeModelFilePath, writeAst],
    [launchModelFilePath, launchAst],
    [incidentModelFilePath, incidentAst],
    [complianceModelFilePath, complianceAst],
    [districtModelFilePath, districtAst]
  ];
  const touchedAccesses = touchedSources.flatMap(([filePath, sourceFile]) =>
    hardenedModuleAccesses(sourceFile, "launchWorkOrderUpdatePrimitives")
      .map((entry) => [filePath, entry.kind, entry.value]))
    .sort(compareJson);
  const forbiddenRuntimeLoaders = touchedSources.flatMap(([filePath, sourceFile]) =>
    forbiddenRuntimeLoaderEvidence(sourceFile).map((entry) => `${filePath}:${entry}`));

  for (const [filePath, sourceFile] of touchedSources) {
    const localDeclarations = declarations(sourceFile);
    for (const name of ownedNames) {
      if ((localDeclarations.get(name) ?? []).length) localOwnerFailures.push(`${filePath}:${name}`);
    }
  }

  if (fileDigest(moduleAst) !== expectedModuleFileDigest) failures.push("module_file_digest_invalid");
  for (const [name, digest] of Object.entries(expectedDeclarationDigests)) {
    if (declarationDigests[name] !== digest) failures.push(`module_declaration_invalid:${name}`);
  }
  if (!recordsEqual(moduleExports, { types: typeExports, values: valueExports })) {
    failures.push("module_export_manifest_invalid");
  }
  if (JSON.stringify(moduleImports) !== JSON.stringify(expectedModuleImports)) {
    failures.push("module_import_manifest_invalid");
  }
  if (workerImport.digest !== expectedWorkerImportDigest ||
      JSON.stringify(workerImport.names) !== JSON.stringify(expectedWorkerNames)) {
    failures.push("worker_import_invalid");
  }
  if (namedCallDigest(workerAst, "registerWorkerLaunchWorkOrderUpdateWriteRoutes") !==
      expectedRouteCallDigest) failures.push("route_call_invalid");
  if (!recordsEqual(workerValidationDigests, expectedWorkerValidationDigests)) {
    failures.push("worker_validation_invalid");
  }
  if (JSON.stringify(touchedAccesses) !== JSON.stringify(expectedAccesses)) {
    failures.push("module_access_invalid");
  }
  if (forbiddenRuntimeLoaders.length) failures.push("module_access_invalid");
  if (writeBridge.importDigest !== expectedBridgeDigests.writeImport ||
      writeBridge.exportDigest !== expectedBridgeDigests.writeExport ||
      JSON.stringify(writeBridge.importNames) !== JSON.stringify(threeTypeNames) ||
      JSON.stringify(writeBridge.exportNames) !== JSON.stringify(threeTypeNames)) {
    failures.push("write_model_type_bridge_invalid");
  }
  if (launchBridge.importDigest !== expectedBridgeDigests.launchImport ||
      launchBridge.exportDigest !== undefined ||
      JSON.stringify(launchBridge.importNames) !== JSON.stringify(threeTypeNames)) {
    failures.push("launch_model_type_bridge_invalid");
  }
  if (incidentBridge.importDigest !== expectedBridgeDigests.incidentImport ||
      incidentBridge.exportDigest !== undefined ||
      JSON.stringify(incidentBridge.importNames) !== JSON.stringify(twoTypeNames)) {
    failures.push("incident_model_type_bridge_invalid");
  }
  if (complianceBridge.importDigest !== expectedBridgeDigests.complianceImport ||
      complianceBridge.exportDigest !== undefined ||
      JSON.stringify(complianceBridge.importNames) !== JSON.stringify(twoTypeNames)) {
    failures.push("compliance_model_type_bridge_invalid");
  }
  if (districtBridge.importDigest !== expectedBridgeDigests.districtImport ||
      districtBridge.exportDigest !== expectedBridgeDigests.districtExport ||
      JSON.stringify(districtBridge.importNames) !== JSON.stringify(districtTypeNames) ||
      JSON.stringify(districtBridge.exportNames) !== JSON.stringify(districtTypeNames)) {
    failures.push("district_model_type_bridge_invalid");
  }
  const runtimeEmitDigests = {
    compliance: runtimeEmitDigest(input.complianceModelSource),
    district: runtimeEmitDigest(input.districtModelSource),
    incident: runtimeEmitDigest(input.incidentModelSource),
    launch: runtimeEmitDigest(input.launchModelSource),
    write: runtimeEmitDigest(input.writeModelSource)
  };
  if (!recordsEqual(runtimeEmitDigests, expectedRuntimeEmitDigests)) {
    failures.push("model_runtime_emit_invalid");
  }
  if (localOwnerFailures.length) failures.push("duplicate_local_owner");

  return {
    declarationDigests,
    failureCodes: [...new Set(failures)].sort(),
    forbiddenRuntimeLoaders,
    localOwnerFailures: localOwnerFailures.sort(),
    moduleFileDigest: fileDigest(moduleAst),
    moduleExports,
    moduleImports,
    runtimeEmitDigests,
    touchedAccesses,
    valid: failures.length === 0,
    workerImport,
    workerValidationDigests,
    writeBridge,
    launchBridge,
    incidentBridge,
    complianceBridge,
    districtBridge
  };
}

function safeSourceEvidence(input) {
  try {
    return sourceEvidence(input);
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : String(error),
      failureCodes: ["analysis_error"],
      valid: false
    };
  }
}

function ownershipEvidence({ rootDir, typeOwnershipContext }) {
  try {
    const { checker, error, program } = typeOwnershipContext ?? {};
    if (error || !checker || !program) {
      return { error: error ?? "context_missing", valid: false };
    }
    const canonicalPath = path.resolve(rootDir, moduleFilePath);
    const canonicalSource = program.getSourceFile(canonicalPath);
    const canonicalModule = canonicalSource && checker.getSymbolAtLocation(canonicalSource);
    if (!canonicalSource || !canonicalModule) return { valid: false };
    const canonicalExports = new Map(
      checker.getExportsOfModule(canonicalModule).map((symbol) => [symbol.name, symbol])
    );
    const canonicalNames = [...typeExports, ...valueExports];
    const counts = Object.fromEntries(canonicalNames.map((name) => [name, 0]));
    const locations = Object.fromEntries(canonicalNames.map((name) => [name, []]));
    const ownedDeclarations = Object.fromEntries(ownedNames.map((name) => [name, []]));
    const accesses = [];
    const alternateExportFailures = [];
    const bindingMutations = [];
    const importOwnerFailures = [];
    const moduleLiteralFailures = [];
    const semanticCloneFailures = [];
    const validationUses = [];
    const vocabularyMutations = [];
    const assignedExpressions = new Map();
    const collectionAddExpressions = new Map();
    const bodyFields = ["dueAt", "note", "ownerName", "ownerUserId", "priority", "status"].sort();
    const priorityVocabulary = ["high", "normal", "urgent"];
    const statusVocabulary = ["blocked", "completed", "in_progress", "open"];
    const expectedCanonicalImports = new Map([
      [workerFilePath, [
        ...typeExports.map((name) => [name, true]),
        ...valueExports.map((name) => [name, false])
      ].sort(compareJson)],
      [writeModelFilePath, typeExports.map((name) => [name, true]).sort(compareJson)],
      [launchModelFilePath, typeExports.map((name) => [name, true]).sort(compareJson)],
      [incidentModelFilePath, typeExports.slice(0, 2).map((name) => [name, true]).sort(compareJson)],
      [complianceModelFilePath, typeExports.slice(0, 2).map((name) => [name, true]).sort(compareJson)],
      [districtModelFilePath, [["LaunchWorkOrderPriority", true]]]
    ]);

    function unalias(symbol, seen = new Set()) {
      if (!symbol || !(symbol.flags & ts.SymbolFlags.Alias) || seen.has(symbol)) return symbol;
      return unalias(checker.getAliasedSymbol(symbol), new Set([...seen, symbol]));
    }

    function unwrap(node) {
      while (node && (ts.isParenthesizedExpression(node) || ts.isAsExpression(node) ||
        ts.isTypeAssertionExpression(node) || ts.isSatisfiesExpression(node) ||
        ts.isNonNullExpression(node))) node = node.expression;
      return node;
    }

    function staticPropertyName(input) {
      if (!input) return undefined;
      const node = ts.isComputedPropertyName(input) ? unwrap(input.expression) : unwrap(input);
      if (ts.isIdentifier(node) || ts.isStringLiteral(node) ||
          ts.isNoSubstitutionTemplateLiteral(node) || ts.isNumericLiteral(node)) return node.text;
      return undefined;
    }

    function accessPropertyName(node) {
      return ts.isPropertyAccessExpression(node)
        ? node.name.text
        : node.argumentExpression
          ? staticPropertyName(node.argumentExpression)
          : undefined;
    }

    function ownerIdentifiers(node) {
      if ((ts.isTypeAliasDeclaration(node) || ts.isInterfaceDeclaration(node) ||
          ts.isClassDeclaration(node) || ts.isFunctionDeclaration(node) ||
          ts.isEnumDeclaration(node)) && node.name) return [node.name];
      if (ts.isVariableDeclaration(node)) return bindingIdentifiers(node.name);
      return [];
    }

    for (const sourceFile of program.getSourceFiles()) {
      const relative = path.relative(rootDir, sourceFile.fileName);
      if (!relative.startsWith(`cloudflare${path.sep}`) || relative.endsWith(".test.ts") ||
          relative.endsWith(".d.ts")) continue;
      function collect(node) {
        if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
            ts.isIdentifier(unwrap(node.left))) {
          const symbol = checker.getSymbolAtLocation(unwrap(node.left));
          if (symbol) {
            const values = assignedExpressions.get(symbol) ?? [];
            values.push(node.right);
            assignedExpressions.set(symbol, values);
          }
        }
        if (ts.isCallExpression(node) && node.arguments.length === 1 &&
            (ts.isPropertyAccessExpression(node.expression) ||
              ts.isElementAccessExpression(node.expression)) &&
            accessPropertyName(node.expression) === "add") {
          const receiver = unwrap(node.expression.expression);
          if (ts.isIdentifier(receiver)) {
            const symbol = checker.getSymbolAtLocation(receiver);
            if (symbol) {
              const values = collectionAddExpressions.get(symbol) ?? [];
              values.push(node.arguments[0]);
              collectionAddExpressions.set(symbol, values);
            }
          }
        }
        ts.forEachChild(node, collect);
      }
      collect(sourceFile);
    }

    function selectedExpressions(input, key, seen = new Set()) {
      if (!input) return [];
      const node = unwrap(input);
      if (!node || seen.has(node)) return [];
      const next = new Set([...seen, node]);
      if (ts.isArrayLiteralExpression(node) && /^\d+$/u.test(key)) {
        const element = node.elements[Number(key)];
        if (!element || ts.isOmittedExpression(element)) return [];
        return [ts.isSpreadElement(element) ? element.expression : element];
      }
      if (ts.isObjectLiteralExpression(node)) {
        return node.properties.flatMap((property) => {
          if (ts.isSpreadAssignment(property)) return selectedExpressions(property.expression, key, next);
          if (staticPropertyName(property.name) !== key) return [];
          if (ts.isPropertyAssignment(property)) return [property.initializer];
          if (ts.isShorthandPropertyAssignment(property)) return [property.name];
          if (ts.isMethodDeclaration(property) || ts.isGetAccessorDeclaration(property)) return [property];
          return [];
        });
      }
      if (ts.isIdentifier(node)) {
        const symbol = checker.getSymbolAtLocation(node);
        if (!symbol || seen.has(symbol)) return [];
        const symbolSeen = new Set([...next, symbol]);
        return (symbol.declarations ?? []).flatMap((declaration) => {
          if (ts.isVariableDeclaration(declaration) && declaration.initializer) {
            return selectedExpressions(declaration.initializer, key, symbolSeen);
          }
          return [];
        });
      }
      if (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) {
        const selectedKey = accessPropertyName(node);
        return selectedKey === undefined
          ? []
          : selectedExpressions(node.expression, selectedKey, next).flatMap((selected) =>
            selectedExpressions(selected, key, next));
      }
      if (ts.isCallExpression(node) &&
          (ts.isPropertyAccessExpression(node.expression) ||
            ts.isElementAccessExpression(node.expression))) {
        const method = accessPropertyName(node.expression);
        if (method === "assign" && ts.isIdentifier(unwrap(node.expression.expression)) &&
            unwrap(node.expression.expression).text === "Object") {
          return node.arguments.flatMap((argument) => selectedExpressions(argument, key, next));
        }
        if (method === "get" && ts.isIdentifier(unwrap(node.expression.expression)) &&
            unwrap(node.expression.expression).text === "Reflect" && node.arguments.length >= 2 &&
            staticPropertyName(node.arguments[1]) === key) return [node.arguments[0]];
        if (method === "defineProperty" &&
            ts.isIdentifier(unwrap(node.expression.expression)) &&
            unwrap(node.expression.expression).text === "Object" &&
            node.arguments.length >= 3 && staticPropertyName(node.arguments[1]) === key) {
          return selectedExpressions(node.arguments[2], "value", next);
        }
        if (method === "defineProperties" &&
            ts.isIdentifier(unwrap(node.expression.expression)) &&
            unwrap(node.expression.expression).text === "Object" && node.arguments[1]) {
          return selectedExpressions(node.arguments[1], key, next)
            .flatMap((descriptor) => selectedExpressions(descriptor, "value", next));
        }
      }
      if (ts.isConditionalExpression(node)) {
        return [
          ...selectedExpressions(node.whenTrue, key, next),
          ...selectedExpressions(node.whenFalse, key, next)
        ];
      }
      return [];
    }

    function collectionStringValues(input, seen = new Set()) {
      if (!input) return [];
      const node = unwrap(input);
      if (!node || seen.has(node)) return [];
      const next = new Set([...seen, node]);
      if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return [node.text];
      if (ts.isArrayLiteralExpression(node)) {
        return node.elements.flatMap((element) =>
          collectionStringValues(ts.isSpreadElement(element) ? element.expression : element, next));
      }
      if (ts.isNewExpression(node) && ts.isIdentifier(node.expression) &&
          node.expression.text === "Set") {
        return node.arguments?.flatMap((argument) => collectionStringValues(argument, next)) ?? [];
      }
      if (ts.isConditionalExpression(node)) {
        return [
          ...collectionStringValues(node.whenTrue, next),
          ...collectionStringValues(node.whenFalse, next)
        ];
      }
      if (ts.isIdentifier(node)) {
        const symbol = checker.getSymbolAtLocation(node);
        if (!symbol || seen.has(symbol)) return [];
        const symbolSeen = new Set([...next, symbol]);
        const declarationValues = (symbol.declarations ?? []).flatMap((declaration) => {
          if (ts.isVariableDeclaration(declaration) && declaration.initializer) {
            return collectionStringValues(declaration.initializer, symbolSeen);
          }
          if (ts.isVariableDeclaration(declaration) &&
              ts.isForOfStatement(declaration.parent.parent)) {
            return collectionStringValues(declaration.parent.parent.expression, symbolSeen);
          }
          return [];
        });
        return [
          ...declarationValues,
          ...(assignedExpressions.get(symbol) ?? []).flatMap((value) =>
            collectionStringValues(value, symbolSeen)),
          ...(collectionAddExpressions.get(symbol) ?? []).flatMap((value) =>
            collectionStringValues(value, symbolSeen))
        ];
      }
      if (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) {
        const key = accessPropertyName(node);
        return key === undefined
          ? []
          : selectedExpressions(node.expression, key, next).flatMap((selected) =>
            collectionStringValues(selected, next));
      }
      return [];
    }

    function staticStringValues(input, seen = new Set()) {
      if (!input) return [];
      const node = unwrap(input);
      if (!node || seen.has(node)) return [];
      const next = new Set([...seen, node]);
      if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
        return [node.text];
      }
      if (ts.isTemplateExpression(node)) {
        let values = [node.head.text];
        for (const span of node.templateSpans) {
          const expressions = staticStringValues(span.expression, next);
          if (expressions.length === 0) return [];
          values = values.flatMap((prefix) => expressions.map((value) =>
            `${prefix}${value}${span.literal.text}`));
        }
        return values;
      }
      if (ts.isBinaryExpression(node) &&
          node.operatorToken.kind === ts.SyntaxKind.PlusToken) {
        return staticStringValues(node.left, next).flatMap((left) =>
          staticStringValues(node.right, next).map((right) => left + right));
      }
      if (ts.isConditionalExpression(node)) {
        return [
          ...staticStringValues(node.whenTrue, next),
          ...staticStringValues(node.whenFalse, next)
        ];
      }
      if (ts.isIdentifier(node)) {
        const symbol = checker.getSymbolAtLocation(node);
        if (!symbol || seen.has(symbol)) return [];
        const symbolSeen = new Set([...next, symbol]);
        return [
          ...(symbol.declarations ?? []).flatMap((declaration) =>
            ts.isVariableDeclaration(declaration) && declaration.initializer
              ? staticStringValues(declaration.initializer, symbolSeen)
              : []),
          ...(assignedExpressions.get(symbol) ?? []).flatMap((value) =>
            staticStringValues(value, symbolSeen))
        ];
      }
      if (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) {
        const key = accessPropertyName(node);
        return key === undefined
          ? []
          : selectedExpressions(node.expression, key, next).flatMap((selected) =>
            staticStringValues(selected, next));
      }
      return [];
    }

    function memberPropertyNames(members) {
      return members.flatMap((member) => {
        const name = staticPropertyName(member.name);
        return name ? [name] : [];
      });
    }

    function declarationProperties(node, seen = new Set()) {
      if (seen.has(node)) return [];
      const next = new Set([...seen, node]);
      if (ts.isTypeAliasDeclaration(node)) return typeProperties(node.type, next);
      if (!ts.isInterfaceDeclaration(node)) return [];
      return [
        ...memberPropertyNames(node.members),
        ...(node.heritageClauses ?? []).flatMap((clause) => clause.types.flatMap((type) => {
          const symbol = unalias(checker.getSymbolAtLocation(type.expression));
          return (symbol?.declarations ?? []).flatMap((declaration) =>
            declarationProperties(declaration, next));
        }))
      ];
    }

    function typeProperties(type, seen = new Set()) {
      if (ts.isParenthesizedTypeNode(type)) return typeProperties(type.type, seen);
      if (ts.isTypeLiteralNode(type)) return memberPropertyNames(type.members);
      if (ts.isIntersectionTypeNode(type) || ts.isUnionTypeNode(type)) {
        return type.types.flatMap((member) => typeProperties(member, seen));
      }
      if (ts.isTypeReferenceNode(type)) {
        const symbol = unalias(checker.getSymbolAtLocation(type.typeName));
        if (!symbol || seen.has(symbol)) return [];
        const next = new Set([...seen, symbol]);
        return (symbol.declarations ?? []).flatMap((declaration) =>
          declarationProperties(declaration, next));
      }
      return [];
    }

    function typeStringVocabulary(type, seen = new Set()) {
      if (ts.isParenthesizedTypeNode(type)) return typeStringVocabulary(type.type, seen);
      if (ts.isLiteralTypeNode(type) && ts.isStringLiteral(type.literal)) return [type.literal.text];
      if (ts.isUnionTypeNode(type) || ts.isIntersectionTypeNode(type)) {
        return type.types.flatMap((member) => typeStringVocabulary(member, seen));
      }
      if (ts.isTypeReferenceNode(type)) {
        const symbol = unalias(checker.getSymbolAtLocation(type.typeName));
        if (!symbol || seen.has(symbol)) return [];
        const next = new Set([...seen, symbol]);
        return (symbol.declarations ?? []).flatMap((declaration) =>
          ts.isTypeAliasDeclaration(declaration)
            ? typeStringVocabulary(declaration.type, next)
            : []);
      }
      return [];
    }

    function propertyNames(node) {
      const names = new Set();
      function visit(current) {
        if (current !== node && (ts.isFunctionDeclaration(current) ||
            ts.isFunctionExpression(current) || ts.isArrowFunction(current) ||
            ts.isMethodDeclaration(current) || ts.isGetAccessorDeclaration(current) ||
            ts.isSetAccessorDeclaration(current))) return;
        if (ts.isPropertyAccessExpression(current)) names.add(current.name.text);
        if (ts.isElementAccessExpression(current) && current.argumentExpression) {
          const name = staticPropertyName(current.argumentExpression);
          if (name) names.add(name);
        }
        if ((ts.isPropertyAssignment(current) || ts.isShorthandPropertyAssignment(current)) &&
            current.name) {
          const name = staticPropertyName(current.name);
          if (name) names.add(name);
        }
        if (ts.isBindingElement(current)) {
          const name = staticPropertyName(current.propertyName ?? current.name);
          if (name) names.add(name);
        }
        ts.forEachChild(current, visit);
      }
      visit(node);
      return names;
    }

    function callableTargets(input, seen = new Set()) {
      const node = unwrap(input);
      if (!node || seen.has(node)) return [];
      const next = new Set([...seen, node]);
      if (ts.isFunctionDeclaration(node) || ts.isFunctionExpression(node) ||
          ts.isArrowFunction(node) || ts.isMethodDeclaration(node) ||
          ts.isGetAccessorDeclaration(node)) return [node];
      const symbol = unalias(checker.getSymbolAtLocation(node));
      if (!symbol || seen.has(symbol)) return [];
      const symbolSeen = new Set([...next, symbol]);
      return (symbol.declarations ?? []).flatMap((declaration) => {
        if (ts.isFunctionDeclaration(declaration) || ts.isMethodDeclaration(declaration) ||
            ts.isGetAccessorDeclaration(declaration)) return [declaration];
        if (ts.isVariableDeclaration(declaration) && declaration.initializer) {
          return callableTargets(declaration.initializer, symbolSeen);
        }
        if (ts.isPropertyAssignment(declaration)) {
          return callableTargets(declaration.initializer, symbolSeen);
        }
        return [];
      });
    }

    function semanticPropertyNames(node, seen = new Set()) {
      if (seen.has(node)) return new Set();
      const next = new Set([...seen, node]);
      const names = propertyNames(node);
      function visit(current) {
        if (current !== node && (ts.isFunctionDeclaration(current) ||
            ts.isFunctionExpression(current) || ts.isArrowFunction(current) ||
            ts.isMethodDeclaration(current) || ts.isGetAccessorDeclaration(current) ||
            ts.isSetAccessorDeclaration(current))) return;
        if (ts.isCallExpression(current)) {
          for (const target of callableTargets(current.expression, next)) {
            for (const name of semanticPropertyNames(target, next)) names.add(name);
          }
        }
        ts.forEachChild(current, visit);
      }
      visit(node);
      return names;
    }

    function callableName(node) {
      if (node.name) return staticPropertyName(node.name) ?? "";
      if ((ts.isFunctionExpression(node) || ts.isArrowFunction(node)) &&
          ts.isVariableDeclaration(node.parent) && ts.isIdentifier(node.parent.name)) {
        return node.parent.name.text;
      }
      if ((ts.isFunctionExpression(node) || ts.isArrowFunction(node)) &&
          ts.isPropertyAssignment(node.parent)) return staticPropertyName(node.parent.name) ?? "";
      return "";
    }

    function allowedOwner(relative, node, name) {
      const nodeName = node.name && ts.isIdentifier(node.name) ? node.name.text : undefined;
      return relative === moduleFilePath && nodeName === name;
    }

    function containsCanonicalReference(node, names) {
      const expected = new Set(Array.isArray(names) ? names : [names]);
      let found = false;
      function visit(current) {
        if (found) return;
        if (ts.isIdentifier(current) && expected.has(current.text)) {
          const observed = ts.isShorthandPropertyAssignment(current.parent)
            ? checker.getShorthandAssignmentValueSymbol(current.parent)
            : checker.getSymbolAtLocation(current);
          if (unalias(observed) === canonicalExports.get(current.text)) {
            found = true;
            return;
          }
        }
        ts.forEachChild(current, visit);
      }
      visit(node);
      return found;
    }

    function containsEveryVocabularyValue(values, vocabulary) {
      const candidates = new Set(values);
      return vocabulary.every((value) => candidates.has(value));
    }

    function enclosingCallableName(node) {
      let current = node;
      while (current && !ts.isSourceFile(current)) {
        if (ts.isFunctionDeclaration(current) || ts.isFunctionExpression(current) ||
            ts.isArrowFunction(current) || ts.isMethodDeclaration(current) ||
            ts.isGetAccessorDeclaration(current) || ts.isSetAccessorDeclaration(current)) {
          return callableName(current);
        }
        current = current.parent;
      }
      return "";
    }

    function semanticDomainName(_relative, node) {
      const nodeName = node.name && ts.isIdentifier(node.name) ? node.name.text : "";
      return `${nodeName}:${enclosingCallableName(node)}`
        .replace(/[^a-z0-9]/giu, "")
        .toLowerCase();
    }

    function equalityStringLiterals(node) {
      const values = [];
      function visit(current) {
        if (ts.isBinaryExpression(current) && [
          ts.SyntaxKind.EqualsEqualsToken,
          ts.SyntaxKind.EqualsEqualsEqualsToken,
          ts.SyntaxKind.ExclamationEqualsToken,
          ts.SyntaxKind.ExclamationEqualsEqualsToken
        ].includes(current.operatorToken.kind)) {
          for (const operand of [unwrap(current.left), unwrap(current.right)]) {
            if (ts.isStringLiteral(operand) || ts.isNoSubstitutionTemplateLiteral(operand)) {
              values.push(operand.text);
            }
          }
        }
        ts.forEachChild(current, visit);
      }
      visit(node);
      return values;
    }

    function inspectCollectionClone(relative, node, values) {
      const normalized = [...new Set(values)].sort();
      const nodeName = node.name && ts.isIdentifier(node.name) ? node.name.text : undefined;
      const allowedModule = relative === moduleFilePath;
      const allowedSnapshot = relative === snapshotModelFilePath;
      const originInput = ts.isVariableDeclaration(node)
        ? node.name
        : ts.isPropertyAssignment(node)
          ? node.initializer
          : ts.isBinaryExpression(node)
            ? node.right
            : ts.isCallExpression(node) &&
                (ts.isPropertyAccessExpression(node.expression) ||
                  ts.isElementAccessExpression(node.expression))
              ? node.expression.expression
              : undefined;
      const canonicalOrigins = originInput
        ? bindingOriginNames(node.getSourceFile(), originInput)
        : new Set();
      if (canonicalOrigins.has("launchWorkOrderPriorities") ||
          canonicalOrigins.has("launchWorkOrderStatuses")) return;
      const unwrappedOrigin = originInput ? unwrap(originInput) : undefined;
      if (allowedSnapshot && ts.isIdentifier(unwrappedOrigin) &&
          ["launchWorkOrderPriorities", "launchWorkOrderStatuses"].includes(
            unwrappedOrigin.text
          )) return;
      if (JSON.stringify(normalized) === JSON.stringify(bodyFields) &&
          !(allowedModule && nodeName === "launchWorkOrderUpdateBodyKeys")) {
        semanticCloneFailures.push(`${relative}:${node.getStart()}:launch_update_body_keys`);
      }
      if (JSON.stringify(normalized) === JSON.stringify(priorityVocabulary) &&
          !((allowedModule || allowedSnapshot) && nodeName === "launchWorkOrderPriorities")) {
        semanticCloneFailures.push(`${relative}:${node.getStart()}:launch_priority_vocabulary`);
      }
      if (normalized.length > priorityVocabulary.length &&
          containsEveryVocabularyValue(normalized, priorityVocabulary) &&
          semanticDomainName(relative, node).includes("launch")) {
        semanticCloneFailures.push(
          `${relative}:${node.getStart()}:launch_priority_vocabulary_widened`
        );
      }
      if (JSON.stringify(normalized) === JSON.stringify(statusVocabulary) &&
          !((allowedModule || allowedSnapshot) && nodeName === "launchWorkOrderStatuses")) {
        semanticCloneFailures.push(`${relative}:${node.getStart()}:launch_status_vocabulary`);
      }
      if (normalized.length > statusVocabulary.length &&
          containsEveryVocabularyValue(normalized, statusVocabulary) &&
          semanticDomainName(relative, node).includes("launch")) {
        semanticCloneFailures.push(
          `${relative}:${node.getStart()}:launch_status_vocabulary_widened`
        );
      }
    }

    function inspectSemanticClone(relative, node) {
      if (ts.isVariableDeclaration(node) && node.initializer) {
        inspectCollectionClone(relative, node, collectionStringValues(node.name));
      }
      if (ts.isPropertyAssignment(node)) {
        inspectCollectionClone(relative, node, collectionStringValues(node.initializer));
      }
      if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken) {
        inspectCollectionClone(relative, node, collectionStringValues(node.right));
      }
      if (ts.isCallExpression(node) && node.arguments.length === 1 &&
          (ts.isPropertyAccessExpression(node.expression) ||
            ts.isElementAccessExpression(node.expression)) &&
          accessPropertyName(node.expression) === "add") {
        inspectCollectionClone(relative, node, collectionStringValues(node.expression.expression));
      }
      if (ts.isCallExpression(node) &&
          (ts.isPropertyAccessExpression(node.expression) ||
            ts.isElementAccessExpression(node.expression)) &&
          ["has", "includes"].includes(accessPropertyName(node.expression))) {
        const receiver = node.expression.expression;
        const values = [...new Set(collectionStringValues(receiver))].sort();
        const origins = bindingOriginNames(node.getSourceFile(), receiver);
        const method = accessPropertyName(node.expression);
        const callable = enclosingCallableName(node);
        for (const origin of origins) {
          if (["launchWorkOrderPriorities", "launchWorkOrderStatuses"].includes(origin)) {
            validationUses.push([relative, callable, origin, method]);
          }
        }
        const receiverNode = unwrap(receiver);
        const allowedSnapshotPriority = relative === snapshotModelFilePath &&
          ts.isIdentifier(receiverNode) && receiverNode.text === "launchWorkOrderPriorities" &&
          JSON.stringify(values) === JSON.stringify(priorityVocabulary);
        const allowedSnapshotStatus = relative === snapshotModelFilePath &&
          ts.isIdentifier(receiverNode) && receiverNode.text === "launchWorkOrderStatuses" &&
          JSON.stringify(values) === JSON.stringify(statusVocabulary);
        const domainContext = semanticDomainName(relative, node);
        const priorityValidationContext = domainContext.includes("launchworkorderpriority") ||
          domainContext.includes("launchworkorderupdate");
        const statusValidationContext = domainContext.includes("launchworkorderstatus") ||
          domainContext.includes("launchworkorderupdate");
        if (!origins.has("launchWorkOrderPriorities") && !allowedSnapshotPriority &&
            containsEveryVocabularyValue(values, priorityVocabulary) &&
            (priorityValidationContext || containsCanonicalReference(node, [
              "LaunchWorkOrderPriority",
              "launchWorkOrderPriorities"
            ]))) {
          semanticCloneFailures.push(
            `${relative}:${node.getStart()}:launch_priority_vocabulary_use`
          );
        }
        if (!origins.has("launchWorkOrderStatuses") && !allowedSnapshotStatus &&
            containsEveryVocabularyValue(values, statusVocabulary) &&
            (statusValidationContext || containsCanonicalReference(node, [
              "LaunchWorkOrderStatus",
              "launchWorkOrderStatuses"
            ]))) {
          semanticCloneFailures.push(
            `${relative}:${node.getStart()}:launch_status_vocabulary_use`
          );
        }
      }
      if (ts.isBinaryExpression(node) && [
        ts.SyntaxKind.AmpersandAmpersandToken,
        ts.SyntaxKind.BarBarToken,
        ts.SyntaxKind.QuestionQuestionToken
      ].includes(node.operatorToken.kind)) {
        const equalityValues = equalityStringLiterals(node);
        if (containsCanonicalReference(node, "launchWorkOrderPriorities") &&
            equalityValues.some((value) => !priorityVocabulary.includes(value))) {
          semanticCloneFailures.push(
            `${relative}:${node.getStart()}:launch_priority_permissive_fallback`
          );
        }
        if (containsCanonicalReference(node, "launchWorkOrderStatuses") &&
            equalityValues.some((value) => !statusVocabulary.includes(value))) {
          semanticCloneFailures.push(
            `${relative}:${node.getStart()}:launch_status_permissive_fallback`
          );
        }
      }
      if (ts.isTypeAliasDeclaration(node) || ts.isInterfaceDeclaration(node)) {
        const properties = [...new Set(declarationProperties(node))].sort();
        if (JSON.stringify(properties) === JSON.stringify(bodyFields) &&
            !allowedOwner(relative, node, "WorkerLaunchWorkOrderUpdateInput")) {
          semanticCloneFailures.push(`${relative}:${node.getStart()}:launch_update_input_contract`);
        }
        if (properties.length > bodyFields.length &&
            containsEveryVocabularyValue(properties, bodyFields) &&
            (semanticDomainName(relative, node).includes("launchworkorderupdate") ||
              containsCanonicalReference(node, [
                "LaunchWorkOrderPriority",
                "LaunchWorkOrderStatus",
                "WorkerLaunchWorkOrderUpdateInput"
              ]))) {
          semanticCloneFailures.push(
            `${relative}:${node.getStart()}:launch_update_input_contract_widened`
          );
        }
        const vocabulary = ts.isTypeAliasDeclaration(node)
          ? [...new Set(typeStringVocabulary(node.type))].sort()
          : [];
        if (JSON.stringify(vocabulary) === JSON.stringify(priorityVocabulary) &&
            !allowedOwner(relative, node, "LaunchWorkOrderPriority")) {
          semanticCloneFailures.push(`${relative}:${node.getStart()}:launch_priority_contract`);
        }
        if (vocabulary.length > priorityVocabulary.length &&
            containsEveryVocabularyValue(vocabulary, priorityVocabulary) &&
            (semanticDomainName(relative, node).includes("launch") ||
              containsCanonicalReference(node, "LaunchWorkOrderPriority"))) {
          semanticCloneFailures.push(
            `${relative}:${node.getStart()}:launch_priority_contract_widened`
          );
        }
        if (JSON.stringify(vocabulary) === JSON.stringify(statusVocabulary) &&
            !allowedOwner(relative, node, "LaunchWorkOrderStatus")) {
          semanticCloneFailures.push(`${relative}:${node.getStart()}:launch_status_contract`);
        }
        if (vocabulary.length > statusVocabulary.length &&
            containsEveryVocabularyValue(vocabulary, statusVocabulary) &&
            (semanticDomainName(relative, node).includes("launch") ||
              containsCanonicalReference(node, "LaunchWorkOrderStatus"))) {
          semanticCloneFailures.push(
            `${relative}:${node.getStart()}:launch_status_contract_widened`
          );
        }
      }
      if (ts.isFunctionDeclaration(node) || ts.isFunctionExpression(node) ||
          ts.isArrowFunction(node) || ts.isMethodDeclaration(node) ||
          ts.isGetAccessorDeclaration(node) || ts.isSetAccessorDeclaration(node)) {
        const names = semanticPropertyNames(node);
        const fieldCount = bodyFields.filter((name) => names.has(name)).length;
        const hasRequestParameter = node.parameters.some((parameter) =>
          parameter.type?.getText(parameter.getSourceFile()) === "Request" ||
          checker.typeToString(checker.getTypeAtLocation(parameter)) === "Request");
        const hasBodySink = ["arrayBuffer", "blob", "formData", "json", "text"].some((name) =>
          names.has(name));
        const domainContext = callableName(node)
          .replace(/[^a-z0-9]/giu, "")
          .toLowerCase()
          .includes("launchworkorderupdate");
        if (((fieldCount === bodyFields.length && (hasRequestParameter || hasBodySink)) ||
            (domainContext && hasRequestParameter && hasBodySink)) &&
            !allowedOwner(relative, node, "launchWorkOrderUpdateInputFromRequest")) {
          semanticCloneFailures.push(`${relative}:${node.getStart()}:launch_update_request_parser`);
        }
      }
    }

    function bindingOriginNames(sourceFile, input, substitutions = new Map(), seen = new Set()) {
      const node = unwrap(input);
      if (!node || seen.has(node)) return new Set();
      const next = new Set([...seen, node]);
      const result = new Set();
      if (ts.isIdentifier(node)) {
        const observed = checker.getSymbolAtLocation(node);
        const canonical = unalias(observed);
        for (const name of valueExports) {
          if (canonical === canonicalExports.get(name)) result.add(name);
        }
        if (observed && substitutions.has(observed)) {
          for (const name of bindingOriginNames(
            sourceFile,
            substitutions.get(observed),
            substitutions,
            next
          )) result.add(name);
        }
        if (observed) {
          for (const declaration of observed.declarations ?? []) {
            if (ts.isVariableDeclaration(declaration) && declaration.initializer) {
              for (const name of bindingOriginNames(
                sourceFile,
                declaration.initializer,
                substitutions,
                next
              )) result.add(name);
            }
            if (ts.isBindingElement(declaration) &&
                ts.isVariableDeclaration(declaration.parent.parent) &&
                declaration.parent.parent.initializer) {
              const key = ts.isArrayBindingPattern(declaration.parent)
                ? String(declaration.parent.elements.indexOf(declaration))
                : staticPropertyName(declaration.propertyName ?? declaration.name);
              if (key !== undefined) {
                for (const selected of selectedExpressions(
                  declaration.parent.parent.initializer,
                  key,
                  next
                )) {
                  for (const name of bindingOriginNames(
                    sourceFile,
                    selected,
                    substitutions,
                    next
                  )) result.add(name);
                }
              }
            }
          }
        }
        return result;
      }
      if (ts.isConditionalExpression(node)) {
        for (const branch of [node.whenTrue, node.whenFalse]) {
          for (const name of bindingOriginNames(sourceFile, branch, substitutions, next)) {
            result.add(name);
          }
        }
        return result;
      }
      if (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) {
        const key = accessPropertyName(node);
        if (key !== undefined) {
          for (const selected of selectedExpressions(node.expression, key, next)) {
            for (const name of bindingOriginNames(sourceFile, selected, substitutions, next)) {
              result.add(name);
            }
          }
        }
        return result;
      }
      if (ts.isCallExpression(node)) {
        if ((ts.isPropertyAccessExpression(node.expression) ||
            ts.isElementAccessExpression(node.expression)) &&
            accessPropertyName(node.expression) === "get" &&
            ts.isIdentifier(unwrap(node.expression.expression)) &&
            unwrap(node.expression.expression).text === "Reflect" && node.arguments[0]) {
          return bindingOriginNames(sourceFile, node.arguments[0], substitutions, next);
        }
        for (const target of callableTargets(node.expression, next)) {
          const mapped = new Map(substitutions);
          target.parameters.forEach((parameter, index) => {
            if (ts.isIdentifier(parameter.name) && node.arguments[index]) {
              const symbol = checker.getSymbolAtLocation(parameter.name);
              if (symbol) mapped.set(symbol, node.arguments[index]);
            }
          });
          const returns = [];
          if (ts.isArrowFunction(target) && !ts.isBlock(target.body)) returns.push(target.body);
          else {
            function collectReturns(current) {
              if (current !== target && (ts.isFunctionDeclaration(current) ||
                  ts.isFunctionExpression(current) || ts.isArrowFunction(current) ||
                  ts.isMethodDeclaration(current))) return;
              if (ts.isReturnStatement(current) && current.expression) returns.push(current.expression);
              ts.forEachChild(current, collectReturns);
            }
            collectReturns(target);
          }
          for (const returned of returns) {
            for (const name of bindingOriginNames(sourceFile, returned, mapped, next)) {
              result.add(name);
            }
          }
        }
        return result;
      }
      if (ts.isArrayLiteralExpression(node) || ts.isObjectLiteralExpression(node)) {
        ts.forEachChild(node, (child) => {
          for (const name of bindingOriginNames(sourceFile, child, substitutions, next)) {
            result.add(name);
          }
        });
      }
      return result;
    }

    const vocabularyMutatorNames = new Set(["add", "clear", "delete"]);

    function isSetPrototype(input, seen = new Set()) {
      const node = unwrap(input);
      if (!node || seen.has(node)) return false;
      const next = new Set([...seen, node]);
      if ((ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) &&
          accessPropertyName(node) === "prototype" &&
          ts.isIdentifier(unwrap(node.expression)) && unwrap(node.expression).text === "Set") {
        return true;
      }
      if (!ts.isIdentifier(node)) return false;
      const symbol = checker.getSymbolAtLocation(node);
      if (!symbol || seen.has(symbol)) return false;
      const symbolSeen = new Set([...next, symbol]);
      return (symbol.declarations ?? []).some((declaration) =>
        ts.isVariableDeclaration(declaration) && declaration.initializer &&
        isSetPrototype(declaration.initializer, symbolSeen));
    }

    function mutationMethodName(input, seen = new Set()) {
      const node = unwrap(input);
      if (!node || seen.has(node)) return undefined;
      const next = new Set([...seen, node]);
      if (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) {
        const name = accessPropertyName(node);
        if (vocabularyMutatorNames.has(name) && isSetPrototype(node.expression, next)) return name;
        const descriptor = name === "value" ? unwrap(node.expression) : undefined;
        if (descriptor && ts.isCallExpression(descriptor) &&
            (ts.isPropertyAccessExpression(descriptor.expression) ||
              ts.isElementAccessExpression(descriptor.expression)) &&
            accessPropertyName(descriptor.expression) === "getOwnPropertyDescriptor" &&
            ts.isIdentifier(unwrap(descriptor.expression.expression)) &&
            unwrap(descriptor.expression.expression).text === "Object" &&
            isSetPrototype(descriptor.arguments[0], next)) {
          const descriptorName = staticPropertyName(descriptor.arguments[1]);
          if (vocabularyMutatorNames.has(descriptorName)) return descriptorName;
        }
        if (name !== undefined) {
          for (const selected of selectedExpressions(node.expression, name, next)) {
            const selectedName = mutationMethodName(selected, next);
            if (selectedName) return selectedName;
          }
        }
      }
      if (ts.isCallExpression(node) &&
          (ts.isPropertyAccessExpression(node.expression) ||
            ts.isElementAccessExpression(node.expression)) &&
          accessPropertyName(node.expression) === "get" &&
          ts.isIdentifier(unwrap(node.expression.expression)) &&
          unwrap(node.expression.expression).text === "Reflect" &&
          isSetPrototype(node.arguments[0], next)) {
        const name = staticPropertyName(node.arguments[1]);
        return vocabularyMutatorNames.has(name) ? name : undefined;
      }
      if (!ts.isIdentifier(node)) return undefined;
      const symbol = checker.getSymbolAtLocation(node);
      if (!symbol || seen.has(symbol)) return undefined;
      const symbolSeen = new Set([...next, symbol]);
      for (const declaration of symbol.declarations ?? []) {
        if (ts.isVariableDeclaration(declaration) && declaration.initializer) {
          const name = mutationMethodName(declaration.initializer, symbolSeen);
          if (name) return name;
        }
        if (ts.isBindingElement(declaration) &&
            ts.isObjectBindingPattern(declaration.parent) &&
            ts.isVariableDeclaration(declaration.parent.parent) &&
            declaration.parent.parent.initializer &&
            isSetPrototype(declaration.parent.parent.initializer, symbolSeen)) {
          const name = staticPropertyName(declaration.propertyName ?? declaration.name);
          if (vocabularyMutatorNames.has(name)) return name;
        }
      }
      return undefined;
    }

    function boundMutationEvidence(input, seen = new Set()) {
      const node = unwrap(input);
      if (!node || seen.has(node)) return undefined;
      const next = new Set([...seen, node]);
      if (ts.isCallExpression(node) &&
          (ts.isPropertyAccessExpression(node.expression) ||
            ts.isElementAccessExpression(node.expression)) &&
          accessPropertyName(node.expression) === "bind" && node.arguments[0]) {
        const method = mutationMethodName(node.expression.expression, next);
        return method ? { method, receiver: node.arguments[0] } : undefined;
      }
      if (ts.isConditionalExpression(node)) {
        return boundMutationEvidence(node.whenTrue, next) ??
          boundMutationEvidence(node.whenFalse, next);
      }
      if (!ts.isIdentifier(node)) return undefined;
      const symbol = checker.getSymbolAtLocation(node);
      if (!symbol || seen.has(symbol)) return undefined;
      const symbolSeen = new Set([...next, symbol]);
      for (const declaration of symbol.declarations ?? []) {
        if (ts.isVariableDeclaration(declaration) && declaration.initializer) {
          const evidence = boundMutationEvidence(declaration.initializer, symbolSeen);
          if (evidence) return evidence;
        }
      }
      return undefined;
    }

    function inspectMutations(
      relative,
      sourceFile,
      node,
      substitutions = new Map(),
      seenTargets = new Set()
    ) {
      if (ts.isBinaryExpression(node) && ts.isAssignmentOperator(node.operatorToken.kind)) {
        const left = unwrap(node.left);
        if (ts.isIdentifier(left)) {
          const target = unalias(checker.getSymbolAtLocation(left));
          for (const name of valueExports) {
            if (target === canonicalExports.get(name)) {
              bindingMutations.push(`${relative}:${node.getStart(sourceFile)}:${name}`);
            }
          }
        }
      }
      if (!ts.isCallExpression(node)) return;
      const recordMutation = (receiver, method, kind) => {
        for (const name of bindingOriginNames(sourceFile, receiver, substitutions)) {
          if (["launchWorkOrderPriorities", "launchWorkOrderStatuses"].includes(name)) {
            vocabularyMutations.push(
              `${relative}:${node.getStart(sourceFile)}:${name}:${kind ?? method}`
            );
          }
        }
      };
      if (ts.isPropertyAccessExpression(node.expression) ||
          ts.isElementAccessExpression(node.expression)) {
        const method = accessPropertyName(node.expression);
        if (vocabularyMutatorNames.has(method)) {
          recordMutation(node.expression.expression, method);
        }
        if (["call", "apply"].includes(method) && node.arguments[0]) {
          const targetMethod = mutationMethodName(node.expression.expression);
          if (targetMethod) recordMutation(node.arguments[0], targetMethod, `prototype_${method}`);
        }
      }
      if (ts.isCallExpression(node.expression) &&
          (ts.isPropertyAccessExpression(node.expression.expression) ||
            ts.isElementAccessExpression(node.expression.expression)) &&
          accessPropertyName(node.expression.expression) === "get" &&
          ts.isIdentifier(unwrap(node.expression.expression.expression)) &&
          unwrap(node.expression.expression.expression).text === "Reflect" &&
          vocabularyMutatorNames.has(staticPropertyName(node.expression.arguments[1]))) {
        recordMutation(
          node.expression.arguments[0],
          staticPropertyName(node.expression.arguments[1]),
          "reflect_get"
        );
      }
      if ((ts.isPropertyAccessExpression(node.expression) ||
          ts.isElementAccessExpression(node.expression)) &&
          accessPropertyName(node.expression) === "apply" &&
          ts.isIdentifier(unwrap(node.expression.expression)) &&
          unwrap(node.expression.expression).text === "Reflect" && node.arguments[1]) {
        const targetMethod = mutationMethodName(node.arguments[0]);
        if (targetMethod) recordMutation(node.arguments[1], targetMethod, "reflect_apply");
      }
      const boundMutation = boundMutationEvidence(node.expression);
      if (boundMutation) {
        recordMutation(boundMutation.receiver, boundMutation.method, "prototype_bind");
      }
      const hasCanonicalArgument = node.arguments.some((argument) =>
        bindingOriginNames(sourceFile, argument, substitutions).size > 0);
      if (!hasCanonicalArgument) return;
      for (const target of callableTargets(node.expression)) {
        if (target.getSourceFile() !== sourceFile || !target.body || seenTargets.has(target)) continue;
        const mapped = new Map(substitutions);
        target.parameters.forEach((parameter, index) => {
          if (!ts.isIdentifier(parameter.name) || !node.arguments[index]) return;
          const symbol = checker.getSymbolAtLocation(parameter.name);
          if (symbol) mapped.set(symbol, node.arguments[index]);
        });
        const nestedSeen = new Set([...seenTargets, target]);
        function inspectTarget(current) {
          inspectMutations(relative, sourceFile, current, mapped, nestedSeen);
          ts.forEachChild(current, inspectTarget);
        }
        inspectTarget(target.body);
      }
    }

    for (const sourceFile of program.getSourceFiles()) {
      const relative = path.relative(rootDir, sourceFile.fileName);
      if (!relative.startsWith(`cloudflare${path.sep}`) || relative.endsWith(".test.ts") ||
          relative.endsWith(".d.ts")) continue;
      accesses.push(...hardenedModuleAccesses(sourceFile, "launchWorkOrderUpdatePrimitives")
        .map((entry) => ({ ...entry, path: relative })));
      for (const statement of sourceFile.statements) {
        if (ts.isImportDeclaration(statement) && ts.isStringLiteral(statement.moduleSpecifier) &&
            statement.moduleSpecifier.text.includes("launchWorkOrderUpdatePrimitives")) {
          const actual = statement.importClause?.namedBindings &&
            ts.isNamedImports(statement.importClause.namedBindings)
            ? statement.importClause.namedBindings.elements.map((element) => [
              element.propertyName?.text ?? element.name.text,
              Boolean(statement.importClause?.isTypeOnly || element.isTypeOnly)
            ]).sort(compareJson)
            : [];
          const hasAlias = Boolean(statement.importClause?.namedBindings &&
              ts.isNamedImports(statement.importClause.namedBindings) &&
              statement.importClause.namedBindings.elements.some((element) => element.propertyName));
          const allowedDistrictAlias = relative === districtModelFilePath &&
            statement.importClause?.namedBindings &&
            ts.isNamedImports(statement.importClause.namedBindings) &&
            statement.importClause.namedBindings.elements.length === 1 &&
            statement.importClause.namedBindings.elements[0]?.propertyName?.text ===
              "LaunchWorkOrderPriority" &&
            statement.importClause.namedBindings.elements[0]?.name.text ===
              "DistrictLaunchWorkOrderPriority";
          if ((hasAlias && !allowedDistrictAlias) ||
              JSON.stringify(actual) !== JSON.stringify(expectedCanonicalImports.get(relative) ?? [])) {
            importOwnerFailures.push(`${relative}:import`);
          }
        }
        if (ts.isExportDeclaration(statement) && statement.moduleSpecifier &&
            ts.isStringLiteral(statement.moduleSpecifier) &&
            statement.moduleSpecifier.text.includes("launchWorkOrderUpdatePrimitives")) {
          const actual = statement.exportClause && ts.isNamedExports(statement.exportClause)
            ? statement.exportClause.elements.map((element) => [
              element.propertyName?.text ?? element.name.text,
              Boolean(statement.isTypeOnly || element.isTypeOnly)
            ]).sort(compareJson)
            : [];
          const expected = relative === writeModelFilePath
            ? typeExports.map((name) => [name, true]).sort(compareJson)
            : relative === districtModelFilePath
              ? [["LaunchWorkOrderPriority", true]]
              : [];
          const allowedDistrictAlias = relative === districtModelFilePath &&
            statement.exportClause && ts.isNamedExports(statement.exportClause) &&
            statement.exportClause.elements.length === 1 &&
            statement.exportClause.elements[0]?.propertyName?.text ===
              "LaunchWorkOrderPriority" &&
            statement.exportClause.elements[0]?.name.text ===
              "DistrictLaunchWorkOrderPriority";
          if (![writeModelFilePath, districtModelFilePath].includes(relative) ||
              (statement.exportClause?.elements.some((element) => element.propertyName) &&
                !allowedDistrictAlias) ||
              JSON.stringify(actual) !== JSON.stringify(expected)) {
            importOwnerFailures.push(`${relative}:export`);
          }
        }
      }
      function visit(node) {
        const moduleStringCandidates = ts.isCallExpression(node)
          ? node.arguments.flatMap((argument) => staticStringValues(argument))
          : ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken ||
              ts.isTemplateExpression(node)
            ? staticStringValues(node)
            : ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)
              ? [node.text]
              : [];
        if (moduleStringCandidates.some((value) =>
          value.includes("launchWorkOrderUpdatePrimitives") ||
          value.includes("launchWorkOrderUpdate")) &&
            !((ts.isImportDeclaration(node.parent) || ts.isExportDeclaration(node.parent)) &&
              node.parent.moduleSpecifier === node)) {
          moduleLiteralFailures.push(
            `${relative}:${node.getStart()}:${moduleStringCandidates.sort().join("|")}`
          );
        }
        inspectSemanticClone(relative, node);
        inspectMutations(relative, sourceFile, node);
        for (const identifier of ownerIdentifiers(node)) {
          if (Object.hasOwn(ownedDeclarations, identifier.text)) {
            ownedDeclarations[identifier.text].push(`${relative}:${ts.SyntaxKind[node.kind]}`);
          }
        }
        if (ts.isIdentifier(node) && Object.hasOwn(counts, node.text)) {
          const observed = ts.isShorthandPropertyAssignment(node.parent)
            ? checker.getShorthandAssignmentValueSymbol(node.parent)
            : checker.getSymbolAtLocation(node);
          if (unalias(observed) === canonicalExports.get(node.text)) {
            counts[node.text] += 1;
            locations[node.text].push(`${relative}:${ts.SyntaxKind[node.parent.kind]}`);
          }
        }
        ts.forEachChild(node, visit);
      }
      visit(sourceFile);
    }
    for (const values of Object.values(ownedDeclarations)) values.sort();
    for (const sourceFile of program.getSourceFiles()) {
      const relative = path.relative(rootDir, sourceFile.fileName);
      if (!relative.startsWith(`cloudflare${path.sep}`) || relative.endsWith(".test.ts") ||
          relative.endsWith(".d.ts")) continue;
      const sourceSymbol = checker.getSymbolAtLocation(sourceFile);
      if (!sourceSymbol) continue;
      for (const exported of checker.getExportsOfModule(sourceSymbol)) {
        const target = unalias(exported);
        const canonicalName = canonicalNames.find((name) => target === canonicalExports.get(name));
        if (!canonicalName) continue;
        const allowed = relative === moduleFilePath ||
          (relative === writeModelFilePath && typeExports.includes(canonicalName) &&
            exported.name === canonicalName) ||
          (relative === districtModelFilePath && canonicalName === "LaunchWorkOrderPriority" &&
            exported.name === "DistrictLaunchWorkOrderPriority");
        if (!allowed) alternateExportFailures.push(`${relative}:${exported.name}`);
      }
    }
    const normalizedAccesses = accesses.map((entry) => [entry.path, entry.kind, entry.value])
      .sort(compareJson);
    semanticCloneFailures.sort();
    alternateExportFailures.sort();
    bindingMutations.sort();
    importOwnerFailures.sort();
    const normalizedModuleLiteralFailures = [...new Set(moduleLiteralFailures)].sort();
    const normalizedValidationUses = [...new Map(validationUses.map((entry) => [
      JSON.stringify(entry),
      entry
    ])).values()].sort(compareJson);
    const normalizedVocabularyMutations = [...new Set(vocabularyMutations)].sort();
    return {
      accesses: normalizedAccesses,
      alternateExportFailures,
      bindingMutations,
      counts,
      importOwnerFailures,
      locations,
      moduleLiteralFailures: normalizedModuleLiteralFailures,
      ownedDeclarations,
      semanticCloneFailures,
      validationUses: normalizedValidationUses,
      valid: recordsEqual(counts, expectedResolvedCounts) &&
        recordsEqual(ownedDeclarations, expectedOwnedDeclarationManifest) &&
        JSON.stringify(normalizedAccesses) === JSON.stringify(expectedAccesses) &&
        alternateExportFailures.length === 0 && bindingMutations.length === 0 &&
        importOwnerFailures.length === 0 && normalizedModuleLiteralFailures.length === 0 &&
        JSON.stringify(normalizedValidationUses) === JSON.stringify(expectedValidationUses) &&
        semanticCloneFailures.length === 0 &&
        normalizedVocabularyMutations.length === 0,
      vocabularyMutations: normalizedVocabularyMutations
    };
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error), valid: false };
  }
}

function wholeProgramNegativeFixtureEvidence({ rootDir, typeOwnershipContext }) {
  try {
    const { program } = typeOwnershipContext ?? {};
    if (!program) return { valid: false };
    const options = program.getCompilerOptions();
    const base = path.resolve(rootDir, "cloudflare/api-worker");
    const paths = Object.fromEntries([
      "loader", "reflect", "reflectAlias", "global", "globalAlias", "moduleAlias",
      "arrayDestructuredLoader", "moduleDestructuredLoader", "objectLoader",
      "arrayIndexLoader", "nestedObjectLoader", "computedObjectLoader",
      "createRequireDestructuredLoader", "objectAssignLoader", "reflectGetLoader",
      "loaderStability", "owner", "alias", "bodyClone", "priorityClone",
      "statusClone", "inputClone", "intersectionInputClone", "parser",
      "recursiveParser", "opaqueParser", "directMutation", "aliasMutation",
      "objectMutation", "destructuredMutation", "wrapperMutation",
      "reflectMutation", "reflectApplyMutation", "prototypeCallMutation",
      "prototypeApplyMutation", "prototypeBindMutation", "prototypeAliasMutation",
      "prototypeWrapperMutation", "descriptorMutation", "definePropertyMutation",
      "widenedPriorityUse", "paddedWidenedPriorityUse", "widenedStatusUse",
      "priorityFallback", "widenedPriorityType", "widenedInput", "promiseCallbackLoader",
      "arrayCallbackLoader", "iifeCallbackLoader", "stability"
    ].map((name) => [name, path.join(base, `launch-work-order-update-${name}-fixture.ts`)]));
    const virtualSources = new Map([
      [paths.loader, `
import { createRequire as createHiddenLaunchRequire } from "node:module";
import * as hiddenNodeModule from "node:module";
const launchPrefix = "./launchWorkOrderUpdate";
const launchPath = launchPrefix + "Primitives";
const loadLaunch = require;
loadLaunch(launchPath);
void import(launchPath);
require.bind(null)(launchPath);
const hiddenRequire = createHiddenLaunchRequire(import.meta.url);
const hiddenNamespaceRequire = hiddenNodeModule.createRequire(import.meta.url);
hiddenRequire(launchPath);
hiddenNamespaceRequire(launchPath);
`],
      [paths.reflect, `Reflect.apply(require, undefined, ["./launchWorkOrderUpdatePrimitives"]);`],
      [paths.reflectAlias, `const runtimeReflect = Reflect; runtimeReflect.apply(require, undefined, ["./launchWorkOrderUpdatePrimitives"]);`],
      [paths.global, `(globalThis as typeof globalThis & { require(id: string): unknown }).require("./launchWorkOrderUpdatePrimitives");`],
      [paths.globalAlias, `const runtimeGlobal = globalThis as typeof globalThis & { require(id: string): unknown }; runtimeGlobal.require("./launchWorkOrderUpdatePrimitives");`],
      [paths.moduleAlias, `const runtimeModule = module; runtimeModule.require("./launchWorkOrderUpdatePrimitives");`],
      [paths.arrayDestructuredLoader, `const [load] = [require]; load("./launchWorkOrderUpdatePrimitives");`],
      [paths.moduleDestructuredLoader, `const { require: load } = module; load("./launchWorkOrderUpdatePrimitives");`],
      [paths.objectLoader, `const box = { load: require }; box.load("./launchWorkOrderUpdatePrimitives");`],
      [paths.arrayIndexLoader, `[require][0]("./launchWorkOrderUpdatePrimitives");`],
      [paths.nestedObjectLoader, `const box = { inner: { load: require } }; box.inner.load("./launchWorkOrderUpdatePrimitives");`],
      [paths.computedObjectLoader, `const key = "load"; const box = { [key]: require }; box[key]("./launchWorkOrderUpdatePrimitives");`],
      [paths.createRequireDestructuredLoader, `
import * as nodeModuleTools from "node:module";
const { createRequire: makeRequire } = nodeModuleTools;
makeRequire(import.meta.url)("./launchWorkOrderUpdatePrimitives");
`],
      [paths.objectAssignLoader, `Object.assign({}, { load: require }).load("./launchWorkOrderUpdatePrimitives");`],
      [paths.reflectGetLoader, `Reflect.get({ load: require }, "load")("./launchWorkOrderUpdatePrimitives");`],
      [paths.promiseCallbackLoader, `Promise.resolve(require).then((load) => load("./launchWorkOrderUpdatePrimitives"));`],
      [paths.arrayCallbackLoader, `
const hiddenLaunchPrefix = "./launchWork";
const hiddenLaunchSuffix = "OrderUpdatePrimitives";
[require].forEach((load) => load(hiddenLaunchPrefix + hiddenLaunchSuffix));
`],
      [paths.iifeCallbackLoader, `
const hiddenLaunchPrefix = "./launchWork";
const hiddenLaunchSuffix = "OrderUpdatePrimitives";
((load) => load(hiddenLaunchPrefix + hiddenLaunchSuffix))(require);
`],
      [paths.loaderStability, `import * as nodeModuleTools from "node:module"; nodeModuleTools.isBuiltin("node:fs");`],
      [paths.owner, `
export type LaunchWorkOrderPriority = "drift";
export type LaunchWorkOrderStatus = "drift";
export type WorkerLaunchWorkOrderUpdateInput = { drift: true };
export const launchWorkOrderPriorities = new Set(["drift"]);
export const launchWorkOrderStatuses = new Set(["drift"]);
export const launchWorkOrderUpdateBodyKeys = new Set(["drift"]);
export function launchWorkOrderUpdateInvalidRequest() { return new Error("drift"); }
export function launchWorkOrderUpdateTimestamp() { return "drift"; }
export async function launchWorkOrderUpdateInputFromRequest(_request: Request) { return {}; }
`],
      [paths.alias, `
export {
  launchWorkOrderPriorities as alternatePriorities,
  launchWorkOrderStatuses as alternateStatuses,
  launchWorkOrderUpdateInputFromRequest as alternateParser
} from "./launchWorkOrderUpdatePrimitives";
export type {
  LaunchWorkOrderPriority as AlternatePriority,
  LaunchWorkOrderStatus as AlternateStatus,
  WorkerLaunchWorkOrderUpdateInput as AlternateInput
} from "./launchWorkOrderUpdatePrimitives";
`],
      [paths.bodyClone, `
const first = ["dueAt", "note", "ownerName"];
const hiddenBodyKeys = new Set([...first, "ownerUserId", "priority", "status"]);
void hiddenBodyKeys;
`],
      [paths.priorityClone, `
type NormalPriority = "normal";
type HiddenPriority = NormalPriority | "high" | "urgent";
const first = ["normal"];
const hiddenPriorities = new Set([...first, "high", "urgent"]);
void hiddenPriorities; void (null as HiddenPriority | null);
`],
      [paths.statusClone, `
type InitialStatuses = "open" | "in_progress";
type HiddenStatus = InitialStatuses | "blocked" | "completed";
const hiddenStatuses = new Set<string>();
for (const status of ["open", "in_progress", "blocked", "completed"]) hiddenStatuses.add(status);
void hiddenStatuses; void (null as HiddenStatus | null);
`],
      [paths.inputClone, `
type HiddenInput = {
  dueAt?: string; note?: string; ownerName?: string; ownerUserId?: string;
  priority?: string; status?: string;
};
void (null as HiddenInput | null);
`],
      [paths.intersectionInputClone, `
type FirstFields = { dueAt?: string; note?: string; ownerName?: string };
type SecondFields = { ownerUserId?: string; priority?: string; status?: string };
type HiddenInput = FirstFields & SecondFields;
void (null as HiddenInput | null);
`],
      [paths.parser, `
async function permissiveLaunchWorkOrderUpdateParser(request: Request) {
  const parsed = await request.json() as Record<string, unknown>;
  return {
    dueAt: parsed.dueAt, note: parsed.note, ownerName: parsed.ownerName,
    ownerUserId: parsed.ownerUserId, priority: parsed.priority, status: parsed.status
  };
}
void permissiveLaunchWorkOrderUpdateParser;
`],
      [paths.recursiveParser, `
function project(parsed: Record<string, unknown>) {
  return {
    dueAt: parsed.dueAt, note: parsed.note, ownerName: parsed.ownerName,
    ownerUserId: parsed.ownerUserId, priority: parsed.priority, status: parsed.status
  };
}
async function decodeLaunchWorkOrderUpdate(request: Request) {
  return project(await request.json() as Record<string, unknown>);
}
void decodeLaunchWorkOrderUpdate;
`],
      [paths.opaqueParser, `async function decodeLaunchWorkOrderUpdate(request: Request) { return request.json(); } void decodeLaunchWorkOrderUpdate;`],
      [paths.directMutation, `
import { launchWorkOrderStatuses, type LaunchWorkOrderStatus } from "./launchWorkOrderUpdatePrimitives";
(launchWorkOrderStatuses as Set<LaunchWorkOrderStatus>).add("open");
`],
      [paths.aliasMutation, `
import { launchWorkOrderPriorities, type LaunchWorkOrderPriority } from "./launchWorkOrderUpdatePrimitives";
const mutable = launchWorkOrderPriorities as Set<LaunchWorkOrderPriority>;
mutable.clear();
`],
      [paths.objectMutation, `
import { launchWorkOrderStatuses, type LaunchWorkOrderStatus } from "./launchWorkOrderUpdatePrimitives";
const box = { values: launchWorkOrderStatuses as Set<LaunchWorkOrderStatus> };
box.values.delete("open");
`],
      [paths.destructuredMutation, `
import { launchWorkOrderPriorities, type LaunchWorkOrderPriority } from "./launchWorkOrderUpdatePrimitives";
const { values } = { values: launchWorkOrderPriorities as Set<LaunchWorkOrderPriority> };
values.add("urgent");
`],
      [paths.wrapperMutation, `
import { launchWorkOrderStatuses, type LaunchWorkOrderStatus } from "./launchWorkOrderUpdatePrimitives";
const identity = <T>(value: T): T => value;
identity(launchWorkOrderStatuses as Set<LaunchWorkOrderStatus>).clear();
`],
      [paths.reflectMutation, `
import { launchWorkOrderStatuses, type LaunchWorkOrderStatus } from "./launchWorkOrderUpdatePrimitives";
Reflect.get(launchWorkOrderStatuses as Set<LaunchWorkOrderStatus>, "add")("open");
`],
      [paths.reflectApplyMutation, `
import { launchWorkOrderPriorities, type LaunchWorkOrderPriority } from "./launchWorkOrderUpdatePrimitives";
Reflect.apply(Set.prototype.add, launchWorkOrderPriorities as Set<LaunchWorkOrderPriority>, ["urgent"]);
`],
      [paths.prototypeCallMutation, `
import { launchWorkOrderStatuses, type LaunchWorkOrderStatus } from "./launchWorkOrderUpdatePrimitives";
Set.prototype.add.call(launchWorkOrderStatuses as Set<LaunchWorkOrderStatus>, "open");
`],
      [paths.prototypeApplyMutation, `
import { launchWorkOrderPriorities, type LaunchWorkOrderPriority } from "./launchWorkOrderUpdatePrimitives";
Set.prototype.delete.apply(launchWorkOrderPriorities as Set<LaunchWorkOrderPriority>, ["urgent"]);
`],
      [paths.prototypeBindMutation, `
import { launchWorkOrderStatuses, type LaunchWorkOrderStatus } from "./launchWorkOrderUpdatePrimitives";
const mutate = Set.prototype.clear.bind(launchWorkOrderStatuses as Set<LaunchWorkOrderStatus>);
mutate();
`],
      [paths.prototypeAliasMutation, `
import { launchWorkOrderPriorities, type LaunchWorkOrderPriority } from "./launchWorkOrderUpdatePrimitives";
const add = Set.prototype.add;
add.call(launchWorkOrderPriorities as Set<LaunchWorkOrderPriority>, "normal");
`],
      [paths.prototypeWrapperMutation, `
import { launchWorkOrderStatuses, type LaunchWorkOrderStatus } from "./launchWorkOrderUpdatePrimitives";
function mutate(target: Set<LaunchWorkOrderStatus>) {
  Set.prototype.add.call(target, "completed");
}
mutate(launchWorkOrderStatuses as Set<LaunchWorkOrderStatus>);
`],
      [paths.descriptorMutation, `
import { launchWorkOrderStatuses, type LaunchWorkOrderStatus } from "./launchWorkOrderUpdatePrimitives";
Object.getOwnPropertyDescriptor(Set.prototype, "add")!.value.call(
  launchWorkOrderStatuses as Set<LaunchWorkOrderStatus>,
  "completed"
);
`],
      [paths.definePropertyMutation, `
import { launchWorkOrderPriorities, type LaunchWorkOrderPriority } from "./launchWorkOrderUpdatePrimitives";
Object.defineProperty(
  {} as { mutate: typeof Set.prototype.delete },
  "mutate",
  { value: Set.prototype.delete }
).mutate.call(
  launchWorkOrderPriorities as Set<LaunchWorkOrderPriority>,
  "urgent"
);
`],
      [paths.widenedPriorityUse, `
import { launchWorkOrderPriorities, type LaunchWorkOrderPriority } from "./launchWorkOrderUpdatePrimitives";
function acceptsPriority(candidate: string) {
  return (void launchWorkOrderPriorities,
    new Set(["normal", "high", "urgent", "low"]).has(candidate as LaunchWorkOrderPriority));
}
void acceptsPriority;
`],
      [paths.paddedWidenedPriorityUse, `
import { launchWorkOrderPriorities, type LaunchWorkOrderPriority } from "./launchWorkOrderUpdatePrimitives";
function launchWorkOrderPriority(candidate: string) {
  return (void launchWorkOrderPriorities,
    void ("normal" as LaunchWorkOrderPriority),
    new Set(["normal", "high", "urgent", "low"]).has(candidate as any));
}
void launchWorkOrderPriority;
`],
      [paths.widenedStatusUse, `
import { launchWorkOrderStatuses, type LaunchWorkOrderStatus } from "./launchWorkOrderUpdatePrimitives";
function acceptsStatus(candidate: string) {
  return (void launchWorkOrderStatuses,
    ["open", "in_progress", "blocked", "completed", "cancelled"]
      .includes(candidate as LaunchWorkOrderStatus));
}
void acceptsStatus;
`],
      [paths.priorityFallback, `
import { launchWorkOrderPriorities, type LaunchWorkOrderPriority } from "./launchWorkOrderUpdatePrimitives";
function acceptsPriority(candidate: string) {
  return launchWorkOrderPriorities.has(candidate as LaunchWorkOrderPriority) || candidate === "low";
}
void acceptsPriority;
`],
      [paths.widenedPriorityType, `
import type { LaunchWorkOrderPriority } from "./launchWorkOrderUpdatePrimitives";
type HiddenPriority = LaunchWorkOrderPriority | "low";
void (null as HiddenPriority | null);
`],
      [paths.widenedInput, `
import type { WorkerLaunchWorkOrderUpdateInput } from "./launchWorkOrderUpdatePrimitives";
type HiddenInput = WorkerLaunchWorkOrderUpdateInput & { tenantId?: string };
void (null as HiddenInput | null);
`],
      [paths.stability, `
type UnrelatedStatus = "open" | "closed";
const unrelated = new Set<UnrelatedStatus>(["open", "closed"]);
function unrelatedRequestDecoder(request: Request) { return request.text(); }
void unrelated; void unrelatedRequestDecoder;
`]
    ]);
    for (const [filePath, source] of virtualSources) {
      virtualSources.set(filePath, `export {};\n${source}`);
    }
    const host = ts.createCompilerHost(options, true);
    const originalFileExists = host.fileExists.bind(host);
    const originalReadFile = host.readFile.bind(host);
    const originalGetSourceFile = host.getSourceFile.bind(host);
    host.fileExists = (fileName) => virtualSources.has(path.resolve(fileName)) ||
      originalFileExists(fileName);
    host.readFile = (fileName) => virtualSources.get(path.resolve(fileName)) ??
      originalReadFile(fileName);
    host.getSourceFile = (fileName, languageVersion, onError, shouldCreateNewSourceFile) =>
      virtualSources.has(path.resolve(fileName))
        ? ts.createSourceFile(
          fileName,
          virtualSources.get(path.resolve(fileName)),
          languageVersion,
          true,
          ts.ScriptKind.TS
        )
        : originalGetSourceFile(fileName, languageVersion, onError, shouldCreateNewSourceFile);
    const fixtureProgram = ts.createProgram(
      [...program.getRootFileNames(), ...virtualSources.keys()],
      options,
      host
    );
    const evidence = ownershipEvidence({
      rootDir,
      typeOwnershipContext: {
        checker: fixtureProgram.getTypeChecker(),
        program: fixtureProgram
      }
    });
    const relative = (name) => path.relative(rootDir, paths[name]);
    const failureFor = (name, suffix) => evidence.semanticCloneFailures?.some((entry) =>
      entry.startsWith(`${relative(name)}:`) && entry.endsWith(`:${suffix}`));
    const mutationFor = (name) => evidence.vocabularyMutations?.some((entry) =>
      entry.startsWith(`${relative(name)}:`));
    const accessFor = (name) => evidence.accesses?.some((entry) =>
      entry[0] === relative(name) && entry[1] === "loader" &&
      entry[2] === "./launchWorkOrderUpdatePrimitives");
    const loaderFixtureNames = [
      "reflect", "reflectAlias", "global", "globalAlias", "moduleAlias",
      "arrayDestructuredLoader", "moduleDestructuredLoader", "objectLoader",
      "arrayIndexLoader", "nestedObjectLoader", "computedObjectLoader",
      "createRequireDestructuredLoader", "objectAssignLoader", "reflectGetLoader",
      "promiseCallbackLoader", "arrayCallbackLoader", "iifeCallbackLoader"
    ];
    const diagnosticCount = ts.getPreEmitDiagnostics(fixtureProgram).length;
    return {
      diagnosticCount,
      evidence,
      fixtureCount: virtualSources.size,
      loaderFixtureCount: loaderFixtureNames.length + 1,
      valid: evidence.valid === false && diagnosticCount === 0 &&
        virtualSources.size === Object.keys(paths).length &&
        loaderFixtureNames.every(accessFor) &&
        evidence.accesses?.filter((entry) => entry[0] === relative("loader") &&
          ["loader", "loader_factory"].includes(entry[1])).length >= 6 &&
        !evidence.accesses?.some((entry) => entry[0] === relative("loaderStability")) &&
        ownedNames.every((name) => evidence.ownedDeclarations?.[name]?.some((entry) =>
          entry.startsWith(`${relative("owner")}:`))) &&
        evidence.alternateExportFailures?.filter((entry) =>
          entry.startsWith(`${relative("alias")}:`)).length === 6 &&
        failureFor("bodyClone", "launch_update_body_keys") &&
        failureFor("priorityClone", "launch_priority_vocabulary") &&
        failureFor("priorityClone", "launch_priority_contract") &&
        failureFor("statusClone", "launch_status_vocabulary") &&
        failureFor("statusClone", "launch_status_contract") &&
        failureFor("inputClone", "launch_update_input_contract") &&
        failureFor("intersectionInputClone", "launch_update_input_contract") &&
        failureFor("parser", "launch_update_request_parser") &&
        failureFor("recursiveParser", "launch_update_request_parser") &&
        failureFor("opaqueParser", "launch_update_request_parser") &&
        failureFor("widenedPriorityUse", "launch_priority_vocabulary_use") &&
        failureFor("paddedWidenedPriorityUse", "launch_priority_vocabulary_use") &&
        failureFor("widenedStatusUse", "launch_status_vocabulary_use") &&
        failureFor("priorityFallback", "launch_priority_permissive_fallback") &&
        failureFor("widenedPriorityType", "launch_priority_contract_widened") &&
        failureFor("widenedInput", "launch_update_input_contract_widened") &&
        [
          "directMutation", "aliasMutation", "objectMutation", "destructuredMutation",
          "wrapperMutation", "reflectMutation", "reflectApplyMutation",
          "prototypeCallMutation", "prototypeApplyMutation", "prototypeBindMutation",
          "prototypeAliasMutation", "prototypeWrapperMutation", "descriptorMutation",
          "definePropertyMutation"
        ].every(mutationFor) &&
        !evidence.semanticCloneFailures?.some((entry) =>
          entry.startsWith(`${relative("stability")}:`)) &&
        !evidence.vocabularyMutations?.some((entry) =>
          entry.startsWith(`${relative("stability")}:`))
    };
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error), valid: false };
  }
}

function reportFreshnessEvidence(rootDir, report) {
  const generatedAtMs = Date.parse(report?.generatedAt ?? "");
  try {
    const newestSourceMtimeMs = Math.max(...[
      complianceModelFilePath,
      districtModelFilePath,
      incidentModelFilePath,
      integrationTestFilePath,
      launchModelFilePath,
      moduleFilePath,
      routeFilePath,
      snapshotModelFilePath,
      testFilePath,
      workerFilePath,
      writeModelFilePath
    ].map((filePath) => fs.statSync(path.resolve(rootDir, filePath)).mtimeMs));
    return {
      generatedAt: report?.generatedAt,
      generatedAtMs,
      newestSourceMtimeMs,
      valid: Number.isFinite(generatedAtMs) && generatedAtMs >= newestSourceMtimeMs
    };
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error), valid: false };
  }
}

function testFixtureEvidence(input) {
  const directMutants = [
    {
      label: "skipped_test",
      source: input.testSource.replace(
        '  it("accepts every launch work-order status and priority",',
        '  it.skip("accepts every launch work-order status and priority",'
      )
    },
    {
      label: "conditional_assertion",
      source: mutateTest(
        input.testSource,
        input.rootDir,
        testFilePath,
        "classifies invalid due dates with the exact authorization error",
        "    await expect(invalidDate).rejects.toBeInstanceOf(WorkerAuthorizationError);",
        "    if (Date.now() > 0) {\n      await expect(invalidDate).rejects.toBeInstanceOf(WorkerAuthorizationError);\n    }"
      )
    },
    {
      label: "early_exit_assertion",
      source: mutateTest(
        input.testSource,
        input.rootDir,
        testFilePath,
        "classifies invalid due dates with the exact authorization error",
        "    await expect(invalidDate).rejects.toBeInstanceOf(WorkerAuthorizationError);",
        "    return;\n    await expect(invalidDate).rejects.toBeInstanceOf(WorkerAuthorizationError);"
      )
    },
    {
      label: "empty_callback_assertion",
      source: mutateTest(
        input.testSource,
        input.rootDir,
        testFilePath,
        "classifies invalid due dates with the exact authorization error",
        "    await expect(invalidDate).rejects.toBeInstanceOf(WorkerAuthorizationError);",
        "    [].forEach(() => { expect(invalidDate).rejects.toBeInstanceOf(WorkerAuthorizationError); });"
      )
    },
    {
      label: "nested_callback_assertion",
      source: mutateTest(
        input.testSource,
        input.rootDir,
        testFilePath,
        "classifies invalid due dates with the exact authorization error",
        "    await expect(invalidDate).rejects.toBeInstanceOf(WorkerAuthorizationError);",
        "    const hiddenAssertion = () => expect(invalidDate).rejects.toBeInstanceOf(WorkerAuthorizationError);\n    void hiddenAssertion;"
      )
    },
    {
      label: "short_circuit_assertion",
      source: mutateTest(
        input.testSource,
        input.rootDir,
        testFilePath,
        "classifies invalid due dates with the exact authorization error",
        "    await expect(invalidDate).rejects.toBeInstanceOf(WorkerAuthorizationError);",
        "    Date.now() > 0 && expect(invalidDate).rejects.toBeInstanceOf(WorkerAuthorizationError);"
      )
    },
    {
      label: "loop_assertion",
      source: mutateTest(
        input.testSource,
        input.rootDir,
        testFilePath,
        "classifies invalid due dates with the exact authorization error",
        "    await expect(invalidDate).rejects.toBeInstanceOf(WorkerAuthorizationError);",
        "    while (false) { expect(invalidDate).rejects.toBeInstanceOf(WorkerAuthorizationError); }"
      )
    },
    {
      label: "mock_replacement",
      source: mutateTest(
        input.testSource,
        input.rootDir,
        testFilePath,
        "classifies invalid due dates with the exact authorization error",
        "    const invalidDate =",
        "    vi.doMock(\"./launchWorkOrderUpdatePrimitives\", () => ({}));\n    const invalidDate ="
      )
    },
    {
      label: "fake_expect",
      source: mutateTest(
        input.testSource,
        input.rootDir,
        testFilePath,
        "classifies invalid due dates with the exact authorization error",
        "    await expect(invalidDate).rejects.toBeInstanceOf(WorkerAuthorizationError);",
        "    await globalThis.expect(invalidDate).rejects.toBeInstanceOf(WorkerAuthorizationError);"
      )
    },
    {
      label: "commented_assertion",
      source: mutateTest(
        input.testSource,
        input.rootDir,
        testFilePath,
        "classifies invalid due dates with the exact authorization error",
        "    await expect(invalidDate).rejects.toBeInstanceOf(WorkerAuthorizationError);",
        "    // await expect(invalidDate).rejects.toBeInstanceOf(WorkerAuthorizationError);"
      )
    }
  ];
  const integrationTitle =
    "rejects invalid launch work-order due dates as request errors before opening PostgreSQL";
  const integrationMutants = [
    {
      label: "integration_status_drift",
      source: mutateTest(
        input.integrationTestSource,
        input.rootDir,
        integrationTestFilePath,
        integrationTitle,
        "    expect(response.status).toBe(400);",
        "    expect(response.status).toBe(503);"
      )
    },
    {
      label: "integration_error_drift",
      source: mutateTest(
        input.integrationTestSource,
        input.rootDir,
        integrationTestFilePath,
        integrationTitle,
        '      error: "invalid_request_body",',
        '      error: "launch_work_order_update_unavailable",'
      )
    },
    {
      label: "integration_pre_db_assertion_removed",
      source: mutateTest(
        input.integrationTestSource,
        input.rootDir,
        integrationTestFilePath,
        integrationTitle,
        "    expect(createPostgresClient).not.toHaveBeenCalled();",
        "    void createPostgresClient;"
      )
    }
  ];
  function directValid(source) {
    return testDigestEvidence({
      expectedDigests: expectedDirectTestDigests,
      expectedExpectCounts: expectedDirectExpectCounts,
      rootDir: input.rootDir,
      source,
      sourcePath: testFilePath,
      suiteTitle: "launchWorkOrderUpdatePrimitives"
    }).valid;
  }
  function integrationValid(source) {
    return testDigestEvidence({
      expectedDigests: expectedIntegrationTestDigests,
      rootDir: input.rootDir,
      source,
      sourcePath: integrationTestFilePath,
      suiteTitle: "Cloudflare API Worker"
    }).valid;
  }
  const failures = [
    ...directMutants.filter((item) => item.source === input.testSource || directValid(item.source))
      .map((item) => item.label),
    ...integrationMutants.filter((item) =>
      item.source === input.integrationTestSource || integrationValid(item.source))
      .map((item) => item.label)
  ];
  return {
    directFixtureCount: directMutants.length,
    failures,
    integrationFixtureCount: integrationMutants.length,
    valid: directMutants.length === 10 && integrationMutants.length === 3 && failures.length === 0
  };
}

export function checkApiWorkerLaunchWorkOrderUpdatePrimitivesBoundary(input) {
  const canonical = safeSourceEvidence(input);
  const ownership = ownershipEvidence(input);
  const wholeProgramNegativeFixture = wholeProgramNegativeFixtureEvidence(input);
  const directTests = testDigestEvidence({
    expectedDigests: expectedDirectTestDigests,
    expectedExpectCounts: expectedDirectExpectCounts,
    rootDir: input.rootDir,
    source: input.testSource,
    sourcePath: testFilePath,
    suiteTitle: "launchWorkOrderUpdatePrimitives"
  });
  const integrationTests = testDigestEvidence({
    expectedDigests: expectedIntegrationTestDigests,
    rootDir: input.rootDir,
    source: input.integrationTestSource,
    sourcePath: integrationTestFilePath,
    suiteTitle: "Cloudflare API Worker"
  });
  const directExecution = executionEvidence(
    input.behaviorReport,
    testFilePath,
    Object.keys(expectedDirectTestDigests)
  );
  const integrationExecution = executionEvidence(
    input.behaviorReport,
    integrationTestFilePath,
    Object.keys(expectedIntegrationTestDigests)
  );
  const reportFreshness = reportFreshnessEvidence(input.rootDir, input.behaviorReport);
  const testFixtures = testFixtureEvidence(input);
  const fixtures = [
    fixture("missing_parser_export", "module", input.moduleSource, "export async function launchWorkOrderUpdateInputFromRequest", "async function launchWorkOrderUpdateInputFromRequest", ["module_declaration_invalid:launchWorkOrderUpdateInputFromRequest", "module_export_manifest_invalid"]),
    fixture("export_private_error", "module", input.moduleSource, "function launchWorkOrderUpdateInvalidRequest", "export function launchWorkOrderUpdateInvalidRequest", ["module_declaration_invalid:launchWorkOrderUpdateInvalidRequest", "module_export_manifest_invalid"]),
    fixture("export_private_timestamp", "module", input.moduleSource, "function launchWorkOrderUpdateTimestamp", "export function launchWorkOrderUpdateTimestamp", ["module_declaration_invalid:launchWorkOrderUpdateTimestamp", "module_export_manifest_invalid"]),
    fixture("priority_type_drift", "module", input.moduleSource, '"normal" | "high" | "urgent"', '"low" | "normal" | "high" | "urgent"', ["module_declaration_invalid:LaunchWorkOrderPriority"]),
    fixture("status_type_drift", "module", input.moduleSource, '"open" | "in_progress" | "blocked" | "completed"', '"open" | "in_progress" | "blocked" | "completed" | "cancelled"', ["module_declaration_invalid:LaunchWorkOrderStatus"]),
    fixture("input_type_drift", "module", input.moduleSource, "  status?: LaunchWorkOrderStatus;\n};", "  status?: LaunchWorkOrderStatus;\n  tenantId?: string;\n};", ["module_declaration_invalid:WorkerLaunchWorkOrderUpdateInput"]),
    fixture("body_key_added", "module", input.moduleSource, '  "status"\n]);', '  "status",\n  "tenantId"\n]);', ["module_declaration_invalid:launchWorkOrderUpdateBodyKeys"]),
    fixture("body_key_removed", "module", input.moduleSource, '  "ownerName",\n', "", ["module_declaration_invalid:launchWorkOrderUpdateBodyKeys"]),
    fixture("priority_vocabulary_drift", "module", input.moduleSource, '  "urgent"\n]);', '  "urgent",\n  "low"\n]);', ["module_declaration_invalid:launchWorkOrderPriorities"]),
    fixture("status_vocabulary_drift", "module", input.moduleSource, '  "completed"\n]);', '  "completed",\n  "cancelled"\n]);', ["module_declaration_invalid:launchWorkOrderStatuses"]),
    fixture("priority_mutable_annotation", "module", input.moduleSource, "launchWorkOrderPriorities: ReadonlySet<LaunchWorkOrderPriority>", "launchWorkOrderPriorities: Set<LaunchWorkOrderPriority>", ["module_declaration_invalid:launchWorkOrderPriorities"]),
    fixture("status_mutable_annotation", "module", input.moduleSource, "launchWorkOrderStatuses: ReadonlySet<LaunchWorkOrderStatus>", "launchWorkOrderStatuses: Set<LaunchWorkOrderStatus>", ["module_declaration_invalid:launchWorkOrderStatuses"]),
    fixture("error_status_drift", "module", input.moduleSource, 'new WorkerAuthorizationError(400, "invalid_request_body")', 'new WorkerAuthorizationError(403, "invalid_request_body")', ["module_declaration_invalid:launchWorkOrderUpdateInvalidRequest"]),
    fixture("error_code_drift", "module", input.moduleSource, 'new WorkerAuthorizationError(400, "invalid_request_body")', 'new WorkerAuthorizationError(400, "invalid_launch_work_order")', ["module_declaration_invalid:launchWorkOrderUpdateInvalidRequest"]),
    fixture("timestamp_validation_removed", "module", input.moduleSource, "  const timestamp = isoTimestamp(value);", "  const timestamp = typeof value === \"string\" ? value : undefined;", ["module_declaration_invalid:launchWorkOrderUpdateTimestamp"]),
    fixture("timestamp_fallback_added", "module", input.moduleSource, "  return timestamp;\n}", "  return timestamp ?? String(value);\n}", ["module_declaration_invalid:launchWorkOrderUpdateTimestamp"]),
    fixture("declared_limit_drift", "module", input.moduleSource, "Number(contentLength) > 4096", "Number(contentLength) > 8192", ["module_declaration_invalid:launchWorkOrderUpdateInputFromRequest"]),
    fixture("actual_limit_drift", "module", input.moduleSource, "rawBody.length > 4096", "rawBody.length > 8192", ["module_declaration_invalid:launchWorkOrderUpdateInputFromRequest"]),
    fixture("content_type_drift", "module", input.moduleSource, '!contentType.includes("application/json")', '!contentType.includes("text/plain")', ["module_declaration_invalid:launchWorkOrderUpdateInputFromRequest"]),
    fixture("body_read_twice", "module", input.moduleSource, "  const rawBody = await request.text();", "  await request.text();\n  const rawBody = await request.text();", ["module_declaration_invalid:launchWorkOrderUpdateInputFromRequest"]),
    fixture("empty_body_fallback_drift", "module", input.moduleSource, "rawBody.trim() ? JSON.parse(rawBody) as unknown : {}", "rawBody.trim() ? JSON.parse(rawBody) as unknown : { status: \"open\" }", ["module_declaration_invalid:launchWorkOrderUpdateInputFromRequest"]),
    fixture("root_validation_removed", "module", input.moduleSource, "    !isRecord(parsed) ||\n", "", ["module_declaration_invalid:launchWorkOrderUpdateInputFromRequest"]),
    fixture("key_validation_removed", "module", input.moduleSource, "    Object.keys(parsed).some((key) => !launchWorkOrderUpdateBodyKeys.has(key))", "    false", ["module_declaration_invalid:launchWorkOrderUpdateInputFromRequest"]),
    fixture("mutation_presence_removed", "module", input.moduleSource, "  if (\n    parsed.status === undefined &&\n    parsed.priority === undefined &&\n    parsed.ownerUserId === undefined &&\n    parsed.dueAt === undefined\n  ) {\n    throw launchWorkOrderUpdateInvalidRequest();\n  }\n\n", "", ["module_declaration_invalid:launchWorkOrderUpdateInputFromRequest"]),
    fixture("annotation_authorizes_mutation", "module", input.moduleSource, "    parsed.dueAt === undefined", "    parsed.dueAt === undefined &&\n    parsed.note === undefined", ["module_declaration_invalid:launchWorkOrderUpdateInputFromRequest"]),
    fixture("status_validation_removed", "module", input.moduleSource, "    !launchWorkOrderStatuses.has(parsed.status as LaunchWorkOrderStatus)", "    false", ["module_declaration_invalid:launchWorkOrderUpdateInputFromRequest"]),
    fixture("priority_validation_removed", "module", input.moduleSource, "    !launchWorkOrderPriorities.has(parsed.priority as LaunchWorkOrderPriority)", "    false", ["module_declaration_invalid:launchWorkOrderUpdateInputFromRequest"]),
    fixture("owner_id_limit_drift", "module", input.moduleSource, "launchInputSafeText(parsed.ownerUserId, 160)", "launchInputSafeText(parsed.ownerUserId, 320)", ["module_declaration_invalid:launchWorkOrderUpdateInputFromRequest"]),
    fixture("owner_name_limit_drift", "module", input.moduleSource, "launchInputSafeText(parsed.ownerName, 160)", "launchInputSafeText(parsed.ownerName, 320)", ["module_declaration_invalid:launchWorkOrderUpdateInputFromRequest"]),
    fixture("note_limit_drift", "module", input.moduleSource, "launchInputSafeText(parsed.note, 600)", "launchInputSafeText(parsed.note, 1200)", ["module_declaration_invalid:launchWorkOrderUpdateInputFromRequest"]),
    fixture("owner_path_guard_removed", "module", input.moduleSource, "(!ownerUserId || !workerPathParamPattern.test(ownerUserId))", "!ownerUserId", ["module_declaration_invalid:launchWorkOrderUpdateInputFromRequest"]),
    fixture("due_date_auth_helper_bypassed", "module", input.moduleSource, "    : launchWorkOrderUpdateTimestamp(parsed.dueAt);", "    : isoTimestamp(parsed.dueAt);", ["module_declaration_invalid:launchWorkOrderUpdateInputFromRequest"]),
    fixture("route_wiring_drift", "worker", input.workerSource, "    inputFromRequest: launchWorkOrderUpdateInputFromRequest,", "    inputFromRequest: async () => ({ status: \"open\" }),", ["route_call_invalid"]),
    fixture("worker_priority_validation_widened", "worker", input.workerSource, "  if (!candidate || !launchWorkOrderPriorities.has(candidate as LaunchWorkOrderPriority)) {", "  if (!candidate || !(void launchWorkOrderPriorities, void (\"normal\" as LaunchWorkOrderPriority), new Set([\"normal\", \"high\", \"urgent\", \"low\"]).has(candidate as any))) {", ["worker_validation_invalid"]),
    fixture("worker_status_descriptor_mutation", "worker", input.workerSource, "  if (!candidate || !launchWorkOrderStatuses.has(candidate as LaunchWorkOrderStatus)) {", "  if (!candidate || !Object.getOwnPropertyDescriptor(Set.prototype, \"add\")!.value.call(launchWorkOrderStatuses, candidate as LaunchWorkOrderStatus)) {", ["worker_validation_invalid"]),
    fixture("duplicate_shell_parser", "worker", input.workerSource, "function incidentUpdateSafeText", "async function launchWorkOrderUpdateInputFromRequest(_request: Request) { return {}; }\n\nfunction incidentUpdateSafeText", ["duplicate_local_owner"]),
    fixture("duplicate_shell_type", "worker", input.workerSource, "type LaunchWorkOrderCategory =", 'type LaunchWorkOrderPriority = "normal" | "high" | "urgent";\n\ntype LaunchWorkOrderCategory =', ["duplicate_local_owner"]),
    fixture("dynamic_import", "worker", input.workerSource, "export default workerEntrypoint;", `void import("${moduleSpecifier}");\nexport default workerEntrypoint;`, ["module_access_invalid"]),
    fixture("split_require_loader", "worker", input.workerSource, "export default workerEntrypoint;", `const launchUpdatePrefix = "./api-worker/launchWorkOrderUpdate";\nrequire(launchUpdatePrefix + "Primitives");\nexport default workerEntrypoint;`, ["module_access_invalid"]),
    fixture("write_model_import_removed", "writeModel", input.writeModelSource, 'import type {\n  LaunchWorkOrderPriority,\n  LaunchWorkOrderStatus,\n  WorkerLaunchWorkOrderUpdateInput\n} from "./launchWorkOrderUpdatePrimitives";\n', "", ["write_model_type_bridge_invalid"]),
    fixture("write_model_export_removed", "writeModel", input.writeModelSource, 'export type {\n  LaunchWorkOrderPriority,\n  LaunchWorkOrderStatus,\n  WorkerLaunchWorkOrderUpdateInput\n} from "./launchWorkOrderUpdatePrimitives";\n', "", ["write_model_type_bridge_invalid"]),
    fixture("write_model_local_type", "writeModel", input.writeModelSource, "export type LaunchWorkOrderCategory =", 'export type LaunchWorkOrderPriority = "normal" | "high" | "urgent";\nexport type LaunchWorkOrderCategory =', ["duplicate_local_owner"]),
    fixture("launch_model_import_removed", "launchModel", input.launchModelSource, 'import type {\n  LaunchWorkOrderPriority,\n  LaunchWorkOrderStatus,\n  WorkerLaunchWorkOrderUpdateInput\n} from "./launchWorkOrderUpdatePrimitives";\n', "", ["launch_model_type_bridge_invalid"]),
    fixture("launch_model_local_type", "launchModel", input.launchModelSource, "type LaunchWorkOrderCategory =", 'type LaunchWorkOrderStatus = "open" | "completed";\ntype LaunchWorkOrderCategory =', ["duplicate_local_owner"]),
    fixture("incident_model_import_removed", "incidentModel", input.incidentModelSource, 'import type {\n  LaunchWorkOrderPriority,\n  LaunchWorkOrderStatus\n} from "./launchWorkOrderUpdatePrimitives";\n', "", ["incident_model_type_bridge_invalid"]),
    fixture("incident_model_local_type", "incidentModel", input.incidentModelSource, "type LaunchWorkOrderCategory =", 'type LaunchWorkOrderStatus = "open" | "completed";\ntype LaunchWorkOrderCategory =', ["duplicate_local_owner"]),
    fixture("compliance_model_import_removed", "complianceModel", input.complianceModelSource, 'import type {\n  LaunchWorkOrderPriority,\n  LaunchWorkOrderStatus\n} from "./launchWorkOrderUpdatePrimitives";\n', "", ["compliance_model_type_bridge_invalid"]),
    fixture("compliance_model_local_type", "complianceModel", input.complianceModelSource, "type LaunchWorkOrderCategory =", 'type LaunchWorkOrderPriority = "normal" | "urgent";\ntype LaunchWorkOrderCategory =', ["duplicate_local_owner"]),
    fixture("district_model_import_removed", "districtModel", input.districtModelSource, 'import type {\n  LaunchWorkOrderPriority as DistrictLaunchWorkOrderPriority\n} from "./launchWorkOrderUpdatePrimitives";\n', "", ["district_model_type_bridge_invalid"]),
    fixture("district_model_export_removed", "districtModel", input.districtModelSource, 'export type {\n  LaunchWorkOrderPriority as DistrictLaunchWorkOrderPriority\n} from "./launchWorkOrderUpdatePrimitives";\n', "", ["district_model_type_bridge_invalid"])
  ];
  const fixtureFailures = fixtures.flatMap((item) => {
    if (!item.changed) return [`${item.label}:not_changed`];
    const evidence = safeSourceEvidence({
      ...input,
      complianceModelSource: item.target === "complianceModel"
        ? item.mutated
        : input.complianceModelSource,
      districtModelSource: item.target === "districtModel"
        ? item.mutated
        : input.districtModelSource,
      incidentModelSource: item.target === "incidentModel"
        ? item.mutated
        : input.incidentModelSource,
      launchModelSource: item.target === "launchModel" ? item.mutated : input.launchModelSource,
      moduleSource: item.target === "module" ? item.mutated : input.moduleSource,
      workerSource: item.target === "worker" ? item.mutated : input.workerSource,
      writeModelSource: item.target === "writeModel" ? item.mutated : input.writeModelSource
    });
    return item.expectedFailureCodes.some((code) => evidence.failureCodes?.includes(code))
      ? []
      : [`${item.label}:${evidence.failureCodes?.join(",") ?? "no_failure"}`];
  });
  const failures = [];
  if (!canonical.valid) failures.push("canonical_source_invalid");
  if (!ownership.valid) failures.push("resolved_symbol_ownership_invalid");
  if (!wholeProgramNegativeFixture.valid) failures.push("whole_program_negative_fixture_invalid");
  if (!directTests.valid || directTests.fileSemanticDigest !== expectedDirectTestFileDigest) {
    failures.push("direct_test_evidence_invalid");
  }
  if (!integrationTests.valid) failures.push("integration_test_evidence_invalid");
  if (!directExecution.valid) failures.push("direct_test_execution_invalid");
  if (!integrationExecution.valid) failures.push("integration_test_execution_invalid");
  if (!reportFreshness.valid) failures.push("test_execution_report_stale");
  if (!testFixtures.valid) failures.push("test_negative_fixture_invalid");
  if (fixtures.length !== 50 || new Set(fixtures.map((item) => item.label)).size !== fixtures.length) {
    failures.push("source_fixture_catalog_invalid");
  }
  if (fixtureFailures.length) failures.push("source_negative_fixture_invalid");
  if (failures.length) {
    return {
      details: {
        canonical,
        directExecution,
        directTests,
        failures,
        fixtureFailures,
        integrationExecution,
        integrationTests,
        ownership,
        reportFreshness,
        testFixtures,
        wholeProgramNegativeFixture
      },
      name: gateName,
      required: true,
      status: "failed"
    };
  }
  return {
    details: {
      directTestsValidated: directExecution.executedTestCount,
      integrationTestsValidated: integrationExecution.executedTestCount,
      module: moduleFilePath,
      moduleSemanticDigest: canonical.moduleFileDigest,
      negativeFixturesValidated: fixtures.length +
        testFixtures.directFixtureCount + testFixtures.integrationFixtureCount +
        wholeProgramNegativeFixture.fixtureCount,
      sourceNegativeFixturesValidated: fixtures.length,
      testNegativeFixturesValidated: testFixtures.directFixtureCount +
        testFixtures.integrationFixtureCount,
      tests: testFilePath,
      wholeProgramLoaderFixturesValidated: wholeProgramNegativeFixture.loaderFixtureCount,
      wholeProgramReferenceCounts: ownership.counts,
      wholeProgramVirtualFixturesValidated: wholeProgramNegativeFixture.fixtureCount
    },
    name: gateName,
    required: true,
    status: "passed"
  };
}
