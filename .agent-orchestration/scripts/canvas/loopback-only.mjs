// Preload (NODE_OPTIONS=--import=<this file>) that forces every TCP listener opened by
// Node processes in the Agent Canvas stack onto 127.0.0.1.
//
// Why: @openhands/agent-canvas 1.24.0 calls `server.listen(port)` without a host in
// scripts/ingress.mjs, and defaults scripts/static-server.mjs to host "::". Both therefore
// bind on ALL interfaces, contradicting the README's "loopback only" statement. The Python
// parts (agent-server, automation) already receive `--host 127.0.0.1` from the launcher.
//
// This file only rewrites the *bind address*; it never opens a socket itself, and it leaves
// pipes / unix paths / existing handles untouched.
import net from "node:net";

const LOOPBACK = "127.0.0.1";
const originalListen = net.Server.prototype.listen;

function isPort(value) {
  return typeof value === "number" || (typeof value === "string" && /^\d+$/.test(value));
}

net.Server.prototype.listen = function patchedListen(...args) {
  const first = args[0];
  if (first && typeof first === "object" && !("fd" in first) && !("path" in first) && "port" in first) {
    // listen(options[, cb])
    args[0] = { ...first, host: LOOPBACK };
  } else if (isPort(first)) {
    // listen(port[, host][, backlog][, cb])
    const second = args[1];
    if (typeof second === "string") args[1] = LOOPBACK;
    else args.splice(1, 0, LOOPBACK);
  }
  return originalListen.apply(this, args);
};

if (process.env.AO_LOOPBACK_VERBOSE === "1") {
  process.stderr.write(`[loopback-only] active in pid ${process.pid}\n`);
}
