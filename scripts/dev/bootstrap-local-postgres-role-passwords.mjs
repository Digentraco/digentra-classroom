import { Client } from "pg";

const rolePasswordEnv = [
  ["digentra_app", "LOCAL_POSTGRES_APP_PASSWORD"],
  ["digentra_migrator", "LOCAL_POSTGRES_MIGRATOR_PASSWORD"],
  ["digentra_backup", "LOCAL_POSTGRES_BACKUP_PASSWORD"],
  ["digentra_restore", "LOCAL_POSTGRES_RESTORE_PASSWORD"]
];

function sqlLiteral(value) {
  return `'${String(value).replaceAll("'", "''")}'`;
}

function assertLocalConnectionString(value) {
  const parsed = new URL(value);

  if (!["127.0.0.1", "localhost"].includes(parsed.hostname)) {
    throw new Error("Refusing to bootstrap role passwords outside local PostgreSQL.");
  }
}

async function main() {
  const connectionString = process.env.LOCAL_POSTGRES_ADMIN_URL?.trim();

  if (!connectionString) {
    throw new Error("LOCAL_POSTGRES_ADMIN_URL is required.");
  }

  assertLocalConnectionString(connectionString);

  const client = new Client({ connectionString });
  await client.connect();

  try {
    for (const [role, passwordEnv] of rolePasswordEnv) {
      const password = process.env[passwordEnv]?.trim();

      if (!password) {
        throw new Error(`${passwordEnv} is required.`);
      }

      await client.query(`ALTER ROLE ${role} PASSWORD ${sqlLiteral(password)}`);
    }
  } finally {
    await client.end();
  }

  console.log(JSON.stringify({
    ok: true,
    updatedRoles: rolePasswordEnv.map(([role]) => role)
  }));
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
