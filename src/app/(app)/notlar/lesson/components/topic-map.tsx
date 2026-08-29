/**
 * Sayfanın başında küçük, sade bir "sırasıyla şunları öğreneceksin" önizlemesi
 * — renkli eşit-ağırlıklı kutucuklar (infografik) DEĞİL, tek sütun küçük metin.
 * Amaç yönlendirmek, ana anlatımla yarışmamak.
 */
export function TopicMap({ titles }: { titles: string[] }) {
  return (
    <div className="flex flex-col gap-1.5 rounded-xl border border-border bg-card p-4">
      <span className="text-xs font-medium text-muted-foreground">Sırasıyla öğreneceklerin:</span>
      <ol className="flex flex-col gap-0.5">
        {titles.map((title, i) => (
          <li key={title} className="flex items-center gap-2 text-sm text-muted-foreground">
            <span className="tabular-nums">{i + 1}.</span>
            {title}
          </li>
        ))}
      </ol>
    </div>
  );
}
