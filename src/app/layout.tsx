import { sql } from "drizzle-orm";
import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { Providers } from "@/components/providers";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import { withRlsDb } from "@/db/rls-client";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "KPSS OS",
  description: "Kişisel KPSS Hazırlık İşletim Sistemi",
};

/**
 * Bölüm 6.13/13.1 — `settings.theme`e göre dark/light class'ı uygulanır.
 * Oturum yoksa (ör. `/giris`) veya okuma başarısızsa dark-first varsayılana
 * düşülür (Bölüm 13.1: "dark varsayılan"; 10.1: DB default 'dark') — sayfa
 * yüklemesini asla engellemez (Bölüm 23.3 desenine uygun, bkz. `(app)/layout.tsx`).
 */
async function getThemeClassName(): Promise<string> {
  try {
    const user = await getAuthenticatedUser();
    if (!user) return "dark";

    return await withRlsDb(user.id, async (tx) => {
      // Wave 2 C-10 (AUTHZ-03) — açık `user_id` predikatı. Eskiden yalnızca
      // `limit 1` vardı ve sahiplik SADECE RLS'e bırakılıyordu; kimlik
      // sunucuda çözülmüş durumda olduğu için uygulama katmanı da açıkça
      // filtreler (istemciden userId ALINMAZ).
      const rows = await tx.execute<{ theme: string }>(
        sql`select theme from settings where user_id = ${user.id} limit 1`,
      );
      return rows[0]?.theme === "light" ? "" : "dark";
    });
  } catch {
    return "dark";
  }
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const themeClassName = await getThemeClassName();
  return (
    <html lang="tr" className={themeClassName}>
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased`}
      >
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
