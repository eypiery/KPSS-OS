import fs from "node:fs";
import path from "node:path";

export type LearnerRouteGroup = "app" | "auth";
export type DesignSliceId = "D1" | "D2" | "D3" | "D4" | "D5" | "D6";

export interface SeedRouteParams {
  readonly konularId: string;
  readonly faz: string;
  readonly isoHafta: string;
  readonly examId: string;
  readonly dersSlug: string;
  readonly konuSlug: string;
  readonly notlarDers: string;
  readonly notlarKonu: string;
  readonly dayNumber: string;
  readonly postId: string;
  readonly username: string;
}

export interface FinalLearnerRoute {
  readonly id: string;
  readonly sourcePage: string;
  readonly routeGroup: LearnerRouteGroup;
  readonly authRequired: boolean;
  readonly pattern: string;
  readonly dynamicParams: readonly (keyof SeedRouteParams)[];
  readonly hasMap: boolean;
  readonly slice: DesignSliceId;
}

export interface ResolvedLearnerRoute extends FinalLearnerRoute {
  readonly urlPath: string;
}

export const DEFAULT_SEED_ROUTE_PARAMS: SeedRouteParams = Object.freeze({
  konularId: "sozcukte-anlam",
  faz: "temel",
  isoHafta: "2026-W29",
  examId: "00000000-0000-4000-8000-000000000001",
  dersSlug: "cografya",
  konuSlug: "turkiyenin-cografi-konumu",
  notlarDers: "cografya",
  notlarKonu: "COG-01-turkiyenin-cografi-konumu",
  dayNumber: "1",
  postId: "00000000-0000-4000-8000-000000000002",
  username: "aday-bir",
});

/**
 * Exact 32 learner routes (30 under `src/app/(app)` + 2 under `src/app/(auth)`).
 * Temporary diagnostic route `/globe-test` is intentionally excluded (C11, D-FP-16).
 */
