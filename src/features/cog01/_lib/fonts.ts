import { DM_Mono, DM_Sans, Playfair_Display } from "next/font/google";

/**
 * design-lab referansının Google Fonts importu ile birebir:
 * DM+Mono:wght@400;500 & DM+Sans:wght@400;500;600;700 & Playfair+Display:ital,wght@0,600;1,600
 */
export const dmSans = DM_Sans({
  variable: "--font-dm-sans",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

export const dmMono = DM_Mono({
  variable: "--font-dm-mono",
  subsets: ["latin"],
  weight: ["400", "500"],
});

export const playfairDisplay = Playfair_Display({
  variable: "--font-playfair",
  subsets: ["latin"],
  weight: ["600"],
  style: ["italic", "normal"],
});
