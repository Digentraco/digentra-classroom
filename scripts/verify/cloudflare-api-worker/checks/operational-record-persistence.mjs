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

const gateName = "cloudflare-api-worker-operational-record-persistence-boundary";
const moduleFilePath = "cloudflare/api-worker/operationalRecordPersistence.ts";
const testFilePath = "cloudflare/api-worker/operationalRecordPersistence.test.ts";
const workerFilePath = "cloudflare/api-worker.ts";
const integrationTestFilePath = "cloudflare/api-worker.test.ts";
const moduleSpecifier = "./api-worker/operationalRecordPersistence";
const valueExports = [
  "assertOperationalRecordPayloadDigest",
  "operationalRecordPayloadIntegrityVersion",
  "upsertWorkerOperationalRecord",
  "workerOperationalRecordUpsertSql"
].sort();
const typeExports = ["OperationalRecordDigestRow", "WorkerOperationalRecordWrite"].sort();
const privateFunctions = [
  "assertNoOperationalRecordSecretFields",
  "operationalRecordPayloadError",
  "workerOperationalRecordDatabaseId"
].sort();
const expectedImports = [
  ["pg", "QueryResultRow", true],
  ["./aiOutboxEventPrimitives", "assertNoOutboxSecretFields", false],
  ["./cryptoPrimitives", "operationalRecordPayloadDigest", false],
  ["./postgresTransaction", "PostgresClientLike", true],
  ["./requestPrimitives", "workerLegacyIdToUuid", false],
  ["./workerErrors", "WorkerAuthorizationError", false]
].sort(compareJson);
const expectedDeclarationDigests = {
  OperationalRecordDigestRow: "325a493a1b185c796caa7ad92ffc994e549d61b9c61c8aab76233439854b3b99",
  WorkerOperationalRecordWrite: "bc4db7bde50670a7720aa2ba3a3e5d4a84c9dfbf2aabdf47cea4378aaa803117",
  assertNoOperationalRecordSecretFields: "7d60128b883a923bc51409e9293bfa3a50b56b94c65e8de098b96707f8eb6c1e",
  assertOperationalRecordPayloadDigest: "75435473b76c75a2720cac663d18b37ef3bc500b95394164cab863c90e0c4673",
  operationalRecordPayloadError: "2b150d19e1cb36144b167d96c45923285e84a55af2c058120d975e337ff394ed",
  operationalRecordPayloadIntegrityVersion: "b4d108a73ba17e015af8e2cb7352fd41e26a1f619465982aadfa15cc28b550d4",
  upsertWorkerOperationalRecord: "1a25bac2faaf36bb3718a9b17e8301188ebeaf1a46ddc712d76ba6e42ea22921",
  workerOperationalRecordDatabaseId: "c41e75fb4c00972d3c15b4954f5c62e4df3177c6bc4cff500e33bc5d70a376ae",
  workerOperationalRecordUpsertSql: "ddcc47f0c6e7a853fc753ec2b3d1315de49408fb606630c6f411d4ed2db4d0fb"
};
const expectedDirectConsumerDigests = {
  adminNotificationFromOperationalRow: "6e994db979cfc8c106901608810e86efd1a063c328de101ec2c426db3250c4a9",
  analyticsFromRow: "d4020a979dfb2c1c0c10025b64fac791842c75cab18d2b5f048f59daac51e514",
  approvalRequestFromOperationalRow: "1140837b55a57e29467c284eaaf3bbd0956ce3c971950539b0c6d73c0bff4b85",
  completeAdoptionReadinessMilestonesInTransaction: "a36a35fd6979fdcf04a39aa14d2504a34706dbedf43dcde2cd573360048f80d2",
  curriculumStandardFromRow: "93687c07d1f0f75eeb86728392a2245e2ed9b847c339e74cc1640cfd3b1ffc24",
  hardenLmsReadinessInTransaction: "036072d4af2e832741b5695c80cf46a8c9f4b6aa8cd809a91442042e6f868ac2",
  idpDirectoryPayloadFromRow: "820e74999f53c6c2422f46015a730fd7745548d543318e22b240cc364eded5bf",
  implementationChecklistItemFromOperationalRow: "96ca1f55ec81fabf9e5718f0c82ad06380518f4c75e061659648cd608b579b21",
  implementationReadinessFromRow: "e1e3dc2630308313638c15e9173798da3fefab72d481385c616738bf8b778c0c",
  readWorkerSsoClaimMappingsForEvaluation: "93adbce1d9a0eadce823830ac7fb034f483efb46470b1357e20b34321084bf30",
  retryableWorkerLmsSyncRunFromOperationalRow: "3616c605d99206b0e03a2ccecb0b4508e78b0cb9baa9167f304291eb085bbe9b",
  retryWorkerLmsReadinessRunInTransaction: "643121adb255a26715f5edd22ee0b51a72b6df1657e28973e11d5cbbe67689cb",
  reviewTaskFromOperationalRecordRow: "766a0f4e19c0780514311064fca905a11a43a7b21dc75325211829d265715dfd",
  riskRegisterVerifiedOperationalRows: "62ef6ac24c5ad5d0eaa87202f51c7dc61df662460207986f14da44ad0d1ffad5",
  syncWorkerLmsReadinessAssignmentInTransaction: "b791e17d6d5fc0c8411454564ba712311636594056665621251ed7487371b6a5",
  verifiedOperationalPayload: "cee4363cf71c3512b460ebbeeb09e5a265fc03dc49eefb7199eadc0c8cd8dbca"
};
const expectedFactoryCallDigests = {
  createApprovalsWriteModel: "fb57f9231e14702052fa1d0a838ccd090470f9c0229a0bdb8821d3dcd7370459",
  createCurriculumWriteModel: "7cc95a197afc9dc3b2ac04e84249a8b9e0af73000dfabcb38b6d13e929ecbd5f",
  createCustomerComplianceWriteModel: "44cd6c52139f891f2eb38535b4bd6eb454f6fa8596b06e33bbf162c064ef7552",
  createDataGovernanceWriteModel: "e0e0ab5b3bf45bc5087888cd85d41bca70d50c406d2510b8ec3da095aef67860",
  createDistrictLaunchUnitActionPostgresWriteModel: "b5c78e9c7614f6c1de0e18f79c03e1221a372eec18a00d4c30743adc0c7e55e9",
  createIdpDirectoryWriteModel: "fde9f094e0d29e4cb728e2c67eb030d70291cabb3004a9b97b1f697703e1957b",
  createIncidentWriteModel: "3927be09ea03d56b50576b3cfb7cf9b2a5a3cfef00fbd9aaaea64ece0e7f48bd",
  createLaunchReadinessWriteModel: "796055f11e52e7a5a071145727a76288bfdb49ba7f8f428d96b09f87fe641f7c",
  createLaunchWorkOrderWriteModel: "f042840c2868116d893f67a6baefcb7bc40dd8adebcbd5074dc52c99263d370f",
  createLmsSyncWriteModel: "782607edb8b1826fb664309f7b9bad452f5b2d141f463922c99d9dd30d02dd35",
  createRiskRemediationWriteModel: "69ba74abf3c5a2b526397981a2fce9e55f1ab097887d050408d21d0aab4c4fd0",
  createRosterOperationsWriteModel: "130511da033e5c460f2dd6f1ac5db17c90f5d1064be697c8b001ec3ffa8a2f4c",
  createSessionPolicyExceptionWriteModel: "0186a56fa501fe3c41e2462d73986af6cf00cd461e5328199298bcd2200c3525",
  createSsoGovernanceWriteModel: "1ad2c9efedd0fc1bcd639264a9e8777da350780e2ff6189e3e52048ed7daa981",
  createTemplateWriteModel: "d5e0a4d1c2a360231318064a340c0537b1905069d99b7a9cc11470c841616773",
  createUserAccessControlWriteModel: "a549065ce6ed5de4858982564a26462609e67ea01cceb1772dadfa79968a00b5"
};
const expectedUpsertArgumentManifest = [
  "await workerOperationalRecordDatabaseId(input.record.recordType, input.record.externalKey)",
  "input.tenantUuid",
  "input.record.externalKey",
  "input.record.recordType",
  "input.record.status ?? null",
  "input.record.title ?? input.record.externalKey",
  "input.record.severity ?? null",
  "input.organizationUnitUuid ?? null",
  "input.record.relatedEntityType ?? null",
  "input.record.relatedEntityId ?? null",
  "input.record.orderIndex",
  "input.record.dueAt ?? null",
  "input.record.startedAt ?? null",
  "input.record.completedAt ?? null",
  "input.record.occurredAt ?? null",
  "input.record.payload",
  "await operationalRecordPayloadDigest(input.record.payload)",
  "operationalRecordPayloadIntegrityVersion"
];
const expectedModuleSemanticDigest = "4d34689c401ea0147d2000d8386e5ca6c53d2e818de6a3948f22270b060f6765";
const expectedResolvedCounts = {
  OperationalRecordDigestRow: 14,
  WorkerOperationalRecordWrite: 17,
  assertOperationalRecordPayloadDigest: 19,
  operationalRecordPayloadIntegrityVersion: 3,
  upsertWorkerOperationalRecord: 22,
  workerOperationalRecordUpsertSql: 2
};
const expectedWorkerIdentifierCounts = {
  OperationalRecordDigestRow: 13,
  WorkerOperationalRecordWrite: 14,
  assertOperationalRecordPayloadDigest: 18,
  upsertWorkerOperationalRecord: 21
};
const expectedValueConsumerCallees = {
  assertOperationalRecordPayloadDigest: [
    ...Array(12).fill("assertOperationalRecordPayloadDigest"),
    "createDataGovernanceWriteModel",
    "createIncidentWriteModel",
    "createRosterOperationsWriteModel",
    "createSessionPolicyExceptionWriteModel",
    "createUserAccessControlWriteModel"
  ].sort(),
  upsertWorkerOperationalRecord: [
    "createApprovalsWriteModel",
    "createCurriculumWriteModel",
    "createCustomerComplianceWriteModel",
    "createDataGovernanceWriteModel",
    "createDistrictLaunchUnitActionPostgresWriteModel",
    "createIdpDirectoryWriteModel",
    "createIncidentWriteModel",
    "createLaunchReadinessWriteModel",
    "createLaunchWorkOrderWriteModel",
    "createLmsSyncWriteModel",
    "createRiskRemediationWriteModel",
    "createRosterOperationsWriteModel",
    "createSessionPolicyExceptionWriteModel",
    "createSsoGovernanceWriteModel",
    "createTemplateWriteModel",
    "createUserAccessControlWriteModel",
    ...Array(4).fill("upsertWorkerOperationalRecord")
  ].sort()
};
const expectedDirectTestDigests = {
  "accepts only the authoritative payload digest and integrity version": "48c9ee1a9606248f0ce8cb538842ee0068883c30ec42016d687668ae76dc2677",
  "binds the exact full operational record contract and authoritative digest": "785ab1133cf731c15344f93395dd61b7676d01986f06068802a1f09a8ddc34b8",
  "fails closed for unsupported, missing, and mismatched digests": "0566af7b8bd417eb51d608a3c08cc7a063f29675f0f33976a862cb196d6efe37",
  "permits only the boolean IdP secret-configured flag": "fce9eacd68e377bd972df79e10c208f2dbb7b8292512418edd997942a4fec58d",
  "preserves exact null and title defaults without mutating the record": "d9cd4fbccf46fac09f698bc841a4601809469c7193cc621d92c25152396e9810",
  "propagates digest failures before any PostgreSQL query": "cd06641c69d1ecd1c00ed73d47a85af68823bd0f7bcec84de3a0c8412f803756",
  "propagates PostgreSQL persistence failures without a fallback write": "0198531e4b1a11d7bc143039153d6205f267dbf954a574bf753604663d879230",
  "rejects the IdP-only boolean secret flag for every other record type": "8495675c0a04b090b6488be0cba0dad46de5781a3c140edeb1c62595f3cb38b7",
  "rejects nested secret fields before any PostgreSQL query": "cd7c76fc2eb3bef698afc383b68f37151c87a8f3ba3d014ecb1820272178103f"
};
const expectedDirectExpectCounts = {
  "accepts only the authoritative payload digest and integrity version": 1,
  "binds the exact full operational record contract and authoritative digest": 2,
  "fails closed for unsupported, missing, and mismatched digests": 3,
  "permits only the boolean IdP secret-configured flag": 6,
  "preserves exact null and title defaults without mutating the record": 2,
  "propagates digest failures before any PostgreSQL query": 2,
  "propagates PostgreSQL persistence failures without a fallback write": 2,
  "rejects the IdP-only boolean secret flag for every other record type": 2,
  "rejects nested secret fields before any PostgreSQL query": 2
};
const expectedTestSemanticDigest = "cfa4bcb3bc07dfe4d71f93a424588fd91e5a8545cd9594c57ec71ce74fb4f824";
const expectedIntegrationTestDigests = {
  "hardens Worker data governance readiness through Hyperdrive with sealed audit and evidence": "d50bd4bef44517719d3ba03c7956637b31e143bd7eff5d2e8a06f27413424073",
  "rejects Worker LMS sync retries when the operational payload digest is not authoritative": "af67399261d53b7f1be0aeabe4a18d54a3abe9e31122f3943fc6ca98b8e8a365",
  "retries Worker LMS sync state through Hyperdrive with queue record and sealed audit": "e42ff7767544171de6ca25335025c72218dee0a7224bf7ad1ace5cf171bcfe4f",
  "rolls back Worker assignment LMS sync writes when operational persistence fails": "9a938000daa5bc836b17f12820fc80367524d52f1387760a4d5ade19e6521aa4",
  "upserts Worker IdP directory sync jobs through PostgreSQL without persisting raw webhook secrets": "2f697b82d51baed48f275a0982ecaf4e616d03978c1d09c7d3f889cfce81f5bd"
};

