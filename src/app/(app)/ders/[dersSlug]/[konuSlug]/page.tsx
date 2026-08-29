import { notFound } from "next/navigation";
import { Cog01Experience, getLessonV2 } from "@/features/cog01";

export default async function DersKonuPage({
  params,
}: {
  params: Promise<{ dersSlug: string; konuSlug: string }>;
}) {
  const { dersSlug, konuSlug } = await params;
  const content = getLessonV2(dersSlug, konuSlug);
  if (!content) notFound();

  return <Cog01Experience content={content} />;
}
