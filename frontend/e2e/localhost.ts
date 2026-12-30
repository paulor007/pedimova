/*
 * A name that ends in .localhost is always this computer (RFC 6761). Browsers
 * know it by themselves; Node.js asks the system, and Windows does not know.
 */
import dns from "node:dns";

const isLocal = (name: string) => name.endsWith(".localhost");

const lookup = dns.lookup;
dns.lookup = ((name: string, ...rest: unknown[]) =>
  (lookup as (...args: unknown[]) => void)(
    isLocal(name) ? "127.0.0.1" : name,
    ...rest,
  )) as typeof dns.lookup;

const lookupLater = dns.promises.lookup;
dns.promises.lookup = ((name: string, ...rest: unknown[]) =>
  (lookupLater as (...args: unknown[]) => unknown)(
    isLocal(name) ? "127.0.0.1" : name,
    ...rest,
  )) as typeof dns.promises.lookup;
