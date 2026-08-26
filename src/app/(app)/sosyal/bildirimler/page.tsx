import { Suspense } from "react";
import { getNotifications, getUnreadNotificationCount } from "@/actions/social/notifications";
import { NotificationsClient } from "./notifications-client";
import NotificationsLoading from "./loading";

export const dynamic = "force-dynamic";

async function NotificationsData() {
  const [notificationsResult, unreadResult] = await Promise.all([
    getNotifications({ limit: 20 }),
    getUnreadNotificationCount(),
  ]);

  return (
    <NotificationsClient
      initialNotifications={notificationsResult.ok ? notificationsResult.data.items : []}
      initialCursor={notificationsResult.ok ? notificationsResult.data.nextCursor : null}
      unreadCount={unreadResult.ok ? unreadResult.data : 0}
      initialError={notificationsResult.ok ? null : notificationsResult.error}
    />
  );
}

export default function BildirimlerPage() {
  return (
    <Suspense fallback={<NotificationsLoading />}>
      <NotificationsData />
    </Suspense>
  );
}