export const LEARNER_ROUTES: readonly FinalLearnerRoute[] = Object.freeze([
  {
    id: "home",
    sourcePage: "src/app/(app)/page.tsx",
    routeGroup: "app",
    authRequired: true,
    pattern: "/",
    dynamicParams: [],
    hasMap: false,
    slice: "D2",
  },
  {
    id: "analiz-dersler",
    sourcePage: "src/app/(app)/analiz/dersler/page.tsx",
    routeGroup: "app",
    authRequired: true,
    pattern: "/analiz/dersler",
    dynamicParams: [],
    hasMap: false,
    slice: "D1",
  },
  {
    id: "analiz-istatistik",
    sourcePage: "src/app/(app)/analiz/istatistik/page.tsx",
    routeGroup: "app",
    authRequired: true,
    pattern: "/analiz/istatistik",
    dynamicParams: [],
    hasMap: false,
    slice: "D1",
  },
  {
    id: "analiz-konular",
    sourcePage: "src/app/(app)/analiz/konular/page.tsx",
    routeGroup: "app",
    authRequired: true,
    pattern: "/analiz/konular",
    dynamicParams: [],
    hasMap: false,
    slice: "D1",
  },
  {
    id: "analiz-konular-id",
    sourcePage: "src/app/(app)/analiz/konular/[id]/page.tsx",
    routeGroup: "app",
    authRequired: true,
    pattern: "/analiz/konular/[id]",
    dynamicParams: ["konularId"],
    hasMap: false,
    slice: "D1",
  },
  {
    id: "analiz-rapor",
    sourcePage: "src/app/(app)/analiz/rapor/page.tsx",
    routeGroup: "app",
    authRequired: true,
    pattern: "/analiz/rapor",
    dynamicParams: [],
    hasMap: false,
    slice: "D1",
  },
  {
    id: "analiz-rapor-faz",
    sourcePage: "src/app/(app)/analiz/rapor/faz/[faz]/page.tsx",
    routeGroup: "app",
    authRequired: true,
    pattern: "/analiz/rapor/faz/[faz]",
    dynamicParams: ["faz"],
    hasMap: false,
    slice: "D1",
  },
  {
    id: "analiz-rapor-hafta",
    sourcePage: "src/app/(app)/analiz/rapor/hafta/[isoHafta]/page.tsx",
    routeGroup: "app",
    authRequired: true,
    pattern: "/analiz/rapor/hafta/[isoHafta]",
    dynamicParams: ["isoHafta"],
    hasMap: false,
    slice: "D1",
  },
  {
    id: "ayarlar",
    sourcePage: "src/app/(app)/ayarlar/page.tsx",
    routeGroup: "app",
    authRequired: true,
    pattern: "/ayarlar",
    dynamicParams: [],
    hasMap: false,
    slice: "D5",
  },
  {
    id: "denemeler",
    sourcePage: "src/app/(app)/denemeler/page.tsx",
    routeGroup: "app",
    authRequired: true,
    pattern: "/denemeler",
    dynamicParams: [],
    hasMap: false,
    slice: "D1",
  },
  {
    id: "denemeler-yeni",
    sourcePage: "src/app/(app)/denemeler/yeni/page.tsx",
    routeGroup: "app",
    authRequired: true,
    pattern: "/denemeler/yeni",
    dynamicParams: [],
    hasMap: false,
    slice: "D1",
  },
  {
    id: "denemeler-id-analiz",
    sourcePage: "src/app/(app)/denemeler/[id]/analiz/page.tsx",
    routeGroup: "app",
    authRequired: true,
    pattern: "/denemeler/[id]/analiz",
    dynamicParams: ["examId"],
    hasMap: false,
    slice: "D1",
  },
  {
    id: "denemeler-id-duzenle",
    sourcePage: "src/app/(app)/denemeler/[id]/duzenle/page.tsx",
    routeGroup: "app",
    authRequired: true,
    pattern: "/denemeler/[id]/duzenle",
    dynamicParams: ["examId"],
    hasMap: false,
    slice: "D1",
  },
  {
    id: "ders-slug-konu",
    sourcePage: "src/app/(app)/ders/[dersSlug]/[konuSlug]/page.tsx",
    routeGroup: "app",
    authRequired: true,
    pattern: "/ders/[dersSlug]/[konuSlug]",
    dynamicParams: ["dersSlug", "konuSlug"],
    hasMap: true,
    slice: "D3",
  },
  {
    id: "gunluk",
    sourcePage: "src/app/(app)/gunluk/page.tsx",
    routeGroup: "app",
    authRequired: true,
    pattern: "/gunluk",
    dynamicParams: [],
    hasMap: false,
    slice: "D2",
  },
  {
    id: "koc",
    sourcePage: "src/app/(app)/koc/page.tsx",
    routeGroup: "app",
    authRequired: true,
    pattern: "/koc",
    dynamicParams: [],
    hasMap: false,
    slice: "D4",
  },
  {
    id: "notlar",
    sourcePage: "src/app/(app)/notlar/page.tsx",
    routeGroup: "app",
    authRequired: true,
    pattern: "/notlar",
    dynamicParams: [],
    hasMap: false,
    slice: "D3",
  },
  {
    id: "notlar-ders",
    sourcePage: "src/app/(app)/notlar/[ders]/page.tsx",
    routeGroup: "app",
    authRequired: true,
    pattern: "/notlar/[ders]",
    dynamicParams: ["notlarDers"],
    hasMap: false,
    slice: "D3",
  },
  {
    id: "notlar-ders-konu",
    sourcePage: "src/app/(app)/notlar/[ders]/[konu]/page.tsx",
    routeGroup: "app",
    authRequired: true,
    pattern: "/notlar/[ders]/[konu]",
    dynamicParams: ["notlarDers", "notlarKonu"],
    hasMap: true,
    slice: "D3",
  },
  {
    id: "oyun",
    sourcePage: "src/app/(app)/oyun/page.tsx",
    routeGroup: "app",
    authRequired: true,
    pattern: "/oyun",
    dynamicParams: [],
    hasMap: false,
    slice: "D4",
  },
  {
    id: "oyun-hizli-tur",
    sourcePage: "src/app/(app)/oyun/hizli-tur/page.tsx",
    routeGroup: "app",
    authRequired: true,
    pattern: "/oyun/hizli-tur",
    dynamicParams: [],
    hasMap: false,
    slice: "D4",
  },
  {
    id: "program",
    sourcePage: "src/app/(app)/program/page.tsx",
    routeGroup: "app",
    authRequired: true,
    pattern: "/program",
    dynamicParams: [],
    hasMap: false,
    slice: "D2",
  },
  {
    id: "program-day",
    sourcePage: "src/app/(app)/program/[dayNumber]/page.tsx",
    routeGroup: "app",
    authRequired: true,
    pattern: "/program/[dayNumber]",
    dynamicParams: ["dayNumber"],
    hasMap: false,
    slice: "D2",
  },
  {
    id: "sosyal",
    sourcePage: "src/app/(app)/sosyal/page.tsx",
    routeGroup: "app",
    authRequired: true,
    pattern: "/sosyal",
    dynamicParams: [],
    hasMap: false,
    slice: "D5",
  },
  {
    id: "sosyal-bildirimler",
    sourcePage: "src/app/(app)/sosyal/bildirimler/page.tsx",
    routeGroup: "app",
    authRequired: true,
    pattern: "/sosyal/bildirimler",
    dynamicParams: [],
    hasMap: false,
    slice: "D5",
  },
  {
    id: "sosyal-gonderi-id",
    sourcePage: "src/app/(app)/sosyal/gonderi/[id]/page.tsx",
    routeGroup: "app",
    authRequired: true,
    pattern: "/sosyal/gonderi/[id]",
    dynamicParams: ["postId"],
    hasMap: false,
    slice: "D5",
  },
  {
    id: "sosyal-kesfet",
    sourcePage: "src/app/(app)/sosyal/kesfet/page.tsx",
    routeGroup: "app",
    authRequired: true,
    pattern: "/sosyal/kesfet",
    dynamicParams: [],
    hasMap: false,
    slice: "D5",
  },
  {
    id: "sosyal-profil-username",
    sourcePage: "src/app/(app)/sosyal/profil/[username]/page.tsx",
    routeGroup: "app",
    authRequired: true,
    pattern: "/sosyal/profil/[username]",
    dynamicParams: ["username"],
    hasMap: false,
    slice: "D5",
  },
  {
    id: "tekrarlar",
    sourcePage: "src/app/(app)/tekrarlar/page.tsx",
    routeGroup: "app",
    authRequired: true,
    pattern: "/tekrarlar",
    dynamicParams: [],
    hasMap: false,
    slice: "D1",
  },
  {
    id: "yanlislar",
    sourcePage: "src/app/(app)/yanlislar/page.tsx",
    routeGroup: "app",
    authRequired: true,
    pattern: "/yanlislar",
    dynamicParams: [],
    hasMap: false,
    slice: "D1",
  },
  {
    id: "auth-giris",
    sourcePage: "src/app/(auth)/giris/page.tsx",
    routeGroup: "auth",
    authRequired: false,
    pattern: "/giris",
    dynamicParams: [],
    hasMap: false,
    slice: "D6",
  },
  {
    id: "auth-kayit",
    sourcePage: "src/app/(auth)/kayit/page.tsx",
    routeGroup: "auth",
    authRequired: false,
    pattern: "/kayit",
    dynamicParams: [],
    hasMap: false,
    slice: "D6",
  },
]);

