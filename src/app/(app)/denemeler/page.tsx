import Link from "next/link";
import { Button } from "@/components/ui/button";
import { getDenemelerData } from "./data";
import { ExamListClient } from "./exam-list-client";

/** Bölüm 6.9/15.5 — Deneme Merkezi: tüm denemelerin listesi. */
export default async function DenemelerPage() {
  const { exams } = await getDenemelerData();

  return (
    <div className="flex flex-col gap-4 p-6">
      <div className="flex items-center justify-between">
        <h1 className="text-lg font-medium">Denemeler</h1>
        <Link href="/denemeler/yeni">
          <Button type="button">Deneme Ekle</Button>
        </Link>
      </div>
      <ExamListClient initialExams={exams} />
    </div>
  );
}
