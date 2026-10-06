// Procedural pixel art on the 320×180 logical grid (the context is pre-scaled). Everything is rectangles and the
// pixel font — no third-party sprite sheet. Two layers:
//   static  — floor, rooms, partitions, furniture, labels: drawn once per size into an offscreen canvas;
//   dynamic — screens, board cards, clock, status sign, characters, chairs, plates, packets: drawn every frame.
import type { ProviderId } from "../../shared/events";
import type { BubbleIcon, CharacterModel, HandoffPacket, OfficeModel, OfficeMood, Tone } from "../../shared/office";
import { BOARD, COFFEE, DESKS, DESK_W, H, RACK, ROOMS, W, WALL_H, seatOf, type Point } from "./scene";

/** The Claude Manager's colours: Claude's own look plus brass — command, not another engineer. */
export const MANAGER_GOLD = "#EBCB6B";
export const MANAGER_GOLD_DARK = "#A88A3A";

type Ctx = CanvasRenderingContext2D;

export const PIXEL_FONT = "'Pixelify Sans', 'Silkscreen', monospace";

export interface Look {
  shirt: string;
  shirtDark: string;
  hair: string;
  skin: string;
  pants: string;
  accent: string;
  detail: string;
}

export const LOOK: Record<ProviderId, Look> = {
  claude: { shirt: "#E07B53", shirtDark: "#B4573A", hair: "#6B3420", skin: "#F1C9A5", pants: "#3B3346", accent: "#F08A62", detail: "#F4E2B0" },
  gemini: { shirt: "#8EA6FF", shirtDark: "#6578CF", hair: "#241F38", skin: "#D9A47E", pants: "#2E3A4F", accent: "#9DB2FF", detail: "#FFE9B8" },
  codex: { shirt: "#4FD1A5", shirtDark: "#2F9C78", hair: "#2B2B2B", skin: "#B8835E", pants: "#33303A", accent: "#5FE0B3", detail: "#2F7D63" },
};

const C = {
  wall: "#251D3A",
  wallTrim: "#3A2E57",
  sky: "#141C33",
  star: "#FFE9B8",
  plank: "#5A3E2B",
  plankAlt: "#553A28",
  seam: "#47301F",
  plan: "#4A3838",
  planFloor: "#433232",
  lounge: "#2F4A47",
  loungeRug: "#3A5A55",
  qa: "#323A4A",
  qaTile: "#3A4355",
  review: "#47303E",
  reviewRug: "#55394A",
  spec: "#34364A",
  lead: "#3E3346",
  partition: "#1C1529",
  partitionTop: "#2E2442",
  desk: "#8A5A3C",
  deskTop: "#9C6844",
  deskEdge: "#68412B",
  screen: "#121724",
  screenOn: "#1A2436",
  paper: "#ECE6D8",
  label: "#FFD59A",
  ink: "#16121F",
  chair: "#3A2E57",
  chairDark: "#2A2140",
  ok: "#6BD49A",
  warn: "#F2B84B",
  error: "#FF5D5D",
};

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export function r(ctx: Ctx, x: number, y: number, w: number, h: number, color: string) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), w, h);
}

export function text(ctx: Ctx, s: string, x: number, y: number, size: number, color: string, align: CanvasTextAlign = "left", weight = 400) {
  ctx.font = `${weight} ${size}px ${PIXEL_FONT}`;
  ctx.textAlign = align;
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = color;
  ctx.fillText(s, Math.round(x), Math.round(y));
}

function measure(ctx: Ctx, s: string, size: number, weight = 400): number {
  ctx.font = `${weight} ${size}px ${PIXEL_FONT}`;
  return ctx.measureText(s).width;
}

/* ================================================================== static layer ================== */

