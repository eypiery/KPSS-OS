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
    <div className="relative border-t border-[var(--app-line)] bg-[var(--app-surface)]/95 p-3 md:p-4 backdrop-blur-md">
      <div className="mx-auto max-w-4xl space-y-2">
        {/* Görsel Hata Uyarısı */}
        {imageError && (
          <div className="flex items-center gap-2 rounded-lg bg-destructive/10 px-3 py-1.5 text-xs text-destructive">
            <AlertCircle className="size-3.5 shrink-0" />
            <span>{imageError}</span>
            <button
              type="button"
              onClick={() => setImageError(null)}
              className="ml-auto text-destructive/70 hover:text-destructive"
              aria-label="Uyarıyı kapat"
            >
              <X className="size-3" />
            </button>
          </div>
        )}

        {/* Görsel Önizleme Kartı */}
        {imageDataUrl && (
          <div className="flex items-center gap-3 rounded-xl border border-[var(--app-line)] bg-[var(--app-surface-subtle)] p-2 w-fit animate-in fade-in-50">
            <div className="relative size-12 overflow-hidden rounded-lg border border-[var(--app-line)] bg-black/40">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={imageDataUrl}
                alt="Eklenen soru görseli"
                className="size-full object-cover"
              />
            </div>
            <div className="flex flex-col text-left pr-2">
              <span className="text-xs font-medium text-foreground">Soru görseli eklendi</span>
              <span className="text-[10px] text-muted-foreground">Analiz için hazır</span>
            </div>
            <button
              type="button"
              onClick={handleRemoveImage}
              className="flex size-6 items-center justify-center rounded-full bg-[var(--app-surface)] text-muted-foreground hover:bg-destructive/10 hover:text-destructive transition-colors"
              aria-label="Görseli kaldır"
            >
              <X className="size-3.5" />
            </button>
          </div>
        )}

        {/* Composer Input Area */}
        <div className="relative flex items-end gap-2 rounded-2xl border border-[var(--app-line)] bg-[var(--app-surface)] p-1.5 shadow-sm focus-within:border-[var(--section-accent)] focus-within:ring-2 focus-within:ring-[var(--section-accent)]/20 transition-all">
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
            className="flex size-9 shrink-0 items-center justify-center rounded-xl text-muted-foreground hover:bg-[var(--app-surface-subtle)] hover:text-foreground transition-colors disabled:opacity-50"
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
            className="flex-1 resize-none bg-transparent px-2 py-2 text-xs md:text-sm text-foreground placeholder:text-muted-foreground/60 focus-visible:outline-none min-h-[40px] max-h-[180px] leading-relaxed"
          />

          {/* Character counter & Send button */}
          <div className="flex items-center gap-2 pb-0.5 pr-1 shrink-0">
            {charCount > 1500 && (
              <span
                className={cn(
                  "text-[10px] tabular-nums font-mono",
                  isOverLimit ? "text-destructive font-bold" : "text-muted-foreground",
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
              aria-label="Mesajı gönder"
              className={cn(
                "size-9 rounded-xl p-0 transition-all",
                canSubmit
                  ? "bg-[var(--section-accent)] text-black hover:opacity-90 shadow-sm"
                  : "bg-[var(--app-surface-subtle)] text-muted-foreground/50",
              )}
            >
              {isPending ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Send className="size-4" />
              )}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