function importRecords(sourceFile) {
  return sourceFile.statements.filter(ts.isImportDeclaration).flatMap((statement) => {
    if (!ts.isStringLiteral(statement.moduleSpecifier) || !statement.importClause?.namedBindings ||
        !ts.isNamedImports(statement.importClause.namedBindings)) return [];
    return statement.importClause.namedBindings.elements.map((element) => [
      statement.moduleSpecifier.text,
      element.propertyName?.text ?? element.name.text,
      Boolean(statement.importClause.isTypeOnly || element.isTypeOnly)
    ]);
  }).sort(compareJson);
}

function declarations(sourceFile) {
  const result = new Map();
  for (const statement of sourceFile.statements) {
    if (ts.isFunctionDeclaration(statement) && statement.name) result.set(statement.name.text, statement);
    if (ts.isTypeAliasDeclaration(statement)) result.set(statement.name.text, statement);
    if (ts.isVariableStatement(statement)) for (const declaration of statement.declarationList.declarations) {
      if (ts.isIdentifier(declaration.name)) result.set(declaration.name.text, declaration);
    }
  }
  return result;
}

function exportManifest(sourceFile) {
  const values = [];
  const types = [];
  for (const statement of sourceFile.statements) {
    if (!statement.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword)) continue;
    if (ts.isTypeAliasDeclaration(statement)) types.push(statement.name.text);
    if (ts.isFunctionDeclaration(statement) && statement.name) values.push(statement.name.text);
    if (ts.isVariableStatement(statement)) for (const declaration of statement.declarationList.declarations) {
      if (ts.isIdentifier(declaration.name)) values.push(declaration.name.text);
    }
  }
  return { types: types.sort(), values: values.sort() };
}

