// Procedural pixel art. Every sprite is drawn from rectangles on the 320×180 logical grid (the context is
// pre-scaled by an integer factor), so no third-party sprite sheet or tileset is needed.
import type { ProviderId } from "../../shared/events";
import type { CharacterModel, HandoffPacket, OfficeModel, Tone } from "../../shared/office";
import { COFFEE, DESKS, H, RACK, ROOMS, W, seatOf, type Point } from "./scene";

type Ctx = CanvasRenderingContext2D;

export const PIXEL_FONT = "'Pixelify Sans', 'Silkscreen', monospace";

export const LOOK: Record<ProviderId, { shirt: string; shirtDark: string; hair: string; skin: string; pants: string; accent: string }> = {
  claude: { shirt: "#E07B53", shirtDark: "#B85C3A", hair: "#5A2E1E", skin: "#F1C9A5", pants: "#3B3346", accent: "#E07B53" },
  gemini: { shirt: "#8EA6FF", shirtDark: "#6A80D6", hair: "#1E1B2E", skin: "#D9A47E", pants: "#2E3A4F", accent: "#8EA6FF" },
  codex: { shirt: "#4FD1A5", shirtDark: "#33A27E", hair: "#2B2B2B", skin: "#B8835E", pants: "#33303A", accent: "#4FD1A5" },
};

const C = {
  wall: "#2A2140",
  wallTrim: "#3A2E57",
  sky: "#18213A",
  star: "#FFE9B8",
  wood: "#5B3F2C",
  woodSeam: "#4C3424",
  woodLight: "#6A4A33",
  plan: "#4B3A3A",
  lounge: "#35524E",
  qa: "#363D4C",
  qaTile: "#3E4657",
  review: "#4E3442",
  spec: "#38394A",
  partition: "#221A33",
  desk: "#8A5A3C",
  deskEdge: "#6B442D",
  screen: "#141925",
  label: "rgba(255, 213, 154, 0.62)",
  ink: "#1A1622",
};

function r(ctx: Ctx, x: number, y: number, w: number, h: number, color: string) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), w, h);
}

function text(ctx: Ctx, s: string, x: number, y: number, size: number, color: string, align: CanvasTextAlign = "left") {
  ctx.font = `${size}px ${PIXEL_FONT}`;
  ctx.textAlign = align;
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = color;
  ctx.fillText(s, Math.round(x), Math.round(y));
}

/* ------------------------------------------------------------------ static room ------------ */

