import { notFound } from "next/navigation";
import Link from "next/link";
import { getSubjectTopicsData } from "./data";

/** Konu Listesi — bir dersin tüm konu başlıkları, dosya sırasıyla. */
export default async function DersPage({ params }: { params: Promise<{ ders: string }> }) {
  const { ders } = await params;
  const data = await getSubjectTopicsData(ders);
  if (!data) notFound();

  return (
    <div className="flex flex-col gap-4 p-6">
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <Link href="/notlar" className="hover:underline">
          Çalışma Notlarım
        </Link>
        <span>/</span>
        <span>{data.subjectLabel}</span>
      </div>

      <h1 className="text-lg font-medium">{data.subjectLabel}</h1>

      <div className="flex flex-col divide-y divide-border rounded-lg border border-border">
        {data.topics.map((topic, index) => (
          <Link
            key={topic.slug}
            href={`/notlar/${data.subjectSlug}/${topic.slug}`}
            className="flex items-center gap-3 px-3 py-2.5 text-sm hover:bg-accent/40"
          >
            <span className="w-7 shrink-0 text-right text-xs text-muted-foreground tabular-nums">
              {index + 1}
            </span>
            <span className="truncate">{topic.title}</span>
          </Link>
        ))}
      </div>
    </div>
  );
}
