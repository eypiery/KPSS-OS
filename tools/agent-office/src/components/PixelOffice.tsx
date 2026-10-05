import { useEffect, useRef } from "react";
import { PROVIDERS, type OfficeEvent, type ProviderId } from "../../shared/events";
import { deriveOffice } from "../../shared/office";
import type { Snapshot } from "../../shared/snapshot";
import { DESKS, H, W, hitTest, stepToward, targetFor, type Point } from "../pixel/scene";
import { drawAlert, drawBubble, drawCharacter, drawCommitFlash, drawDeskScreens, drawDone, drawNameTag, drawPacket, drawRoom, poseFor } from "../pixel/draw";
import { useReducedMotion } from "../lib/useReducedMotion";

interface Props {
  snapshot: Snapshot;
  events: OfficeEvent[];
  selected: ProviderId | null;
  onSelect: (p: ProviderId) => void;
}

export function PixelOffice({ snapshot, events, selected, onSelect }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const live = useRef({ snapshot, events, selected });
  live.current = { snapshot, events, selected };
  const reduced = useReducedMotion();
  const positions = useRef<Record<ProviderId, Point> | null>(null);
  const scaleRef = useRef(1);

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const resize = () => {
      const dpr = window.devicePixelRatio || 1;
      const s = Math.max(1, Math.floor(Math.min((wrap.clientWidth * dpr) / W, (wrap.clientHeight * dpr) / H)));
      canvas.width = W * s;
      canvas.height = H * s;
      canvas.style.width = `${(W * s) / dpr}px`;
      canvas.style.height = `${(H * s) / dpr}px`;
      scaleRef.current = s;
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);

    let raf = 0;
    let last = performance.now();
    const frame = (nowPerf: number) => {
      const dt = Math.min(100, nowPerf - last);
      last = nowPerf;
      const now = Date.now();
      const { snapshot: snap, events: evs, selected: sel } = live.current;
      const model = deriveOffice(snap, evs, now);
      const motion = !reduced;

      const pos = (positions.current ??= Object.fromEntries(PROVIDERS.map((p) => [p, targetFor(p, model.characters[p].station, now)])) as Record<ProviderId, Point>);
      const moving: Record<ProviderId, boolean> = { claude: false, gemini: false, codex: false };
      const facing: Record<ProviderId, -1 | 1> = { claude: 1, gemini: 1, codex: 1 };
      for (const p of PROVIDERS) {
        const target = targetFor(p, model.characters[p].station, now);
        if (!motion) pos[p] = target;
        else {
          const st = stepToward(pos[p], target, dt);
          pos[p] = st.pos;
          moving[p] = st.moving;
          facing[p] = st.facing;
        }
      }

      ctx.setTransform(scaleRef.current, 0, 0, scaleRef.current, 0, 0);
      ctx.imageSmoothingEnabled = false;
      const vis = PROVIDERS.map((p) => model.characters[p].visual);
      drawRoom(ctx, now, {
        activeQa: vis.includes("TESTING"),
        activeReview: vis.includes("REVIEWING"),
        activeSpec: vis.includes("SPEC_GUARDIAN"),
        activePlan: vis.includes("PLANNING"),
        cooling: vis.includes("COOLDOWN"),
        motion,
      });
      const working = Object.fromEntries(PROVIDERS.map((p) => [p, ["CODING", "RETRYING", "ESCALATION"].includes(model.characters[p].visual) && !moving[p]])) as Record<ProviderId, boolean>;
      drawDeskScreens(ctx, working, now, motion);

      const order = [...PROVIDERS].sort((a, b) => pos[a].y - pos[b].y);
      for (const p of order) {
        const c = model.characters[p];
        drawCharacter(ctx, p, pos[p], poseFor(c, moving[p]), now + PROVIDERS.indexOf(p) * 97, facing[p], sel === p, motion);
      }
      for (const p of order) {
        const c = model.characters[p];
        if (c.bubble && !moving[p]) drawBubble(ctx, c.station === "desk" ? { x: pos[p].x, y: DESKS[p].y + 19 } : pos[p], c.bubble, c.tone, now, motion);
        if (c.visual === "DONE" && !moving[p]) drawDone(ctx, pos[p], now, motion);
        drawNameTag(ctx, p, pos[p], c.label);
      }
      for (const pk of model.packets) drawPacket(ctx, pk, motion);
      if (model.commitFlash) drawCommitFlash(ctx, model.commitFlash, now, motion);
      if (model.alert) drawAlert(ctx, model.alert, now, motion);
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);

    const onClick = (e: MouseEvent) => {
      const rect = canvas.getBoundingClientRect();
      const x = ((e.clientX - rect.left) / rect.width) * W;
      const y = ((e.clientY - rect.top) / rect.height) * H;
      const hit = positions.current ? hitTest(positions.current, x, y) : null;
      if (hit) onSelect(hit);
    };
    canvas.addEventListener("click", onClick);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      canvas.removeEventListener("click", onClick);
    };
  }, [reduced, onSelect]);

  const summary = PROVIDERS.map((p) => `${p}: ${snapshot.providers[p].activity.toLowerCase()}${snapshot.providers[p].task ? ` on ${snapshot.providers[p].task}` : ""}`).join("; ");

  return (
    <section className="office" aria-label="Pixel office">
      <div className="office__stage" ref={wrapRef}>
        <canvas ref={canvasRef} className="office__canvas" role="img" aria-label={`Office view. ${summary}`} />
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