export const DEFAULT_SEED_MANIFEST_PATH = path.resolve(process.cwd(), ".final-stack", "seed-routes.json");

export interface SeedManifestJson {
  readonly learners?: {
    readonly learnerA?: {
      readonly id?: string;
      readonly email?: string;
      readonly password?: string;
      readonly username?: string;
    };
    readonly learnerB?: {
      readonly id?: string;
      readonly email?: string;
      readonly password?: string;
    };
  };
  readonly routeParams?: Partial<SeedRouteParams>;
}

/**
 * Loads `.final-stack/seed-routes.json` when present and merges seeded `routeParams`
 * on top of deterministic fallback defaults.
 */
export function loadSeedManifest(manifestPath = DEFAULT_SEED_MANIFEST_PATH): SeedManifestJson | null {
  if (!fs.existsSync(manifestPath)) return null;
  try {
    const raw = fs.readFileSync(manifestPath, "utf8");
    return JSON.parse(raw) as SeedManifestJson;
  } catch {
    return null;
  }
}

export function loadSeedRouteParams(manifestPath = DEFAULT_SEED_MANIFEST_PATH): SeedRouteParams {
  const manifest = loadSeedManifest(manifestPath);
  const overrides = manifest?.routeParams ?? {};
  const merged: Record<string, string> = { ...DEFAULT_SEED_ROUTE_PARAMS };
  for (const [key, value] of Object.entries(overrides)) {
    if (typeof value === "string" && value.trim().length > 0 && key in DEFAULT_SEED_ROUTE_PARAMS) {
      merged[key] = value.trim();
    }
  }
  return merged as unknown as SeedRouteParams;
}

/** Resolves a route's dynamic `[param]` segments against seeded route params. */
export function resolveRoutePath(route: FinalLearnerRoute, params: SeedRouteParams): string {
  const segmentReplacements: Record<string, string> = {
    "[id]": route.id.startsWith("denemeler-")
      ? params.examId
      : route.id.startsWith("sosyal-")
        ? params.postId
        : params.konularId,
    "[faz]": params.faz,
    "[isoHafta]": params.isoHafta,
    "[dersSlug]": params.dersSlug,
    "[konuSlug]": params.konuSlug,
    "[ders]": params.notlarDers,
    "[konu]": params.notlarKonu,
    "[dayNumber]": params.dayNumber,
    "[username]": params.username,
  };

  let resolved = route.pattern;
  for (const [token, value] of Object.entries(segmentReplacements)) {
    if (resolved.includes(token)) {
      if (!value || value.trim().length === 0) {
        throw new Error(`Missing seeded param for ${token} on route ${route.id}`);
      }
      resolved = resolved.replaceAll(token, encodeURIComponent(value));
    }
  }

  if (/\[[^\]]+\]/.test(resolved)) {
    throw new Error(`Unresolved dynamic segment in route ${route.id}: ${resolved}`);
  }
  if (resolved === "/globe-test" || resolved.startsWith("/globe-test/")) {
    throw new Error(`Forbidden diagnostic route in learner route list: ${resolved}`);
  }
  return resolved;
}

/** Returns all 32 learner routes with resolved URL paths (optionally filtered by slice). */
export function resolveLearnerRoutes(options?: {
  params?: SeedRouteParams;
  manifestPath?: string;
  sliceFilter?: string;
}): ResolvedLearnerRoute[] {
  const params = options?.params ?? loadSeedRouteParams(options?.manifestPath);
  const sliceSet = options?.sliceFilter
    ? new Set(
        options.sliceFilter
          .split(",")
          .map((s) => s.trim().toUpperCase())
          .filter(Boolean),
      )
    : null;

  return LEARNER_ROUTES.filter((r) => (!sliceSet ? true : sliceSet.has(r.slice))).map((route) => ({
    ...route,
    urlPath: resolveRoutePath(route, params),
  }));
}
