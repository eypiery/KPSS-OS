# KPSS-OS — Agent Design & Production Rules

These rules apply primarily to KPSS-OS UI/UX, workbook/lesson experiences, production frontend work, and related validation.

The goal is not merely to produce working UI. The goal is to create pedagogically strong, premium, long-session-friendly learning experiences that feel distinct by subject while integrating safely into the real KPSS-OS product.

---

## 1. Core principle

KPSS-OS must not look like a generic AI-generated SaaS dashboard.

Prioritize:
- education-first UX
- strong information hierarchy
- low cognitive load
- long-session comfort
- distinctive but serious visual language
- clear next actions
- presentation that matches the content type
- production quality
- accessibility
- responsive behavior

A beautiful UI that makes learning harder is a failure.
A functional UI that looks generic, templated, or like another subject with different colors is also a failure.

---

## 2. Special rule for workbook / lesson experiences

Workbook pages are not normal application screens.

For dashboards, settings, analytics, and data-heavy UI, the existing KPSS-OS design system may be followed more strictly.

For `Çalışma Notlarım / workbook / lesson experience` tasks:

> Existing workbook pages are integration references, not visual references, unless the user explicitly says otherwise.

Do not automatically copy previous Math, Turkish, History, Geography, or Citizenship workbook pages for art direction, layout, hero composition, card systems, color palette, motion choreography, or section composition.

Inspect existing pages only as needed to understand routing, application shell, auth, data contracts, reusable infrastructure, responsive integration, and existing behavior.

---

## 3. Subjects must not be color-swapped variants

Each subject should feel like its own learning world while still belonging to KPSS-OS.

Possible directions:
- Mathematics → structure, transformation, relation, position, problem solving, visualization
- Turkish → text, context, meaning, emphasis, comparison, reading rhythm
- History → chronology, narrative, cause-effect, period atmosphere
- Geography → maps, spatial relationships, layers, regions, data
- Citizenship → institutions, processes, hierarchy, authority relationships

These are not fixed templates. Derive the actual direction from the content of each topic.

---

## 4. Source of Truth and content fidelity

If the user identifies a `docs/content/...` source as the source of truth:
- treat it as the only educational source
- do not invent rules, examples, formulas, exceptions, or claims
- do not silently drop content
- do not simplify away source material for visual convenience

But do not dump raw Markdown or long text walls onto the page.

The task is:
> Preserve the source without loss while transforming it into a stronger digital learning experience.

When needed, create a parser/data layer and content-integrity tests.

---

## 5. Required UI/UX workflow

Do not jump straight into implementation for serious UI/UX work.

### Phase A — Discovery
Understand:
1. What is the user's actual goal?
2. What is the pedagogical problem?
3. What content types exist?
4. Where is the learner likely to struggle?
5. Which content needs comparison, visualization, progressive disclosure, or active recall?
6. What production integration constraints exist?

### Phase B — Art Direction
Before substantial UI code, explore at least 2 and preferably 3 possible directions.

For each direction, evaluate:
- core visual metaphor
- information rhythm
- typography approach
- color/atmosphere
- interaction model
- motion approach
- why it fits the content

Select the strongest direction.
Do not automatically implement the first reasonable idea.

### Phase C — Experience Architecture
Decide:
- chapter structure
- progressive disclosure
- whether sticky storytelling is useful
- scroll progression
- interaction points
- comparison mechanics
- active recall
- error prevention
- summary/closure
- workbook mode

Do not force all content types into the same component.

### Phase D — Visual Design
Design hierarchy, typography, whitespace, density, line length, contrast, visual rhythm, section pacing, surfaces, and accents.

Premium does not mean more cards, gradients, glow, or animation.
Premium means stronger composition, controlled rhythm, clear hierarchy, confident whitespace, purposeful motion, and refined detail.

### Phase E — Production Implementation
Do not grow the production implementation before the design direction is clear.
Integrate into the real application while preserving architecture, routing, data contracts, and existing behavior.

### Phase F — Visual QA + Critique
The first implementation is not automatically final.

Validate in a real browser when appropriate and critique:
- Does it look like generic AI UI?
- Does the text feel heavier than it should?
- Is it obvious where the learner should look?
- Is one component repeated too often?
- Is there enough whitespace?
- Does motion improve learning?
- Did the design come from the content or from a generic pattern?
- Does this subject look like another subject with different colors?
- Is the first viewport compelling?
- Would this be tiring after 10–20 minutes?

Run a second design pass when needed.

---


## 5.5 Mandatory skill / MCP preflight

For serious UI/UX, workbook, lesson-experience, or production frontend tasks, do not begin substantial implementation before completing a short preflight.

Before coding:
1. Identify the skills that are directly relevant to the task.
2. Actually load/read the relevant skills before making design or implementation decisions.
3. Identify whether `21st` or `motionsites` research is relevant.
4. If relevant, perform that MCP research before locking the design direction.
5. For serious UI/UX work, evaluate at least 2 and preferably 3 art directions before selecting one.
6. Do not implement the first acceptable direction by default.
7. State internally which direction was selected and why it is stronger for the content and learner experience.

