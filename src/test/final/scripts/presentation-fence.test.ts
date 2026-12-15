import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  evaluatePresentationFence,
  extractPreReturnStatements,
  isDefaultPresentationPath,
  isFencedImportSpecifier,
  isForbiddenPresentationPath,
} from "../../../../scripts/final/presentation-fence";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");

describe("FP-A3: presentation-fence (D-FP-7)", () => {
  it("fails when an import specifier from @/lib/** (or @/actions, @/application, @/db, ./data, ./actions) is added", () => {
    const base = `
import { getTopicData } from "./data";
export default async function TopicPage() {
  const data = await getTopicData();
  return <main>{data.title}</main>;
}
`;
    const head = `
import { getTopicData } from "./data";
import { helper } from "@/lib/x";
export default async function TopicPage() {
  const data = await getTopicData();
  return <main data-h={String(Boolean(helper))}>{data.title}</main>;
}
`;

    const result = evaluatePresentationFence({
      files: [{ path: "src/app/(app)/notlar/page.tsx", baseContent: base, headContent: head }],
    });

    expect(result.ok).toBe(false);
    expect(result.violations.some((v) => v.rule === "ADDED_FENCED_IMPORT" && v.detail.includes("@/lib/x"))).toBe(true);
  });

  it("passes on a JSX-only presentation change", () => {
    const base = `
import { getTopicData } from "./data";
import { saveTopic } from "./actions";

export default async function TopicPage() {
  const data = await getTopicData("abc");
  return (
    <main className="p-4">
      <h1>{data.title}</h1>
      <form action={saveTopic}>
        <button type="submit">Kaydet</button>
      </form>
    </main>
  );
}
`;
    const head = `
import { getTopicData } from "./data";
import { saveTopic } from "./actions";

export default async function TopicPage() {
  const data = await getTopicData("abc");
  return (
    <main className="mx-auto max-w-4xl px-6 py-8">
      <header className="mb-6">
        <h1 className="text-2xl font-semibold tracking-tight">{data.title}</h1>
      </header>
      <form action={saveTopic} className="mt-4">
        <button type="submit" className="btn-primary">Değişiklikleri kaydet</button>
      </form>
    </main>
  );
}
`;

    const result = evaluatePresentationFence({
      files: [{ path: "src/app/(app)/notlar/page.tsx", baseContent: base, headContent: head }],
    });

    expect(result.ok).toBe(true);
    expect(result.violations).toEqual([]);
  });

  it("fails when a forbidden data.ts, actions.ts, or src/lib/** file is touched", () => {
    const dataTouch = evaluatePresentationFence({
      files: [
        {
          path: "src/app/(app)/notlar/data.ts",
          baseContent: "export const x = 1;\n",
          headContent: "export const x = 2;\n",
        },
        {
          path: "src/app/(app)/dashboard-data.ts",
          baseContent: "export const y = 1;\n",
          headContent: "export const y = 2;\n",
        },
        {
          path: "src/lib/study-notes.ts",
          baseContent: "export const z = 1;\n",
          headContent: "export const z = 2;\n",
        },
      ],
    });

    expect(dataTouch.ok).toBe(false);
    expect(dataTouch.violations).toHaveLength(3);
    expect(dataTouch.violations.every((v) => v.rule === "FORBIDDEN_FILE_TOUCHED")).toBe(true);
    expect(isForbiddenPresentationPath("src/features/cog01/index.ts")).toBe(true);
    expect(isForbiddenPresentationPath("src/features/cog01/index.ts", { allowFeatures: true })).toBe(false);
  });

  it("fails when the argument count of an imported action call changes", () => {
    const base = `
import { submitAttempt } from "@/actions/exams";

export function AttemptButton() {
  return <button onClick={() => submitAttempt("attempt-1")}>Bitir</button>;
}
`;
    const head = `
import { submitAttempt } from "@/actions/exams";

export function AttemptButton() {
  return <button onClick={() => submitAttempt("attempt-1", true)}>Bitir</button>;
}
`;

    const result = evaluatePresentationFence({
      files: [{ path: "src/app/(app)/denemeler/attempt-button.tsx", baseContent: base, headContent: head }],
    });

    expect(result.ok).toBe(false);
    expect(result.violations.some((v) => v.rule === "CALL_SITE_MISMATCH")).toBe(true);
  });

  it("fails when a second call to an imported data function is added", () => {
    const base = `
import { getOverview } from "./data";

export function OverviewPanel() {
  const overview = getOverview("today");
  return <section>{overview.label}</section>;
}
`;
    const head = `
import { getOverview } from "./data";

export function OverviewPanel() {
  const overview = getOverview("today");
  const extra = getOverview("week");
  return <section>{overview.label}{extra.label}</section>;
}
`;

    const result = evaluatePresentationFence({
      files: [{ path: "src/app/(app)/program/overview-panel.tsx", baseContent: base, headContent: head }],
    });

    expect(result.ok).toBe(false);
    expect(result.violations.some((v) => v.rule === "CALL_SITE_MISMATCH" && v.detail.includes("getOverview"))).toBe(true);
  });

  it("fails when a server-component statement before return in page.tsx or (app)/layout.tsx is edited", () => {
    const basePage = `
import { getDailyData } from "./data";

export default async function GunlukPage() {
  const data = await getDailyData();
  const limit = 10;
  return <main>{data.count + limit}</main>;
}
`;
    const editedPage = `
import { getDailyData } from "./data";

export default async function GunlukPage() {
  const data = await getDailyData();
  const limit = 20;
  return <main>{data.count + limit}</main>;
}
`;

    const pageRes = evaluatePresentationFence({
      files: [{ path: "src/app/(app)/gunluk/page.tsx", baseContent: basePage, headContent: editedPage }],
    });
    expect(pageRes.ok).toBe(false);
    expect(pageRes.violations.some((v) => v.rule === "SERVER_PRE_RETURN_CHANGED")).toBe(true);

    const layoutRes = evaluatePresentationFence({
      files: [{ path: "src/app/(app)/layout.tsx", baseContent: basePage, headContent: editedPage }],
    });
    expect(layoutRes.ok).toBe(false);
    expect(layoutRes.violations.some((v) => v.rule === "SERVER_PRE_RETURN_CHANGED")).toBe(true);
  });

  it("counts form action={...} and formAction references as fenced call sites", () => {
    const base = `
import { saveGoal } from "./actions";

export function GoalForm() {
  return (
    <form action={saveGoal}>
      <button type="submit">Kaydet</button>
    </form>
  );
}
`;
    const headChanged = `
import { saveGoal } from "./actions";

export function GoalForm() {
  return (
    <form>
      <button type="submit" formAction={saveGoal}>Kaydet</button>
      <button type="submit" formAction={saveGoal}>Tekrar</button>
    </form>
  );
}
`;

    const result = evaluatePresentationFence({
      files: [{ path: "src/app/(app)/ayarlar/goal-form.tsx", baseContent: base, headContent: headChanged }],
    });
    expect(result.ok).toBe(false);
    expect(result.violations.some((v) => v.rule === "CALL_SITE_MISMATCH" && v.detail.includes("saveGoal"))).toBe(true);
  });

  it("passes whitespace-only formatting normalization before return and validates real layout.tsx / page.tsx self-equality", () => {
    const layoutPath = "src/app/(app)/layout.tsx";
    const pagePath = "src/app/(app)/page.tsx";
    const layoutText = fs.readFileSync(path.join(REPO_ROOT, layoutPath), "utf8");
    const pageText = fs.readFileSync(path.join(REPO_ROOT, pagePath), "utf8");

    expect(extractPreReturnStatements(layoutPath, layoutText)?.length).toBeGreaterThan(0);
    expect(extractPreReturnStatements(pagePath, pageText)?.length).toBeGreaterThan(0);

    const selfCheck = evaluatePresentationFence({
      files: [
        { path: layoutPath, baseContent: layoutText, headContent: layoutText },
        { path: pagePath, baseContent: pageText, headContent: pageText },
      ],
    });
    expect(selfCheck.ok).toBe(true);
    expect(isFencedImportSpecifier("@/lib/api-edge/planner-client")).toBe(true);
    expect(isFencedImportSpecifier("../data")).toBe(true);
    expect(isFencedImportSpecifier("@/components/ui/button")).toBe(false);
  });

  it("allows JSX-only styling edits inside early error/empty if (...) return <JSX> branches while catching logic/condition/pre-return edits", () => {
    const base = `
import { getSocialPost } from "@/actions/social/posts";

export default async function SocialPostDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const postResult = await getSocialPost(id);

  if (!postResult.ok) {
    return (
      <div className="app-page">
        <section className="border-danger bg-danger/10 p-6">
          <h1>Gönderi açılamadı.</h1>
          <p>{postResult.error}</p>
        </section>
      </div>
    );
  }

  return <main>{postResult.data.title}</main>;
}
`;
    const styledErrorBranch = `
import { getSocialPost } from "@/actions/social/posts";

export default async function SocialPostDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const postResult = await getSocialPost(id);

  if (!postResult.ok) {
    return (
      <div className="app-page">
        <section className="mx-auto max-w-3xl border-l-2 border-danger p-6">
          <h1 className="text-2xl font-semibold">Gönderi açılamadı.</h1>
          <p className="mt-3 text-danger">{postResult.error}</p>
        </section>
      </div>
    );
  }

  return <main className="app-page">{postResult.data.title}</main>;
}
`;
    const styledRes = evaluatePresentationFence({
      files: [
        {
          path: "src/app/(app)/sosyal/gonderi/[id]/page.tsx",
          baseContent: base,
          headContent: styledErrorBranch,
        },
      ],
    });
    expect(styledRes.ok).toBe(true);
    expect(styledRes.violations).toEqual([]);

    const editedCondition = styledErrorBranch.replace("if (!postResult.ok)", "if (!postResult.data)");
    const condRes = evaluatePresentationFence({
      files: [
        {
          path: "src/app/(app)/sosyal/gonderi/[id]/page.tsx",
          baseContent: base,
          headContent: editedCondition,
        },
      ],
    });
    expect(condRes.ok).toBe(false);
    expect(condRes.violations.some((v) => v.rule === "SERVER_PRE_RETURN_CHANGED")).toBe(true);

    const addedLogicInBranch = base.replace(
      "if (!postResult.ok) {\n    return (",
      'if (!postResult.ok) {\n    const fallback = "x";\n    return (',
    );
    const branchLogicRes = evaluatePresentationFence({
      files: [
        {
          path: "src/app/(app)/sosyal/gonderi/[id]/page.tsx",
          baseContent: base,
          headContent: addedLogicInBranch,
        },
      ],
    });
    expect(branchLogicRes.ok).toBe(false);
    expect(branchLogicRes.violations.some((v) => v.rule === "SERVER_PRE_RETURN_CHANGED")).toBe(true);
  });

  it("filters default CLI discovery to FP-D0..D6 presentation slice files without picking up non-presentation or test files", () => {
    expect(isDefaultPresentationPath("src/app/(app)/sosyal/gonderi/[id]/page.tsx")).toBe(true);
    expect(isDefaultPresentationPath("src/app/(auth)/giris/page.tsx")).toBe(true);
    expect(isDefaultPresentationPath("src/app/globals.css")).toBe(true);
    expect(isDefaultPresentationPath("src/components/ui/button.tsx")).toBe(true);
    expect(isDefaultPresentationPath("src/app/(app)/notlar/data.ts")).toBe(true);

    expect(isDefaultPresentationPath("src/components/ui/__tests__/tokens-contract.test.ts")).toBe(false);
    expect(isDefaultPresentationPath("src/test/final/scripts/flags.test.ts")).toBe(false);
    expect(isDefaultPresentationPath("packages/service-core/src/auth-verifier.ts")).toBe(false);
    expect(isDefaultPresentationPath("scripts/final/flags.ts")).toBe(false);
    expect(isDefaultPresentationPath("e2e/final/visual/visual.spec.ts")).toBe(false);
  });
});
