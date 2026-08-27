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
    <div className="space-y-2 leading-relaxed text-sm text-foreground/90 font-normal">
      {lines.map((line, index) => {
        const trimmed = line.trim();

        if (!trimmed) {
          return <div key={index} className="h-1.5" />;
        }

        // H3 veya H2 Başlık
        if (trimmed.startsWith("### ") || trimmed.startsWith("## ")) {
          const headerText = trimmed.replace(/^#{2,3}\s+/, "");
          return (
            <h4
              key={index}
              className="mt-3.5 mb-1.5 text-sm font-bold text-foreground tracking-tight flex items-center gap-1.5"
            >
              <span className="size-1.5 rounded-full bg-[var(--section-accent)]" />
              {parseInlineFormatting(headerText)}
            </h4>
          );
        }

        // Sırasız Liste (- veya *)
        if (/^[-*]\s+/.test(trimmed)) {
          const listText = trimmed.replace(/^[-*]\s+/, "");
          return (
            <div key={index} className="flex items-start gap-2 pl-2 text-xs md:text-sm">
              <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-[var(--section-accent)]/80" />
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
            <div key={index} className="flex items-start gap-2 pl-2 text-xs md:text-sm">
              <span className="mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full bg-[var(--app-surface-subtle)] text-[10px] font-semibold text-muted-foreground tabular-nums">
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
              className="my-2 rounded-lg border-l-2 border-[var(--section-accent)] bg-[color-mix(in_srgb,var(--section-accent)_6%,var(--app-surface))] px-3 py-2 text-xs text-foreground/90 italic"
            >
              {parseInlineFormatting(quoteText)}
            </div>
          );
        }

        // Normal paragraf
        return (
          <p key={index} className="text-xs md:text-sm leading-relaxed">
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
      bottomAnchorRef.current?.scrollIntoView({ behavior: "smooth" });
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
      className="flex-1 overflow-y-auto px-4 py-6 md:px-8 space-y-6"
    >
      {/* Keyset Pagination Load More Button */}
      {hasMore && (
        <div className="flex justify-center pt-1 pb-3">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={handleLoadMoreClick}
            disabled={isLoadingMore}
            className="h-8 gap-1.5 rounded-full border-[var(--app-line)] bg-[var(--app-surface)] px-4 text-xs font-medium hover:bg-[var(--app-hover)]"
          >
            {isLoadingMore ? (
              <>
                <Loader2 className="size-3.5 animate-spin" />
                <span>Mesajlar yükleniyor...</span>
              </>
            ) : (
              <>
                <ArrowUp className="size-3.5" />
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
              <div className="flex size-8 shrink-0 select-none items-center justify-center rounded-xl bg-gradient-to-tr from-[var(--section-accent)] to-[var(--section-accent-2)] text-black font-bold shadow-sm ring-1 ring-[var(--section-accent)]/30 mt-0.5">
                <Sparkles className="size-4 text-white" aria-hidden="true" />
              </div>
            )}

            {/* Message Body */}
            <div
              className={cn(
                "group relative max-w-[85%] md:max-w-[78%] rounded-2xl p-4 shadow-sm",
                isUser
                  ? "bg-[color-mix(in_srgb,var(--section-accent)_15%,var(--app-surface))] border border-[color-mix(in_srgb,var(--section-accent)_25%,transparent)] text-foreground"
                  : "bg-[var(--app-surface)] border border-[var(--app-line)] text-foreground",
              )}
            >
              {/* Header inside bubble for assistant */}
              <div className="flex items-center justify-between gap-3 mb-1.5 border-b border-border/20 pb-1 text-[11px] text-muted-foreground/70">
                <span className="font-medium text-foreground/80">
                  {isUser ? "Sen" : "AI Koç"}
                </span>
                <span className="tabular-nums">{formatMessageTime(message.createdAt)}</span>
              </div>

              {/* Message Content */}
              <SafeFormattedText content={message.content} />
            </div>

            {/* User Avatar */}
            {isUser && (
              <div className="flex size-8 shrink-0 select-none items-center justify-center rounded-xl bg-[var(--app-surface-subtle)] text-muted-foreground ring-1 ring-[var(--app-line)] mt-0.5">
                <User className="size-4" aria-hidden="true" />
              </div>
            )}
          </div>
        );
      })}

      {/* AI Thinking State */}
      {isPending && (
        <div className="flex items-start gap-3 animate-in fade-in-50 duration-200">
          <div className="flex size-8 shrink-0 select-none items-center justify-center rounded-xl bg-gradient-to-tr from-[var(--section-accent)] to-[var(--section-accent-2)] text-white shadow-sm ring-1 ring-[var(--section-accent)]/30 animate-pulse">
            <Sparkles className="size-4" aria-hidden="true" />
          </div>
          <div className="flex items-center gap-2.5 rounded-2xl border border-[var(--app-line)] bg-[var(--app-surface)] px-4 py-3 text-xs text-muted-foreground shadow-sm">
            <Loader2 className="size-3.5 animate-spin text-[var(--section-accent)]" />
            <span className="font-medium text-foreground/90 animate-pulse">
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
