"use client";

import { useEffect, useState } from "react";

/**
 * İçerik bloklarının viewport'a girişinde BİR KEREYE MAHSUS tetiklenen giriş
 * animasyonu.
 *
 * Scroll ilerlemesine bağlı DEĞİLDİR: blok görünür olduğunda tetiklenir, kendi
 * süresinde tamamlanır ve bir daha sıfırlanmaz. Kullanıcı yukarı kaydırıp geri
 * gelse bile içerik son hâlinde durur — yanıp sönme olmaz.
 */
export function useReveal() {
  const [node, setNode] = useState<HTMLElement | null>(null);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    if (!node || shown) return;

    if (typeof IntersectionObserver === "undefined") {
      setShown(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        setShown(true);
        observer.disconnect();
      },
      /*
       * Alt kenardan %12 kısıntı: blok viewport'un dibine değdiği anda değil,
       * gerçekten okunur konuma geldiğinde başlasın. Üstten kısıntı yok, çünkü
       * sayfa açılışında ekranda olan bloklar hemen görünmeli.
       */
      { threshold: 0, rootMargin: "0px 0px -12% 0px" },
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [node, shown]);

  return { setNode, shown };
}
