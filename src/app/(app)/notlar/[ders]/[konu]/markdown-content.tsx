import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";

/**
 * Konu markdown'ının render kuralları. `react-markdown` bir Server Component
 * içinde (client hook kullanılmadığı sürece) sıfır ekstra istemci JS ile
 * çalışır — Bölüm 23.2 "sıfıra yakın istemci JS" ilkesiyle tutarlı.
 * `@tailwindcss/typography` yerine mevcut tasarım token'larıyla (bg-card,
 * border-border, text-muted-foreground) elle stillendirilir; yeni bağımlılık
 * eklemeden tasarım diliyle bütünleşik kalır.
 */
const components: Components = {
  h1: ({ children }) => <h2 className="mt-6 text-lg font-semibold first:mt-0">{children}</h2>,
  h2: ({ children }) => <h2 className="mt-6 text-lg font-semibold first:mt-0">{children}</h2>,
  h3: ({ children }) => <h3 className="mt-4 text-base font-medium">{children}</h3>,
  p: ({ children }) => <p className="text-sm leading-relaxed text-foreground">{children}</p>,
  ul: ({ children }) => <ul className="list-disc space-y-1 pl-5 text-sm">{children}</ul>,
  ol: ({ children }) => <ol className="list-decimal space-y-1 pl-5 text-sm">{children}</ol>,
  li: ({ children }) => <li className="text-sm leading-relaxed">{children}</li>,
  a: ({ href, children }) => (
    <a href={href} className="text-primary underline underline-offset-2">
      {children}
    </a>
  ),
  strong: ({ children }) => <strong className="font-semibold text-foreground">{children}</strong>,
  em: ({ children }) => <em className="italic">{children}</em>,
  hr: () => <hr className="border-border" />,
  blockquote: ({ children }) => (
    <blockquote className="rounded-md border-l-2 border-primary bg-accent/40 px-3 py-2 text-sm text-muted-foreground">
      {children}
    </blockquote>
  ),
  code: ({ children, className }) => (
    <code className={`rounded bg-muted px-1 py-0.5 font-mono text-xs ${className ?? ""}`}>{children}</code>
  ),
  pre: ({ children }) => (
    <pre className="overflow-x-auto rounded-lg border border-border bg-muted p-3 text-xs">{children}</pre>
  ),
  table: ({ children }) => (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-sm">{children}</table>
    </div>
  ),
  thead: ({ children }) => <thead className="border-b border-border">{children}</thead>,
  th: ({ children }) => <th className="px-2 py-1.5 text-left font-medium text-muted-foreground">{children}</th>,
  td: ({ children }) => <td className="border-t border-border px-2 py-1.5 align-top">{children}</td>,
};

export function MarkdownContent({ markdown }: { markdown: string }) {
  return (
    <div className="flex flex-col gap-3 [&>*+*]:mt-1">
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
        {markdown}
      </ReactMarkdown>
    </div>
  );
}