export function drawStatic(ctx: Ctx) {
  // floor planks across the whole plan
  r(ctx, 0, 0, W, H, C.plank);
  for (let y = WALL_H + 2; y < H; y += 6) {
    const row = Math.floor(y / 6);
    if (row % 2) r(ctx, 0, y, W, 6, C.plankAlt);
    r(ctx, 0, y, W, 1, C.seam);
    const off = (row % 3) * 22;
    for (let x = off; x < W; x += 66) r(ctx, x, y + 1, 1, 5, C.seam);
  }

  // rooms
  const z = ROOMS;
  r(ctx, z.plan.x, z.plan.y, z.plan.w, z.plan.h, C.plan);
  for (let y = z.plan.y + 40; y < z.plan.y + z.plan.h; y += 4) r(ctx, z.plan.x, y, z.plan.w, 1, C.planFloor);
  r(ctx, z.lounge.x, z.lounge.y, z.lounge.w, z.lounge.h, C.lounge);
  r(ctx, 4, 158, 66, 18, C.loungeRug);
  r(ctx, 6, 160, 62, 14, "#41655F");
  r(ctx, z.qa.x, z.qa.y, z.qa.w, z.qa.h, C.qa);
  for (let y = z.qa.y; y < z.qa.y + z.qa.h; y += 6) for (let x = z.qa.x + ((y / 6) % 2) * 6; x < z.qa.x + z.qa.w; x += 12) r(ctx, x, y, 6, 6, C.qaTile);
  r(ctx, z.spec.x, z.spec.y, z.spec.w, z.spec.h, C.spec);
  r(ctx, z.review.x, z.review.y, z.review.w, z.review.h, C.review);
  r(ctx, 270, 76, 44, 30, C.reviewRug);
  r(ctx, z.lead.x, z.lead.y, z.lead.w, z.lead.h, C.lead);
  r(ctx, 270, 160, 44, 18, "#4A3C52");

  // partitions (thin walls with a lighter top edge)
  const wallV = (x: number, y: number, h: number) => {
    r(ctx, x, y, 2, h, C.partition);
    r(ctx, x, y, 2, 1, C.partitionTop);
  };
  const wallH = (x: number, y: number, w: number) => {
    r(ctx, x, y, w, 2, C.partition);
    r(ctx, x, y, w, 1, C.partitionTop);
  };
  // doorway gaps here are the routes in scene.ts › DOORS
  wallV(74, 18, 56); // plan | dev — doorway y 74..148 (plan and break both open onto the dev floor)
  wallV(74, 148, 32);
  wallH(0, 98, 74);
  wallV(206, 18, 66); // dev | qa — doorway y 84..100
  wallV(206, 100, 80);
  wallH(208, 98, 20); // qa | spec — doorway x 228..242
  wallH(242, 98, 20);
  wallV(262, 18, 66); // qa | review — doorway y 84..100
  wallV(262, 100, 80);
  wallH(264, 112, 36); // review | lead — doorway x 300..316
  wallH(316, 112, 4);

  // wall band
  r(ctx, 0, 0, W, WALL_H, C.wall);
  r(ctx, 0, WALL_H, W, 2, C.wallTrim);
  for (const wx of [94, 128, 162]) {
    r(ctx, wx, 3, 28, 10, C.partition);
    r(ctx, wx + 1, 4, 26, 8, C.sky);
    r(ctx, wx + 13, 4, 1, 8, C.partition);
  }
  text(ctx, "KPSS-OS · AJAN OFİSİ", 4, 11, 6, C.label, "left", 600);

  // plan board frame (cards are dynamic)
  r(ctx, BOARD.x - 1, BOARD.y - 1, BOARD.w + 2, BOARD.h + 2, "#8C7A66");
  r(ctx, BOARD.x, BOARD.y, BOARD.w, BOARD.h, "#E9E4D8");
  for (let i = 1; i < 4; i++) r(ctx, BOARD.x + (BOARD.w / 4) * i, BOARD.y + 2, 1, BOARD.h - 4, "#CFC6B4");
  const cols = ["HAZIR", "İŞTE", "BİTTİ", "BLOK"];
  cols.forEach((c, i) => text(ctx, c, BOARD.x + (BOARD.w / 4) * i + BOARD.w / 8, BOARD.y + 6, 4, "#6B5A48", "center"));
  r(ctx, 30, 58, 14, 3, "#6B442D"); // marker tray

  // a rug under the open floor where idle workers stroll (in front of the second desk row)
  r(ctx, 88, 140, 104, 36, "#4E3527");
  r(ctx, 90, 142, 100, 32, "#573B2C");
  for (let x = 94; x < 188; x += 8) r(ctx, x, 142, 1, 32, "#5E4131");
  // desks
  for (const p of ["claude", "gemini", "codex"] as ProviderId[]) drawDesk(ctx, p);
  // dev floor props: plant, water cooler, server rack body
  r(ctx, 80, 166, 6, 6, "#5E3A26");
  r(ctx, 78, 158, 10, 8, "#4C8A5B");
  r(ctx, 81, 154, 4, 5, "#5FA36D");
  r(ctx, 196, 64, 7, 12, "#9AA3B5");
  r(ctx, 197, 60, 5, 5, "#7FB4E0");
  r(ctx, RACK.x, RACK.y, 11, 28, "#1C2029");
  r(ctx, RACK.x, RACK.y, 11, 1, "#2D3240");
  for (let i = 0; i < 5; i++) r(ctx, RACK.x + 1, RACK.y + 2 + i * 5, 9, 3, "#2A2F3B");

  // QA bench + its three test screens (bars are dynamic)
  r(ctx, 212, 46, 46, 3, C.deskTop);
  r(ctx, 212, 49, 46, 6, C.deskEdge);
  for (let i = 0; i < 3; i++) {
    const x = 214 + i * 15;
    r(ctx, x, 33, 13, 11, C.ink);
    r(ctx, x + 1, 34, 11, 8, C.screen);
    r(ctx, x + 5, 44, 3, 2, C.ink);
  }

  // review: shelves + reading table
  for (const sx of [268, 292]) {
    r(ctx, sx, 26, 22, 26, "#4A2E22");
    for (let row = 0; row < 3; row++) {
      r(ctx, sx + 1, 27 + row * 8, 20, 7, "#2E1C15");
      for (let b = 0; b < 5; b++) r(ctx, sx + 2 + b * 4, 28 + row * 8 + (b % 3 === 0 ? 1 : 0), 3, 6 - (b % 3 === 0 ? 1 : 0), ["#C0563E", "#E3B65B", "#5B8BC0", "#6BAE7F", "#B07CC6"][(b + row) % 5]!);
    }
  }
  r(ctx, 276, 60, 32, 4, C.deskTop);
  r(ctx, 276, 64, 32, 4, C.deskEdge);

  // spec: binder shelf + lectern
  r(ctx, 212, 106, 46, 18, "#2C2E3E");
  for (let i = 0; i < 8; i++) r(ctx, 214 + i * 5.5, 108, 4, 14, ["#5B8BC0", "#8C7A66", "#E3B65B", "#6BAE7F"][i % 4]!);
  r(ctx, 228, 140, 16, 16, "#6B442D");
  r(ctx, 226, 136, 20, 5, C.paper);
  r(ctx, 235, 136, 1, 5, "#B9AE98");

  // the Manager's office: desk back panel (the front is drawn over the Manager), a brass-framed org chart on the
  // wall (one node above three) and a brass threshold — the only room in the office trimmed in the Manager's colour
  r(ctx, 274, 134, 36, 3, "#2C2236");
  r(ctx, 266, 125, 15, 11, MANAGER_GOLD_DARK);
  r(ctx, 267, 126, 13, 9, "#2A2236");
  r(ctx, 272, 127, 3, 2, MANAGER_GOLD);
  r(ctx, 273, 129, 1, 2, MANAGER_GOLD_DARK);
  r(ctx, 269, 131, 9, 1, MANAGER_GOLD_DARK);
  for (const nx of [269, 273, 277]) r(ctx, nx, 132, 2, 2, "#9DB2FF");
  r(ctx, 264, 179, 56, 1, MANAGER_GOLD_DARK);
  r(ctx, 300, 113, 16, 1, MANAGER_GOLD);

  // lounge: couch, coffee machine, plant, side table, small window
  r(ctx, 8, 140, 42, 7, "#7A4E5E");
  r(ctx, 8, 147, 42, 6, "#653F4D");
  r(ctx, 6, 138, 4, 15, "#653F4D");
  r(ctx, 48, 138, 4, 15, "#653F4D");
  r(ctx, COFFEE.x, COFFEE.y, 11, 17, "#9AA3B5");
  r(ctx, COFFEE.x + 2, COFFEE.y + 3, 7, 4, C.ink);
  r(ctx, COFFEE.x + 3, COFFEE.y + 10, 5, 4, "#F4E2B0");
  r(ctx, 62, 118, 6, 6, "#5E3A26");
  r(ctx, 60, 110, 10, 8, "#4C8A5B");
  r(ctx, 63, 106, 4, 5, "#5FA36D");
  r(ctx, 54, 150, 12, 3, C.deskTop);
  r(ctx, 58, 153, 4, 6, C.deskEdge);

  // room labels on small plates (readable at any scale); the Manager's office plate is brass
  for (const room of Object.values(ROOMS)) {
    const w = Math.ceil(measure(ctx, room.label, 5, 600)) + 6;
    const lead = room === ROOMS.lead;
    ctx.fillStyle = lead ? MANAGER_GOLD : "rgba(14, 11, 22, 0.55)";
    ctx.fillRect(room.x + 2, room.y + 2, w, 8);
    text(ctx, room.label, room.x + 5, room.y + 8, 5, lead ? "#2A1A08" : C.label, "left", 600);
  }
}

