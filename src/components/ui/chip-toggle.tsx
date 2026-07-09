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
        "border px-3 py-1.5 text-sm font-medium whitespace-nowrap transition-colors outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50",
        variant === "pill" ? "rounded-full" : "rounded-lg",
        selected
          ? "border-transparent bg-accent text-accent-foreground"
          : "border-border text-muted-foreground hover:bg-accent/60 hover:text-foreground",
        className
      )}
      {...props}
    />
  )
}

export { ChipToggle }
