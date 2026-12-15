"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ChevronRight, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export type TopicExplorerItem = {
  slug: string;
  title: string;
};

export function TopicListExplorer({
  subjectSlug,
  subjectLabel,
  topics,
}: {
  subjectSlug: string;
  subjectLabel: string;
  topics: readonly TopicExplorerItem[];
}) {
  const [query, setQuery] = useState("");

  const indexedTopics = useMemo(
    () => topics.map((topic, index) => ({ ...topic, number: index + 1 })),
    [topics],
  );

  const normalizedQuery = query.trim().toLocaleLowerCase("tr-TR");
  const filteredTopics = useMemo(() => {
    if (!normalizedQuery) return indexedTopics;
    return indexedTopics.filter(
      (topic) =>
        topic.title.toLocaleLowerCase("tr-TR").includes(normalizedQuery) ||
        topic.slug.toLocaleLowerCase("tr-TR").includes(normalizedQuery),
    );
  }, [indexedTopics, normalizedQuery]);

  return (
    <section aria-label={`${subjectLabel} konu listesi`} className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-sm">
          <label htmlFor="notlar-topic-filter" className="sr-only">
            {subjectLabel} konularında ara
          </label>
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            id="notlar-topic-filter"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Konu başlıklarında ara..."
            className="h-11 bg-card pl-9 pr-11 text-base sm:h-10 sm:text-sm"
          />
          {query.length > 0 && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => setQuery("")}
              aria-label="Aramayı temizle"
              className="absolute top-1/2 right-0.5 size-10 -translate-y-1/2 sm:size-9"
            >
              <X className="size-4" aria-hidden="true" />
            </Button>
          )}
        </div>

        <p className="text-xs font-medium text-muted-foreground tabular-nums" aria-live="polite">
          {filteredTopics.length} / {topics.length} konu gösteriliyor
        </p>
      </div>

      {filteredTopics.length === 0 ? (
        <div className="flex flex-col items-start gap-3 rounded-xl bg-card p-6 ring-1 ring-[var(--app-soft-line)]">
          <p className="text-sm font-medium text-foreground">
            &ldquo;{query.trim()}&rdquo; aramasıyla eşleşen konu bulunamadı.
          </p>
          <Button
            type="button"
            variant="outline"
            size="default"
            onClick={() => setQuery("")}
            className="min-h-11 sm:min-h-9"
          >
            Aramayı temizle
          </Button>
        </div>
      ) : (
        <ol className="divide-y divide-[var(--app-soft-line)] overflow-hidden rounded-xl bg-card ring-1 ring-[var(--app-soft-line)]">
          {filteredTopics.map((topic) => (
            <li key={topic.slug}>
              <Link
                href={`/notlar/${subjectSlug}/${topic.slug}`}
                className="group flex min-h-12 items-center justify-between gap-3 px-4 py-3.5 text-sm transition-colors hover:bg-[var(--app-hover)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring"
              >
                <div className="flex min-w-0 items-center gap-3.5">
                  <span className="w-7 shrink-0 text-right font-mono text-xs font-semibold text-muted-foreground tabular-nums">
                    {String(topic.number).padStart(2, "0")}
                  </span>
                  <span className="min-w-0 font-medium leading-snug text-foreground break-words">
                    {topic.title}
                  </span>
                </div>
                <ChevronRight
                  className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-foreground"
                  aria-hidden="true"
                />
              </Link>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