function drawDesk(ctx: Ctx, p: ProviderId) {
  drawDeskAt(ctx, p, DESKS[p]);
}

/** A worker desk at any position (V3: the second row is drawn only for instances that exist). */
export function drawDeskAt(ctx: Ctx, p: ProviderId, d: Point) {
  const look = LOOK[p];
  // floor mat in the provider's colour: whose desk this is reads from across the room
  ctx.fillStyle = `${look.accent}2e`;
  ctx.fillRect(d.x + 4, d.y + 18, DESK_W - 8, 16);
  ctx.fillStyle = `${look.accent}55`;
  ctx.fillRect(d.x + 4, d.y + 33, DESK_W - 8, 1);
  // monitor
  r(ctx, d.x + 8, d.y - 13, 18, 12, C.ink);
  r(ctx, d.x + 9, d.y - 12, 16, 9, C.screen);
  r(ctx, d.x + 15, d.y - 1, 4, 1, C.ink);
  // desk top + front + legs
  r(ctx, d.x, d.y, DESK_W, 4, C.deskTop);
  r(ctx, d.x, d.y + 4, DESK_W, 8, C.deskEdge);
  r(ctx, d.x + 2, d.y + 12, 2, 5, C.deskEdge);
  r(ctx, d.x + DESK_W - 4, d.y + 12, 2, 5, C.deskEdge);
  // keyboard, mug, name plate in the provider's colour
  r(ctx, d.x + 11, d.y + 1, 12, 2, "#4A4F63");
  r(ctx, d.x + 28, d.y - 3, 3, 3, C.paper);
  r(ctx, d.x + 3, d.y + 6, 11, 3, look.accent);
}

/* ================================================================== dynamic environment =========== */

export interface Ambient {
  t: number;
  motion: boolean;
  mood: OfficeMood;
  working: Record<ProviderId, boolean>;
  activePlan: boolean;
  activeQa: boolean;
  activeReview: boolean;
  activeSpec: boolean;
  activeLead: boolean;
  cooling: boolean;
  queue: { ready: number; running: number; done: number; blocked: number } | null;
  /** Wall clock (the viewer's real local time). */
  clock: Date;
  /** V3: every drawn worker desk and whether its instance is typing at it (replaces `working` for the monitors). */
  desks?: { p: ProviderId; at: Point; working: boolean }[];
}

const MOOD_SIGN: Record<OfficeMood, { text: string; color: string }> = {
  RUNNING: { text: "● ÇALIŞIYOR", color: C.ok },
  STARTING: { text: "BAŞLIYOR", color: C.ok },
  STOPPING: { text: "GÜVENLİ DUR", color: C.warn },
  PAUSED: { text: "DURAKLADI", color: C.warn },
  STOPPED: { text: "DURDU", color: "#AEB6C8" },
  BLOCKED: { text: "BLOCKED", color: C.error },
  IDLE: { text: "BOŞTA", color: "#AEB6C8" },
  OFFLINE: { text: "ÇEVRİMDIŞI", color: "#7D8698" },
};

