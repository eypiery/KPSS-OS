"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { exportDataJson } from "@/actions/data-export";
import { importDataJson } from "@/actions/data-import";

/**
 * Bölüm 6.13/21.2 (RT2-01) — tek tık JSON dışa/içe aktarım. İçe aktarım
 * yalnızca tamamen boş bir hesapta çalışır (kullanıcı onaylı güvenlik kararı,
 * bkz. `data-import.ts`); mevcut veri asla üzerine yazılmaz.
 */
export function ExportImportForm() {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState<string | null>(null);

  const exportMutation = useMutation({ mutationFn: exportDataJson });
  const importMutation = useMutation({ mutationFn: importDataJson });

  async function handleExport() {
    setMessage(null);
    const result = await exportMutation.mutateAsync();
    if (!result.ok) {
      setMessage(result.error);
      return;
    }
    const blob = new Blob([JSON.stringify(result.data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `kpss-os-yedek-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setMessage("Dışa aktarıldı.");
  }

  async function handleImportFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    setMessage(null);
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const result = await importMutation.mutateAsync(parsed);
      if (result.ok) {
        setMessage("İçe aktarıldı.");
        router.refresh();
      } else {
        setMessage(result.error);
      }
    } catch {
      setMessage("Dosya okunamadı — geçerli bir JSON yedeği seçin.");
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" onClick={handleExport} disabled={exportMutation.isPending}>
          {exportMutation.isPending ? "Dışa aktarılıyor…" : "Dışa Aktar (JSON)"}
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={() => fileInputRef.current?.click()}
          disabled={importMutation.isPending}
        >
          {importMutation.isPending ? "İçe aktarılıyor…" : "İçe Aktar (JSON)"}
        </Button>
        <input
          ref={fileInputRef}
          type="file"
          accept="application/json"
          className="hidden"
          onChange={handleImportFileChange}
        />
      </div>
      <p className="text-xs text-muted-foreground">
        İçe aktarım yalnızca tamamen boş bir hesapta çalışır; mevcut veri asla silinmez veya üzerine
        yazılmaz.
      </p>
      {message && <span className="text-sm text-muted-foreground">{message}</span>}
    </div>
  );
}