export function drawRoom(ctx: Ctx, t: number, opts: { activeQa: boolean; activeReview: boolean; activeSpec: boolean; activePlan: boolean; cooling: boolean; motion: boolean }) {
  // floor planks
  r(ctx, 0, 0, W, H, C.wood);
  for (let y = 22; y < H; y += 6) {
    r(ctx, 0, y, W, 1, C.woodSeam);
    const off = ((y / 6) % 3) * 22;
    for (let x = off; x < W; x += 66) r(ctx, x, y + 1, 1, 5, C.woodSeam);
    if ((y / 6) % 4 === 1) r(ctx, 0, y + 1, W, 1, C.woodLight);
  }

  // zones
  const z = ROOMS;
  r(ctx, z.plan.x, z.plan.y, z.plan.w, z.plan.h, C.plan);
  r(ctx, z.lounge.x, z.lounge.y, z.lounge.w, z.lounge.h, C.lounge);
  r(ctx, z.qa.x, z.qa.y, z.qa.w, z.qa.h, C.qa);
  for (let y = z.qa.y; y < z.qa.y + z.qa.h; y += 6) for (let x = z.qa.x + ((y / 6) % 2) * 6; x < z.qa.x + z.qa.w; x += 12) r(ctx, x, y, 6, 6, C.qaTile);
  r(ctx, z.review.x, z.review.y, z.review.w, z.review.h, C.review);
  r(ctx, z.spec.x, z.spec.y, z.spec.w, z.spec.h, C.spec);
  // partitions
  r(ctx, 86, 22, 2, 66, C.partition);
  r(ctx, 0, 110, 86, 2, C.partition);
  r(ctx, 86, 130, 2, 50, C.partition);
  r(ctx, 236, 22, 2, 52, C.partition);
  r(ctx, 236, 100, 2, 80, C.partition);
  r(ctx, 238, 74, 82, 2, C.partition);
  r(ctx, 238, 132, 82, 2, C.partition);

  // wall + windows
  r(ctx, 0, 0, W, 22, C.wall);
  r(ctx, 0, 20, W, 2, C.wallTrim);
  for (const wx of [100, 140, 180]) {
    r(ctx, wx, 4, 32, 13, C.partition);
    r(ctx, wx + 1, 5, 30, 11, C.sky);
    r(ctx, wx + 15, 5, 2, 11, C.partition);
  }
  for (const [sx, sy] of [[104, 7], [121, 12], [146, 8], [160, 13], [187, 6], [205, 11], [127, 6]] as const) {
    const twinkle = opts.motion && Math.floor(t / 900 + sx) % 7 === 0;
    r(ctx, sx, sy, 1, 1, twinkle ? "#8A7A5A" : C.star);
  }
  r(ctx, 199, 7, 3, 3, "#F4E2B0"); // moon
  text(ctx, "KPSS-OS · AGENT OFFICE", 8, 14, 7, "#FFD59A");

  // plan board
  r(ctx, 10, 34, 64, 30, "#8C7A66");
  r(ctx, 12, 36, 60, 26, "#E9E4D8");
  const notes = ["#F7C873", "#9FD8CB", "#F2A7A0", "#B9C4F7", "#F7C873", "#9FD8CB"];
  notes.forEach((n, i) => r(ctx, 15 + (i % 3) * 19, 39 + Math.floor(i / 3) * 11, 14, 8, n));
  if (opts.activePlan) {
    const k = opts.motion ? Math.floor(t / 400) % 4 : 3;
    r(ctx, 16 + k * 12, 58, 10, 1, "#B85C3A");
  }

  // desks
  for (const p of ["claude", "gemini", "codex"] as ProviderId[]) drawDesk(ctx, p, false, t, opts.motion);

  // QA bench
  r(ctx, 244, 40, 70, 4, C.desk);
  r(ctx, 244, 44, 70, 6, C.deskEdge);
  for (let i = 0; i < 3; i++) {
    const x = 248 + i * 22;
    r(ctx, x, 31, 14, 9, C.ink);
    r(ctx, x + 1, 32, 12, 7, C.screen);
    const bars = opts.activeQa ? (opts.motion ? (Math.floor(t / 300) + i) % 5 : 4) : 0;
    for (let b = 0; b < 4; b++) r(ctx, x + 2 + b * 3, 37 - (b < bars ? 4 : 1), 2, b < bars ? 4 : 1, b < bars ? (b === 3 && opts.activeQa && bars === 4 ? "#F2B84B" : "#6BD49A") : "#2C3446");
  }

  // review shelves
  for (const sx of [244, 284]) {
    r(ctx, sx, 86, 32, 22, "#4A2E22");
    for (let row = 0; row < 3; row++) {
      r(ctx, sx + 1, 87 + row * 7, 30, 6, "#2E1C15");
      for (let b = 0; b < 7; b++) r(ctx, sx + 2 + b * 4, 88 + row * 7 + (b % 3 === 0 ? 1 : 0), 3, 5 - (b % 3 === 0 ? 1 : 0), ["#C0563E", "#E3B65B", "#5B8BC0", "#6BAE7F", "#B07CC6"][(b + row) % 5]!);
    }
  }
  r(ctx, 262, 110, 22, 6, C.desk); // reading table
  r(ctx, 262, 116, 22, 2, C.deskEdge);
  if (opts.activeReview) r(ctx, 268, 108, 8, 3, "#E9E4D8");

  // spec lectern
  r(ctx, 268, 144, 18, 12, "#6B442D");
  r(ctx, 270, 140, 14, 6, "#E9E4D8");
  for (let i = 0; i < 3; i++) r(ctx, 272, 141 + i * 2, opts.activeSpec ? 10 - i * 2 : 6, 1, "#8C7A66");
  if (opts.activeSpec) r(ctx, 282, 139, 3, 3, "#4FD1A5");

  // lounge: couch, coffee machine, plant, table
  r(ctx, 22, 146, 52, 6, "#7A4E5E");
  r(ctx, 22, 152, 52, 6, "#653F4D");
  r(ctx, 20, 144, 4, 14, "#653F4D");
  r(ctx, 72, 144, 4, 14, "#653F4D");
  r(ctx, COFFEE.x, COFFEE.y, 10, 14, "#9AA3B5");
  r(ctx, COFFEE.x + 2, COFFEE.y + 3, 6, 4, C.ink);
  r(ctx, COFFEE.x + 3, COFFEE.y + 9, 4, 3, "#F4E2B0");
  if (opts.cooling && opts.motion) {
    const s = Math.floor(t / 250) % 3;
    r(ctx, COFFEE.x + 4 + (s === 1 ? 1 : 0), COFFEE.y - 3 - s, 1, 2, "rgba(255,255,255,0.55)");
  }
  r(ctx, 76, 116, 6, 6, "#5E3A26");
  r(ctx, 74, 109, 10, 7, "#4C8A5B");
  r(ctx, 77, 106, 4, 4, "#5FA36D");

  // server rack (commits land here)
  r(ctx, RACK.x, RACK.y, 10, 22, "#20242E");
  for (let i = 0; i < 4; i++) r(ctx, RACK.x + 1, RACK.y + 2 + i * 5, 8, 3, "#2D3240");

  // warm lamp pools over the desks
  const g = ctx.createRadialGradient(165, 84, 4, 165, 84, 90);
  g.addColorStop(0, "rgba(255, 196, 120, 0.13)");
  g.addColorStop(1, "rgba(255, 196, 120, 0)");
  ctx.fillStyle = g;
  ctx.fillRect(80, 20, 170, 140);

  // zone labels
  for (const zone of Object.values(ROOMS)) text(ctx, zone.label, zone.x + 4, zone.y + 8, 5, C.label);
  text(ctx, "DEV FLOOR", 92, 30, 5, C.label);
}

