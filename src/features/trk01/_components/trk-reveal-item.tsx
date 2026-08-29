"use client";

import type { ElementType, ReactNode } from "react";
import { useSceneMotion } from "../_lib/use-scene-motion";

interface TrkRevealItemProps {
  as?: ElementType;
  className?: string;
  children: ReactNode;
}

/**
 * Sahne İÇİNDE kendi başına tetiklenen küçük birim (ör. tek bir workbook kartı).
 *
 * Neden ayrı bir attribute (`data-trk-item-*`) kullanıyor: sahne kuralı
 * `[data-trk-state="run"] [data-trk-motion]` herhangi bir atayı eşlediği için,
 * sahne içinde iç içe bir sahne kurulamaz — dış sahne çalıştığı anda içerideki
 * her şey de açılırdı. Ayrı isim alanı sayesinde uzun listelerde her öğe kendi
 * sırası geldiğinde gelir; kullanıcı listeyi görmeden animasyon bitmez.
 */
export function TrkRevealItem({ as, className, children }: TrkRevealItemProps) {
  const { setNode, state } = useSceneMotion();
  const Tag = as ?? "div";

  return (
    <Tag ref={setNode} className={className} data-trk-item-state={state}>
      {children}
    </Tag>
  );
}
