import { Metadata } from "next";
import { getKocInitialData } from "./data";
import { KocClient } from "./koc-client";

export const metadata: Metadata = {
  title: "AI Koç | KPSS-OS",
  description: "Kişiselleştirilmiş KPSS çalışma koçu ve strateji rehberi.",
};

export default async function KocPage() {
  const initialData = await getKocInitialData();

  return <KocClient initialData={initialData} />;
}
