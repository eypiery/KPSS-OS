"use client";

import { useEffect, useRef } from "react";
import { Sparkles, User, ArrowUp, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import type { AiCoachMessage } from "@/application/ai/types";

type ChatStreamProps = {
  messages: AiCoachMessage[];
  isPending: boolean;
  hasMore: boolean;
  isLoadingMore: boolean;
  onLoadMore: () => void;
};

/**
 * Güvenli ve temiz Markdown-benzeri biçimlendirici.
 * Raw HTML kullanmaz, React düğümlerine güvenle ayrıştırır.
 */
function SafeFormattedText({ content }: { content: string }) {
  const lines = content.split("\n");

  return (
    <div className="space-y-2 text-sm leading-relaxed font-normal text-foreground">
      {lines.map((line, index) => {
        const trimmed = line.trim();

        if (!trimmed) {
          return <div key={index} className="h-1.5" />;
        }

        // H3 veya H2 Başlık
        if (trimmed.startsWith("### ") || trimmed.startsWith("## ")) {
          const headerText = trimmed.replace(/^#{2,3}\s+/, "");
          return (
            <h3
              key={index}
              className="mt-3.5 mb-1.5 flex items-center gap-1.5 font-heading text-sm font-semibold tracking-tight text-foreground"
            >
              <span className="size-1.5 shrink-0 rounded-full bg-[var(--section-accent)]" aria-hidden="true" />
              {parseInlineFormatting(headerText)}
            </h3>
          );
        }

        // Sırasız Liste (- veya *)
        if (/^[-*]\s+/.test(trimmed)) {
          const listText = trimmed.replace(/^[-*]\s+/, "");
          return (
            <div key={index} className="flex items-start gap-2 pl-2 text-sm">
              <span className="mt-2 size-1.5 shrink-0 rounded-full bg-[var(--section-accent)]" aria-hidden="true" />
              <span className="flex-1">{parseInlineFormatting(listText)}</span>
            </div>
          );
        }

        // Sıralı Liste (1. 2. vb.)
        const numMatch = trimmed.match(/^(\d+)\.\s+(.*)/);
        if (numMatch) {
          const num = numMatch[1];
          const listText = numMatch[2];
          return (
            <div key={index} className="flex items-start gap-2 pl-2 text-sm">
              <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-[var(--app-surface-subtle)] text-xs font-semibold text-foreground tabular-nums">
                {num}
              </span>
              <span className="flex-1">{parseInlineFormatting(listText)}</span>
            </div>
          );
        }

        // Alıntı veya Vurgu Kutusu (> )
        if (trimmed.startsWith("> ")) {
          const quoteText = trimmed.replace(/^>\s+/, "");
          return (
            <div
              key={index}
              className="my-2 rounded-lg border-l-2 border-[var(--section-accent)] bg-[var(--app-surface-subtle)] px-3 py-2 text-xs leading-relaxed text-foreground"
            >
              {parseInlineFormatting(quoteText)}
            </div>
          );
        }

        // Normal paragraf
        return (
          <p key={index} className="text-sm leading-relaxed">
            {parseInlineFormatting(line)}
          </p>
        );
      })}
    </div>
  );
}

/**
 * Satır içi kalın (**metin**) ve kod (`kod`) ifadelerini güvenle ayrıştırır.
 */
function parseInlineFormatting(text: string) {
  // Parçala: **kalın** ve `kod`
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);

  return parts.map((part, i) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return (
        <strong key={i} className="font-semibold text-foreground">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("`") && part.endsWith("`")) {
      return (
        <code
          key={i}
          className="rounded bg-[var(--app-surface-subtle)] px-1.5 py-0.5 font-mono text-xs text-[var(--section-accent)] border border-[var(--app-line)]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return part;
  });
}

function formatMessageTime(dateInput: Date | string): string {
  const date = new Date(dateInput);
  return date.toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" });
}

export function ChatStream({
  messages,
  isPending,
  hasMore,
  isLoadingMore,
  onLoadMore,
}: ChatStreamProps) {
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const bottomAnchorRef = useRef<HTMLDivElement>(null);
  const prevScrollHeightRef = useRef<number>(0);
  const isNearBottomRef = useRef<boolean>(true);

  // Scroll durumunu izle (kullanıcı yukarı kaydırdıysa otomatik aşağı çekme)
  const handleScroll = () => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const threshold = 120;
    const distanceToBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    isNearBottomRef.current = distanceToBottom < threshold;
  };

  // Yeni mesaj geldiğinde eğer kullanıcı aşağıdaysa yumuşak kaydır
  useEffect(() => {
    if (isNearBottomRef.current) {
      const reduced =
        typeof window !== "undefined" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      bottomAnchorRef.current?.scrollIntoView({ behavior: reduced ? "auto" : "smooth" });
    }
  }, [messages.length, isPending]);

  // Eski mesajlar yüklendiğinde mevcut scroll pozisyonunu koru
  const handleLoadMoreClick = () => {
    const el = scrollContainerRef.current;
    if (el) {
      prevScrollHeightRef.current = el.scrollHeight;
    }
    onLoadMore();
  };

  useEffect(() => {
    const el = scrollContainerRef.current;
    if (el && prevScrollHeightRef.current > 0) {
      const newScrollHeight = el.scrollHeight;
      el.scrollTop = newScrollHeight - prevScrollHeightRef.current;
      prevScrollHeightRef.current = 0;
    }
  }, [messages]);

  return (
    <div
      ref={scrollContainerRef}
      onScroll={handleScroll}
      className="flex-1 space-y-5 overflow-y-auto px-4 py-5 md:px-8"
    >
      {/* Keyset Pagination Load More Button */}
      {hasMore && (
        <div className="flex justify-center pt-1 pb-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={handleLoadMoreClick}
            disabled={isLoadingMore}
            className="min-h-10 gap-1.5 rounded-full border-[var(--app-line)] bg-[var(--app-surface)] px-4 text-xs font-medium hover:bg-[var(--app-hover)] sm:min-h-9"
          >
            {isLoadingMore ? (
              <>
                <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                <span>Mesajlar yükleniyor...</span>
              </>
            ) : (
              <>
                <ArrowUp className="size-3.5" aria-hidden="true" />
                <span>Daha eski mesajları göster</span>
              </>
            )}
          </Button>
        </div>
      )}

      {/* Messages */}
      {messages.map((message) => {
        const isUser = message.role === "user";

        return (
          <div
            key={message.id}
            className={cn(
              "flex gap-3 text-left transition-opacity duration-200",
              isUser ? "justify-end" : "justify-start",
            )}
          >
            {/* Assistant Avatar */}
            {!isUser && (
              <div className="mt-0.5 flex size-8 shrink-0 select-none items-center justify-center rounded-lg bg-[var(--section-accent)] text-[var(--primary-foreground)]">
                <Sparkles className="size-4" aria-hidden="true" />
              </div>
            )}

            {/* Message Body */}
            <div
              className={cn(
                "group relative max-w-[85%] rounded-2xl border p-4 md:max-w-[78%]",
                isUser
                  ? "border-[color-mix(in_srgb,var(--section-accent)_30%,var(--app-line))] bg-[color-mix(in_srgb,var(--section-accent)_10%,var(--app-surface))] text-foreground"
                  : "border-[var(--app-line)] bg-[var(--app-surface)] text-foreground",
              )}
            >
              {/* Header inside bubble */}
              <div className="mb-1.5 flex items-center justify-between gap-3 border-b border-[var(--app-soft-line)] pb-1 text-xs text-muted-foreground">
                <span className="font-medium text-foreground">
                  {isUser ? "Sen" : "AI Koç"}
                </span>
                <span className="tabular-nums">{formatMessageTime(message.createdAt)}</span>
              </div>

              {/* Message Content */}
              <SafeFormattedText content={message.content} />
            </div>

            {/* User Avatar */}
            {isUser && (
              <div className="mt-0.5 flex size-8 shrink-0 select-none items-center justify-center rounded-lg border border-[var(--app-line)] bg-[var(--app-surface-subtle)] text-foreground">
                <User className="size-4" aria-hidden="true" />
              </div>
            )}
          </div>
        );
      })}

      {/* AI Thinking State */}
      {isPending && (
        <div className="flex items-start gap-3" role="status" aria-live="polite">
          <div className="flex size-8 shrink-0 select-none items-center justify-center rounded-lg bg-[var(--section-accent)] text-[var(--primary-foreground)]">
            <Sparkles className="size-4" aria-hidden="true" />
          </div>
          <div className="flex items-center gap-2.5 rounded-2xl border border-[var(--app-line)] bg-[var(--app-surface)] px-4 py-3 text-xs text-foreground">
            <Loader2 className="size-3.5 animate-spin text-[var(--section-accent)]" aria-hidden="true" />
            <span className="font-medium">
              Çalışma verilerin inceleniyor...
            </span>
          </div>
        </div>
      )}

      {/* Bottom anchor for auto-scroll */}
      <div ref={bottomAnchorRef} className="h-px" />
    </div>
  );
}
