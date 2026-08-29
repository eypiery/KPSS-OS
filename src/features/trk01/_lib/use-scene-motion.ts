"use client";

import { useEffect, useState } from "react";
import { TRK_REVEAL_ROOT_MARGIN, TRK_REVEAL_THRESHOLD, TRK_SKIP_AHEAD_PX } from "./motion-tokens";

/**
 * Sahne durumu. CSS bu üç değere göre karar verir:
 *
 *   idle → başlangıç karesi (gizli / kırpılmış / çizilmemiş)
 *   run  → giriş animasyonu oynuyor (transition açık)
 *   done → son kare, ANINDA (transition kapalı)
 *
 * `done`, "kaçırılmış" sahneler içindir: kullanıcı hızlıca aşağı kaydırıp bir
 * sahneyi hiç görmeden geçtiyse, geri döndüğünde 10 animasyonun aynı anda
 * patlaması yerine sahne doğrudan son karesinde bulunur. Bilgi kaybolmaz.
 */
export type TrkSceneState = "idle" | "run" | "done";

interface UseSceneMotionResult {
  /** Sahne köküne bağlanacak callback ref. */
  setNode: (node: HTMLElement | null) => void;
  state: TrkSceneState;
}

/**
 * Bir sahnenin giriş animasyonunu viewport'a girişte BİR KEZ tetikler.
 *
 * ÖNEMLİ: burada scroll pozisyonu okunmaz, `scroll` olayı dinlenmez, rAF
 * döngüsü kurulmaz. IntersectionObserver yalnızca "başla" der; animasyonun
 * kendisi CSS transition'ıdır ve bir kez başladıktan sonra scroll'dan tamamen
 * bağımsız olarak kendi süresinde tamamlanır. Kullanıcı tekeri bıraksa bile
 * sahne yarıda kalmaz.
 */
export function useSceneMotion(): UseSceneMotionResult {
  const [node, setNode] = useState<HTMLElement | null>(null);
  const [state, setState] = useState<TrkSceneState>("idle");

  useEffect(() => {
    if (!node || state !== "idle") return;

    if (typeof IntersectionObserver === "undefined") {
      setState("done");
      return;
    }

    // Sayfa ortadan açıldıysa (geri navigasyon, #hash) üstte kalan sahneleri
    // oynatmanın anlamı yok; doğrudan son kareye al.
    if (node.getBoundingClientRect().bottom < -TRK_SKIP_AHEAD_PX) {
      setState("done");
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setState("run");
            observer.disconnect();
            return;
          }
          // Hızlı scroll: sahne görünmeden yukarıda kaldı → animasyonsuz final.
          if (entry.boundingClientRect.bottom < -TRK_SKIP_AHEAD_PX) {
            setState("done");
            observer.disconnect();
            return;
          }
        }
      },
      { threshold: TRK_REVEAL_THRESHOLD, rootMargin: TRK_REVEAL_ROOT_MARGIN },
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [node, state]);

  /*
   * `prefers-reduced-motion` BURADA ele alınmaz — bilinçli bir değişiklik.
   *
   * Önceki sürüm bu durumda sahneyi doğrudan "done"a zorluyordu, yani hareket
   * azaltılmış sistemlerde sayfa TAMAMEN durağan açılıyordu (ölçüldü: içerik
   * hiç belirmiyor, doğrudan son karede duruyor). Oysa "reduced" ≠ "none":
   * vestibüler rahatsızlığı tetikleyen şey büyük KONUM değişiklikleridir,
   * yumuşak bir opaklık geçişi değil.
   *
   * Yeni davranış: durum makinesi her koşulda idle→run çalışır; hareketin
   * NE KADARI oynayacağına CSS karar verir (bkz. globals.css "hareket
   * azaltıldığında" bloğu): transform/clip-path iptal edilir, yalnızca
   * opaklık geçişi kalır.
   */
  return { setNode, state };
}