export function drawAmbient(ctx: Ctx, a: Ambient) {
  const { t, motion } = a;
  const lightsOn = a.mood === "RUNNING" || a.mood === "STARTING" || a.mood === "STOPPING" || a.mood === "BLOCKED";

  // stars in the windows
  for (const [sx, sy] of [[97, 6], [110, 9], [118, 5], [131, 10], [145, 6], [152, 9], [166, 5], [176, 10], [184, 7]] as const) {
    const twinkle = motion && Math.floor(t / 1100 + sx * 0.37) % 9 === 0;
    r(ctx, sx, sy, 1, 1, twinkle ? "#6E6448" : C.star);
  }
  r(ctx, 183, 5, 3, 3, "#F4E2B0"); // moon

  // wall clock: the viewer's real time
  const cx = 214;
  const cy = 8;
  r(ctx, cx - 3, cy - 5, 7, 11, "#3A2E57");
  r(ctx, cx - 5, cy - 3, 11, 7, "#3A2E57");
  r(ctx, cx - 2, cy - 4, 5, 9, "#E9E4D8");
  r(ctx, cx - 4, cy - 2, 9, 5, "#E9E4D8");
  r(ctx, cx - 3, cy - 3, 7, 7, "#E9E4D8");
  const hh = (a.clock.getHours() % 12) / 12 + a.clock.getMinutes() / 720;
  const mm = a.clock.getMinutes() / 60;
  for (const [frac, len, color] of [[hh, 2, C.ink], [mm, 3, "#B4573A"]] as const) {
    const ang = frac * Math.PI * 2 - Math.PI / 2;
    for (let i = 1; i <= len; i++) r(ctx, cx + Math.round(Math.cos(ang) * i), cy + Math.round(Math.sin(ang) * i), 1, 1, color);
  }
  r(ctx, cx, cy, 1, 1, C.ink);

  // status sign — the room's real supervisor state
  const sign = MOOD_SIGN[a.mood];
  const blinkOff = motion && (a.mood === "STOPPING" ? Math.floor(t / 900) % 2 === 1 : a.mood === "BLOCKED" ? Math.floor(t / 600) % 2 === 1 : false);
  r(ctx, 226, 3, 70, 11, "#100C18");
  r(ctx, 226, 3, 70, 1, sign.color === C.error ? "#5A1E22" : "#2C2440");
  text(ctx, sign.text, 261, 11, 6, blinkOff ? "#3A3248" : sign.color, "center", 600);

  // alarm lamp: lit red only when blocked
  r(ctx, 304, 5, 9, 8, "#2A2236");
  if (a.mood === "BLOCKED") {
    const on = !motion || Math.floor(t / 400) % 2 === 0;
    r(ctx, 305, 6, 7, 6, on ? C.error : "#7A2A2A");
    if (on) {
      ctx.fillStyle = "rgba(255, 93, 93, 0.18)";
      ctx.fillRect(298, 0, 22, 18);
    }
  } else r(ctx, 305, 6, 7, 6, "#4A3A3A");

  // desk monitors
  const monitors = a.desks ?? (["claude", "gemini", "codex"] as ProviderId[]).map((p) => ({ p, at: DESKS[p], working: a.working[p] }));
  for (const { p, at: d, working } of monitors) {
    if (working) {
      r(ctx, d.x + 9, d.y - 12, 16, 9, C.screenOn);
      const scroll = motion ? Math.floor(t / 170) : 0;
      for (let i = 0; i < 4; i++) {
        const w = 3 + ((i * 5 + scroll) % 9);
        r(ctx, d.x + 10 + ((i * 2) % 3), d.y - 11 + i * 2, Math.min(w, 13), 1, i % 2 ? LOOK[p].accent : "#C9D3E6");
      }
      if (lightsOn) {
        ctx.fillStyle = "rgba(160, 190, 255, 0.10)";
        ctx.fillRect(d.x + 4, d.y - 16, 26, 22);
      }
    } else if (lightsOn) {
      r(ctx, d.x + 10, d.y - 11, 2, 1, "#2A3346"); // standby dot
    }
  }

  // plan board: one card per REAL queue entry (capped), so the board is the queue
  const q = a.queue;
  const colW = BOARD.w / 4;
  const counts = q ? [q.ready, q.running, q.done, q.blocked] : [0, 0, 0, 0];
  const cardColor = ["#F7C873", "#9FB4FF", "#9FD8CB", "#F2A7A0"];
  counts.forEach((n, i) => {
    const shown = Math.min(n, 6);
    for (let k = 0; k < shown; k++) r(ctx, BOARD.x + colW * i + 2 + (k % 2) * 7, BOARD.y + 9 + Math.floor(k / 2) * 6, 6, 4, cardColor[i]!);
    if (n > 6) text(ctx, `+${n - 6}`, BOARD.x + colW * i + colW / 2, BOARD.y + BOARD.h - 2, 4, "#6B5A48", "center");
  });
  if (a.activePlan) {
    const k = motion ? Math.floor(t / 450) % 4 : 0;
    r(ctx, BOARD.x + colW * k + 2, BOARD.y + BOARD.h - 3, colW - 4, 1, "#B4573A");
  }

  // QA bench screens: animated bars while a provider tests
  for (let i = 0; i < 3; i++) {
    const x = 214 + i * 15;
    const bars = a.activeQa ? (motion ? (Math.floor(t / 280) + i) % 5 : 4) : 0;
    for (let b = 0; b < 4; b++) r(ctx, x + 2 + b * 2.5, 41 - (b < bars ? 5 : 1), 2, b < bars ? 5 : 1, b < bars ? (b === 3 && bars === 4 ? C.warn : C.ok) : "#2C3446");
  }
  // review table: an open document while someone reviews
  if (a.activeReview) {
    r(ctx, 286, 56, 12, 5, C.paper);
    r(ctx, 291, 56, 1, 5, "#B9AE98");
    for (let i = 0; i < 2; i++) r(ctx, 288, 57 + i * 2, motion ? 2 + ((Math.floor(t / 300) + i) % 3) : 3, 1, "#8C7A66");
  }
  // spec lectern: highlighted lines while the spec guardian reads
  for (let i = 0; i < 3; i++) r(ctx, 228, 137 + i * 1.3, a.activeSpec ? 6 - i : 4, 1, "#8C7A66");
  if (a.activeSpec) {
    const k = motion ? Math.floor(t / 500) % 3 : 0;
    r(ctx, 237, 137 + k * 1.3, 7, 1, C.ok);
  }
  // lead desk lamp
  r(ctx, 302, 142, 2, 6, "#3A3A2A");
  r(ctx, 299, 139, 8, 3, a.activeLead ? "#5FD08A" : "#3F6B4E");
  if (a.activeLead && lightsOn) {
    ctx.fillStyle = "rgba(120, 230, 160, 0.10)";
    ctx.fillRect(282, 134, 30, 20);
  }
  // coffee steam while someone is on a break
  if (a.cooling && motion) {
    const s = Math.floor(t / 260) % 3;
    r(ctx, COFFEE.x + 5 + (s === 1 ? 1 : 0), COFFEE.y - 3 - s, 1, 2, "rgba(255,255,255,0.55)");
  }
  // rack LEDs idle blink
  for (let i = 0; i < 5; i++) r(ctx, RACK.x + 8, RACK.y + 3 + i * 5, 1, 1, lightsOn && (!motion || Math.floor(t / 700 + i) % 4) ? "#3E7A5A" : "#253028");
}

