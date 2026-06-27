export function postgresClientConfig(env = process.env, urlKey = "DATABASE_URL") {
  const connectionString = env[urlKey];
  const sslMode = env.DATABASE_SSL?.trim().toLowerCase();
  let hostname = "";

  try {
    hostname = connectionString ? new URL(connectionString).hostname : "";
  } catch {
    hostname = "";
  }

  const isLocalHost = ["127.0.0.1", "localhost", "::1"].includes(hostname);
  const ssl =
    sslMode === "false" || sslMode === "disable"
      ? false
      : sslMode === "true" || sslMode === "require" || !isLocalHost
        ? { rejectUnauthorized: false }
        : false;

  return {
    connectionString,
    ssl
  };
}
