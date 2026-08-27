"use client";

import { useState, useCallback } from "react";
import {
  Sparkles,
  AlertCircle,
  X,
  History,
  LayoutDashboard,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { ThreadList } from "./components/thread-list";
import { ChatStream } from "./components/chat-stream";
import { MessageComposer } from "./components/message-composer";
import { EmptyCoachState } from "./components/empty-coach-state";
import { StudyContextPanel } from "./components/study-context-panel";
import {
  askAiCoach,
  deleteAiThread,
  getAiThreadMessages,
  listAiThreads,
} from "@/actions/ai-coach";
import type { AiCoachMessage, AiCoachThread } from "@/application/ai/types";
import type { KocPageInitialData } from "./data";

type KocClientProps = {
  initialData: KocPageInitialData;
};

export function KocClient({ initialData }: KocClientProps) {
  const [threads, setThreads] = useState<AiCoachThread[]>(initialData.threads);
  const [activeThreadId, setActiveThreadId] = useState<string | null>(
    initialData.threads[0]?.id ?? null,
  );
  const [messages, setMessages] = useState<AiCoachMessage[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [isPending, setIsPending] = useState(false);
  const [isLoadingMessages, setIsLoadingMessages] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [promptToFill, setPromptToFill] = useState<string>("");

  // Mobile drawer states
  const [historyDrawerOpen, setHistoryDrawerOpen] = useState(false);
  const [contextDrawerOpen, setContextDrawerOpen] = useState(false);

  // Thread seçimi ve mesajları yükleme
  const loadThreadMessages = useCallback(async (threadId: string) => {
    setIsLoadingMessages(true);
    setErrorMessage(null);
    try {
      const res = await getAiThreadMessages(threadId);
      if (res.ok) {
        setMessages(res.data.items);
        setNextCursor(res.data.nextCursor);
      } else {
        setErrorMessage(res.error);
      }
    } catch {
      setErrorMessage("Mesajlar yüklenirken bir hata oluştu.");
    } finally {
      setIsLoadingMessages(false);
    }
  }, []);

  // İlk thread seçimi
  useState(() => {
    if (initialData.threads[0]?.id) {
      loadThreadMessages(initialData.threads[0].id);
    }
  });

  const handleSelectThread = (threadId: string) => {
    if (threadId === activeThreadId) return;
    setActiveThreadId(threadId);
    setHistoryDrawerOpen(false);
    loadThreadMessages(threadId);
  };

  const handleNewThread = () => {
    setActiveThreadId(null);
    setMessages([]);
    setNextCursor(null);
    setErrorMessage(null);
    setHistoryDrawerOpen(false);
  };

  const handleDeleteThread = async (threadId: string) => {
    const res = await deleteAiThread(threadId);
    if (res.ok) {
      setThreads((prev) => prev.filter((t) => t.id !== threadId));
      if (activeThreadId === threadId) {
        handleNewThread();
      }
    } else {
      setErrorMessage(res.error);
    }
  };

  const handleLoadMore = async () => {
    if (!activeThreadId || !nextCursor || isLoadingMore) return;
    setIsLoadingMore(true);
    try {
      const res = await getAiThreadMessages(activeThreadId, { cursor: nextCursor });
      if (res.ok) {
        setMessages((prev) => [...res.data.items, ...prev]);
        setNextCursor(res.data.nextCursor);
      }
    } finally {
      setIsLoadingMore(false);
    }
  };

  const handleSend = async (messageText: string, imageDataUrl?: string) => {
    if (isPending) return;

    setErrorMessage(null);
    setIsPending(true);

    // İyimser kullanıcı mesajı
    const tempUserMessage: AiCoachMessage = {
      id: `temp-${Date.now()}`,
      threadId: activeThreadId ?? "",
      userId: "",
      role: "user",
      content: messageText,
      createdAt: new Date(),
    };

    setMessages((prev) => [...prev, tempUserMessage]);

    try {
      const res = await askAiCoach({
        threadId: activeThreadId ?? undefined,
        message: messageText,
        imageDataUrl,
      });

      if (res.ok) {
        const { threadId, message: assistantMsg } = res.data;

        // Yeni thread oluşturulmuşsa aktif thread yap ve listeyi güncelle
        if (!activeThreadId || activeThreadId !== threadId) {
          setActiveThreadId(threadId);
          // Thread listesini tazele
          const listRes = await listAiThreads();
          if (listRes.ok) {
            setThreads(listRes.data);
          }
        }

        // İyimser mesajı koru ve asistan yanıtını ekle
        setMessages((prev) => [...prev, assistantMsg]);
      } else {
        // Hata durumunda iyimser mesajı kaldır ve dostça hata göster
        setMessages((prev) => prev.filter((m) => m.id !== tempUserMessage.id));
        setErrorMessage(res.error);
      }
    } catch {
      setMessages((prev) => prev.filter((m) => m.id !== tempUserMessage.id));
      setErrorMessage("AI Koç şu anda yanıt veremiyor. Biraz sonra tekrar dene.");
    } finally {
      setIsPending(false);
    }
  };

  const handleSelectQuickPrompt = (promptText: string) => {
    setPromptToFill(promptText);
  };

  const handleAskAboutTopic = (topicLabel: string) => {
    const prompt = `${topicLabel} konusunda sık yanlış yapıyorum. Bu konuyu kavramak ve netlerimi artırmak için bana nasıl bir çalışma ve soru çözüm stratejisi önerirsin?`;
    setPromptToFill(prompt);
    setContextDrawerOpen(false);
  };

  return (
    <div className="flex h-[calc(100dvh-3.5rem)] w-full overflow-hidden bg-[var(--app-canvas)]">
      {/* 1. LEFT COLUMN: Conversation History (Desktop) */}
      <aside className="hidden md:flex w-72 shrink-0 flex-col border-r border-[var(--app-line)]">
        <ThreadList
          threads={threads}
          activeThreadId={activeThreadId}
          onSelectThread={handleSelectThread}
          onNewThread={handleNewThread}
          onDeleteThread={handleDeleteThread}
          isCreating={isPending}
        />
      </aside>

      {/* 2. CENTER COLUMN: Chat Area */}
      <main className="flex flex-1 flex-col min-w-0 h-full relative overflow-hidden bg-[var(--app-surface)]/30">
        {/* Chat Top Header */}
        <header className="flex h-14 shrink-0 items-center justify-between border-b border-[var(--app-line)] bg-[var(--app-surface)]/80 px-4 backdrop-blur-sm">
          <div className="flex items-center gap-3">
            <div className="flex size-8 items-center justify-center rounded-xl bg-gradient-to-tr from-[var(--section-accent)] to-[var(--section-accent-2)] text-white shadow-sm">
              <Sparkles className="size-4" aria-hidden="true" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-sm font-bold tracking-tight text-foreground">AI Koç</h1>
                <span className="rounded-full bg-[color-mix(in_srgb,var(--section-accent)_15%,var(--app-surface))] px-2 py-0.5 text-[10px] font-semibold text-[var(--section-accent)]">
                  Kişisel Rehber
                </span>
              </div>
              <p className="text-[11px] text-muted-foreground hidden sm:block">
                Çalışma verilerine göre sana özel yardımcı olur.
              </p>
            </div>
          </div>

          {/* Mobile Actions: Open History & Context Drawers */}
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setHistoryDrawerOpen(true)}
              className="md:hidden h-8 gap-1 rounded-lg border-[var(--app-line)] px-2.5 text-xs text-muted-foreground"
              aria-label="Konuşma geçmişini aç"
            >
              <History className="size-3.5" />
              <span>Geçmiş</span>
            </Button>

            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setContextDrawerOpen(true)}
              className="xl:hidden h-8 gap-1 rounded-lg border-[var(--app-line)] px-2.5 text-xs text-muted-foreground"
              aria-label="Bugünkü durum panelini aç"
            >
              <LayoutDashboard className="size-3.5" />
              <span>Durum</span>
            </Button>
          </div>
        </header>

        {/* Error Banner */}
        {errorMessage && (
          <div className="flex items-center justify-between gap-3 border-b border-destructive/20 bg-destructive/10 px-4 py-2.5 text-xs text-destructive animate-in slide-in-from-top-2">
            <div className="flex items-center gap-2">
              <AlertCircle className="size-4 shrink-0" />
              <span className="font-medium">{errorMessage}</span>
            </div>
            <button
              type="button"
              onClick={() => setErrorMessage(null)}
              className="text-destructive/70 hover:text-destructive p-1"
              aria-label="Hatayı kapat"
            >
              <X className="size-3.5" />
            </button>
          </div>
        )}

        {/* Chat Stream or Empty State */}
        <div className="flex-1 overflow-hidden flex flex-col">
          {messages.length === 0 && !isLoadingMessages ? (
            <EmptyCoachState onSelectPrompt={handleSelectQuickPrompt} />
          ) : (
            <ChatStream
              messages={messages}
              isPending={isPending}
              hasMore={Boolean(nextCursor)}
              isLoadingMore={isLoadingMore}
              onLoadMore={handleLoadMore}
            />
          )}
        </div>

        {/* Sticky Bottom Composer */}
        <MessageComposer
          onSend={handleSend}
          isPending={isPending}
          externalPromptText={promptToFill}
          onClearExternalPrompt={() => setPromptToFill("")}
        />
      </main>

      {/* 3. RIGHT COLUMN: Study Context Panel (Desktop XL) */}
      <aside className="hidden xl:flex w-80 shrink-0 flex-col border-l border-[var(--app-line)]">
        <StudyContextPanel
          studyContext={initialData.studyContext}
          onAskAboutTopic={handleAskAboutTopic}
        />
      </aside>

      {/* Mobile Drawer: Thread History */}
      <Sheet open={historyDrawerOpen} onOpenChange={setHistoryDrawerOpen}>
        <SheetContent side="left" className="w-80 p-0 sm:max-w-xs">
          <SheetHeader className="sr-only">
            <SheetTitle>Konuşma Geçmişi</SheetTitle>
          </SheetHeader>
          <ThreadList
            threads={threads}
            activeThreadId={activeThreadId}
            onSelectThread={handleSelectThread}
            onNewThread={handleNewThread}
            onDeleteThread={handleDeleteThread}
            isCreating={isPending}
          />
        </SheetContent>
      </Sheet>

      {/* Mobile / Tablet Drawer: Study Context */}
      <Sheet open={contextDrawerOpen} onOpenChange={setContextDrawerOpen}>
        <SheetContent side="right" className="w-80 p-0 sm:max-w-sm">
          <SheetHeader className="sr-only">
            <SheetTitle>Bugünkü Durumun</SheetTitle>
          </SheetHeader>
          <StudyContextPanel
            studyContext={initialData.studyContext}
            onAskAboutTopic={handleAskAboutTopic}
          />
        </SheetContent>
      </Sheet>
    </div>
  );
}
