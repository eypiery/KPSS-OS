"use client";

import type { ReactNode } from "react";
import styles from "../cog01.module.css";
import { useReveal } from "../_lib/use-reveal";

interface RevealGroupProps {
  /** Ek DOM katmanı açmamak için mevcut kapsayıcı etiketi korunur. */
  as?: "div" | "section";
  id?: string;
  className?: string;
  children: ReactNode;
}

/**
 * Kapsayıcının DOĞRUDAN çocuklarını sırayla içeri getirir (opacity 0→1 +
 * translateY). Sarmalayıcı `div`'ler eklemek yerine mevcut kapsayıcıya sınıf
 * verildiği için sayfa düzeni, margin akışı ve grid yerleşimi değişmez;
 * kademe (stagger) CSS'te `nth-child` ile verilir.
 */
export function RevealGroup({ as = "div", id, className, children }: RevealGroupProps) {
  const { setNode, shown } = useReveal();

  const combined = [styles.revealGroup, shown ? styles.revealGroupIn : "", className]
    .filter(Boolean)
    .join(" ");

  if (as === "section") {
    return (
      <section id={id} ref={setNode} className={combined}>
        {children}
      </section>
    );
  }

  return (
    <div id={id} ref={setNode} className={combined}>
      {children}
    </div>
  );
}
