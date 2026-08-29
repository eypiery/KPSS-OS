"use client";

import styles from "../cog01.module.css";
import type { LessonMapConfig } from "../_lib/types";
import { useLessonMap } from "../_lib/use-lesson-map";
import { MapTeachingOverlay } from "./map-teaching-overlay";

interface LessonMapProps {
  config: LessonMapConfig;
  className?: string;
}

export function LessonMap({ config, className }: LessonMapProps) {
  const { containerRef, map, isLoaded, isPainted, isActive, isNear, hasAnimation, runId, userInitiated, replay } =
    useLessonMap(config);

  const frameClassName = [styles.mapFrame, className].filter(Boolean).join(" ");
  const skeletonClassName = [styles.mapSkeleton, isLoaded ? styles.mapSkeletonHidden : ""].filter(Boolean).join(" ");

  return (
    <div className={frameClassName} data-map-frame={config.id}>
      <div ref={containerRef} style={{ position: "absolute", inset: 0 }} />
      {/*
        `active` = GÖRÜNÜR + BOYANMIŞ. Öğretim katmanı bunu yalnızca başlangıç
        tetiği olarak kullanır; sekans başladıktan sonra scroll'dan bağımsız akar.
      */}
      <MapTeachingOverlay
        map={map}
        scene={config.scene}
        active={isPainted && isActive}
        runId={runId}
        userInitiated={userInitiated}
        projecting={isNear}
      />
      <div className={skeletonClassName} aria-hidden="true">
        <div className={styles.mapSkeletonPulse} />
      </div>
      {hasAnimation && isLoaded && (
        <button type="button" className={styles.replayButton} onClick={replay}>
          Animasyonu tekrar oynat
        </button>
      )}
    </div>
  );
}