function drawDesk(ctx: Ctx, p: ProviderId, working: boolean, t: number, motion: boolean) {
  const d = DESKS[p];
  const look = LOOK[p];
  // monitor
  r(ctx, d.x + 9, d.y - 2, 16, 12, C.ink);
  r(ctx, d.x + 10, d.y - 1, 14, 9, working ? "#18202E" : C.screen);
  if (working) {
    const scroll = motion ? Math.floor(t / 160) : 0;
    for (let i = 0; i < 4; i++) {
      const w = 3 + ((i * 5 + scroll) % 9);
      r(ctx, d.x + 11 + ((i * 2) % 3), d.y + i * 2, Math.min(w, 11), 1, i % 2 ? look.accent : "#C9D3E6");
    }
  }
  r(ctx, d.x + 15, d.y + 10, 4, 2, C.ink);
  // desk top + front
  r(ctx, d.x, d.y + 12, 34, 4, C.desk);
  r(ctx, d.x, d.y + 16, 34, 8, C.deskEdge);
  r(ctx, d.x + 2, d.y + 24, 2, 4, C.deskEdge);
  r(ctx, d.x + 30, d.y + 24, 2, 4, C.deskEdge);
  // name plate
  r(ctx, d.x + 3, d.y + 18, 12, 4, look.accent);
  // mug
  r(ctx, d.x + 27, d.y + 9, 3, 3, "#E9E4D8");
}

export function drawDeskScreens(ctx: Ctx, working: Record<ProviderId, boolean>, t: number, motion: boolean) {
  for (const p of ["claude", "gemini", "codex"] as ProviderId[]) if (working[p]) drawDesk(ctx, p, true, t, motion);
}

/* ------------------------------------------------------------------ characters ------------ */

export type Pose = "front" | "walk" | "type" | "read" | "coffee";

export function poseFor(c: CharacterModel, moving: boolean): Pose {
  if (moving) return "walk";
  if (c.station === "desk" && (c.visual === "CODING" || c.visual === "RETRYING" || c.visual === "ESCALATION")) return "type";
  if (c.visual === "REVIEWING" || c.visual === "SPEC_GUARDIAN") return "read";
  if (c.visual === "COOLDOWN") return "coffee";
  return "front";
}

