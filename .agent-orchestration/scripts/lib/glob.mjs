// Tiny glob matcher (no dependencies): `**`, `*`, `?`, `{a,b}`; paths use forward slashes.
// Patterns without a slash match at any depth (like .gitignore), e.g. ".env*" matches "a/b/.env.local".
const cache = new Map();

function expandBraces(p) {
  const m = p.match(/\{([^{}]+)\}/);
  if (!m) return [p];
  return m[1].split(",").flatMap((alt) => expandBraces(p.slice(0, m.index) + alt + p.slice(m.index + m[0].length)));
}

function toRegex(pattern) {
  let re = "";
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i];
    if (c === "*") {
      if (pattern[i + 1] === "*") {
        // `**/` = zero or more directories; trailing `**` = anything
        if (pattern[i + 2] === "/") {
          re += "(?:.*/)?";
          i += 2;
        } else {
          re += ".*";
          i += 1;
        }
      } else re += "[^/]*";
    } else if (c === "?") re += "[^/]";
    else re += c.replace(/[.+^${}()|[\]\\]/g, "\\$&");
  }
  return new RegExp(`^${re}$`, "i");
}

function compile(pattern) {
  let c = cache.get(pattern);
  if (!c) {
    const anywhere = !pattern.includes("/");
    c = expandBraces(pattern).map((p) => toRegex(anywhere ? `**/${p}` : p));
    cache.set(pattern, c);
  }
  return c;
}

export function matches(pattern, file) {
  const f = file.replace(/\\/g, "/").replace(/^\.\//, "");
  return compile(pattern).some((re) => re.test(f));
}

export function matchesAny(patterns, file) {
  return patterns.some((p) => matches(p, file));
}
