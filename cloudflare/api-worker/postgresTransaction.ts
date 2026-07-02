import type { QueryResultRow } from "pg";

export type PostgresQueryResult = {
  rows: QueryResultRow[];
};

export type PostgresClientLike = {
  connect(): Promise<unknown>;
  end(): Promise<void>;
  query(text: string, values?: readonly unknown[]): Promise<PostgresQueryResult>;
};

export type WorkerPostgresBeginStatement = "BEGIN" | "BEGIN ISOLATION LEVEL SERIALIZABLE";

export class WorkerPostgresCommittedTransactionError extends Error {
  constructor(public readonly cause: unknown) {
    super("worker_postgres_committed_transaction_error");
    this.name = "WorkerPostgresCommittedTransactionError";
  }
}

function safeTransactionErrorType(error: unknown): string {
  return error instanceof Error && error.name ? error.name : typeof error;
}

function logTransactionError(input: {
  error: string;
  errorType: string;
  serviceName: string;
}): void {
  console.error(
    JSON.stringify({
      error: input.error,
      errorType: input.errorType,
      service: input.serviceName
    })
  );
}

export async function withWorkerPostgresTransaction<T>(input: {
  beginStatement?: WorkerPostgresBeginStatement;
  clientEndError: string;
  connectionString: string;
  createPostgresClient(connectionString: string): PostgresClientLike;
  rollbackError: string;
  run(client: PostgresClientLike): Promise<T>;
  serviceName: string;
}): Promise<T> {
  const client = input.createPostgresClient(input.connectionString);
  let inTransaction = false;

  try {
    await client.connect();
    await client.query(input.beginStatement ?? "BEGIN");
    inTransaction = true;
    const result = await input.run(client);
    await client.query("COMMIT");
    inTransaction = false;
    return result;
  } catch (error) {
    if (error instanceof WorkerPostgresCommittedTransactionError) {
      try {
        await client.query("COMMIT");
        inTransaction = false;
      } catch (commitError) {
        if (inTransaction) {
          await client.query("ROLLBACK").catch((rollbackError: unknown) => {
            logTransactionError({
              error: input.rollbackError,
              errorType: safeTransactionErrorType(rollbackError),
              serviceName: input.serviceName
            });
          });
        }

        throw commitError;
      }

      throw error.cause;
    }

    if (inTransaction) {
      await client.query("ROLLBACK").catch((rollbackError: unknown) => {
        logTransactionError({
          error: input.rollbackError,
          errorType: safeTransactionErrorType(rollbackError),
          serviceName: input.serviceName
        });
      });
    }

    throw error;
  } finally {
    await client.end().catch((endError: unknown) => {
      logTransactionError({
        error: input.clientEndError,
        errorType: safeTransactionErrorType(endError),
        serviceName: input.serviceName
      });
    });
  }
}

export async function withWorkerConnectedPostgresTransaction<T>(input: {
  beginStatement?: WorkerPostgresBeginStatement;
  client: PostgresClientLike;
  rollbackError: string;
  run(client: PostgresClientLike): Promise<T>;
  serviceName: string;
}): Promise<T> {
  let transactionOpen = false;

  try {
    await input.client.query(input.beginStatement ?? "BEGIN");
    transactionOpen = true;
    const result = await input.run(input.client);
    await input.client.query("COMMIT");
    transactionOpen = false;
    return result;
  } catch (error) {
    if (error instanceof WorkerPostgresCommittedTransactionError) {
      try {
        await input.client.query("COMMIT");
        transactionOpen = false;
      } catch (commitError) {
        if (transactionOpen) {
          await input.client.query("ROLLBACK").catch((rollbackError: unknown) => {
            logTransactionError({
              error: input.rollbackError,
              errorType: safeTransactionErrorType(rollbackError),
              serviceName: input.serviceName
            });
          });
        }

        throw commitError;
      }

      throw error.cause;
    }

    if (transactionOpen) {
      await input.client.query("ROLLBACK").catch((rollbackError: unknown) => {
        logTransactionError({
          error: input.rollbackError,
          errorType: safeTransactionErrorType(rollbackError),
          serviceName: input.serviceName
        });
      });
    }

    throw error;
  }
}