/** Warm lamp pools over the work areas while the office runs. */
export function drawLighting(ctx: Ctx, mood: OfficeMood) {
  const on = mood === "RUNNING" || mood === "STARTING" || mood === "STOPPING" || mood === "BLOCKED";
  if (!on) return;
  const pool = (x: number, y: number, rad: number, a: number) => {
    const g = ctx.createRadialGradient(x, y, 2, x, y, rad);
    g.addColorStop(0, `rgba(255, 200, 130, ${a})`);
    g.addColorStop(1, "rgba(255, 200, 130, 0)");
    ctx.fillStyle = g;
    ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  };
  pool(141, 52, 70, 0.12);
  pool(37, 50, 34, 0.07);
  pool(235, 54, 30, 0.06);
  pool(292, 62, 32, 0.06);
}

/** The room's light follows the supervisor: dimmed when paused/stopped/idle, a red edge when blocked. */
export function drawMood(ctx: Ctx, mood: OfficeMood, t: number, motion: boolean) {
  const dim: Record<OfficeMood, number> = { RUNNING: 0, STARTING: 0.06, STOPPING: 0.08, PAUSED: 0.3, STOPPED: 0.36, BLOCKED: 0.14, IDLE: 0.22, OFFLINE: 0.46 };
  if (dim[mood]) {
    ctx.fillStyle = mood === "OFFLINE" ? `rgba(18, 20, 26, ${dim[mood]})` : `rgba(10, 8, 22, ${dim[mood]})`;
    ctx.fillRect(0, WALL_H + 2, W, H - WALL_H - 2);
  }
  if (mood === "STOPPING") {
    ctx.fillStyle = "rgba(242, 184, 75, 0.05)";
    ctx.fillRect(0, WALL_H + 2, W, H - WALL_H - 2);
  }
  if (mood === "BLOCKED") {
    const a = motion ? 0.16 + 0.08 * Math.sin(t / 420) : 0.2;
    ctx.fillStyle = `rgba(255, 93, 93, ${a})`;
    ctx.fillRect(0, WALL_H + 2, W, 2);
    ctx.fillRect(0, H - 2, W, 2);
    ctx.fillRect(0, WALL_H + 2, 2, H);
    ctx.fillRect(W - 2, WALL_H + 2, 2, H);
  }
}

/* ================================================================== characters ==================== */

export type Pose = "front" | "walk" | "type" | "sit" | "plan" | "read" | "coffee" | "lead";

export function poseFor(c: CharacterModel, moving: boolean, seated: boolean): Pose {
  if (moving) return "walk";
  switch (c.visual) {
    case "CODING":
    case "RETRYING":
    case "ESCALATION":
      return seated ? "type" : "front";
    case "TESTING":
      return "type";
    case "PLANNING":
      return "plan";
    case "REVIEWING":
    case "SPEC_GUARDIAN":
      return "read";
    case "LEAD_REVIEW":
      return "lead";
    case "COOLDOWN":
      return "coffee";
    case "WAITING":
      return seated ? "sit" : "front";
    case "IDLE":
      return seated ? "sit" : c.idleSpot === "lounge" ? "coffee" : "front";
    default:
      return seated && c.visual !== "BLOCKED" && c.visual !== "DONE" ? "sit" : "front";
  }
}

const BACK_POSES: ReadonlySet<Pose> = new Set(["type", "sit", "plan"]);

