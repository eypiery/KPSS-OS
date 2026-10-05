import { useEffect, useRef } from "react";
import { PROVIDERS, type OfficeEvent, type ProviderId } from "../../shared/events";
import { deriveOffice } from "../../shared/office";
import type { Snapshot } from "../../shared/snapshot";
import { DESKS, H, W, atSeat, hitTest, routeBetween, seatOf, stepToward, targetFor, type Point } from "../pixel/scene";
import {
  LEAD_DESK_DEPTH,
  drawAmbient,
  drawBubble,
  drawChair,
  drawCharacter,
  drawCommitFlash,
  drawDone,
  drawFinishing,
  drawLeadDeskFront,
  drawLighting,
  drawMood,
  drawNamePlate,
  drawPacket,
  drawStatic,
  poseFor,
} from "../pixel/draw";
import { useReducedMotion } from "../lib/useReducedMotion";

interface Props {
  snapshot: Snapshot;
  events: OfficeEvent[];
  selected: ProviderId | null;
  onSelect: (p: ProviderId) => void;
  /** A graceful stop requested through the control plane is still running. */
  stopInFlight?: boolean;
}

/** ~30 fps is plenty for pixel art and halves the work of a 60 fps loop. */
const FRAME_MS = 33;
const MAX_BACKING_SCALE = 6;
/** On a phone the office is a window you pan sideways (the page itself never scrolls sideways): workers stay legible. */
export const PHONE_QUERY = "(max-width: 640px)";
export const PHONE_OFFICE_WIDTH = 720;