function bindingWrites(sourceFile, names) {
  const targets = new Set(names);
  const writes = [];
  function visit(node) {
    if (ts.isBinaryExpression(node) && ts.isIdentifier(node.left) && targets.has(node.left.text) &&
        ts.isAssignmentOperator(node.operatorToken.kind)) writes.push(node.left.text);
    if ((ts.isPrefixUnaryExpression(node) || ts.isPostfixUnaryExpression(node)) &&
        ts.isIdentifier(node.operand) && targets.has(node.operand.text)) writes.push(node.operand.text);
    ts.forEachChild(node, visit);
  }
  visit(sourceFile);
  return writes;
}

function upsertContractEvidence(sourceFile, declaration) {
  if (!declaration || !ts.isFunctionDeclaration(declaration) || !declaration.body) {
    return { argumentManifest: [], queryCount: 0, validationFirst: false };
  }
  const queryCalls = [];
  function visit(node) {
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) &&
        node.expression.name.text === "query" && node.expression.expression.getText(sourceFile) === "input.client") {
      queryCalls.push(node);
    }
    ts.forEachChild(node, visit);
  }
  visit(declaration.body);
  const values = queryCalls[0]?.arguments[1];
  const argumentManifest = values && ts.isArrayLiteralExpression(values)
    ? values.elements.map((element) => element.getText(sourceFile)) : [];
  const first = declaration.body.statements[0];
  const second = declaration.body.statements[1];
  const validationFirst = Boolean(first && ts.isExpressionStatement(first) && ts.isCallExpression(first.expression) &&
    ts.isIdentifier(first.expression.expression) && first.expression.expression.text === "assertNoOperationalRecordSecretFields" &&
    second && ts.isExpressionStatement(second) && ts.isAwaitExpression(second.expression) &&
    ts.isCallExpression(second.expression.expression) && ts.isPropertyAccessExpression(second.expression.expression.expression) &&
    second.expression.expression.expression.name.text === "query");
  return { argumentManifest, queryCount: queryCalls.length, validationFirst };
}

function identifierCounts(sourceFile, names) {
  const counts = Object.fromEntries(names.map((name) => [name, 0]));
  function visit(node) {
    if (ts.isIdentifier(node) && Object.hasOwn(counts, node.text)) counts[node.text] += 1;
    ts.forEachChild(node, visit);
  }
  visit(sourceFile);
  return counts;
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

function namedCallDigests(sourceFile, names) {
  const expected = new Set(names);
  const matches = Object.fromEntries(names.map((name) => [name, []]));
  function visit(node) {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && expected.has(node.expression.text)) {
      matches[node.expression.text].push(node);
    }
    ts.forEachChild(node, visit);
  }
  visit(sourceFile);
  return Object.fromEntries(Object.entries(matches).map(([name, nodes]) => [
    name,
    nodes.length === 1 ? nodeDigest(nodes[0], sourceFile) : undefined
  ]));
}