A skill or MCP is not considered “used” merely because its name appears in the final report. Its effect must be visible in the design decisions, code, validation, or research notes.

If a directly relevant skill or MCP is intentionally skipped, have a concrete task-specific reason.

---

## 6. Skill routing

Merely listing skill names is not enough. Their effect should be visible in the work.

### `ui-ux-pro-max`
Use for serious UI/UX tasks. Evaluate visual hierarchy, spacing, typography, color, responsive behavior, accessibility, cognitive load, information density, long-session comfort, and interaction clarity.

### `frontend-design`
Use for original art direction and composition.
- avoid generic AI/SaaS aesthetics
- derive visual metaphors from the content
- use strong typography and layout
- do not default to cards, badges, gradients, and glassmorphism
- challenge the first obvious template solution

### `design`
Use for composition, visual rhythm, storytelling, and overall aesthetic coherence.

### `ui-styling`
Use for final polish: typography, spacing, separators, states, surfaces, contrast, micro-details, hover/focus, and consistency.

### `brand`
Use when a lesson or subject needs a distinct identity while still feeling part of KPSS-OS. Brand is tone, color, rhythm, visual character, and product feel—not just a logo.

### `design-system`
Use only when reusable primitives, tokens, or patterns are genuinely useful. Do not create a large global abstraction for one topic.

### `frontend-app-builder`
Use to convert the chosen design into production frontend.
- preserve architecture
- do not break functionality for visuals
- reuse existing components only when appropriate
- create new components when reuse would force a weak or generic experience
- avoid unnecessary dependencies
- preserve responsive behavior

> “Reuse existing components” is not an absolute rule.

### `frontend-testing-debugging`
Use after frontend changes. Verify render, console errors/warnings, primary interactions, responsive breakpoints, horizontal overflow, keyboard interaction, touch targets, accessibility, and animation regressions.

### `security-best-practices`
Use when touching authentication, user data, APIs, Supabase, server actions, route handlers, forms, secrets, or third-party content. Do not invoke it merely for isolated visual CSS work.

### `coding-standards`
Apply during implementation/refactoring: readability, clear naming, small understandable functions, KISS, DRY, YAGNI, minimal abstraction, and consistency with project patterns.


### `backend-patterns`
Use for backend architecture and server-side implementation work involving API design, server actions, route handlers, service boundaries, data access, error handling, validation, Supabase/Postgres integration, or other backend flows.
- preserve existing project architecture and data contracts
- prefer clear service/data boundaries over ad-hoc logic
- keep server-only concerns on the server
- avoid unnecessary abstraction or framework churn
- coordinate with `security-best-practices` when auth, user data, secrets, or trust boundaries are involved

### `tdd-workflow`
Use for new behavior, bug fixes, regressions, or refactors where automated tests can meaningfully protect the change.
- start from the expected behavior and failure mode
- add or update the smallest relevant test first when practical
- follow RED → GREEN → REFACTOR
- prefer targeted unit/integration tests over broad unrelated suites during iteration
- do not write meaningless tests just to claim TDD
- after implementation, run the relevant tests and report any unrelated blockers separately

### `banner-design`
Use only when a hero/banner genuinely supports the pedagogical goal. Do not create a giant landing-page hero just because the skill exists.

### `slides`
Do not create slide artifacts for workbook tasks. You may reuse storytelling, pacing, visual sequencing, or information-staging principles when they improve a long-scroll learning experience.

---

## 7. 21st.dev MCP

21st.dev is not merely a last-resort component catalog.

Actively research it when the experience may benefit from:
- interaction patterns
- progressive disclosure
- chapter navigation
- text-focused interactions
- comparison UI
- tabs / segmented controls
- flashcards
- annotation
- progress
- reading experiences
- learning workflows

Rules:
- do not ask the user to browse or choose components
- compare multiple suitable patterns
- select the best one
- do not copy blindly
- adapt it to KPSS-OS and the subject's art direction
- avoid unnecessary dependencies

---

## 8. MotionSites MCP

Actively evaluate MotionSites for workbook and learning-flow tasks.

Research:
- scroll storytelling
- section transitions
- sticky scenes
- progressive reveal
- motion choreography
- scroll-linked atmosphere
- progress feedback
- visual focus guidance

Motion should guide attention, make the next idea clear, explain conceptual transformation, communicate progress, and create rhythm between scenes.

Avoid scroll-jacking, constant loops, excessive parallax, animating every card, unnecessary moving text while reading, long blocking transitions, and decorative motion with no learning purpose.

---

## 9. Scroll and motion standard

Workbook pages should not default to feeling like long static documents.

When appropriate, consider:
- chapter progression
- sticky storytelling
- active section navigation
- scroll progress
- contextual reveal
- controlled background/atmosphere transitions
- interactive diagrams
- text emphasis transitions
- active-recall stages

Do not force all of these into every page.
Choose the smallest combination that produces the strongest experience.

