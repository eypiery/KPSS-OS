# KPSS-OS — Antigravity Execution Adapter

## 1. Scope

This rule adapts the canonical `AGENTS.md` rules to Google Antigravity/Gemini.
It does not redefine KPSS-OS design direction or educational content rules.

## 2. Mandatory context preflight

Before substantial work:

1. Read and obey the root `AGENTS.md`.
2. Inspect the target files and nearby architecture before editing.
3. For serious UI/UX, workbook, lesson-experience, or production frontend tasks:
   - identify directly relevant installed skills;
   - actually load/read those skills before design or implementation decisions;
   - inspect whether relevant MCP servers are available;
   - if `21st` or `motionsites` is available and relevant under `AGENTS.md`, use it before locking art direction.
4. Never say a skill or MCP was used unless it was actually available and its effect is visible in the work.

## 3. Antigravity skills

Antigravity skills may exist at workspace or global scope.

For KPSS-OS, if these named skills are installed, route them exactly as required by `AGENTS.md`:

- `ui-ux-pro-max`
- `frontend-design`
- `frontend-app-builder`
- `frontend-testing-debugging`
- `security-best-practices`
- `coding-standards`
- `banner-design`
- `brand`
- `design`
- `design-system`
- `slides`
- `ui-styling`
- `backend-patterns`
- `tdd-workflow`

Do not substitute a same-sounding skill silently.
Do not fabricate skill output.
If a skill is absent, use the canonical rule itself as the behavioral requirement and report that the skill was unavailable.

## 4. Antigravity planning behavior

For serious UI/UX or multi-file production work:

- Explore first.
- Create or maintain a concrete implementation plan before large edits.
- For UI/UX, evaluate at least 2 and preferably 3 art directions before selecting one.
- Do not lock the first acceptable visual direction.
- Keep the plan tied to the real production route and source-of-truth content.
- Do not create throwaway demo routes unless the user explicitly asks for a prototype.

The plan must identify:
- source of truth;
- affected production files;
- integration constraints;
- selected art direction and why;
- interaction/motion strategy;
- responsive strategy;
- validation strategy.

## 5. Browser and visual QA

For serious workbook redesigns, use Antigravity's browser capabilities when available.

Validate approximately:
- desktop: 1920×900
- tablet: 768×1024
- mobile: 390×844

Inspect:
- first viewport;
- chapter/scroll progression;
- content density;
- typography and line length;
- motion and reduced motion;
- overflow;
- interactions;
- keyboard behavior;
- touch targets;
- console errors/warnings;
- responsive reflow.

Capture visual evidence when useful.
Perform at least one critique pass after the first implementation.
Technical correctness alone is not a design pass.

## 6. MCP behavior

If `21st` is connected:
- research multiple relevant interaction/learning patterns;
- compare them;
- adapt rather than copy blindly;
- do not ask the user to pick components unless the user explicitly wants to.

If `motionsites` is connected:
- research scroll storytelling, progressive reveal, sticky scenes, transitions, focus guidance, or progress feedback when relevant;
- avoid scroll-jacking and decorative motion that harms reading.

If either MCP is not connected:
- do not block the entire task;
- do not claim research happened;
- proceed using the canonical KPSS-OS rules and report the missing MCP.

## 7. Parallel-agent repository safety

Antigravity can run multiple agents. Treat concurrent work as a repository-safety concern.

- Never use `git reset --hard` to clean up another agent's work.
- Never revert or delete unrelated changes.
- Never overwrite another agent's uncommitted work.
- Avoid broad global refactors outside the task.
- Inspect `git status` before and after substantial changes when appropriate.
- If parallel write-heavy tasks are intentionally launched, prefer isolated branches/worktrees when the environment supports them.

## 8. Source-of-truth discipline

When the user identifies `docs/content/...` as the educational source of truth:

- read that source before designing;
- preserve it without educational invention or silent deletion;
- do not use web/general knowledge to add rules, examples, formulas, exceptions, or claims;
- transform presentation, not truth;
- use parser/data-layer or content-integrity tests when needed.

Existing workbook pages are integration references, not visual references, unless the user explicitly says otherwise.

## 9. Validation loop

After implementation, run the smallest relevant verification loop first, then broader checks as appropriate:

- targeted lint;
- typecheck;
- related tests;
- production build.

For new behavior, bug fixes, regressions, or refactors where tests meaningfully protect the change, use RED → GREEN → REFACTOR when practical.

If repository-wide validation fails for unrelated pre-existing reasons:
- verify your changes are not the cause;
- do not repair unrelated scope;
- finish targeted validation;
- report the blocker explicitly.

## 10. Completion gate

Do not declare a serious workbook/UI task complete until you can answer:

- Did the design come from this subject/topic?
- Does it avoid looking like another subject with different colors?
- Is the learner's next action obvious quickly?
- Is perceived text load controlled without content loss?
- Is motion purposeful?
- Is all source content preserved?
- Does the UI avoid generic AI/SaaS patterns?
- Is long-session comfort acceptable?
- Is mobile actually designed?
- Is production integration clean?
- Were relevant skills/MCPs genuinely used, not merely named?
- Were browser QA and code validation actually performed when available?

If a material item fails, iterate again instead of calling the task final.

## 11. Final report

For a production UI/UX task, keep the final report concise and concrete:

1. Changed files
2. Selected art direction
3. Content → experience transformation
4. Concrete effect of skills actually used
5. 21st.dev research result, if actually used
6. MotionSites research result, if actually used
7. Responsive result
8. Accessibility result
9. Browser visual-QA result
10. Lint/typecheck/test/build result
11. Known blockers/issues