function moduleAccesses(sourceFile) {
  const accesses = [];
  const values = new Map();
  function staticString(node) {
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
    if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken) {
      const left = staticString(node.left);
      const right = staticString(node.right);
      return left !== undefined && right !== undefined ? left + right : undefined;
    }
    return ts.isIdentifier(node) ? values.get(node.text) : undefined;
  }
  for (const statement of sourceFile.statements) if (ts.isVariableStatement(statement)) {
    for (const declaration of statement.declarationList.declarations) if (ts.isIdentifier(declaration.name) && declaration.initializer) {
      const value = staticString(declaration.initializer);
      if (value !== undefined) values.set(declaration.name.text, value);
    }
  }
  function loader(node) {
    if (ts.isIdentifier(node) && node.text === "require") return true;
    if (!ts.isIdentifier(node)) return false;
    return sourceFile.statements.filter(ts.isVariableStatement)
      .flatMap((statement) => [...statement.declarationList.declarations])
      .some((declaration) => ts.isIdentifier(declaration.name) && declaration.name.text === node.text &&
        declaration.initializer && ts.isIdentifier(declaration.initializer) && declaration.initializer.text === "require");
  }
  function visit(node) {
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier &&
        ts.isStringLiteral(node.moduleSpecifier) && node.moduleSpecifier.text.includes("operationalRecordPersistence")) {
      accesses.push({ kind: ts.isImportDeclaration(node) ? "static_import" : "export", value: node.moduleSpecifier.text });
    }
    if (ts.isCallExpression(node) && node.arguments[0] &&
        (node.expression.kind === ts.SyntaxKind.ImportKeyword || loader(node.expression))) {
      const value = staticString(node.arguments[0]);
      if (value?.includes("operationalRecordPersistence") || (!value && node.arguments[0].getText(sourceFile).includes("operationalRecord"))) {
        accesses.push({ kind: "loader", value });
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(sourceFile);
  return accesses;
}

function sourceEvidence({ moduleSource, rootDir, workerSource }) {
  const moduleAst = ast(moduleSource, moduleFilePath, rootDir);
  const workerAst = ast(workerSource, workerFilePath, rootDir);
  const moduleDeclarations = declarations(moduleAst);
  const workerDeclarations = declarations(workerAst);
  const failures = [];
  const actualDigests = Object.fromEntries(Object.keys(expectedDeclarationDigests).map((name) => [
    name,
    nodeDigest(moduleDeclarations.get(name), moduleAst)
  ]));
  const upsertContract = upsertContractEvidence(
    moduleAst,
    moduleDeclarations.get("upsertWorkerOperationalRecord")
  );
  const operationalSqlOwnerCount = [moduleAst, workerAst].reduce((count, sourceFile) =>
    count + [...sourceFile.getFullText().matchAll(/INSERT INTO enterprise_operational_records/g)].length, 0);
  const directConsumerDigests = namedFunctionDigests(workerAst, Object.keys(expectedDirectConsumerDigests));
  const factoryCallDigests = namedCallDigests(workerAst, Object.keys(expectedFactoryCallDigests));
  const shellImport = workerAst.statements.filter(ts.isImportDeclaration).filter((statement) =>
    ts.isStringLiteral(statement.moduleSpecifier) && statement.moduleSpecifier.text === moduleSpecifier);
  const shellNames = shellImport.flatMap((statement) => statement.importClause?.namedBindings &&
    ts.isNamedImports(statement.importClause.namedBindings)
    ? statement.importClause.namedBindings.elements.map((element) => ({
        imported: element.propertyName?.text ?? element.name.text,
        local: element.name.text,
        typeOnly: Boolean(statement.importClause.isTypeOnly || element.isTypeOnly)
      })) : []);
  const expectedShellNames = [
    { imported: "assertOperationalRecordPayloadDigest", local: "assertOperationalRecordPayloadDigest", typeOnly: false },
    { imported: "upsertWorkerOperationalRecord", local: "upsertWorkerOperationalRecord", typeOnly: false },
    { imported: "OperationalRecordDigestRow", local: "OperationalRecordDigestRow", typeOnly: true },
    { imported: "WorkerOperationalRecordWrite", local: "WorkerOperationalRecordWrite", typeOnly: true }
  ];
  const accesses = moduleAccesses(workerAst);
  if (moduleAst.parseDiagnostics.length || workerAst.parseDiagnostics.length) failures.push("source_syntax_invalid");
  if (JSON.stringify(exportManifest(moduleAst)) !== JSON.stringify({ types: typeExports, values: valueExports })) failures.push("export_manifest_invalid");
  if (JSON.stringify(importRecords(moduleAst)) !== JSON.stringify(expectedImports)) failures.push("module_import_manifest_invalid");
  if (shellImport.length !== 1 || JSON.stringify(shellNames) !== JSON.stringify(expectedShellNames)) failures.push("shell_import_manifest_invalid");
  if (accesses.length !== 1 || accesses[0].kind !== "static_import" || accesses[0].value !== moduleSpecifier) failures.push("module_access_invalid");
  if ([...valueExports, ...typeExports, ...privateFunctions].some((name) => workerDeclarations.has(name))) failures.push("duplicate_shell_declaration");
  if (!recordsEqual(identifierCounts(workerAst, Object.keys(expectedWorkerIdentifierCounts)), expectedWorkerIdentifierCounts)) failures.push("worker_reference_manifest_invalid");
  if (!recordsEqual(directConsumerDigests, expectedDirectConsumerDigests)) failures.push("consumer_declaration_manifest_invalid");
  if (!recordsEqual(factoryCallDigests, expectedFactoryCallDigests)) failures.push("factory_call_manifest_invalid");
  if (bindingWrites(moduleAst, [...valueExports, ...privateFunctions]).length || bindingWrites(workerAst, valueExports).length) failures.push("binding_write_invalid");
  if (operationalSqlOwnerCount !== 1) failures.push("operational_sql_owner_manifest_invalid");
  if (upsertContract.queryCount !== 1 ||
      JSON.stringify(upsertContract.argumentManifest) !== JSON.stringify(expectedUpsertArgumentManifest)) {
    failures.push("upsert_argument_manifest_invalid");
  }
  if (!upsertContract.validationFirst) failures.push("validation_order_invalid");
  for (const [name, digest] of Object.entries(expectedDeclarationDigests)) {
    if (actualDigests[name] !== digest) failures.push(`module_declaration_invalid:${name}`);
  }
  return {
    accesses,
    actualDigests,
    directConsumerDigests,
    failureCodes: [...new Set(failures)].sort(),
    factoryCallDigests,
    moduleSemanticDigest: fileDigest(moduleAst),
    operationalSqlOwnerCount,
    upsertContract,
    valid: failures.length === 0
  };
}

function ownershipEvidence({ rootDir, typeOwnershipContext }) {
  try {
    const { checker, error, program } = typeOwnershipContext ?? {};
    if (error || !checker || !program) return { error: error ?? "context_missing", valid: false };
    const canonicalPath = path.resolve(rootDir, moduleFilePath);
    const canonicalSource = program.getSourceFile(canonicalPath);
    const moduleSymbol = canonicalSource && checker.getSymbolAtLocation(canonicalSource);
    if (!canonicalSource || !moduleSymbol) return { valid: false };
    const exports = new Map(checker.getExportsOfModule(moduleSymbol).map((symbol) => [symbol.name, symbol]));
    const counts = Object.fromEntries([...valueExports, ...typeExports].map((name) => [name, 0]));
    const consumerCallees = {
      assertOperationalRecordPayloadDigest: [],
      upsertWorkerOperationalRecord: []
    };
    const references = [];
    const dynamicAccesses = [];
    const directConsumerDigests = {};
    const factoryCallDigests = {};
    const operationalSqlOwners = [];
    const typeOwnerFailures = [];
    const options = program.getCompilerOptions();
    const unalias = (symbol) => symbol && (symbol.flags & ts.SymbolFlags.Alias) ? checker.getAliasedSymbol(symbol) : symbol;
    function resolves(specifier, containingFile) {
      const resolved = ts.resolveModuleName(specifier, containingFile, options, ts.sys).resolvedModule?.resolvedFileName;
      return Boolean(resolved && path.resolve(resolved).replace(/\.d\.ts$/, ".ts") === canonicalPath);
    }
    function calleeFor(identifier) {
      let current = identifier.parent;
      while (current) {
        if (ts.isCallExpression(current)) {
          return ts.isIdentifier(current.expression) ? current.expression.text : current.expression.getText(current.getSourceFile());
        }
        current = current.parent;
      }
      return "none";
    }
    function staticStrings(node, seen = new Set()) {
      if (!node) return [];
      if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return [node.text];
      if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken) {
        return staticStrings(node.left, seen).flatMap((left) =>
          staticStrings(node.right, seen).map((right) => left + right));
      }
      if (!ts.isIdentifier(node)) return [];
      const symbol = checker.getSymbolAtLocation(node);
      if (!symbol || seen.has(symbol)) return [];
      const next = new Set([...seen, symbol]);
      return (symbol.declarations ?? []).flatMap((declaration) =>
        ts.isVariableDeclaration(declaration) && declaration.initializer
          ? staticStrings(declaration.initializer, next) : []);
    }
    function requireDerived(node, seen = new Set()) {
      if (ts.isIdentifier(node) && node.text === "require") return true;
      const symbol = checker.getSymbolAtLocation(node);
      if (!symbol || seen.has(symbol)) return false;
      const next = new Set([...seen, symbol]);
      return (symbol.declarations ?? []).some((declaration) =>
        ts.isVariableDeclaration(declaration) && declaration.initializer &&
        requireDerived(declaration.initializer, next));
    }
    function symbolForIdentifier(identifier) {
      return unalias(ts.isShorthandPropertyAssignment(identifier.parent)
        ? checker.getShorthandAssignmentValueSymbol(identifier.parent)
        : checker.getSymbolAtLocation(identifier));
    }
    function containsPersistenceReference(node) {
      let found = false;
      function inspect(current) {
        if (ts.isIdentifier(current) &&
            [exports.get("assertOperationalRecordPayloadDigest"), exports.get("upsertWorkerOperationalRecord")]
              .includes(symbolForIdentifier(current))) found = true;
        ts.forEachChild(current, inspect);
      }
      inspect(node);
      return found;
    }
    function enclosingNamedFunction(node) {
      let current = node.parent;
      while (current) {
        if (ts.isFunctionDeclaration(current) && current.name) return current;
        current = current.parent;
      }
    }
    for (const sourceFile of program.getSourceFiles()) {
      const relative = path.relative(rootDir, sourceFile.fileName);
      if (!relative.startsWith(`cloudflare${path.sep}`) || relative.endsWith(".test.ts") || relative.endsWith(".d.ts")) continue;
      const sqlOccurrenceCount = [...sourceFile.getFullText().matchAll(/INSERT INTO enterprise_operational_records/g)].length;
      for (let occurrence = 0; occurrence < sqlOccurrenceCount; occurrence += 1) {
        operationalSqlOwners.push(relative);
      }
      function visit(node) {
        if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier &&
            ts.isStringLiteral(node.moduleSpecifier) && resolves(node.moduleSpecifier.text, sourceFile.fileName)) {
          references.push(`${relative}:${ts.SyntaxKind[node.kind]}:${node.moduleSpecifier.text}`);
        }
        if (ts.isCallExpression(node) && node.arguments[0] &&
            (node.expression.kind === ts.SyntaxKind.ImportKeyword || requireDerived(node.expression))) {
          const values = staticStrings(node.arguments[0]);
          if (values.some((value) => resolves(value, sourceFile.fileName)) ||
              (!values.length && node.arguments[0].getText(sourceFile).includes("operationalRecord"))) {
            dynamicAccesses.push(`${relative}:${node.getStart(sourceFile)}`);
          }
        }
        if (relative === workerFilePath && ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
          const callSymbol = unalias(checker.getSymbolAtLocation(node.expression));
          if ([exports.get("assertOperationalRecordPayloadDigest"), exports.get("upsertWorkerOperationalRecord")].includes(callSymbol)) {
            const owner = enclosingNamedFunction(node);
            if (owner?.name) directConsumerDigests[owner.name.text] = nodeDigest(owner, sourceFile);
          }
          if (Object.hasOwn(expectedFactoryCallDigests, node.expression.text) &&
              node.arguments.some(containsPersistenceReference)) {
            factoryCallDigests[node.expression.text] = nodeDigest(node, sourceFile);
          }
        }
        if (ts.isIdentifier(node) && Object.hasOwn(counts, node.text)) {
          if (symbolForIdentifier(node) === exports.get(node.text)) {
            counts[node.text] += 1;
            if (relative === workerFilePath && Object.hasOwn(consumerCallees, node.text) && !ts.isImportSpecifier(node.parent)) {
              consumerCallees[node.text].push(calleeFor(node));
            }
          }
        }
        ts.forEachChild(node, visit);
      }
      visit(sourceFile);
    }
    const expectedOwners = {
      PostgresClientLike: "cloudflare/api-worker/postgresTransaction.ts",
      QueryResultRow: "node_modules/@types/pg/index.d.ts"
    };
    for (const statement of canonicalSource.statements) {
      if (!ts.isImportDeclaration(statement) || !statement.importClause?.namedBindings ||
          !ts.isNamedImports(statement.importClause.namedBindings)) continue;
      for (const element of statement.importClause.namedBindings.elements) {
        if (!Object.hasOwn(expectedOwners, element.name.text)) continue;
        const symbol = unalias(checker.getSymbolAtLocation(element.name));
        const owners = [...new Set((symbol?.declarations ?? []).map((declaration) => path.relative(rootDir, declaration.getSourceFile().fileName)))];
        if (owners.length !== 1 || owners[0] !== expectedOwners[element.name.text] ||
            !(statement.importClause.isTypeOnly || element.isTypeOnly)) typeOwnerFailures.push(element.name.text);
      }
    }
    for (const values of Object.values(consumerCallees)) values.sort();
    references.sort();
    dynamicAccesses.sort();
    operationalSqlOwners.sort();
    return {
      consumerCallees,
      counts,
      directConsumerDigests,
      dynamicAccesses,
      factoryCallDigests,
      operationalSqlOwners,
      references,
      typeOwnerFailures,
      valid: recordsEqual(counts, expectedResolvedCounts) &&
        JSON.stringify(consumerCallees) === JSON.stringify(expectedValueConsumerCallees) &&
        recordsEqual(directConsumerDigests, expectedDirectConsumerDigests) &&
        recordsEqual(factoryCallDigests, expectedFactoryCallDigests) &&
        dynamicAccesses.length === 0 && typeOwnerFailures.length === 0 &&
        JSON.stringify(operationalSqlOwners) === JSON.stringify([moduleFilePath]) &&
        JSON.stringify(references) === JSON.stringify([`${workerFilePath}:ImportDeclaration:${moduleSpecifier}`])
    };
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error), valid: false };
  }
}

