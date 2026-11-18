/**
 * W11-N test support — a `postgres.Sql` stand-in that records every use and returns no rows. Used to prove that a
 * code path issues NO query at all (invalid envelope; worker flag off).
 */

import type postgres from "postgres";

export interface SpySql {
  sql: postgres.Sql;
  /** Every tagged-template query text, `begin`, `unsafe`, `json` and `end` call, in order. */
  calls: string[];
}

export function createSpySql(): SpySql {
  const calls: string[] = [];
  const tag = (strings: TemplateStringsArray) => {
    calls.push(strings.join("?"));
    return Promise.resolve([]);
  };
  const handler: ProxyHandler<typeof tag> = {
    get(_target, prop) {
      if (prop === "then") return undefined;
      return (...args: unknown[]) => {
        calls.push(String(prop));
        if (prop === "begin") {
          const cb = args.find((a) => typeof a === "function") as ((tx: unknown) => unknown) | undefined;
          return Promise.resolve(cb ? cb(proxy) : undefined);
        }
        return prop === "json" ? args[0] : Promise.resolve([]);
      };
    },
  };
  const proxy = new Proxy(tag, handler);
  return { sql: proxy as unknown as postgres.Sql, calls };
}
