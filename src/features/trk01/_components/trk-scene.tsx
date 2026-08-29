"use client";

import type { CSSProperties, ReactNode } from "react";
import { TRK_SCENE_TIMING, type TrkSceneCharacter } from "../_lib/motion-tokens";
import { useSceneMotion } from "../_lib/use-scene-motion";

interface TrkSceneProps {
  /** Sahne kimliği — mevcut `data-trk01-scene` sözleşmesiyle aynı kalır. */
  name: string;
  /** Sahnenin motion karakteri; süre ve kademeyi belirler. */
  character: TrkSceneCharacter;
  className?: string;
  children: ReactNode;
}

/**
 * Bir motion sahnesi.
 *
 * Tek işi vardır: viewport'a girişte `data-trk-state`i `idle → run` yapmak ve
 * karakterine göre `--trk-dur` / `--trk-stagger` değişkenlerini basmak. Geri
 * kalan her şey CSS'tedir; bu bileşen hiçbir öğenin stilini elle yazmaz.
 *
 * Yeni bir sahne eklemek için bu bileşeni sarmalayıp içindeki öğelere
 * `data-trk-motion` + `data-trk-step` vermek yeterlidir — bkz. MOTION-GUIDE.md.
 */
export function TrkScene({ name, character, className, children }: TrkSceneProps) {
  const { setNode, state } = useSceneMotion();
  const timing = TRK_SCENE_TIMING[character];

  return (
    <section
      ref={setNode}
      className={className}
      data-trk01-scene={name}
      data-trk-scene={name}
      data-trk-character={character}
      data-trk-state={state}
      style={
        {
          "--trk-dur": `${timing.duration}ms`,
          "--trk-stagger": `${timing.stagger}ms`,
        } as CSSProperties
      }
    >
      {children}
    </section>
  );
}
