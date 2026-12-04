// The one Node API the worker uses (available with the nodejs_compat flag).
declare module "node:async_hooks" {
  export class AsyncLocalStorage<T> {
    getStore(): T | undefined;
    run<R>(store: T, fn: () => R): R;
  }
}

// Tests only (never the worker): Node's built-in SQLite, behind a D1-shaped adapter in rewards-db.test.ts.
declare module "node:sqlite" {
  export class DatabaseSync {
    constructor(path: string);
    exec(sql: string): void;
    prepare(sql: string): {
      get(...args: (string | number | null)[]): unknown;
      all(...args: (string | number | null)[]): unknown[];
      run(...args: (string | number | null)[]): { changes: number | bigint };
    };
  }
}
