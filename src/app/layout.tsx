import type { Metadata } from "next";
import { Geist, Geist_Mono, Plus_Jakarta_Sans } from "next/font/google";
import { Providers } from "@/components/providers";
import { getAuthenticatedUser, getAuthenticatedUserToken } from "@/lib/supabase/server";
import { settingsServiceClient } from "@/lib/api-edge/settings-client";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin", "latin-ext"],
  display: "swap",
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin", "latin-ext"],
  display: "swap",
});

const displaySans = Plus_Jakarta_Sans({
  variable: "--font-display",
  subsets: ["latin", "latin-ext"],
  display: "swap",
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

    const token = await getAuthenticatedUserToken();
    if (!token) return "dark";

    const settings = await settingsServiceClient.getSettings(token);
    return settings?.theme === "light" ? "" : "dark";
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
        className={`${geistSans.variable} ${geistMono.variable} ${displaySans.variable} antialiased`}
      >
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
