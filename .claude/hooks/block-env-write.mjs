#!/usr/bin/env node
// PreToolUse hook (Edit|Write): blocks writes to real .env* secret files.
// .env.example is exempt (no secrets). Path-based only — never inspects contents.

let input = "";
process.stdin.on("data", (chunk) => {
  input += chunk;
});
process.stdin.on("end", () => {
  let data;
  try {
    data = JSON.parse(input);
  } catch {
    process.exit(0);
  }

  const filePath = data?.tool_input?.file_path || "";
  const base = filePath.split(/[\\/]/).pop() || "";
  const isEnvFile = /^\.env(\..+)?$/i.test(base);
  const isExample = /^\.env\.example$/i.test(base);

  if (isEnvFile && !isExample) {
    process.stdout.write(
      JSON.stringify({
        hookSpecificOutput: {
          hookEventName: "PreToolUse",
          permissionDecision: "deny",
          permissionDecisionReason: `Blocked: "${base}" is a protected secret file (.env* pattern). Real credentials must be edited by the user directly. Use .env.example for template/documentation changes.`,
        },
      })
    );
  }
  process.exit(0);
});