export function PixelOffice({ snapshot, events, selected, onSelect, stopInFlight = false }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const live = useRef({ snapshot, events, selected, stopInFlight });
  live.current = { snapshot, events, selected, stopInFlight };
  const reduced = useReducedMotion();
  const positions = useRef<Record<ProviderId, Point> | null>(null);
  /** Per worker: where it is heading and the doorway waypoints still ahead. */
  const routes = useRef<Partial<Record<ProviderId, { target: Point; queue: Point[] }>>>({});

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let scale = 1;
    let staticLayer: HTMLCanvasElement | null = null;
    const buildStatic = () => {
      const layer = document.createElement("canvas");
      layer.width = W * scale;
      layer.height = H * scale;
      const lctx = layer.getContext("2d");
      if (!lctx) return;
      lctx.setTransform(scale, 0, 0, scale, 0, 0);
      lctx.imageSmoothingEnabled = false;
      drawStatic(lctx);
      staticLayer = layer;
    };

    // fit the 16:9 plan into the stage; the backing store is an integer multiple (crisp pixels), the CSS size is the
    // exact fit (a slight smooth downscale instead of V1's integer-only fit that wasted up to a third of the stage)
    const resize = () => {
      const dpr = window.devicePixelRatio || 1;
      const phone = window.matchMedia?.(PHONE_QUERY).matches ?? false;
      const fit = phone ? PHONE_OFFICE_WIDTH / W : Math.max(0.5, Math.min(wrap.clientWidth / W, wrap.clientHeight / H));
      const s = Math.min(MAX_BACKING_SCALE, Math.max(1, Math.ceil(fit * dpr - 0.02)));
      canvas.style.width = `${Math.floor(W * fit)}px`;
      canvas.style.height = `${Math.floor(H * fit)}px`;
      canvas.style.imageRendering = Math.abs(fit * dpr - s) < 0.03 ? "pixelated" : "auto";
      if (s !== scale || !staticLayer) {
        scale = s;
        canvas.width = W * s;
        canvas.height = H * s;
        buildStatic();
      }
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);
    const phoneMq = window.matchMedia?.(PHONE_QUERY);
    phoneMq?.addEventListener("change", resize);
    // labels use the pixel font: rebuild the static layer once the font has loaded
    void document.fonts?.ready.then(() => buildStatic());

    let raf = 0;
    let last = performance.now();
    let lastDraw = 0;
    const frame = (nowPerf: number) => {
      raf = requestAnimationFrame(frame);
      if (nowPerf - lastDraw < FRAME_MS) return;
      lastDraw = nowPerf;
      const dt = Math.min(100, nowPerf - last);
      last = nowPerf;
      const now = Date.now();
      const { snapshot: snap, events: evs, selected: sel, stopInFlight: stopping } = live.current;
      const model = deriveOffice(snap, evs, now, { stopInFlight: stopping });
      const motion = !reduced;

      const pos = (positions.current ??= Object.fromEntries(PROVIDERS.map((p) => [p, targetFor(p, model.characters[p].station, now)])) as Record<ProviderId, Point>);
      const moving: Record<ProviderId, boolean> = { claude: false, gemini: false, codex: false };
      const facing: Record<ProviderId, -1 | 1> = { claude: 1, gemini: 1, codex: 1 };
      for (const p of PROVIDERS) {
        const route = routes.current[p];
        // "here" (blocked / just finished) keeps the destination the worker was already heading to, never a mid-walk stop
        const target = model.characters[p].station === "here" ? (route?.target ?? pos[p]) : targetFor(p, model.characters[p].station, now, pos[p]);
        if (!route || route.target.x !== target.x || route.target.y !== target.y) routes.current[p] = { target, queue: routeBetween(pos[p], target) };
        const r = routes.current[p]!;
        if (!motion) {
          pos[p] = target;
          r.queue = [];
          continue;
        }
        const next = r.queue[0];
        if (!next) continue;
        const st = stepToward(pos[p], next, dt);
        pos[p] = st.pos;
        facing[p] = st.facing;
        if (!st.moving) r.queue.shift();
        moving[p] = r.queue.length > 0;
      }
      const seated = Object.fromEntries(PROVIDERS.map((p) => [p, !moving[p] && atSeat(p, pos[p])])) as Record<ProviderId, boolean>;

      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.imageSmoothingEnabled = false;
      if (staticLayer) ctx.drawImage(staticLayer, 0, 0);
      ctx.setTransform(scale, 0, 0, scale, 0, 0);

      const vis = PROVIDERS.map((p) => model.characters[p].visual);
      drawLighting(ctx, model.mood);
      drawAmbient(ctx, {
        t: now,
        motion,
        mood: model.mood,
        working: Object.fromEntries(PROVIDERS.map((p) => [p, seated[p] && ["CODING", "RETRYING", "ESCALATION"].includes(model.characters[p].visual)])) as Record<ProviderId, boolean>,
        activePlan: vis.includes("PLANNING"),
        activeQa: vis.includes("TESTING"),
        activeReview: vis.includes("REVIEWING"),
        activeSpec: vis.includes("SPEC_GUARDIAN"),
        activeLead: vis.includes("LEAD_REVIEW"),
        cooling: vis.includes("COOLDOWN") || PROVIDERS.some((p) => model.characters[p].idleSpot === "lounge"),
        queue: snap.queue,
        clock: new Date(now),
      });

      // depth-sorted: characters, the chairs in front of the desks, the Lead's desk front
      type Item = { depth: number; draw: () => void };
      const items: Item[] = [];
      for (const p of PROVIDERS) {
        const c = model.characters[p];
        items.push({
          depth: pos[p].y,
          draw: () => drawCharacter(ctx, p, pos[p], poseFor(c, moving[p], seated[p]), now + PROVIDERS.indexOf(p) * 97, facing[p], { selected: sel === p, motion, alarm: c.visual === "BLOCKED" }),
        });
        items.push({ depth: seatOf(p).y + 0.5, draw: () => drawChair(ctx, p) });
      }
      items.push({ depth: LEAD_DESK_DEPTH, draw: () => drawLeadDeskFront(ctx) });
      for (const it of items.sort((a, b) => a.depth - b.depth)) it.draw();

      drawMood(ctx, model.mood, now, motion);
      for (const pk of model.packets) drawPacket(ctx, pk, motion);
      if (model.commitFlash) drawCommitFlash(ctx, model.commitFlash, now, motion);

      const order = [...PROVIDERS].sort((a, b) => pos[a].y - pos[b].y);
      for (const p of order) {
        const c = model.characters[p];
        if (c.bubble && !moving[p]) {
          const anchor = seated[p] ? { x: pos[p].x, y: DESKS[p].y + 14 } : pos[p];
          drawBubble(ctx, anchor, c.bubble, c.tone, c.icon, now, motion);
        }
        if (c.doneFresh && !moving[p]) drawDone(ctx, pos[p], now, motion);
        if (c.finishing && !moving[p]) drawFinishing(ctx, pos[p]);
      }
      for (const p of order) {
        const c = model.characters[p];
        drawNamePlate(ctx, p, pos[p], c.label, c.tone, sel === p);
      }
    };
    raf = requestAnimationFrame(frame);

    const toLogical = (e: MouseEvent) => {
      const rect = canvas.getBoundingClientRect();
      return { x: ((e.clientX - rect.left) / rect.width) * W, y: ((e.clientY - rect.top) / rect.height) * H };
    };
    const onClick = (e: MouseEvent) => {
      const { x, y } = toLogical(e);
      const hit = positions.current ? hitTest(positions.current, x, y) : null;
      if (hit) onSelect(hit);
    };
    const onMove = (e: MouseEvent) => {
      const { x, y } = toLogical(e);
      canvas.style.cursor = positions.current && hitTest(positions.current, x, y) ? "pointer" : "default";
    };
    canvas.addEventListener("click", onClick);
    canvas.addEventListener("mousemove", onMove);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      phoneMq?.removeEventListener("change", resize);
      canvas.removeEventListener("click", onClick);
      canvas.removeEventListener("mousemove", onMove);
    };
  }, [reduced, onSelect]);

  const summary = PROVIDERS.map((p) => `${p}: ${snapshot.providers[p].activity.toLowerCase().replace("_", " ")}${snapshot.providers[p].task ? ` on ${snapshot.providers[p].task}` : ""}`).join("; ");

  return (
    <section className="office" aria-label="Pixel office">
      <div className="office__stage" ref={wrapRef}>
        <canvas ref={canvasRef} className="office__canvas" role="img" aria-label={`Office view (supervisor ${snapshot.supervisor.status.toLowerCase()}). ${summary}`} />
      </div>
      <ul className="sr-only">
        {PROVIDERS.map((p) => (
          <li key={p}>
            <button type="button" onClick={() => onSelect(p)}>
              Open {p} details
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
