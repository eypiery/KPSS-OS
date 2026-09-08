#!/usr/bin/env node
/**
 * Cross-platform entrypoint for the Spring platform foundation build/test
 * (MIGRATION_ROADMAP §M9.6). Delegates to the committed Maven Wrapper so contributors
 * never need a globally installed Maven — only a stable LTS JDK 21 on `JAVA_HOME`/`PATH`.
 *
 *   node scripts/spring.mjs check      # compile + unit + ArchUnit boundary tests (no Docker)
 *   node scripts/spring.mjs test       # full: unit + real-PostgreSQL integration (needs Docker)
 *   node scripts/spring.mjs build      # package the immutable Spring Boot jar
 *   node scripts/spring.mjs container  # local immutable-container smoke (build + run + SIGTERM)
 *   node scripts/spring.mjs -- <args>  # pass raw args to the Maven Wrapper
 *
 * This is a PLATFORM/FOUNDATION validation entrypoint; it is deliberately NOT wired into
 * the Next.js `npm run build`.
 */
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import process from "node:process";

const REPO_ROOT = path.resolve(new URL("..", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));
const SPRING_DIR = path.join(REPO_ROOT, "services", "spring-platform");
const isWindows = process.platform === "win32";
const wrapper = path.join(SPRING_DIR, isWindows ? "mvnw.cmd" : "mvnw");

if (!existsSync(wrapper)) {
  console.error(`spring: Maven wrapper not found at ${wrapper}`);
  process.exit(1);
}

const [, , sub, ...rest] = process.argv;

const RECIPES = {
  // No Docker required — compilation, unit tests and the ArchUnit boundary rules
  // (Surefire; the parent POM excludes *IT.java integration tests from this phase).
  check: ["-B", "test"],
  // Full local gate — unit + real PostgreSQL 17 integration (Testcontainers needs Docker).
  test: ["-B", "verify"],
  build: ["-B", "-pl", "platform-app", "-am", "-DskipTests", "clean", "package"],
};

function run(cmd, args, opts = {}) {
  const result = spawnSync(cmd, args, { stdio: "inherit", cwd: SPRING_DIR, ...opts });
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

if (sub === "container") {
  const script = path.join(SPRING_DIR, "scripts", "container-smoke.sh");
  run("bash", [script], { cwd: REPO_ROOT });
} else if (sub === "--") {
  run(wrapper, rest);
} else if (RECIPES[sub]) {
  run(wrapper, [...RECIPES[sub], ...rest]);
} else {
  console.error(`spring: unknown command "${sub ?? ""}". Use: check | test | build | container | -- <args>`);
  process.exit(2);
}
