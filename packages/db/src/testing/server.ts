/** A Postgres server that lasts for one test run. */
export interface PostgresServer {
  url: string;
  stop(): Promise<void>;
}

declare module 'vitest' {
  export interface ProvidedContext {
    /** Set by `globalSetup.ts` when the run starts its own server. */
    postgresServerUrl: string | undefined;
  }
}

export async function provideRunServer(
  _env: Record<string, string | undefined>,
  _provide: (key: 'postgresServerUrl', url: string) => void,
  _start: () => Promise<PostgresServer>,
): Promise<(() => Promise<void>) | undefined> {
  throw new Error('not implemented');
}

export async function createFileDatabase(
  _serverUrl: string,
  _execute: (url: string, statement: string) => Promise<void>,
): Promise<string> {
  throw new Error('not implemented');
}
