"use client";

import { useEffect, useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { compressImageToJpeg } from "@/lib/image-compression";
import {
  deleteWrongAnswerPhoto,
  getWrongAnswerPhotoSignedUrl,
  uploadWrongAnswerPhoto,
} from "@/actions/wrong-answer-photo";

/**
 * Bölüm 6.8/15.4 (Should, RT2-14) — Yanlış Defteri foto alanı: opsiyonel
 * foto + küçük önizleme. Private bucket olduğundan önizleme her zaman kısa
 * ömürlü bir signed URL üzerinden okunur (Bölüm 12 madde 4) — `photoPath`
 * doğrudan bir <img src>'e verilmez.
 */
export function PhotoField({
  wrongAnswerId,
  initialPhotoPath,
}: {
  wrongAnswerId: string;
  initialPhotoPath: string | null;
}) {
  const [photoPath, setPhotoPath] = useState(initialPhotoPath);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isCompressing, setIsCompressing] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const uploadMutation = useMutation({ mutationFn: uploadWrongAnswerPhoto });
  const deleteMutation = useMutation({ mutationFn: deleteWrongAnswerPhoto });
  const signedUrlMutation = useMutation({ mutationFn: getWrongAnswerPhotoSignedUrl });

  useEffect(() => {
    if (!photoPath) {
      setPreviewUrl(null);
      return;
    }
    let cancelled = false;
    signedUrlMutation.mutateAsync(photoPath).then((result) => {
      if (!cancelled && result.ok) setPreviewUrl(result.data);
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- yalnızca photoPath değişince yeniden çalışmalı
  }, [photoPath]);

  async function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    setError(null);
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    setIsCompressing(true);
    try {
      const compressed = await compressImageToJpeg(file);
      const formData = new FormData();
      formData.set("wrongAnswerId", wrongAnswerId);
      formData.set("file", compressed);
      const result = await uploadMutation.mutateAsync(formData);
      if (result.ok) {
        setPhotoPath(result.data.photoPath);
      } else {
        setError(result.error);
      }
    } catch {
      setError("Foto işlenemedi.");
    } finally {
      setIsCompressing(false);
    }
  }

  async function handleRemove() {
    setError(null);
    const result = await deleteMutation.mutateAsync(wrongAnswerId);
    if (result.ok) {
      setPhotoPath(null);
    } else {
      setError(result.error);
    }
  }

  const isBusy = isCompressing || uploadMutation.isPending || deleteMutation.isPending;

  return (
    <div className="flex flex-col gap-2">
      <Label>Foto (opsiyonel)</Label>
      {previewUrl && (
        // eslint-disable-next-line @next/next/no-img-element -- private bucket signed URL, next/image optimizer'a uygun değil
        <img
          src={previewUrl}
          alt="Yanlış sorusu fotoğrafı"
          className="h-24 w-24 rounded-lg border border-[var(--app-line)] object-cover"
        />
      )}
      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="default"
          disabled={isBusy}
          onClick={() => fileInputRef.current?.click()}
          className="min-h-10 sm:min-h-9"
        >
          {isCompressing ? "Sıkıştırılıyor…" : uploadMutation.isPending ? "Yükleniyor…" : "Foto Seç"}
        </Button>
        {photoPath && (
          <Button
            type="button"
            variant="outline"
            size="default"
            disabled={isBusy}
            onClick={handleRemove}
            className="min-h-10 sm:min-h-9"
          >
            Kaldır
          </Button>
        )}
      </div>
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleFileChange}
      />
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
