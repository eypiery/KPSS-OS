"use client";

import { useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

/**
 * Bölüm 18/20 — "Etkileşim adaları TanStack Query'de": Quick Log, tekrar
 * akışı ve deneme formu istemci bileşenidir; optimistic update + hata geri
 * alma sağlar. Zustand yalnızca UI durumunu tutar (bkz. stores/ui-store.ts).
 */
export function Providers({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(() => new QueryClient());
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}
