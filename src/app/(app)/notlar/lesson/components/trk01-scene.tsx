"use client";

import type { ReactNode } from "react";
import { TrkScene } from "@/features/trk01/_components/trk-scene";
import type { TrkSceneCharacter } from "@/features/trk01/_lib/motion-tokens";

/**
 * Sahnenin bulunduğu "perde". Zemin tonu somuttan soyuta doğru kademelenir —
 * renk dekoratif değil, konunun kendi yolculuğunu (gerçek anlam → mecaz →
 * kalıplaşmış söz) taşır.
 */
export type Trk01Act = "dawn" | "warm" | "dusk" | "deep" | "night";

type Trk01SceneProps = {
  id: string;
  act: Trk01Act;
  /** Tam viewport yüksekliği: yalnızca ANA anlar için (açılış, GÖZ üçlemesi, refleks, kapanış). */
  full?: boolean;
  character?: TrkSceneCharacter;
  className?: string;
  children: ReactNode;
};

/**
 * Tam ekran ders sahnesi.
 *
 * `TrkScene`'in üstüne yalnızca iki şey ekler: perde tonu ve tam-viewport
 * modu. Motion sözleşmesi değişmez — sahne viewport'a girince `data-trk-state`
 * idle→run olur, geri kalanı CSS'tir (bkz. MOTION-GUIDE.md).
 */
export function Trk01Scene({ id, act, full = false, character = "beat", className, children }: Trk01SceneProps) {
  const classes = ["trk01-scene", `trk01-act-${act}`];
  if (full) classes.push("trk01-scene-full");
  if (className) classes.push(className);

  return (
    <TrkScene name={id} character={character} className={classes.join(" ")}>
      <div className="trk01-scene-body">{children}</div>
    </TrkScene>
  );
}
