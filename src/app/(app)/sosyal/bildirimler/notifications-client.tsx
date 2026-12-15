"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AtSign,
  Bell,
  CheckCheck,
  Compass,
  Heart,
  Loader2,
  Lock,
  MessageCircle,
  UserCheck,
  UserPlus,
} from "lucide-react";
import {
  getNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  type SafeNotification,
} from "@/actions/social/notifications";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type NotificationsClientProps = {
  initialNotifications: SafeNotification[];
  initialCursor: string | null;
  unreadCount: number;
  initialError: string | null;
};

function formatTime(value: Date | string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Şimdi";

  const diffMs = Date.now() - date.getTime();
  const minutes = Math.max(0, Math.floor(diffMs / 60_000));
  if (minutes < 1) return "Şimdi";
  if (minutes < 60) return `${minutes} dk önce`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} sa önce`;

  const days = Math.floor(hours / 24);
  if (days < 7) return `${days} gün önce`;

  return new Intl.DateTimeFormat("tr-TR", { day: "2-digit", month: "short" }).format(date);
}

function getNotificationMessage(type: SafeNotification["type"]): { text: string; icon: React.ComponentType<{ className?: string }> } {
  switch (type) {
    case "follow":
      return { text: "seni takip etmeye başladı.", icon: UserPlus };
    case "follow_request":
      return { text: "sana takip isteği gönderdi.", icon: UserPlus };
    case "follow_accepted":
      return { text: "takip isteğini kabul etti.", icon: UserCheck };
    case "post_liked":
      return { text: "gönderini beğendi.", icon: Heart };
    case "post_commented":
      return { text: "gönderine yorum yaptı.", icon: MessageCircle };
    case "post_mentioned":
      return { text: "bir gönderide senden bahsetti.", icon: AtSign };
    case "comment_mentioned":
      return { text: "bir yorumda senden bahsetti.", icon: AtSign };
    default:
      return { text: "yeni bir bildirim gönderdi.", icon: Bell };
  }
}

function getTargetHref(notification: SafeNotification): string | null {
  if (!notification.targetAvailable || !notification.target) return null;

  switch (notification.target.kind) {
    case "profile":
      return `/sosyal/profil/${notification.target.username}`;
    case "post":
      return `/sosyal/gonderi/${notification.target.postId}`;
    case "comment":
      return `/sosyal/gonderi/${notification.target.postId}#yorumlar`;
    default:
      return null;
  }
}

function ActorAvatar({ actor }: { actor: SafeNotification["actor"] }) {
  const name = actor.displayName ?? actor.username ?? "Aday";
  const initials =
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0])
      .join("")
      .toLocaleUpperCase("tr-TR") || "K";

  return (
    <div className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-[color-mix(in_srgb,var(--section-accent)_14%,var(--app-surface))] text-xs font-bold text-[var(--section-accent)] ring-1 ring-[color-mix(in_srgb,var(--section-accent)_22%,transparent)]">
      {actor.avatarUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={actor.avatarUrl} alt="" className="size-full object-cover" />
      ) : (
        initials
      )}
    </div>
  );
}

