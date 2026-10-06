import { useEffect, useRef } from "react";
import type { OfficeEvent } from "../../shared/events";
import { deriveCrew, type ActorModel } from "../../shared/crew";
import type { Snapshot } from "../../shared/snapshot";
import { deriveTeam } from "../../shared/team";
import { GOVERNOR_POINT, H, W, atWorkerSeat, deskOf, hitTestActors, routeBetween, stepToward, workerSeat, workerTarget, type Point } from "../pixel/scene";
import {
  LEAD_DESK_DEPTH,
  LOOK,
  MANAGER_GOLD,
  drawAmbient,
  drawBubble,
  drawChairAt,
  drawCharacter,
  drawCommitFlash,
  drawDeskAt,
  drawDone,
  drawFinishing,
  drawLeadDeskFront,
  drawLighting,
  drawMood,
  drawNamePlate,
  drawPacketBetween,
  drawStatic,
  poseFor,
  text,
} from "../pixel/draw";
import { useReducedMotion } from "../lib/useReducedMotion";

interface Props {
  snapshot: Snapshot;
  events: OfficeEvent[];
  /** The selected actor: "manager", a worker instance (gemini#2) or a provider. */
  selected: string | null;
  onSelect: (id: string) => void;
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
  /** Per actor (manager / worker instance): where it stands, where it is heading and the doorway waypoints ahead. */
  const positions = useRef<Record<string, Point>>({});
  const routes = useRef<Record<string, { target: Point; queue: Point[] }>>({});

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
    // labels use the pixel font (Turkish letters live in its latin-ext subset): rebuild the static layer once loaded
    void Promise.all([document.fonts?.load(`600 6px 'Pixelify Sans'`, "YÖNETİCİ GELİŞTİRME ÇŞĞÜ"), document.fonts?.ready]).then(() => buildStatic(), () => buildStatic());

    const targetOf = (a: ActorModel, now: number, current?: Point): Point => (a.manager ? workerTarget(a.provider, 1, "lead", now) : workerTarget(a.provider, a.n, a.station, now, current));
    const seatedAt = (a: ActorModel, at: Point) => !a.manager && atWorkerSeat(a.provider, a.n, at);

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
      const crew = deriveCrew(snap, evs, now, { stopInFlight: stopping });
      const motion = !reduced;
      const actors = [crew.manager, ...crew.workers];

      const pos = positions.current;
      for (const id of Object.keys(pos)) if (!actors.some((a) => a.id === id)) delete pos[id];
      const moving: Record<string, boolean> = {};
      const facing: Record<string, -1 | 1> = {};
      for (const a of actors) {
        pos[a.id] ??= targetOf(a, now);
        const route = routes.current[a.id];
        // "here" (blocked / just finished) keeps the destination the worker was already heading to, never a mid-walk stop
        const target = a.station === "here" ? (route?.target ?? pos[a.id]!) : targetOf(a, now, pos[a.id]);
        if (!route || route.target.x !== target.x || route.target.y !== target.y) routes.current[a.id] = { target, queue: routeBetween(pos[a.id]!, target) };
        const r = routes.current[a.id]!;
        facing[a.id] = 1;
        moving[a.id] = false;
        if (!motion) {
          pos[a.id] = target;
          r.queue = [];
          continue;
        }
        const next = r.queue[0];
        if (!next) continue;
        const st = stepToward(pos[a.id]!, next, dt);
        pos[a.id] = st.pos;
        facing[a.id] = st.facing;
        if (!st.moving) r.queue.shift();
        moving[a.id] = r.queue.length > 0;
      }
      const seated = Object.fromEntries(actors.map((a) => [a.id, !moving[a.id] && seatedAt(a, pos[a.id]!)]));

      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.imageSmoothingEnabled = false;
      if (staticLayer) ctx.drawImage(staticLayer, 0, 0);
      ctx.setTransform(scale, 0, 0, scale, 0, 0);

      // second-row desks exist only for instances the governor allows (or the runner shows)
      for (const w of crew.workers) if (w.n > 1) drawDeskAt(ctx, w.provider, deskOf(w.provider, w.n)!);

      const vis = actors.map((a) => a.visual);
      drawLighting(ctx, crew.mood);
      drawAmbient(ctx, {
        t: now,
        motion,
        mood: crew.mood,
        working: { claude: false, gemini: false, codex: false },
        desks: crew.workers.map((w) => ({ p: w.provider, at: deskOf(w.provider, w.n)!, working: !!seated[w.id] && ["CODING", "RETRYING", "ESCALATION"].includes(w.visual) })),
        activePlan: vis.includes("PLANNING"),
        activeQa: vis.includes("TESTING"),
        activeReview: vis.includes("REVIEWING"),
        activeSpec: vis.includes("SPEC_GUARDIAN"),
        activeLead: crew.manager.visual === "LEAD_REVIEW",
        cooling: vis.includes("COOLDOWN") || crew.workers.some((w) => w.idleSpot === "lounge"),
        queue: snap.queue,
        clock: new Date(now),
      });

