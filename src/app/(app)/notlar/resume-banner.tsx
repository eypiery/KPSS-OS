"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Card, CardContent } from "@/components/ui/card";
import { readProgress, type ReadingProgress } from "./reading-progress-storage";

/**
 * "Kaldığın yerden devam et" bandı. Sunucu tarafında bilinemez (localStorage
 * istemciye özel) — bu yüzden yalnızca mount sonrası, varsa render edilir.
 * Otomatik yönlendirme yapılmaz (kullanıcı bilinçli tıklar); stale bir
 * konu silinmişse tıklayınca zaten global not-found.tsx devreye girer.
 */
export function ResumeBanner() {
  const [progress, setProgress] = useState<ReadingProgress | null>(null);

  useEffect(() => {
    setProgress(readProgress());
  }, []);

  if (!progress) return null;

  return (
    <Card size="sm">
      <CardContent>
        <Link
          href={`/notlar/${progress.dersSlug}/${progress.konuSlug}`}
          className="text-sm underline underline-offset-2"
        >
          Kaldığın yerden devam et →
        </Link>
      </CardContent>
    </Card>
  );
}
