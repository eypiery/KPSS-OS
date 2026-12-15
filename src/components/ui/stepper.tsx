import { Minus, Plus } from "lucide-react"

import { cn } from "@/lib/utils"

/**
 * Sayısal +/− adım kontrolü — Quick Log (Bölüm 15.2) ve Deneme formunda
 * ayrı ayrı, biri lucide ikonlarıyla biri "−"/"+" karakterleriyle, biri
 * `rounded-md` biri `rounded-lg` ile iki kez yazılmıştı (Bölüm 13 tasarım
 * sistemi denetimi). `size="default"` (Quick Log — günlük en sık kullanılan
 * akış, daha büyük dokunma alanı) ve `size="sm"` (Deneme formu — çok alanlı,
 * daha kompakt) iki gerçek kullanım bağlamını korur; radius/ikon/odak
 * davranışı artık tek kaynaktan gelir.
 */
function Stepper({
  label,
  value,
  onChange,
  size = "default",
}: {
  label: string
  value: number
  onChange: (next: number) => void
  size?: "default" | "sm"
}) {
  const buttonSize = size === "sm" ? "size-9" : "size-11"
  const valueClass = size === "sm" ? "w-8 text-base" : "w-10 text-lg"
  const buttonClass = cn(
    "flex cursor-pointer items-center justify-center rounded-lg border border-border bg-card text-foreground outline-none transition-colors duration-150 hover:bg-[var(--app-hover)] focus-visible:border-ring focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:ring-3 focus-visible:ring-ring/40 active:scale-[0.98]",
    buttonSize
  )

  return (
    <div className="flex flex-col items-center gap-1">
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
      <div className="flex items-center gap-1">
        <button
          type="button"
          aria-label={`${label} azalt`}
          onClick={() => onChange(Math.max(0, value - 1))}
          className={buttonClass}
        >
          <Minus className="size-4" />
        </button>
        <span className={cn("text-center font-semibold tabular-nums", valueClass)}>{value}</span>
        <button type="button" aria-label={`${label} artır`} onClick={() => onChange(value + 1)} className={buttonClass}>
          <Plus className="size-4" />
        </button>
      </div>
    </div>
  )
}

export { Stepper }