export function NotificationsClient({
  initialNotifications,
  initialCursor,
  unreadCount: initialUnreadCount,
  initialError,
}: NotificationsClientProps) {
  const router = useRouter();
  const [notifications, setNotifications] = useState<SafeNotification[]>(initialNotifications);
  const [nextCursor, setNextCursor] = useState<string | null>(initialCursor);
  const [unreadCount, setUnreadCount] = useState<number>(initialUnreadCount);
  const [error, setError] = useState<string | null>(initialError);
  const [isLoadingMore, startLoadingMore] = useTransition();
  const [isMarkingAll, startMarkingAll] = useTransition();

  async function handleMarkRead(notification: SafeNotification) {
    if (notification.readAt) return;

    // Optimistically update read state
    setNotifications((current) =>
      current.map((item) =>
        item.id === notification.id ? { ...item, readAt: new Date() } : item,
      ),
    );
    setUnreadCount((c) => Math.max(0, c - 1));

    await markNotificationRead(notification.id);
  }

  function handleMarkAllRead() {
    startMarkingAll(async () => {
      const result = await markAllNotificationsRead();
      if (!result.ok) {
        setError(result.error);
        return;
      }

      setNotifications((current) =>
        current.map((item) => ({ ...item, readAt: item.readAt ?? new Date() })),
      );
      setUnreadCount(0);
      router.refresh();
    });
  }

  function handleLoadMore() {
    if (!nextCursor) return;

    startLoadingMore(async () => {
      const result = await getNotifications({ cursor: nextCursor, limit: 20 });
      if (!result.ok) {
        setError(result.error);
        return;
      }

      setNotifications((current) => [...current, ...result.data.items]);
      setNextCursor(result.data.nextCursor);
    });
  }

  return (
    <div className="app-page">
      <div className="mx-auto max-w-3xl space-y-6">
        {/* Page Header */}
        <header className="border-b border-[var(--app-line)] pb-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="app-eyebrow inline-flex items-center gap-1.5">
                <Bell className="size-3.5" aria-hidden="true" />
                Sosyal bildirimler
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-3">
                <h1 className="app-page-heading">Bildirimler</h1>
                {unreadCount > 0 ? (
                  <span className="inline-flex min-h-6 items-center rounded-full bg-primary px-2.5 py-0.5 text-xs font-semibold text-primary-foreground tabular-nums">
                    {unreadCount} yeni
                  </span>
                ) : null}
              </div>
              <p className="mt-2.5 max-w-2xl text-sm leading-6 text-muted-foreground">
                Takip, beğeni, yorum ve bahsetme bildirimlerin.
              </p>
            </div>
            <nav className="flex w-fit flex-wrap gap-1 rounded-lg border border-[var(--app-soft-line)] bg-card p-1 text-sm" aria-label="Sosyal görünüm">
              <Link
                href="/sosyal"
                className="inline-flex min-h-9 items-center rounded-md px-3 py-1.5 text-muted-foreground outline-none transition-colors hover:bg-[var(--app-hover)] hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:ring-2 focus-visible:ring-ring/40"
              >
                Akış
              </Link>
              <Link
                href="/sosyal/kesfet"
                className="inline-flex min-h-9 items-center rounded-md px-3 py-1.5 text-muted-foreground outline-none transition-colors hover:bg-[var(--app-hover)] hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:ring-2 focus-visible:ring-ring/40"
              >
                Keşfet
              </Link>
              <span aria-current="page" className="inline-flex min-h-9 items-center rounded-md bg-[var(--app-surface-selected)] px-3 py-1.5 font-semibold text-foreground">
                Bildirimler
              </span>
            </nav>
          </div>
        </header>

        {/* Action Bar */}
        {notifications.length > 0 && unreadCount > 0 ? (
          <div className="flex items-center justify-end">
            <Button
              type="button"
              variant="outline"
              onClick={handleMarkAllRead}
              disabled={isMarkingAll}
              data-primary-action
              className="min-h-10 gap-1.5 text-xs font-semibold sm:min-h-9"
            >
              {isMarkingAll ? <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <CheckCheck className="size-3.5" aria-hidden="true" />}
              Tümünü okundu işaretle
            </Button>
          </div>
        ) : null}

        {error ? (
          <section className="rounded-xl border-l-2 border-danger bg-[color-mix(in_srgb,var(--danger)_10%,var(--app-surface))] p-4 text-sm leading-6 text-danger" role="alert">
            {error}
          </section>
        ) : null}

        {notifications.length === 0 ? (
          <section className="rounded-xl border border-dashed border-[var(--app-line)] bg-card p-10 text-center sm:p-12">
            <Bell className="mx-auto size-8 text-muted-foreground" aria-hidden="true" />
            <h2 className="mt-3 font-heading text-base font-semibold text-foreground">Henüz bildirimin yok</h2>
            <p className="mt-1.5 text-sm text-muted-foreground">
              Adaylarla etkileşime girdikçe bildirimlerin burada listelenecek.
            </p>
            <Link
              href="/sosyal/kesfet"
              data-primary-action
              className="mt-5 inline-flex min-h-10 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground outline-none transition-colors hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:ring-3 focus-visible:ring-ring/40"
            >
              <Compass className="size-4" aria-hidden="true" />
              Yeni Adaylar Keşfet
            </Link>
          </section>
        ) : (
          <ol className="divide-y divide-[var(--app-soft-line)] overflow-hidden rounded-xl bg-card ring-1 ring-[var(--app-soft-line)]">
            {notifications.map((notification) => {
              const { text, icon: Icon } = getNotificationMessage(notification.type);
              const actorName = notification.actor.displayName ?? notification.actor.username ?? "Bir aday";
              const targetHref = getTargetHref(notification);
              const isUnread = !notification.readAt;

              const content = (
                <div
                  className={cn(
                    "flex items-start gap-3.5 p-4 transition-colors",
                    isUnread
                      ? "bg-[color-mix(in_srgb,var(--section-accent)_7%,var(--app-surface))] hover:bg-[color-mix(in_srgb,var(--section-accent)_11%,var(--app-surface))]"
                      : "bg-card hover:bg-[var(--app-hover)]",
                  )}
                >
                  <div className="relative shrink-0">
                    <ActorAvatar actor={notification.actor} />
                    <span className="absolute -right-1 -bottom-1 flex size-5 items-center justify-center rounded-full bg-card text-[var(--section-accent)] ring-1 ring-[var(--app-line)]">
                      <Icon className="size-3" aria-hidden="true" />
                    </span>
                  </div>

                  <div className="min-w-0 flex-1">
                    <p className="text-sm leading-snug [overflow-wrap:anywhere]">
                      <span className="font-semibold text-foreground">{actorName}</span>{" "}
                      <span className="text-muted-foreground">{text}</span>
                    </p>

                    <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                      <time dateTime={new Date(notification.createdAt).toISOString()}>
                        {formatTime(notification.createdAt)}
                      </time>
                      {!notification.targetAvailable ? (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                            <Lock className="size-3" aria-hidden="true" />
                            İçerik artık mevcut değil
                          </span>
                        </>
                      ) : null}
                    </div>
                  </div>

                  {isUnread ? (
                    <span className="mt-1.5 inline-flex shrink-0 items-center gap-1.5">
                      <span className="size-2 rounded-full bg-[var(--section-accent)]" aria-hidden="true" />
                      <span className="sr-only">Okunmadı</span>
                    </span>
                  ) : null}
                </div>
              );

              return (
                <li key={notification.id}>
                  {targetHref ? (
                    <Link
                      href={targetHref}
                      onClick={() => handleMarkRead(notification)}
                      className="block outline-none focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring"
                    >
                      {content}
                    </Link>
                  ) : isUnread ? (
                    <button
                      type="button"
                      onClick={() => handleMarkRead(notification)}
                      aria-label={`${actorName} bildirimini okundu işaretle`}
                      className="block w-full cursor-pointer text-left outline-none focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring"
                    >
                      {content}
                    </button>
                  ) : (
                    <div>{content}</div>
                  )}
                </li>
              );
            })}
          </ol>
        )}

        {nextCursor ? (
          <div className="flex justify-center pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={handleLoadMore}
              disabled={isLoadingMore}
              className="min-h-10"
            >
              {isLoadingMore ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" /> : null}
              Daha fazla bildirim
            </Button>
          </div>
        ) : notifications.length > 0 ? (
          <p className="py-2 text-center text-xs text-muted-foreground">Tüm bildirimler görüntülendi.</p>
        ) : null}
      </div>
    </div>
  );
}
