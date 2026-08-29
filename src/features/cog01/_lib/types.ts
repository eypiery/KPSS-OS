/**
 * COG-01 referans tasarımının (design-lab/index.html + app.js) section/harita
 * yapısını birebir yansıtan içerik şeması. Facts/tanımlar docs/content'ten,
 * section sırası + split-reverse düzeni + harita yerleşimleri design-lab
 * referansından alınmıştır.
 */

export type MapMode = "globe" | "flat";

export type MapSceneKind =
  | "world"
  | "math"
  | "latitude"
  | "longitude"
  | "special"
  | "seas"
  | "straits"
  | "neighbors"
  | "final-task";

export interface MapPoint {
  id: string;
  name: string;
  coordinates: [number, number];
}

export type MapAnimationKind = "world" | "math" | "latitude" | "longitude" | "special" | "seas" | "straits" | "neighbors";

export interface LessonMapConfig {
  id: string;
  mode: MapMode;
  scene: MapSceneKind;
  center: [number, number];
  zoom: number;
  pitch?: number;
  bearing?: number;
  points?: MapPoint[];
  pointColor?: string;
  animation?: MapAnimationKind;
  /** Boşta iken yavaşça döner (yalnızca hero globe). */
  autoRotate?: boolean;
  /** Tam genişlik harita paneli (04 Özel Konum). */
  wide?: boolean;
  /** Kontrollü öğretim sahnesi: drag/zoom/rotate/scroll/touch/dblclick tamamen kapalı. */
  locked?: boolean;
  /** Havuz baskısında yok edilmez (hero gibi kritik sahneler). */
  pinned?: boolean;
  /** Pan/zoom bu coğrafi kutunun dışına çıkamaz: [[batı, güney], [doğu, kuzey]]. */
  maxBounds?: [[number, number], [number, number]];
  minZoom?: number;
  maxZoom?: number;
  /** Sabit zoom yerine bu coğrafi kutuya (Türkiye bbox'ı vb.) fitBounds ile çerçevelenir. */
  fitBoundsTo?: [[number, number], [number, number]];
  /** fitBoundsTo padding (px). */
  fitBoundsPadding?: number;
}

export interface FactItem {
  label: string;
  /** Birden çok satır olabilir (ör. "36°–42° Kuzey" / "26°–45° Doğu"). */
  value: string[];
}

export interface RuleNote {
  label: string;
  text: string;
}

export interface MiniQuestion {
  id: string;
  prompt: string;
  options: string[];
  correctIndex: number;
}

export interface CalculationLine {
  text: string;
  emphasis: string;
}

export interface CompareItem {
  term: string;
  description: string;
}

export interface MapTask {
  id: string;
  prompt: string;
  targets: MapPoint[];
  needed: number;
  map: LessonMapConfig;
}

export interface TitleFragment {
  text: string;
  emphasis?: boolean;
}

interface SectionBase {
  id: string;
}

export interface HeroSection extends SectionBase {
  kind: "hero";
  eyebrow: string;
  title: TitleFragment[];
  lead: string;
  map: LessonMapConfig;
}

export interface IntroSection extends SectionBase {
  kind: "intro";
  eyebrow: string;
  title: TitleFragment[];
  paragraph: string;
  rule: RuleNote;
}

export interface SplitSection extends SectionBase {
  kind: "split";
  reverse?: boolean;
  eyebrow: string;
  title: TitleFragment[];
  facts?: FactItem[];
  bullets?: string[];
  compactGroups?: string[];
  calculation?: CalculationLine[];
  flowText?: string;
  paragraph?: string;
  rule?: RuleNote;
  question?: MiniQuestion;
  map: LessonMapConfig;
}

export interface WideSection extends SectionBase {
  kind: "wide";
  eyebrow: string;
  title: TitleFragment[];
  map: LessonMapConfig;
  results: string[];
}

export interface CompareSection extends SectionBase {
  kind: "compare";
  eyebrow: string;
  title: TitleFragment[];
  items: CompareItem[];
}

export interface PracticeSection extends SectionBase {
  kind: "practice";
  eyebrow: string;
  title: TitleFragment[];
  questions: MiniQuestion[];
  mapTasks: MapTask[];
}

export type LessonSection =
  | HeroSection
  | IntroSection
  | SplitSection
  | WideSection
  | CompareSection
  | PracticeSection;

export interface LessonMeta {
  code: string;
  title: string;
  footerNote: string;
  sourceNote: string;
}

export interface LessonContent {
  meta: LessonMeta;
  sections: LessonSection[];
}
