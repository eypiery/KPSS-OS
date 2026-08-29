"use client";

import { useEffect, useRef, useState } from "react";
import type { MapMouseEvent } from "maplibre-gl";
import styles from "../cog01.module.css";
import type { MapTask as MapTaskType } from "../_lib/types";
import { useLessonMap } from "../_lib/use-lesson-map";
import { MapTeachingOverlay } from "./map-teaching-overlay";

/** design-lab/app.js `taskMap`: en-yakın-nokta doğrulaması, coğrafi (enlem düzeltmeli) mesafe ile. */
export function MapTaskCard({ task }: { task: MapTaskType }) {
  const foundRef = useRef<Set<string>>(new Set());
  const [feedback, setFeedback] = useState<{ text: string; kind: "hint" | "good" } | null>(null);
  const { containerRef, isLoaded, isPainted, isActive, isNear, map, runId } = useLessonMap(task.map);

  useEffect(() => {
    foundRef.current = new Set();
    setFeedback(null);
  }, [map]);

  useEffect(() => {
    if (!map) return;
    const handleClick = (event: MapMouseEvent) => {
      const { lng, lat } = event.lngLat;
      const nearest = task.targets
        .map((target) => {
          const dx = (lng - target.coordinates[0]) * Math.cos((lat * Math.PI) / 180);
          const dy = lat - target.coordinates[1];
          return { target, distance: Math.hypot(dx, dy) };
        })
        .sort((a, b) => a.distance - b.distance)[0];

      if (!nearest || nearest.distance > 0.8) {
        setFeedback({ kind: "hint", text: "İpucu: doğru coğrafi bölgeye yaklaş." });
        return;
      }
      foundRef.current.add(nearest.target.id);
      const count = foundRef.current.size;
      if (count >= task.needed) {
        setFeedback({ kind: "good", text: "Görev tamamlandı." });
      } else {
        setFeedback({ kind: "good", text: `${nearest.target.name} bulundu · ${count}/${task.needed}` });
      }
    };
    map.on("click", handleClick);
    return () => {
      map.off("click", handleClick);
    };
  }, [map, task.targets, task.needed]);

  const skeletonClassName = [styles.mapSkeleton, isLoaded ? styles.mapSkeletonHidden : ""].filter(Boolean).join(" ");
  const feedbackClassName = [
    styles.taskFeedback,
    feedback?.kind === "good" ? styles.taskFeedbackGood : "",
    feedback?.kind === "hint" ? styles.taskFeedbackHint : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <article className={styles.taskCard}>
      <b>HARİTA GÖREVİ</b>
      <p>{task.prompt}</p>
      <div className={styles.taskMapFrame} data-map-frame={task.map.id} data-task-map="true">
        <div ref={containerRef} style={{ position: "absolute", inset: 0 }} />
        <MapTeachingOverlay
          map={map}
          scene={task.map.scene}
          active={isPainted && isActive}
          runId={runId}
          projecting={isNear}
        />
        <div className={skeletonClassName} aria-hidden="true">
          <div className={styles.mapSkeletonPulse} />
        </div>
      </div>
      <small className={feedbackClassName}>{feedback?.text ?? ""}</small>
    </article>
  );
}
