"use client";

/**
 * Kutlama parçacıkları — bağımlılıksız, sınırlı, kendi kendini durduran.
 *
 * NEDEN KÜTÜPHANE YOK: tek kullanımlık bir efekt için bundle'a paket eklemek
 * (görev kısıtı: "gereksiz ağır animasyon kütüphanesi ekleme") bu efektin
 * değerinden pahalı. ~90 satır canvas kodu aynı işi yapar.
 *
 * NEREDE ÇALIŞIR: yalnızca uzun kombo eşiği ve kusursuz tur. HER doğru
 * cevapta konfeti atılmaz — o zaman kutlama anlamını yitirir.
 */

type Particle = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rotation: number;
  spin: number;
  size: number;
  color: string;
  life: number;
};

const GRAVITY = 0.16;
const DRAG = 0.992;
const MAX_LIFE = 150;

export type CelebrateOptions = {
  /** Parçacık sayısı — üst sınır bilinçli olarak düşük (performans). */
  count?: number;
  /** Yayılımın başlangıç noktası (0–1 aralığında, canvas oranı). */
  originY?: number;
  colors?: string[];
};

/**
 * Verilen canvas üzerinde tek seferlik bir patlama çalıştırır.
 * Temizleyici döndürür; bileşen sökülürse animasyon anında durur.
 */
export function celebrate(canvas: HTMLCanvasElement, options: CelebrateOptions = {}): () => void {
  const context = canvas.getContext("2d");
  if (!context) return () => {};

  const { count = 90, originY = 0.32, colors = ["#d6ec63", "#8a9f22", "#55d69b", "#f2b84b"] } = options;

  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  context.scale(dpr, dpr);

  const particles: Particle[] = Array.from({ length: count }, () => {
    const angle = -Math.PI / 2 + (Math.random() - 0.5) * 2.1;
    const speed = 6 + Math.random() * 7;
    return {
      x: width / 2 + (Math.random() - 0.5) * width * 0.3,
      y: height * originY,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      rotation: Math.random() * Math.PI,
      spin: (Math.random() - 0.5) * 0.3,
      size: 5 + Math.random() * 5,
      color: colors[Math.floor(Math.random() * colors.length)],
      life: 0,
    };
  });

  let frame = 0;
  let stopped = false;

  const render = () => {
    if (stopped) return;
    context.clearRect(0, 0, width, height);

    let alive = 0;
    for (const particle of particles) {
      if (particle.life > MAX_LIFE) continue;
      alive += 1;

      particle.life += 1;
      particle.vy += GRAVITY;
      particle.vx *= DRAG;
      particle.x += particle.vx;
      particle.y += particle.vy;
      particle.rotation += particle.spin;

      context.save();
      context.globalAlpha = Math.max(0, 1 - particle.life / MAX_LIFE);
      context.translate(particle.x, particle.y);
      context.rotate(particle.rotation);
      context.fillStyle = particle.color;
      context.fillRect(-particle.size / 2, -particle.size / 4, particle.size, particle.size / 2);
      context.restore();
    }

    if (alive === 0) {
      context.clearRect(0, 0, width, height);
      return;
    }
    frame = requestAnimationFrame(render);
  };

  frame = requestAnimationFrame(render);

  return () => {
    stopped = true;
    cancelAnimationFrame(frame);
    context.clearRect(0, 0, width, height);
  };
}