export function drawCharacter(ctx: Ctx, p: ProviderId, at: Point, pose: Pose, t: number, facing: -1 | 1, selected: boolean, motion: boolean) {
  const L = LOOK[p];
  const x = Math.round(at.x) - 6;
  const y = Math.round(at.y);
  const f = motion ? Math.floor(t / 180) % 2 : 0;

  // shadow + selection ring
  ctx.fillStyle = "rgba(0,0,0,0.28)";
  ctx.fillRect(x + 1, y - 1, 10, 2);
  if (selected) {
    r(ctx, x - 2, y, 16, 1, L.accent);
    r(ctx, x - 1, y + 1, 14, 1, L.accent);
  }

  const back = pose === "type";
  // legs
  if (pose === "walk") {
    r(ctx, x + 3, y - 5 + (f ? 1 : 0), 2, 5 - (f ? 1 : 0), L.pants);
    r(ctx, x + 7, y - 5 + (f ? 0 : 1), 2, 5 - (f ? 0 : 1), L.pants);
  } else if (back) {
    r(ctx, x + 2, y - 5, 8, 3, "#3A2E57"); // chair seat
    r(ctx, x + 5, y - 2, 2, 2, "#2A2140");
  } else {
    r(ctx, x + 3, y - 5, 2, 5, L.pants);
    r(ctx, x + 7, y - 5, 2, 5, L.pants);
  }
  // body
  r(ctx, x + 2, y - 12, 8, 7, L.shirt);
  r(ctx, x + 2, y - 6, 8, 1, L.shirtDark);
  // arms
  if (back) {
    r(ctx, x, y - 12 + (f ? 1 : 0), 2, 4, L.shirtDark);
    r(ctx, x + 10, y - 12 + (f ? 0 : 1), 2, 4, L.shirtDark);
  } else if (pose === "read") {
    r(ctx, x, y - 11, 2, 4, L.shirtDark);
    r(ctx, x + 10, y - 11, 2, 4, L.shirtDark);
    r(ctx, x + 2, y - 10, 8, 5, "#7A4A2E"); // book
    r(ctx, x + 3, y - 9, 6, 3, "#E9E4D8");
    r(ctx, x + 6, y - 9, 1, 3, "#7A4A2E");
  } else if (pose === "coffee") {
    r(ctx, x, y - 11, 2, 5, L.shirtDark);
    r(ctx, x + 10, y - 11, 2, 3, L.shirtDark);
    r(ctx, x + 10, y - 9, 3, 3, "#E9E4D8");
    if (motion && f) r(ctx, x + 11, y - 12, 1, 2, "rgba(255,255,255,0.5)");
  } else {
    const swing = pose === "walk" ? (f ? 1 : -1) : 0;
    r(ctx, x, y - 11 + swing, 2, 5, L.shirtDark);
    r(ctx, x + 10, y - 11 - swing, 2, 5, L.shirtDark);
    r(ctx, x, y - 6 + swing, 2, 1, L.skin);
    r(ctx, x + 10, y - 6 - swing, 2, 1, L.skin);
  }
  // head
  r(ctx, x + 2, y - 19, 8, 7, L.skin);
  r(ctx, x + 2, y - 20, 8, 3, L.hair);
  if (back) r(ctx, x + 2, y - 19, 8, 6, L.hair);
  else {
    r(ctx, x + 2, y - 18, 1, 3, L.hair);
    r(ctx, x + 9, y - 18, 1, 3, L.hair);
    const ex = facing === -1 ? 0 : 1;
    r(ctx, x + 4 + ex, y - 16, 1, 1, C.ink);
    r(ctx, x + 7 + ex, y - 16, 1, 1, C.ink);
  }
  // signature details per provider
  if (p === "gemini") r(ctx, x + 4, y - 23, 4, 3, L.hair); // bun
  if (p === "codex") {
    r(ctx, x + 2, y - 21, 8, 2, "#2F7D63"); // cap
    if (!back) r(ctx, facing === -1 ? x : x + 7, y - 19, 5, 1, "#2F7D63");
  }
  if (p === "claude") r(ctx, x + 1, y - 13, 10, 1, "#F4E2B0"); // collar
}

const TONE_STYLE: Record<Tone, { bg: string; fg: string }> = {
  neutral: { bg: "#E9E4D8", fg: "#2A2140" },
  work: { bg: "#E9E4D8", fg: "#2A2140" },
  warn: { bg: "#F2B84B", fg: "#2A1A08" },
  error: { bg: "#FF5D5D", fg: "#FFFFFF" },
  ok: { bg: "#6BD49A", fg: "#0E2A1B" },
};

