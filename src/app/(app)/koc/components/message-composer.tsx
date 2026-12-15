"use client";

import { useState, useRef, useEffect, type ChangeEvent, type KeyboardEvent } from "react";
import { Send, Image as ImageIcon, X, Loader2, AlertCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { MAX_AI_MESSAGE_LENGTH } from "@/application/input-limits";

type MessageComposerProps = {
  onSend: (message: string, imageDataUrl?: string) => Promise<void>;
  isPending: boolean;
  externalPromptText?: string;
  onClearExternalPrompt?: () => void;
};

const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

export function MessageComposer({
  onSend,
  isPending,
  externalPromptText,
  onClearExternalPrompt,
}: MessageComposerProps) {
  const [text, setText] = useState("");
  const [imageDataUrl, setImageDataUrl] = useState<string | null>(null);
  const [imageError, setImageError] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Dışarıdan (quick prompt veya at-risk topic tıklaması) metin geldiğinde textarea'ya yaz ve odaklan
  useEffect(() => {
    if (externalPromptText) {
      setText(externalPromptText);
      onClearExternalPrompt?.();
      setTimeout(() => {
        if (textareaRef.current) {
          textareaRef.current.focus();
          adjustTextareaHeight(textareaRef.current);
        }
      }, 50);
    }
  }, [externalPromptText, onClearExternalPrompt]);

  // Textarea yüksekliğini içeriğe göre otomatik ayarla
  const adjustTextareaHeight = (el: HTMLTextAreaElement) => {
    el.style.height = "auto";
    const newHeight = Math.min(el.scrollHeight, 180);
    el.style.height = `${Math.max(newHeight, 44)}px`;
  };

  const handleTextChange = (e: ChangeEvent<HTMLTextAreaElement>) => {
    const val = e.target.value;
    if (val.length <= MAX_AI_MESSAGE_LENGTH) {
      setText(val);
      adjustTextareaHeight(e.target);
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const handleImageSelect = (e: ChangeEvent<HTMLInputElement>) => {
    setImageError(null);
    const file = e.target.files?.[0];
    if (!file) return;

    if (!["image/jpeg", "image/png", "image/jpg"].includes(file.type)) {
      setImageError("Yalnızca JPG veya PNG formatında görsel yükleyebilirsiniz.");
      return;
    }

    if (file.size > MAX_IMAGE_SIZE_BYTES) {
      setImageError("Görsel boyutu 5 MB'dan küçük olmalıdır.");
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result as string;
      setImageDataUrl(result);
    };
    reader.onerror = () => {
      setImageError("Görsel okunamadı, lütfen tekrar deneyin.");
    };
    reader.readAsDataURL(file);

    // Dosya seçimini sıfırla (aynı dosyayı tekrar seçebilmek için)
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const handleRemoveImage = () => {
    setImageDataUrl(null);
    setImageError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const handleSubmit = async () => {
    const trimmed = text.trim();
    if (!trimmed || isPending) return;

    const currentText = trimmed;
    const currentImage = imageDataUrl ?? undefined;

    // Gönderim başarılı olursa temizle; hata durumunda dış katman koruyabilir
    setText("");
    setImageDataUrl(null);
    setImageError(null);
    if (textareaRef.current) {
      textareaRef.current.style.height = "44px";
    }

    try {
      await onSend(currentText, currentImage);
    } catch {
      // Hata durumunda metni geri yükle
      setText(currentText);
      if (currentImage) setImageDataUrl(currentImage);
    }
  };

  const charCount = text.length;
  const isOverLimit = charCount > MAX_AI_MESSAGE_LENGTH;
  const canSubmit = text.trim().length > 0 && !isPending && !isOverLimit;

  return (
    <div className="relative border-t border-[var(--app-line)] bg-[var(--app-surface)] p-3 md:p-4">
      <div className="mx-auto max-w-4xl space-y-2">
        {/* Görsel Hata Uyarısı */}
        {imageError && (
          <div
            role="alert"
            className="flex items-center gap-2 rounded-lg border border-destructive/30 bg-[var(--app-surface-subtle)] px-3 py-1.5 text-xs text-destructive"
          >
            <AlertCircle className="size-3.5 shrink-0" aria-hidden="true" />
            <span>{imageError}</span>
            <button
              type="button"
              onClick={() => setImageError(null)}
              className="ml-auto flex size-9 shrink-0 items-center justify-center rounded-md text-destructive hover:bg-destructive/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)] sm:size-7"
              aria-label="Uyarıyı kapat"
            >
              <X className="size-3.5" aria-hidden="true" />
            </button>
          </div>
        )}

        {/* Görsel Önizleme Kartı */}
        {imageDataUrl && (
          <div className="flex w-fit items-center gap-3 rounded-xl border border-[var(--app-line)] bg-[var(--app-surface-subtle)] p-2">
            <div className="relative size-12 overflow-hidden rounded-lg border border-[var(--app-line)] bg-[var(--app-surface)]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={imageDataUrl}
                alt="Eklenen soru görseli"
                className="size-full object-cover"
              />
            </div>
            <div className="flex flex-col pr-2 text-left">
              <span className="text-xs font-medium text-foreground">Soru görseli eklendi</span>
              <span className="text-xs text-muted-foreground">Analiz için hazır</span>
            </div>
            <button
              type="button"
              onClick={handleRemoveImage}
              className="flex size-9 shrink-0 items-center justify-center rounded-full bg-[var(--app-surface)] text-foreground transition-colors hover:bg-destructive/10 hover:text-destructive focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)] sm:size-7"
              aria-label="Görseli kaldır"
            >
              <X className="size-3.5" aria-hidden="true" />
            </button>
          </div>
        )}

        {/* Composer Input Area */}
        <div className="relative flex items-end gap-2 rounded-2xl border border-[var(--input)] bg-[var(--app-surface)] p-1.5 transition-colors focus-within:border-[var(--section-accent)]">
          {/* Hidden File Input */}
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/jpg"
            className="hidden"
            onChange={handleImageSelect}
            aria-label="Soru fotoğrafı yükle"
          />

          {/* Attach Image Button */}
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={isPending}
            className="flex size-10 shrink-0 items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-[var(--app-hover)] hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)] disabled:opacity-50 sm:size-9"
            aria-label="Soru görseli ekle"
            title="Soru görseli ekle (JPG/PNG)"
          >
            <ImageIcon className="size-4" aria-hidden="true" />
          </button>

          {/* Multiline Textarea */}
          <textarea
            ref={textareaRef}
            value={text}
            onChange={handleTextChange}
            onKeyDown={handleKeyDown}
            disabled={isPending}
            placeholder="Koçuna bir şey sor… (Shift + Enter ile yeni satır)"
            rows={1}
            aria-label="Koçuna mesaj yaz"
            className="min-h-[40px] max-h-[180px] flex-1 resize-none rounded-lg bg-transparent px-2 py-2 text-base leading-relaxed text-foreground placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--ring)] md:text-sm"
          />

          {/* Character counter & Send button */}
          <div className="flex shrink-0 items-center gap-2 pr-0.5 pb-0.5">
            {charCount > 1500 && (
              <span
                className={cn(
                  "font-mono text-xs tabular-nums",
                  isOverLimit ? "font-bold text-destructive" : "text-muted-foreground",
                )}
              >
                {charCount}/{MAX_AI_MESSAGE_LENGTH}
              </span>
            )}

            <Button
              type="button"
              size="sm"
              onClick={handleSubmit}
              disabled={!canSubmit}
              data-primary-action
              aria-label="Mesajı gönder"
              className={cn(
                "size-10 rounded-xl p-0 transition-colors sm:size-9",
                canSubmit
                  ? "bg-[var(--section-accent)] text-[var(--primary-foreground)] hover:opacity-90"
                  : "bg-[var(--app-surface-subtle)] text-muted-foreground",
              )}
            >
              {isPending ? (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <Send className="size-4" aria-hidden="true" />
              )}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