      // depth-sorted: characters, the chairs in front of the desks, the Manager's desk front
      type Item = { depth: number; draw: () => void };
      const items: Item[] = [];
      actors.forEach((a, i) => {
        items.push({
          depth: pos[a.id]!.y,
          draw: () => drawCharacter(ctx, a.provider, pos[a.id]!, poseFor(asCharacter(a), !!moving[a.id], !!seated[a.id]), now + i * 97, facing[a.id] ?? 1, { selected: isSelected(sel, a), motion, alarm: a.visual === "BLOCKED", manager: a.manager }),
        });
        if (!a.manager) items.push({ depth: workerSeat(a.provider, a.n).y + 0.5, draw: () => drawChairAt(ctx, workerSeat(a.provider, a.n)) });
      });
      items.push({ depth: LEAD_DESK_DEPTH, draw: () => drawLeadDeskFront(ctx) });
      for (const it of items.sort((a, b) => a.depth - b.depth)) it.draw();

      drawMood(ctx, crew.mood, now, motion);
      const head = (id: string): Point | null => (id === "governor" ? GOVERNOR_POINT : pos[id] ? { x: pos[id]!.x, y: pos[id]!.y - 34 } : null);
      for (const pk of crew.packets) {
        const a = head(pk.from);
        const b = head(pk.to);
        if (a && b) drawPacketBetween(ctx, a, b, pk.color === "governor" || pk.color === "manager" ? MANAGER_GOLD : LOOK[pk.color].accent, pk.progress, motion);
      }
      if (crew.commitFlash) drawCommitFlash(ctx, crew.commitFlash, now, motion);
      if (crew.hidden > 0) text(ctx, `+${crew.hidden} worker (panelde)`, 202, 176, 5, "#AEB6C8", "right");

      const order = [...actors].sort((a, b) => pos[a.id]!.y - pos[b.id]!.y);
      for (const a of order) {
        const at = pos[a.id]!;
        if (a.bubble && !moving[a.id]) {
          // the Manager's bubble floats above its crown
          const anchor = seated[a.id] ? { x: at.x, y: deskOf(a.provider, a.n)!.y + 14 } : a.manager ? { x: at.x, y: at.y - 5 } : at;
          drawBubble(ctx, anchor, a.bubble, a.tone, a.icon, now, motion);
        }
        if (a.doneFresh && !moving[a.id]) drawDone(ctx, at, now, motion);
        if (a.finishing && !moving[a.id]) drawFinishing(ctx, at);
      }
      for (const a of order) drawNamePlate(ctx, a.provider, pos[a.id]!, a.label, a.tone, isSelected(sel, a), a.manager ? { name: "CLAUDE MANAGER", gold: true } : { name: a.id.toUpperCase() });
    };
    raf = requestAnimationFrame(frame);

    const toLogical = (e: MouseEvent) => {
      const rect = canvas.getBoundingClientRect();
      return { x: ((e.clientX - rect.left) / rect.width) * W, y: ((e.clientY - rect.top) / rect.height) * H };
    };
    const onClick = (e: MouseEvent) => {
      const { x, y } = toLogical(e);
      const hit = hitTestActors(positions.current, x, y);
      if (hit) onSelect(hit);
    };
    const onMove = (e: MouseEvent) => {
      const { x, y } = toLogical(e);
      canvas.style.cursor = hitTestActors(positions.current, x, y) ? "pointer" : "default";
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

  const team = deriveTeam(snapshot, events, Date.now());
  const summary = [
    `Claude Manager: ${team.manager.doing ?? "izliyor"}`,
    ...team.workers.map((w) => `${w.id}: ${w.state.toLowerCase()}${w.task ? ` (${w.task})` : ""}`),
  ].join("; ");

  return (
    <section className="office" aria-label="Piksel ofis">
      <div className="office__stage" ref={wrapRef}>
        <canvas ref={canvasRef} className="office__canvas" role="img" aria-label={`Ofis görünümü (supervisor ${snapshot.supervisor.status.toLowerCase()}). ${summary}`} />
      </div>
      <ul className="sr-only">
        {["manager", ...team.workers.map((w) => w.id)].map((id) => (
          <li key={id}>
            <button type="button" onClick={() => onSelect(id)}>
              {id === "manager" ? "Claude Manager" : id} ayrıntılarını aç
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** A selection names an actor, or a provider (then all of its instances are highlighted). */
function isSelected(sel: string | null, a: ActorModel): boolean {
  if (!sel) return false;
  return sel === a.id || (!a.manager && sel === a.provider);
}

/** The V2 pose rules read a character model; an actor carries the same fields. */
function asCharacter(a: ActorModel) {
  return { visual: a.visual, idleSpot: a.idleSpot } as Parameters<typeof poseFor>[0];
}