export function drawBubble(ctx: Ctx, at: Point, label: string, tone: Tone, t: number, motion: boolean) {
  ctx.font = `6px ${PIXEL_FONT}`;
  const w = Math.max(14, Math.ceil(ctx.measureText(label).width) + 6);
  const x = Math.round(at.x - w / 2);
  const y = Math.round(at.y - 33);
  const st = tone === "error" && motion && Math.floor(t / 500) % 2 ? { bg: "#A8322C", fg: "#FFFFFF" } : TONE_STYLE[tone];
  r(ctx, x + 1, y, w - 2, 9, st.bg);
  r(ctx, x, y + 1, w, 7, st.bg);
  r(ctx, Math.round(at.x) - 1, y + 9, 3, 1, st.bg);
  r(ctx, Math.round(at.x), y + 10, 1, 1, st.bg);
  text(ctx, label, at.x, y + 7, 6, st.fg, "center");
}

export function drawNameTag(ctx: Ctx, p: ProviderId, at: Point, sub: string) {
  const L = LOOK[p];
  text(ctx, p.toUpperCase(), at.x, at.y + 8, 5, L.accent, "center");
  text(ctx, sub, at.x, at.y + 13, 4, "rgba(233, 228, 216, 0.75)", "center");
}

export function drawPacket(ctx: Ctx, pk: HandoffPacket, motion: boolean) {
  const a = seatOf(pk.from);
  const b = seatOf(pk.to);
  const k = motion ? Math.min(1, pk.progress) : 1;
  const x = a.x + (b.x - a.x) * k;
  const y = a.y - 22 + (b.y - a.y) * k - Math.sin(Math.PI * k) * 22;
  // trail
  for (let i = 1; i <= 3 && motion; i++) {
    const kk = Math.max(0, k - i * 0.05);
    const tx = a.x + (b.x - a.x) * kk;
    const ty = a.y - 22 + (b.y - a.y) * kk - Math.sin(Math.PI * kk) * 22;
    r(ctx, tx, ty + 3, 2, 2, `rgba(242, 184, 75, ${0.5 - i * 0.12})`);
  }
  r(ctx, x - 3, y, 7, 8, "#F4EFE2");
  r(ctx, x - 3, y, 7, 1, "#F2B84B");
  for (let i = 0; i < 3; i++) r(ctx, x - 2, y + 2 + i * 2, 5, 1, "#8C7A66");
}

export function drawCommitFlash(ctx: Ctx, flash: NonNullable<OfficeModel["commitFlash"]>, t: number, motion: boolean) {
  for (let i = 0; i < 4; i++) {
    const on = motion ? Math.floor(t / 120 + i) % 2 === 0 : true;
    r(ctx, RACK.x + 2, RACK.y + 3 + i * 5, 2, 1, on ? "#6BD49A" : "#2D3240");
    r(ctx, RACK.x + 6, RACK.y + 3 + i * 5, 2, 1, on ? "#F2B84B" : "#2D3240");
  }
  const rise = motion ? Math.round(flash.progress * 8) : 0;
  r(ctx, RACK.x - 18, RACK.y + 24 - rise, 46, 8, "rgba(14, 42, 27, 0.92)");
  text(ctx, `commit ${flash.commit}`, RACK.x + 5, RACK.y + 30 - rise, 6, "#6BD49A", "center");
}

export function drawAlert(ctx: Ctx, alert: NonNullable<OfficeModel["alert"]>, t: number, motion: boolean) {
  const pulse = motion ? 0.1 + 0.08 * Math.sin(t / 300) : 0.14;
  ctx.fillStyle = alert.tone === "error" ? `rgba(255, 93, 93, ${pulse})` : `rgba(242, 184, 75, ${pulse})`;
  ctx.fillRect(0, 0, W, 2);
  ctx.fillRect(0, H - 2, W, 2);
  ctx.fillRect(0, 0, 2, H);
  ctx.fillRect(W - 2, 0, 2, H);
}

export function drawDone(ctx: Ctx, at: Point, t: number, motion: boolean) {
  if (!motion) return;
  const k = Math.floor(t / 150) % 4;
  const pts = [[-8, -26], [8, -24], [-6, -14], [9, -16]];
  pts.forEach(([dx, dy], i) => {
    if ((i + k) % 2) r(ctx, at.x + dx!, at.y + dy!, 1, 1, "#FFE9B8");
  });
}