/** A 16×30 worker. `at` is the feet position. `manager` dresses Claude as the Claude Manager (brass crown + sash). */
export function drawCharacter(ctx: Ctx, p: ProviderId, at: Point, pose: Pose, t: number, facing: -1 | 1, opts: { selected: boolean; motion: boolean; alarm: boolean; manager?: boolean }) {
  const L = opts.manager ? { ...LOOK[p], shirt: "#3B3150", shirtDark: "#2A2140", accent: MANAGER_GOLD, detail: MANAGER_GOLD } : LOOK[p];
  const x = Math.round(at.x) - 8;
  const y = Math.round(at.y);
  const f = opts.motion ? Math.floor(t / 170) % 2 : 0;
  const back = BACK_POSES.has(pose);

  // shadow + selection ring
  ctx.fillStyle = "rgba(0,0,0,0.3)";
  ctx.fillRect(x + 2, y - 1, 12, 2);
  if (opts.selected) {
    r(ctx, x, y, 16, 1, L.accent);
    r(ctx, x + 1, y + 1, 14, 1, L.accent);
    r(ctx, x - 1, y - 1, 1, 1, L.accent);
    r(ctx, x + 16, y - 1, 1, 1, L.accent);
  }
  if (opts.alarm) {
    const on = !opts.motion || Math.floor(t / 450) % 2 === 0;
    if (on) {
      ctx.fillStyle = "rgba(255, 93, 93, 0.35)";
      ctx.fillRect(x - 2, y - 31, 20, 32);
    }
  }

  // legs + shoes
  if (pose === "walk") {
    r(ctx, x + 5, y - 8 + f, 3, 6 - f, L.pants);
    r(ctx, x + 9, y - 8 + (1 - f), 3, 6 - (1 - f), L.pants);
    r(ctx, x + 4, y - 2, 4, 2, C.ink);
    r(ctx, x + 9, y - 2, 4, 2, C.ink);
  } else {
    r(ctx, x + 5, y - 8, 3, 6, L.pants);
    r(ctx, x + 9, y - 8, 3, 6, L.pants);
    r(ctx, x + 4, y - 2, 4, 2, C.ink);
    r(ctx, x + 9, y - 2, 4, 2, C.ink);
  }

  // torso
  r(ctx, x + 3, y - 18, 10, 10, L.shirt);
  r(ctx, x + 11, y - 18, 2, 10, L.shirtDark);
  r(ctx, x + 3, y - 9, 10, 1, L.shirtDark);

  // arms
  const swing = pose === "walk" ? (f ? 1 : -1) : 0;
  if (pose === "type") {
    r(ctx, x + 1, y - 17 + f, 2, 5, L.shirtDark);
    r(ctx, x + 13, y - 17 + (1 - f), 2, 5, L.shirtDark);
  } else if (pose === "plan") {
    r(ctx, x + 1, y - 17, 2, 7, L.shirtDark);
    const reach = opts.motion ? (Math.floor(t / 600) % 2) : 0;
    r(ctx, x + 13, y - 25, 2, 8, L.shirtDark);
    r(ctx, x + 13 - reach, y - 27, 2, 2, L.skin);
  } else if (pose === "read" || pose === "lead") {
    r(ctx, x + 1, y - 16, 2, 5, L.shirtDark);
    r(ctx, x + 13, y - 16, 2, 5, L.shirtDark);
    // document held in both hands
    r(ctx, x + 3, y - 15, 10, 7, "#7A4A2E");
    r(ctx, x + 4, y - 14, 8, 5, C.paper);
    r(ctx, x + 8, y - 14, 1, 5, "#B9AE98");
    if (opts.motion && Math.floor(t / 900) % 3 === 0) r(ctx, x + 5, y - 13, 2, 1, "#8C7A66");
  } else if (pose === "coffee") {
    r(ctx, x + 1, y - 17, 2, 7, L.shirtDark);
    r(ctx, x + 13, y - 16, 2, 4, L.shirtDark);
    r(ctx, x + 13, y - 14, 4, 4, C.paper);
    r(ctx, x + 17, y - 13, 1, 2, C.paper);
    if (opts.motion && f) r(ctx, x + 14, y - 16, 1, 2, "rgba(255,255,255,0.5)");
  } else {
    r(ctx, x + 1, y - 17 + swing, 2, 7, L.shirtDark);
    r(ctx, x + 13, y - 17 - swing, 2, 7, L.shirtDark);
    r(ctx, x + 1, y - 10 + swing, 2, 2, L.skin);
    r(ctx, x + 13, y - 10 - swing, 2, 2, L.skin);
  }

  // neck + head
  r(ctx, x + 7, y - 19, 2, 1, L.skin);
  r(ctx, x + 4, y - 27, 8, 8, L.skin);
  r(ctx, x + 4, y - 28, 8, 3, L.hair);
  if (back) {
    r(ctx, x + 4, y - 27, 8, 7, L.hair);
    r(ctx, x + 3, y - 24, 1, 2, L.skin);
    r(ctx, x + 12, y - 24, 1, 2, L.skin);
  } else {
    r(ctx, x + 4, y - 25, 1, 3, L.hair);
    r(ctx, x + 11, y - 25, 1, 3, L.hair);
    const ex = facing === -1 ? -1 : 0;
    r(ctx, x + 6 + ex, y - 23, 1, 2, C.ink);
    r(ctx, x + 9 + ex, y - 23, 1, 2, C.ink);
    r(ctx, x + 7 + ex, y - 20, 2, 1, "#B8735A");
  }

  // provider signature details
  if (opts.manager) {
    // brass crown over the hair, a sash across the jacket, a gold collar: the one figure dressed for command
    r(ctx, x + 4, y - 30, 8, 2, MANAGER_GOLD);
    r(ctx, x + 4, y - 32, 1, 2, MANAGER_GOLD);
    r(ctx, x + 7, y - 33, 2, 3, MANAGER_GOLD);
    r(ctx, x + 11, y - 32, 1, 2, MANAGER_GOLD);
    r(ctx, x + 7, y - 31, 2, 1, "#E05A47");
    r(ctx, x + 5, y - 18, 6, 1, MANAGER_GOLD);
    if (!back) {
      for (let i = 0; i < 6; i++) r(ctx, x + 4 + i, y - 17 + i, 2, 1, MANAGER_GOLD_DARK);
      r(ctx, x + 5, y - 24, 3, 1, "#2A2140"); // Claude's glasses
      r(ctx, x + 9, y - 24, 3, 1, "#2A2140");
    }
  } else if (p === "claude") {
    r(ctx, x + 5, y - 18, 6, 1, L.detail); // collar
    if (!back) {
      r(ctx, x + 5, y - 24, 3, 1, "#2A2140"); // glasses
      r(ctx, x + 9, y - 24, 3, 1, "#2A2140");
    }
    r(ctx, x + 5, y - 27, 3, 1, L.hair); // side part
  } else if (p === "gemini") {
    r(ctx, x + 6, y - 31, 4, 3, L.hair); // bun
    r(ctx, x + 7, y - 32, 2, 1, L.hair);
    if (!back) {
      r(ctx, x + 5, y - 16, 1, 1, L.detail); // star pin
      r(ctx, x + 4, y - 15, 3, 1, L.detail);
      r(ctx, x + 5, y - 14, 1, 1, L.detail);
    }
  } else {
    r(ctx, x + 3, y - 29, 10, 3, L.detail); // cap
    if (!back) r(ctx, facing === -1 ? x : x + 10, y - 27, 6, 1, L.detail);
    if (!back) {
      r(ctx, x + 7, y - 17, 1, 3, "#BFF3E2"); // hoodie strings
      r(ctx, x + 9, y - 17, 1, 3, "#BFF3E2");
    }
  }
}

