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
  h1: ({ children }) => (
    <h2 className="mt-8 border-b border-[var(--app-soft-line)] pb-2 font-heading text-xl font-semibold tracking-tight text-foreground first:mt-0">
      {children}
    </h2>
  ),
  h2: ({ children }) => (
    <h2 className="mt-8 border-b border-[var(--app-soft-line)] pb-2 font-heading text-xl font-semibold tracking-tight text-foreground first:mt-0">
      {children}
    </h2>
  ),
  h3: ({ children }) => <h3 className="mt-6 font-heading text-base font-semibold text-foreground">{children}</h3>,
  h4: ({ children }) => <h4 className="mt-4 font-heading text-sm font-semibold text-foreground">{children}</h4>,
  p: ({ children }) => <p className="text-[0.95rem] leading-7 text-foreground sm:text-base">{children}</p>,
  ul: ({ children }) => <ul className="list-disc space-y-1.5 pl-5 text-[0.95rem] text-foreground sm:text-base">{children}</ul>,
  ol: ({ children }) => <ol className="list-decimal space-y-1.5 pl-5 text-[0.95rem] text-foreground sm:text-base">{children}</ol>,
  li: ({ children }) => <li className="leading-7 text-foreground">{children}</li>,
  a: ({ href, children }) => (
    <a
      href={href}
      className="rounded-sm text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      {children}
    </a>
  ),
  strong: ({ children }) => <strong className="font-semibold text-foreground">{children}</strong>,
  em: ({ children }) => <em className="italic">{children}</em>,
  hr: () => <hr className="my-6 border-[var(--app-line)]" />,
  blockquote: ({ children }) => (
    <blockquote className="rounded-r-lg border-l-2 border-[var(--section-accent)] bg-[var(--app-surface-subtle)] px-4 py-3 text-sm leading-6 text-foreground">
      {children}
    </blockquote>
  ),
  code: ({ children, className }) => (
    <code className={`rounded bg-[var(--app-surface-subtle)] px-1.5 py-0.5 font-mono text-xs text-foreground ${className ?? ""}`}>
      {children}
    </code>
  ),
  pre: ({ children }) => (
    <pre className="overflow-x-auto rounded-xl border border-[var(--app-soft-line)] bg-[var(--app-surface-subtle)] p-4 font-mono text-xs leading-6 text-foreground">
      {children}
    </pre>
  ),
  table: ({ children }) => (
    <div className="overflow-x-auto rounded-xl border border-[var(--app-soft-line)] bg-card">
      <table className="w-full border-collapse text-sm">{children}</table>
    </div>
  ),
  thead: ({ children }) => <thead className="border-b border-[var(--app-line)] bg-[var(--app-surface-subtle)]">{children}</thead>,
  th: ({ children }) => <th className="px-3 py-2.5 text-left text-xs font-semibold text-foreground">{children}</th>,
  td: ({ children }) => <td className="border-t border-[var(--app-soft-line)] px-3 py-2.5 align-top text-sm text-foreground tabular-nums">{children}</td>,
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
