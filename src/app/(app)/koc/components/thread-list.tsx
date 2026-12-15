"use client";

import { useState } from "react";
import { MessageSquare, Plus, Trash2, Check, X, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { AiCoachThread } from "@/application/ai/types";

type ThreadListProps = {
  threads: AiCoachThread[];
  activeThreadId: string | null;
  onSelectThread: (threadId: string) => void;
  onNewThread: () => void;
  onDeleteThread: (threadId: string) => Promise<void>;
  isCreating?: boolean;
};

function formatRelativeTime(dateInput: Date | string): string {
  const date = new Date(dateInput);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMins / 60);
  const diffDays = Math.floor(diffHours / 24);

  if (diffMins < 1) return "Az önce";
  if (diffMins < 60) return `${diffMins} dk önce`;
  if (diffHours < 24) return `${diffHours} sa önce`;
  if (diffDays === 1) return "Dün";
  if (diffDays < 7) return `${diffDays} gün önce`;
  return date.toLocaleDateString("tr-TR", { day: "numeric", month: "short" });
}

export function ThreadList({
  threads,
  activeThreadId,
  onSelectThread,
  onNewThread,
  onDeleteThread,
  isCreating = false,
}: ThreadListProps) {
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [openPopoverId, setOpenPopoverId] = useState<string | null>(null);

  const handleDelete = async (threadId: string) => {
    setDeletingId(threadId);
    try {
      await onDeleteThread(threadId);
      setOpenPopoverId(null);
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="flex h-full flex-col bg-[var(--app-surface-strong)] text-foreground">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-[var(--app-line)] bg-[var(--app-surface)] px-4 py-3">
        <div className="flex items-center gap-2">
          <div className="flex size-7 items-center justify-center rounded-lg border border-[var(--app-soft-line)] bg-[var(--app-surface-subtle)] text-[var(--section-accent)]">
            <Sparkles className="size-4" aria-hidden="true" />
          </div>
          <h2 className="font-heading text-sm font-semibold tracking-tight">Konuşmalar</h2>
        </div>
        <Button
          size="sm"
          variant="outline"
          onClick={onNewThread}
          disabled={isCreating}
          className="h-10 gap-1.5 rounded-lg border-[var(--app-line)] bg-[var(--app-surface)] px-3 text-xs font-medium text-foreground hover:bg-[var(--app-hover)] sm:h-8 sm:px-2.5"
          aria-label="Yeni konuşma başlat"
        >
          <Plus className="size-3.5" aria-hidden="true" />
          <span>Yeni</span>
        </Button>
      </div>

      {/* Thread list scroll area */}
      <div className="flex-1 space-y-1.5 overflow-y-auto p-2.5">
        {threads.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-3 py-10 text-center">
            <div className="mb-2.5 flex size-10 items-center justify-center rounded-full bg-[var(--app-surface-subtle)] text-muted-foreground">
              <MessageSquare className="size-5" aria-hidden="true" />
            </div>
            <p className="text-xs font-medium text-foreground">Henüz kayıtlı bir konuşma yok</p>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
              Yeni bir soru sorarak koçunla konuşma başlatabilirsin.
            </p>
          </div>
        ) : (
          threads.map((thread) => {
            const isActive = thread.id === activeThreadId;
            return (
              <div
                key={thread.id}
                className={cn(
                  "group relative flex min-h-11 items-center justify-between rounded-lg border px-3 py-2 text-xs transition-colors duration-150",
                  isActive
                    ? "border-[var(--section-accent)] bg-[var(--app-surface)] font-medium text-foreground"
                    : "border-transparent text-muted-foreground hover:bg-[var(--app-hover)] hover:text-foreground",
                )}
              >
                <button
                  type="button"
                  onClick={() => onSelectThread(thread.id)}
                  className="flex min-h-9 min-w-0 flex-1 flex-col justify-center rounded-md text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)]"
                  aria-label={`Konuşmayı aç: ${thread.title}`}
                >
                  <span className="truncate font-medium text-foreground">
                    {thread.title || "Yeni konuşma"}
                  </span>
                  <span className="mt-0.5 text-xs text-muted-foreground tabular-nums">
                    {formatRelativeTime(thread.updatedAt)}
                  </span>
                </button>

                {/* Delete popover */}
                <Popover
                  open={openPopoverId === thread.id}
                  onOpenChange={(open) => setOpenPopoverId(open ? thread.id : null)}
                >
                  <PopoverTrigger
                    render={
                      <button
                        type="button"
                        aria-label={`Konuşmayı sil: ${thread.title}`}
                        className={cn(
                          "ml-1.5 flex size-9 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)] sm:size-7",
                          openPopoverId === thread.id && "bg-destructive/10 text-destructive",
                        )}
                      >
                        <Trash2 className="size-3.5" aria-hidden="true" />
                      </button>
                    }
                  />
                  <PopoverContent align="end" className="w-60 p-3">
                    <div className="space-y-2.5">
                      <p className="text-xs font-semibold text-foreground">Konuşmayı sil?</p>
                      <p className="text-xs leading-relaxed text-muted-foreground">
                        Bu konuşma ve tüm mesajları kalıcı olarak silinecek.
                      </p>
                      <div className="flex items-center justify-end gap-1.5 pt-1">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setOpenPopoverId(null)}
                          className="min-h-10 px-3 text-xs sm:min-h-8 sm:px-2.5"
                        >
                          <X className="mr-1 size-3" aria-hidden="true" />
                          Vazgeç
                        </Button>
                        <Button
                          size="sm"
                          variant="destructive"
                          onClick={() => handleDelete(thread.id)}
                          disabled={deletingId === thread.id}
                          className="min-h-10 px-3 text-xs sm:min-h-8 sm:px-2.5"
                        >
                          <Check className="mr-1 size-3" aria-hidden="true" />
                          {deletingId === thread.id ? "Siliniyor..." : "Evet, Sil"}
                        </Button>
                      </div>
                    </div>
                  </PopoverContent>
                </Popover>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