/* ================================================================== props over characters ========= */

/** A desk chair in front of a seated provider (drawn after the character so it hides the legs). */
export function drawChair(ctx: Ctx, p: ProviderId) {
  drawChairAt(ctx, seatOf(p));
}

export function drawChairAt(ctx: Ctx, s: Point) {
  const x = Math.round(s.x);
  const y = Math.round(s.y);
  r(ctx, x - 6, y - 14, 12, 8, C.chair);
  r(ctx, x - 6, y - 14, 12, 1, "#4A3C6E");
  r(ctx, x - 7, y - 7, 14, 2, C.chairDark);
  r(ctx, x - 1, y - 5, 2, 3, C.chairDark);
  r(ctx, x - 5, y - 2, 10, 1, C.chairDark);
}

/** The Lead's desk front, drawn over a Lead standing behind it. */
export function drawLeadDeskFront(ctx: Ctx) {
  r(ctx, 274, 148, 36, 3, C.deskTop);
  r(ctx, 274, 151, 36, 9, C.deskEdge);
  r(ctx, 286, 153, 12, 3, "#9C86D0");
  r(ctx, 278, 146, 6, 2, C.paper);
}
export const LEAD_DESK_DEPTH = 157;
export const CHAIR_DEPTH_OFFSET = 0.5;

/* ================================================================== overlays ====================== */

const TONE_STYLE: Record<Tone, { bg: string; fg: string }> = {
  neutral: { bg: "#E9E4D8", fg: "#241B36" },
  work: { bg: "#E9E4D8", fg: "#241B36" },
  warn: { bg: "#F2B84B", fg: "#2A1A08" },
  error: { bg: "#FF5D5D", fg: "#FFFFFF" },
  ok: { bg: "#6BD49A", fg: "#0E2A1B" },
};

function drawIcon(ctx: Ctx, icon: BubbleIcon, x: number, y: number, fg: string, t: number, motion: boolean) {
  if (icon === "clock") {
    r(ctx, x, y, 5, 5, fg);
    r(ctx, x + 1, y + 1, 3, 3, "#E9E4D8");
    const k = motion ? Math.floor(t / 500) % 4 : 0;
    const hand = [[2, 1], [3, 2], [2, 3], [1, 2]][k]!;
    r(ctx, x + 2, y + 2, 1, 1, fg);
    r(ctx, x + hand[0]!, y + hand[1]!, 1, 1, fg);
  } else if (icon === "alert") {
    r(ctx, x + 2, y, 1, 3, fg);
    r(ctx, x + 2, y + 4, 1, 1, fg);
  } else if (icon === "coffee") {
    r(ctx, x, y + 1, 4, 4, fg);
    r(ctx, x + 4, y + 2, 1, 2, fg);
  } else if (icon === "spark") {
    // a check mark
    r(ctx, x, y + 2, 1, 1, fg);
    r(ctx, x + 1, y + 3, 1, 1, fg);
    r(ctx, x + 2, y + 2, 1, 1, fg);
    r(ctx, x + 3, y + 1, 1, 1, fg);
    r(ctx, x + 4, y, 1, 1, fg);
  }
}

export function drawBubble(ctx: Ctx, at: Point, label: string, tone: Tone, icon: BubbleIcon, t: number, motion: boolean) {
  const size = 6;
  const tw = Math.ceil(measure(ctx, label, size, 600));
  const iw = icon ? 7 : 0;
  const w = Math.max(16, tw + iw + 8);
  const x = clamp(Math.round(at.x - w / 2), 1, W - w - 1);
  const y = Math.max(WALL_H + 3, Math.round(at.y - 42));
  const st = tone === "error" && motion && Math.floor(t / 500) % 2 ? { bg: "#A8322C", fg: "#FFFFFF" } : TONE_STYLE[tone];
  ctx.fillStyle = "rgba(0,0,0,0.25)";
  ctx.fillRect(x + 1, y + 1, w, 10);
  r(ctx, x + 1, y, w - 2, 10, st.bg);
  r(ctx, x, y + 1, w, 8, st.bg);
  r(ctx, Math.round(at.x) - 1, y + 10, 3, 1, st.bg);
  r(ctx, Math.round(at.x), y + 11, 1, 1, st.bg);
  if (icon) drawIcon(ctx, icon, x + 4, y + 3, st.fg, t, motion);
  text(ctx, label, x + 4 + iw + tw / 2, y + 8, size, st.fg, "center", 600);
}

const PLATE_TONE: Record<Tone, string> = { neutral: "#AEB6C8", work: "#DDE3EC", warn: "#F2B84B", error: "#FF8A84", ok: "#6BD49A" };

/**
 * Name plate under the feet: provider name (its colour) + current state; readable on any floor. V3 passes the
 * instance name (GEMINI#2) and, for the Claude Manager, a brass plate.
 */