function reportFreshnessEvidence(rootDir, report) {
  const generatedAtMs = Date.parse(report?.generatedAt ?? "");
  const sourcePaths = [workerFilePath, moduleFilePath, testFilePath, integrationTestFilePath];
  try {
    const newestSourceMtimeMs = Math.max(...sourcePaths.map((filePath) =>
      fs.statSync(path.resolve(rootDir, filePath)).mtimeMs));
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

function wholeProgramNegativeFixtureEvidence({ rootDir, typeOwnershipContext }) {
  try {
    const { program } = typeOwnershipContext ?? {};
    if (!program) return { valid: false };
    const options = program.getCompilerOptions();
    const virtualPath = path.resolve(
      rootDir,
      "cloudflare/api-worker/operational-record-persistence-negative-fixture.ts"
    );
    const source = `
const loadPersistence = require;
const persistencePrefix = "./operationalRecord";
const persistencePath = persistencePrefix + "Persistence";
loadPersistence(persistencePath);
void import(persistencePath);
const renamedOperationalSql = \`INSERT INTO enterprise_operational_records (id) VALUES ($1)\`;
async function renamedOperationalUpsert(input: { client: { query: Function } }) {
  await input.client.query(renamedOperationalSql, []);
}
`;
    const host = ts.createCompilerHost(options, true);
    const originalFileExists = host.fileExists.bind(host);
    const originalReadFile = host.readFile.bind(host);
    const originalGetSourceFile = host.getSourceFile.bind(host);
    host.fileExists = (fileName) => path.resolve(fileName) === virtualPath || originalFileExists(fileName);
    host.readFile = (fileName) => path.resolve(fileName) === virtualPath ? source : originalReadFile(fileName);
    host.getSourceFile = (fileName, languageVersion, onError, shouldCreateNewSourceFile) =>
      path.resolve(fileName) === virtualPath
        ? ts.createSourceFile(fileName, source, languageVersion, true, ts.ScriptKind.TS)
        : originalGetSourceFile(fileName, languageVersion, onError, shouldCreateNewSourceFile);
    const fixtureProgram = ts.createProgram(
      [...program.getRootFileNames(), virtualPath],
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
    const virtualRelative = path.relative(rootDir, virtualPath);
    return {
      dynamicAccesses: evidence.dynamicAccesses,
      operationalSqlOwners: evidence.operationalSqlOwners,
      valid: evidence.valid === false && evidence.dynamicAccesses?.length === 2 &&
        evidence.dynamicAccesses.every((entry) => entry.startsWith(`${virtualRelative}:`)) &&
        evidence.operationalSqlOwners?.includes(virtualRelative)
    };
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error), valid: false };
  }
}

export function checkApiWorkerOperationalRecordPersistenceBoundary(input) {
  const canonical = sourceEvidence(input);
  const ownership = ownershipEvidence(input);
  const wholeProgramNegativeFixture = wholeProgramNegativeFixtureEvidence(input);
  const directTests = testDigestEvidence({
    expectedDigests: expectedDirectTestDigests,
    expectedExpectCounts: expectedDirectExpectCounts,
    rootDir: input.rootDir,
    source: input.testSource,
    sourcePath: testFilePath,
    suiteTitle: "operationalRecordPersistence"
  });
  const integrationTests = testDigestEvidence({
    expectedDigests: expectedIntegrationTestDigests,
    rootDir: input.rootDir,
    source: input.integrationTestSource,
    sourcePath: integrationTestFilePath,
    suiteTitle: "Cloudflare API Worker"
  });
  const directExecution = executionEvidence(input.behaviorReport, testFilePath, Object.keys(expectedDirectTestDigests));
  const integrationExecution = executionEvidence(input.behaviorReport, integrationTestFilePath, Object.keys(expectedIntegrationTestDigests));
  const reportFreshness = reportFreshnessEvidence(input.rootDir, input.behaviorReport);
  const validationAfterQuerySource = input.moduleSource
    .replace("  assertNoOperationalRecordSecretFields(input.record);\n\n", "")
    .replace(
      "    operationalRecordPayloadIntegrityVersion\n  ]);\n}",
      "    operationalRecordPayloadIntegrityVersion\n  ]);\n\n  assertNoOperationalRecordSecretFields(input.record);\n}"
    );
  const fixtures = [
    fixture("missing_export", "module", input.moduleSource, "export async function assertOperationalRecordPayloadDigest", "async function assertOperationalRecordPayloadDigest", ["export_manifest_invalid"]),
    { changed: true, expectedFailureCodes: ["export_manifest_invalid"], label: "extra_export", mutated: `${input.moduleSource}\nexport const alternateOperationalWrite = true;\n`, target: "module" },
    fixture("export_private_secret_policy", "module", input.moduleSource, "function assertNoOperationalRecordSecretFields", "export function assertNoOperationalRecordSecretFields", ["export_manifest_invalid"]),
    { changed: true, expectedFailureCodes: ["duplicate_shell_declaration"], label: "duplicate_shell_function", mutated: `${input.workerSource}\nfunction upsertWorkerOperationalRecord() { return undefined; }\n`, target: "worker" },
    { changed: true, expectedFailureCodes: ["duplicate_shell_declaration"], label: "duplicate_shell_type", mutated: `${input.workerSource}\ntype OperationalRecordDigestRow = { payload: unknown };\n`, target: "worker" },
    fixture("aliased_shell_import", "worker", input.workerSource, "  assertOperationalRecordPayloadDigest,", "  assertOperationalRecordPayloadDigest as verifyOperationalDigest,", ["shell_import_manifest_invalid"]),
    { changed: true, expectedFailureCodes: ["module_access_invalid"], label: "dynamic_import", mutated: `${input.workerSource}\nvoid import("${moduleSpecifier}");\n`, target: "worker" },
    { changed: true, expectedFailureCodes: ["module_access_invalid"], label: "split_require_alias", mutated: `${input.workerSource}\nconst loadPersistence = require;\nconst persistencePath = "./api-worker/operationalRecord" + "Persistence";\nloadPersistence(persistencePath);\n`, target: "worker" },
    { changed: true, expectedFailureCodes: ["binding_write_invalid"], label: "imported_binding_write", mutated: `${input.workerSource}\nupsertWorkerOperationalRecord = async () => undefined;\n`, target: "worker" },
    { changed: true, expectedFailureCodes: ["binding_write_invalid"], label: "imported_binding_increment", mutated: `${input.workerSource}\nupsertWorkerOperationalRecord++;\n`, target: "worker" },
    { changed: true, expectedFailureCodes: ["operational_sql_owner_manifest_invalid"], label: "renamed_duplicate_sql_upsert_owner", mutated: `${input.workerSource}\nconst renamedOperationalSql = \`INSERT INTO enterprise_operational_records (id) VALUES ($1)\`;\nasync function renamedOperationalUpsert(input: { client: { query: Function } }) { await input.client.query(renamedOperationalSql, []); }\n`, target: "worker" },
    fixture("query_type_owner_drift", "module", input.moduleSource, 'from "pg";', 'from "./postgresTransaction";', ["module_import_manifest_invalid"]),
    fixture("digest_row_type_shape_drift", "module", input.moduleSource, "  payload_sha256: string | null;", "  payload_sha256?: string | null;", ["module_declaration_invalid:OperationalRecordDigestRow"]),
    fixture("write_type_shape_drift", "module", input.moduleSource, "  orderIndex: number;", "  orderIndex?: number;", ["module_declaration_invalid:WorkerOperationalRecordWrite"]),
    fixture("integrity_version_drift", "module", input.moduleSource, '"canonical-json-sha256-v1"', '"legacy-v0"', ["module_declaration_invalid:operationalRecordPayloadIntegrityVersion"]),
    fixture("sql_table_drift", "module", input.moduleSource, "INSERT INTO enterprise_operational_records", "INSERT INTO alternate_records", ["module_declaration_invalid:workerOperationalRecordUpsertSql"]),
    fixture("sql_payload_digest_column_drift", "module", input.moduleSource, "payload, payload_sha256,", "payload, payload_checksum,", ["module_declaration_invalid:workerOperationalRecordUpsertSql"]),
    fixture("sql_parameter_drift", "module", input.moduleSource, "$17, $18, now()", "$18, $17, now()", ["module_declaration_invalid:workerOperationalRecordUpsertSql"]),
    fixture("sql_conflict_update_drift", "module", input.moduleSource, "payload_sha256 = EXCLUDED.payload_sha256,", "payload_sha256 = payload_sha256,", ["module_declaration_invalid:workerOperationalRecordUpsertSql"]),
    fixture("digest_version_check_drift", "module", input.moduleSource, "!== operationalRecordPayloadIntegrityVersion", "=== operationalRecordPayloadIntegrityVersion", ["module_declaration_invalid:assertOperationalRecordPayloadDigest"]),
    fixture("missing_digest_check_drift", "module", input.moduleSource, "if (!row.payload_sha256)", "if (false)", ["module_declaration_invalid:assertOperationalRecordPayloadDigest"]),
    fixture("unawaited_digest", "module", input.moduleSource, "const actualDigest = await operationalRecordPayloadDigest", "const actualDigest = operationalRecordPayloadDigest", ["module_declaration_invalid:assertOperationalRecordPayloadDigest"]),
    fixture("digest_comparison_drift", "module", input.moduleSource, "row.payload_sha256 !== actualDigest", "row.payload_sha256 === actualDigest", ["module_declaration_invalid:assertOperationalRecordPayloadDigest"]),
    fixture("database_id_scope_drift", "module", input.moduleSource, '"enterprise_operational_record"', '"operational_record"', ["module_declaration_invalid:workerOperationalRecordDatabaseId"]),
    fixture("database_id_composition_drift", "module", input.moduleSource, "`${recordType}:${externalKey}`", "externalKey", ["module_declaration_invalid:workerOperationalRecordDatabaseId"]),
    fixture("secret_exception_scope_drift", "module", input.moduleSource, 'record.recordType === "idp_directory_sync_job"', 'record.recordType !== "idp_directory_sync_job"', ["module_declaration_invalid:assertNoOperationalRecordSecretFields"]),
    fixture("secret_flag_type_drift", "module", input.moduleSource, 'typeof webhookSecretConfigured !== "boolean"', 'typeof webhookSecretConfigured !== "string"', ["module_declaration_invalid:assertNoOperationalRecordSecretFields"]),
    fixture("secret_stripped_payload_drift", "module", input.moduleSource, "assertNoOutboxSecretFields(payloadWithoutAllowedSecretFlag", "assertNoOutboxSecretFields(record.payload", ["module_declaration_invalid:assertNoOperationalRecordSecretFields"]),
    fixture("normal_secret_policy_removed", "module", input.moduleSource, "assertNoOutboxSecretFields(record.payload, operationalRecordPayloadError);", "void record.payload;", ["module_declaration_invalid:assertNoOperationalRecordSecretFields"]),
    { changed: validationAfterQuerySource !== input.moduleSource, expectedFailureCodes: ["module_declaration_invalid:upsertWorkerOperationalRecord", "validation_order_invalid"], label: "query_before_validation", mutated: validationAfterQuerySource, target: "module" },
    fixture("database_id_argument_drift", "module", input.moduleSource, "await workerOperationalRecordDatabaseId(input.record.recordType, input.record.externalKey)", "input.record.externalKey", ["module_declaration_invalid:upsertWorkerOperationalRecord", "upsert_argument_manifest_invalid"]),
    fixture("tenant_parameter_drift", "module", input.moduleSource, "    input.tenantUuid,", "    input.record.externalKey,", ["module_declaration_invalid:upsertWorkerOperationalRecord", "upsert_argument_manifest_invalid"]),
    fixture("external_key_parameter_drift", "module", input.moduleSource, "    input.record.externalKey,\n    input.record.recordType,", "    input.record.recordType,\n    input.record.recordType,", ["module_declaration_invalid:upsertWorkerOperationalRecord", "upsert_argument_manifest_invalid"]),
    fixture("record_type_parameter_drift", "module", input.moduleSource, "    input.record.recordType,\n    input.record.status ?? null,", "    input.record.externalKey,\n    input.record.status ?? null,", ["module_declaration_invalid:upsertWorkerOperationalRecord", "upsert_argument_manifest_invalid"]),
    fixture("status_parameter_drift", "module", input.moduleSource, "    input.record.status ?? null,", "    input.record.severity ?? null,", ["module_declaration_invalid:upsertWorkerOperationalRecord", "upsert_argument_manifest_invalid"]),
    fixture("title_default_drift", "module", input.moduleSource, "input.record.title ?? input.record.externalKey", "input.record.title ?? null", ["module_declaration_invalid:upsertWorkerOperationalRecord", "upsert_argument_manifest_invalid"]),
    fixture("severity_parameter_drift", "module", input.moduleSource, "    input.record.severity ?? null,\n    input.organizationUnitUuid ?? null,", "    null,\n    input.organizationUnitUuid ?? null,", ["module_declaration_invalid:upsertWorkerOperationalRecord", "upsert_argument_manifest_invalid"]),
    fixture("organization_unit_parameter_drift", "module", input.moduleSource, "    input.organizationUnitUuid ?? null,", "    null,", ["module_declaration_invalid:upsertWorkerOperationalRecord", "upsert_argument_manifest_invalid"]),
    fixture("related_entity_type_parameter_drift", "module", input.moduleSource, "    input.record.relatedEntityType ?? null,", "    input.record.relatedEntityId ?? null,", ["module_declaration_invalid:upsertWorkerOperationalRecord", "upsert_argument_manifest_invalid"]),
    fixture("related_entity_id_parameter_drift", "module", input.moduleSource, "    input.record.relatedEntityId ?? null,", "    input.record.relatedEntityType ?? null,", ["module_declaration_invalid:upsertWorkerOperationalRecord", "upsert_argument_manifest_invalid"]),
    fixture("order_index_parameter_drift", "module", input.moduleSource, "    input.record.orderIndex,", "    0,", ["module_declaration_invalid:upsertWorkerOperationalRecord", "upsert_argument_manifest_invalid"]),
    fixture("optional_timestamp_order_drift", "module", input.moduleSource, "    input.record.dueAt ?? null,\n    input.record.startedAt ?? null,", "    input.record.startedAt ?? null,\n    input.record.dueAt ?? null,", ["module_declaration_invalid:upsertWorkerOperationalRecord", "upsert_argument_manifest_invalid"]),
    fixture("completed_at_parameter_drift", "module", input.moduleSource, "    input.record.completedAt ?? null,", "    null,", ["module_declaration_invalid:upsertWorkerOperationalRecord", "upsert_argument_manifest_invalid"]),
    fixture("occurred_at_parameter_drift", "module", input.moduleSource, "    input.record.occurredAt ?? null,", "    null,", ["module_declaration_invalid:upsertWorkerOperationalRecord", "upsert_argument_manifest_invalid"]),
    fixture("payload_parameter_drift", "module", input.moduleSource, "    input.record.payload,", "    {},", ["module_declaration_invalid:upsertWorkerOperationalRecord", "upsert_argument_manifest_invalid"]),
    fixture("payload_digest_parameter_drift", "module", input.moduleSource, "await operationalRecordPayloadDigest(input.record.payload)", 'await operationalRecordPayloadDigest({})', ["module_declaration_invalid:upsertWorkerOperationalRecord", "upsert_argument_manifest_invalid"]),
    fixture("version_parameter_drift", "module", input.moduleSource, "    operationalRecordPayloadIntegrityVersion\n  ]);", '    "legacy-v0"\n  ]);', ["module_declaration_invalid:upsertWorkerOperationalRecord", "upsert_argument_manifest_invalid"]),
    fixture("unawaited_query", "module", input.moduleSource, "  await input.client.query", "  input.client.query", ["module_declaration_invalid:upsertWorkerOperationalRecord"]),
    fixture("factory_injection_drift", "worker", input.workerSource, "  upsertOperationalRecord: upsertWorkerOperationalRecord,", "  upsertOperationalRecord: async () => undefined,", ["worker_reference_manifest_invalid", "factory_call_manifest_invalid"]),
    fixture("factory_same_reference_semantic_drift", "worker", input.workerSource, "  timestampMs,\n  upsertOperationalRecord: upsertWorkerOperationalRecord,\n  userDeprovisionSessionsRevokeSql,", "  upsertOperationalRecord: upsertWorkerOperationalRecord,\n  timestampMs,\n  userDeprovisionSessionsRevokeSql,", ["factory_call_manifest_invalid"]),
    fixture("direct_consumer_drift", "worker", input.workerSource, "await assertOperationalRecordPayloadDigest(input.row);", "void input.row;", ["worker_reference_manifest_invalid", "consumer_declaration_manifest_invalid"]),
    fixture("direct_consumer_same_reference_semantic_drift", "worker", input.workerSource, "await assertOperationalRecordPayloadDigest(input.row);", "await Promise.resolve();\n  await assertOperationalRecordPayloadDigest(input.row);", ["consumer_declaration_manifest_invalid"])
  ];
  const fixtureFailures = fixtures.flatMap((item) => {
    if (!item.changed) return [`${item.label}:not_changed`];
    const evidence = sourceEvidence({
      ...input,
      moduleSource: item.target === "module" ? item.mutated : input.moduleSource,
      workerSource: item.target === "worker" ? item.mutated : input.workerSource
    });
    const observed = new Set(evidence.failureCodes);
    return [
      ...(evidence.failureCodes.includes("source_syntax_invalid") ? [`${item.label}:syntax_invalid`] : []),
      ...item.expectedFailureCodes.filter((code) => !observed.has(code)).map((code) => `${item.label}:missing:${code}`)
    ];
  });
  const invalidComment = testDigestEvidence({ expectedDigests: expectedDirectTestDigests, rootDir: input.rootDir, source: input.testSource.replace('describe("operationalRecordPersistence"', 'describe("comment-only persistence evidence"'), sourcePath: testFilePath, suiteTitle: "operationalRecordPersistence" });
  const invalidVitest = testDigestEvidence({ expectedDigests: expectedDirectTestDigests, rootDir: input.rootDir, source: input.testSource.replace('import { describe, expect, it, vi } from "vitest";', 'import { describe, expect, it as realIt, vi } from "vitest";\nconst it = (...args) => realIt(...args);'), sourcePath: testFilePath, suiteTitle: "operationalRecordPersistence" });
  const invalidReplacement = testDigestEvidence({ expectedDigests: expectedDirectTestDigests, rootDir: input.rootDir, source: `${input.testSource}\nvi["mock"]("./operationalRecordPersistence", () => ({}));\n`, sourcePath: testFilePath, suiteTitle: "operationalRecordPersistence" });
  const invalidSkipped = testDigestEvidence({ expectedDigests: expectedDirectTestDigests, rootDir: input.rootDir, source: input.testSource.replace('it("propagates PostgreSQL persistence failures without a fallback write"', 'it.skip("propagates PostgreSQL persistence failures without a fallback write"'), sourcePath: testFilePath, suiteTitle: "operationalRecordPersistence" });
  const invalidConditionalSuite = testDigestEvidence({ expectedDigests: expectedDirectTestDigests, rootDir: input.rootDir, source: input.testSource.replace('describe("operationalRecordPersistence", () => {', 'if (false) {\ndescribe("operationalRecordPersistence", () => {').replace(/\n\}\);\s*$/, '\n});\n}'), sourcePath: testFilePath, suiteTitle: "operationalRecordPersistence" });
  const assertion = 'expect(database.query).toHaveBeenCalledTimes(1);';
  const invalidConditionalAssertion = testDigestEvidence({ expectedDigests: expectedDirectTestDigests, rootDir: input.rootDir, source: input.testSource.replace(assertion, `if (false) { ${assertion} }`), sourcePath: testFilePath, suiteTitle: "operationalRecordPersistence" });
  const invalidLoopAssertion = testDigestEvidence({ expectedDigests: expectedDirectTestDigests, rootDir: input.rootDir, source: input.testSource.replace(assertion, `for (; false;) { ${assertion} }`), sourcePath: testFilePath, suiteTitle: "operationalRecordPersistence" });
  const invalidUnreachableAssertion = testDigestEvidence({ expectedDigests: expectedDirectTestDigests, rootDir: input.rootDir, source: input.testSource.replace(assertion, `return;\n    ${assertion}`), sourcePath: testFilePath, suiteTitle: "operationalRecordPersistence" });
  const invalidIntegration = testDigestEvidence({ expectedDigests: expectedIntegrationTestDigests, rootDir: input.rootDir, source: mutateTest(input.integrationTestSource, input.rootDir, integrationTestFilePath, "upserts Worker IdP directory sync jobs through PostgreSQL without persisting raw webhook secrets", 'not.toContain("raw-webhook-secret")', 'toContain("raw-webhook-secret")'), sourcePath: integrationTestFilePath, suiteTitle: "Cloudflare API Worker" });
  const staleBehaviorReport = { ...input.behaviorReport, generatedAt: "1970-01-01T00:00:00.000Z" };
  const staleReportFreshness = reportFreshnessEvidence(input.rootDir, staleBehaviorReport);
  const failures = [];
  if (!canonical.valid) failures.push("canonical_source_invalid");
  if (canonical.moduleSemanticDigest !== expectedModuleSemanticDigest) failures.push("module_semantic_digest_mismatch");
  if (!ownership.valid) failures.push("resolved_symbol_ownership_invalid");
  if (!wholeProgramNegativeFixture.valid) failures.push("whole_program_negative_fixture_invalid");
  if (!directTests.valid || directTests.fileSemanticDigest !== expectedTestSemanticDigest) failures.push("direct_test_evidence_invalid");
  if (!integrationTests.valid) failures.push("integration_test_evidence_invalid");
  if (!directExecution.valid) failures.push("direct_test_execution_invalid");
  if (!integrationExecution.valid) failures.push("integration_test_execution_invalid");
  if (!reportFreshness.valid) failures.push("test_execution_report_stale");
  if (fixtureFailures.length) failures.push("negative_fixture_invalid");
  if (invalidComment.valid) failures.push("comment_only_fixture_accepted");
  if (invalidVitest.valid || invalidVitest.mismatches.length === 0) failures.push("fake_vitest_fixture_accepted");
  if (invalidReplacement.valid || !invalidReplacement.replacements.includes("mock")) failures.push("module_replacement_fixture_accepted");
  if (invalidSkipped.valid) failures.push("skipped_test_fixture_accepted");
  if (invalidConditionalSuite.valid || !invalidConditionalSuite.placementFailures.some((failure) => failure.startsWith("suite_not_top_level:"))) failures.push("conditional_suite_fixture_accepted");
  if (invalidConditionalAssertion.valid || !invalidConditionalAssertion.placementFailures.some((failure) => failure.startsWith("conditional_expect:"))) failures.push("conditional_assertion_fixture_accepted");
  if (invalidLoopAssertion.valid || !invalidLoopAssertion.placementFailures.some((failure) => failure.startsWith("conditional_expect:"))) failures.push("conditional_loop_assertion_fixture_accepted");
  if (invalidUnreachableAssertion.valid || !invalidUnreachableAssertion.placementFailures.some((failure) => failure.startsWith("unreachable_expect:"))) failures.push("unreachable_assertion_fixture_accepted");
  if (invalidIntegration.valid) failures.push("integration_fixture_accepted");
  if (staleReportFreshness.valid) failures.push("stale_execution_report_fixture_accepted");
  if (failures.length) return { details: { canonical, directExecution, directTests, failures, fixtureFailures, integrationExecution, integrationTests, ownership, reportFreshness, staleReportFreshness, wholeProgramNegativeFixture }, name: gateName, required: true, status: "failed" };
  return {
    details: {
      directTestsValidated: directExecution.executedTestCount,
      integrationTestsValidated: integrationExecution.executedTestCount,
      module: moduleFilePath,
      moduleSemanticDigest: canonical.moduleSemanticDigest,
      negativeFixtureLabels: [...fixtures.map((item) => item.label).sort(), "comment_only", "conditional_assertion", "conditional_loop_assertion", "conditional_suite", "fake_vitest", "integration_privacy_drift", "module_replacement", "skipped_test", "stale_execution_report", "unreachable_assertion", "whole_program_loader_and_owner"],
      negativeFixturesValidated: fixtures.length + 11,
      sourceNegativeFixturesValidated: fixtures.length,
      testSemanticDigest: directTests.fileSemanticDigest,
      tests: testFilePath,
      wholeProgramReferenceCounts: ownership.counts
    },
    name: gateName,
    required: true,
    status: "passed"
  };
}
