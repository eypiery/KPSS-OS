import * as React from "react"

import { cn } from "@/lib/utils"

/**
 * "Seçilebilir çip" düğmesi — ders/hata-nedeni gibi küçük, tekli-seçim
 * gruplarında kullanılır. Önceden bu desen `quick-log-form.tsx` ve
 * `yanlislar-client.tsx`'te 3 ayrı yerde, üçü de birbirinden hafifçe farklı
 * (radius, padding, odak/hover durumu eksik) class dizileriyle tekrarlanıyordu
 * (Bölüm 13 tasarım sistemi denetimi). `variant="pill"` (tag benzeri, tek
 * satır akan seçenekler — Badge'in pill mantığıyla aynı aile) ve
 * `variant="block"` (ızgara düzenindeki çok satırlı seçenekler — Button'ın
 * `rounded-lg` kontrol yarıçapıyla aynı aile) iki gerçek kullanım biçimini
 * karşılar; radius farkı kasıtlıdır, tutarsızlık değildir.
 */
function ChipToggle({
  className,
  selected,
  variant = "pill",
  ...props
}: React.ComponentProps<"button"> & { selected: boolean; variant?: "pill" | "block" }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      data-slot="chip-toggle"
      className={cn(
        "inline-flex min-h-9 cursor-pointer items-center justify-center border px-3.5 py-1.5 text-sm font-medium whitespace-nowrap transition-colors duration-150 outline-none focus-visible:border-ring focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:ring-3 focus-visible:ring-ring/40 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50",
        variant === "pill" ? "rounded-full" : "rounded-lg",
        selected
          ? "border-primary/45 bg-primary/12 font-semibold text-foreground"
          : "border-border bg-card text-muted-foreground hover:bg-[var(--app-hover)] hover:text-foreground",
        className
      )}
      {...props}
    />
  )
}

export { ChipToggle }