Prefer smooth atmosphere transitions over abrupt hard-cut color blocks when appropriate.

---

## 10. Text-density rule

Especially for Turkish, History, and Citizenship:

> The content may be long; the screen should not feel long.

Use progressive disclosure, short visual chunks, contextual focus, highlighting, comparison, staged reveal, whitespace, controlled line length, and section pacing.

Do not dump 5–10 paragraphs into a single viewport unless truly necessary.
Reduce perceived load without losing source content.

---

## 11. Generic AI UI anti-patterns

Do not default to:
- wrapping everything in rounded cards
- repeating the same card dozens of times
- badges everywhere
- neon purple/blue
- meaningless gradients
- excessive glassmorphism
- oversized SaaS landing-page heroes
- generic three-column feature grids
- unnecessary KPI cards
- random background blobs/glows
- the same two-column section throughout the page
- turning every content type into an accordion
- simply splitting Markdown into boxes

These may be used when genuinely appropriate, but never as the default design language.

---

## 12. Visible motion controls

Unless explicitly requested, do not expose workbook-page controls such as:
- System
- Animated
- Reduced
- motion/debug toggles

Premium motion may be the default experience.
Respect `prefers-reduced-motion` silently in the background.

---

## 13. Responsive strategy

Do not treat mobile as a scaled-down desktop.

Desktop:
- richer composition
- sticky areas
- more expressive motion
- wider visual staging

Tablet:
- reflow composition
- reduce sticky complexity where needed

Mobile:
- simplify composition
- remove sticky behavior when appropriate
- reduce motion
- use one clear flow
- preserve touch targets

---

## 14. Accessibility

Verify:
- semantic structure
- heading hierarchy
- keyboard navigation
- focus-visible states
- contrast
- ARIA only where useful
- touch targets
- reduced motion
- full content availability without animation

Never make correctness depend on an animation-end event.

---

## 15. Production integration

For production tasks:
- do not create demo routes
- do not use iframes
- do not create a separate app
- do not leave the result in a design lab
- integrate into the real `/notlar/...` flow

Do not modify unrelated subjects or screens.

If another agent may be working in the same repository:
- do not use `git reset --hard`
- do not revert unrelated files
- do not delete another agent's uncommitted work
- avoid broad global refactors outside the task

---

## 16. Browser visual QA standard

For serious workbook redesigns, validate in a real browser when possible.

Approximate targets:
- desktop: 1920×900
- tablet: 768×1024
- mobile: 390×844

Check first viewport, scroll progression, active chapter, motion, content density, text readability, overflow, interactions, keyboard behavior, console, and reduced motion.

Then run at least one visual critique pass.
Do not confuse technical correctness with design quality.

---

## 17. Validation

Run as appropriate:
- targeted lint
- typecheck
- related tests
- production build

If repository-wide validation fails due to unrelated existing errors:
1. verify the failure is not caused by your changes
2. do not modify unrelated files
3. complete targeted validation for your work
4. report the blocker clearly

---

## 18. Final report

For a production UI/UX task, report briefly:
1. Changed files
2. Art direction
3. Content → experience transformation
4. Concrete impact of the skills used
5. 21st.dev research
6. MotionSites research
7. Responsive results
8. Accessibility results
9. Browser visual QA results
10. Lint/typecheck/test/build results
11. Known blockers/issues

Merely listing skill names is not sufficient.

---

## 19. Final decision filter

Before declaring a workbook page complete, ask:
- Did the design come from the nature of this subject?
- Does it look like another subject with different colors?
- Does the learner know what to do within 5 seconds?
- Does the text feel heavier than it should?
- Is the motion useful?
- Is any source content missing?
- Does it smell like generic AI UI?
- Would it be tiring after 20 minutes?
- Was mobile truly designed?
- Is production integration clean?

If any of these materially fails, the task is not finished.

## graphify

This project has a knowledge graph at graphify-out/ with god nodes, community structure, and cross-file relationships.

When the user types `/graphify`, use the installed graphify skill or instructions before doing anything else.

Rules:
- For codebase questions, first run `graphify query "<question>"` when graphify-out/graph.json exists. Use `graphify path "<A>" "<B>"` for relationships and `graphify explain "<concept>"` for focused concepts. These return a scoped subgraph, usually much smaller than GRAPH_REPORT.md or raw grep output.
- Dirty graphify-out/ files are expected after hooks or incremental updates; dirty graph files are not a reason to skip graphify. Only skip graphify if the task is about stale or incorrect graph output, or the user explicitly says not to use it.
- If graphify-out/wiki/index.md exists, use it for broad navigation instead of raw source browsing.
- Read graphify-out/GRAPH_REPORT.md only for broad architecture review or when query/path/explain do not surface enough context.
- After modifying code, run `graphify update .` to keep the graph current (AST-only, no API cost).
- One canonical repo: Claude Code, Codex and Antigravity all operate from this same checkout (`C:\Projects\KPSS-OS`) and read the one local graph at `graphify-out/graph.json`. No AI-specific worktrees. `graphify update .` runs here.