export function drawNamePlate(ctx: Ctx, p: ProviderId, at: Point, state: string, tone: Tone, selected: boolean, opts: { name?: string; gold?: boolean } = {}) {
  const L = opts.gold ? { ...LOOK[p], accent: MANAGER_GOLD } : LOOK[p];
  const name = opts.name ?? p.toUpperCase();
  const nw = measure(ctx, name, 6, 600);
  const sw = measure(ctx, state, 5, 400);
  const w = Math.ceil(Math.max(nw, sw)) + 8;
  const x = clamp(Math.round(at.x - w / 2), 1, W - w - 1);
  const y = Math.min(Math.round(at.y + 3), H - 17);
  const cx = x + w / 2;
  ctx.fillStyle = opts.gold ? (selected ? "rgba(52, 38, 10, 0.97)" : "rgba(40, 29, 8, 0.92)") : selected ? "rgba(20, 16, 34, 0.95)" : "rgba(14, 11, 22, 0.82)";
  ctx.fillRect(x, y, w, 15);
  ctx.fillRect(x + 1, y - 1, w - 2, 17);
  r(ctx, x + 1, y - 1, w - 2, 1, selected || opts.gold ? L.accent : `${L.accent}88`);
  if (opts.gold) r(ctx, x + 1, y + 15, w - 2, 1, MANAGER_GOLD_DARK);
  text(ctx, name, cx, y + 6, 6, L.accent, "center", 600);
  text(ctx, state, cx, y + 13, 5, PLATE_TONE[tone], "center", 400);
}

export function drawPacket(ctx: Ctx, pk: HandoffPacket, motion: boolean) {
  const a = { x: DESKS[pk.from].x + DESK_W / 2, y: DESKS[pk.from].y - 16 };
  const b = { x: DESKS[pk.to].x + DESK_W / 2, y: DESKS[pk.to].y - 16 };
  const k = motion ? Math.min(1, pk.progress) : 1;
  const ease = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
  const pos = (kk: number) => ({ x: a.x + (b.x - a.x) * kk, y: a.y + (b.y - a.y) * kk - Math.sin(Math.PI * kk) * 14 });
  if (motion) {
    for (let i = 1; i <= 4; i++) {
      const pp = pos(Math.max(0, ease - i * 0.05));
      r(ctx, pp.x, pp.y + 4, 2, 2, `rgba(242, 184, 75, ${0.55 - i * 0.12})`);
    }
  }
  const p = pos(ease);
  r(ctx, p.x - 4, p.y - 1, 9, 10, "rgba(0,0,0,0.3)");
  r(ctx, p.x - 4, p.y - 2, 8, 10, "#F4EFE2");
  r(ctx, p.x - 4, p.y - 2, 8, 2, LOOK[pk.from].accent);
  for (let i = 0; i < 3; i++) r(ctx, p.x - 3, p.y + 2 + i * 2, 6, 1, "#8C7A66");
}

/** V3: a task packet flying between two actors (assignment down to a worker, handoff/result up to the Manager). */
export function drawPacketBetween(ctx: Ctx, a: Point, b: Point, accent: string, progress: number, motion: boolean) {
  const k = motion ? Math.min(1, Math.max(0, progress)) : 1;
  const ease = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
  const pos = (kk: number) => ({ x: a.x + (b.x - a.x) * kk, y: a.y + (b.y - a.y) * kk - Math.sin(Math.PI * kk) * 16 });
  if (motion) {
    for (let i = 1; i <= 4; i++) {
      const pp = pos(Math.max(0, ease - i * 0.05));
      r(ctx, pp.x, pp.y + 4, 2, 2, `rgba(242, 184, 75, ${0.55 - i * 0.12})`);
    }
  }
  const p = pos(ease);
  r(ctx, p.x - 4, p.y - 1, 9, 10, "rgba(0,0,0,0.3)");
  r(ctx, p.x - 4, p.y - 2, 8, 10, "#F4EFE2");
  r(ctx, p.x - 4, p.y - 2, 8, 2, accent);
  for (let i = 0; i < 3; i++) r(ctx, p.x - 3, p.y + 2 + i * 2, 6, 1, "#8C7A66");
}

export function drawCommitFlash(ctx: Ctx, flash: NonNullable<OfficeModel["commitFlash"]>, t: number, motion: boolean) {
  for (let i = 0; i < 5; i++) {
    const on = motion ? Math.floor(t / 110 + i) % 2 === 0 : true;
    r(ctx, RACK.x + 2, RACK.y + 3 + i * 5, 2, 1, on ? C.ok : "#2D3240");
    r(ctx, RACK.x + 5, RACK.y + 3 + i * 5, 2, 1, on ? C.warn : "#2D3240");
  }
  const rise = motion ? Math.round(flash.progress * 10) : 0;
  const label = `commit ${flash.commit}`;
  const w = Math.ceil(measure(ctx, label, 6, 600)) + 8;
  const x = RACK.x + 5 - w / 2;
  const y = RACK.y - 12 - rise;
  r(ctx, x, y, w, 10, "rgba(12, 36, 24, 0.94)");
  r(ctx, x, y, w, 1, C.ok);
  text(ctx, label, RACK.x + 5, y + 8, 6, C.ok, "center", 600);
}

export function drawDone(ctx: Ctx, at: Point, t: number, motion: boolean) {
  if (!motion) return;
  const k = Math.floor(t / 140) % 4;
  const pts = [[-10, -30], [9, -28], [-8, -14], [10, -18], [0, -34]];
  pts.forEach(([dx, dy], i) => {
    if ((i + k) % 2) {
      r(ctx, at.x + dx!, at.y + dy!, 1, 3, "#FFE9B8");
      r(ctx, at.x + dx! - 1, at.y + dy! + 1, 3, 1, "#FFE9B8");
    }
  });
}

/** Small amber "finishing" chip over a worker that is completing its step during a graceful stop. */
export function drawFinishing(ctx: Ctx, at: Point) {
  r(ctx, at.x + 6, at.y - 32, 4, 4, C.warn);
  r(ctx, at.x + 7, at.y - 31, 2, 2, "#2A1A08");
}
