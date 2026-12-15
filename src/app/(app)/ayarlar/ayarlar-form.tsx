"use client";

import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { updateSettings, type UpdateSettingsInput } from "@/actions/settings";
import type { AyarlarData } from "./data";

/** Bölüm 6.13 — Ayarlar formu: sınav tarihi, hedef net, ders ağırlıkları, SR parametreleri, tema. */
export function AyarlarForm({ data }: { data: AyarlarData }) {
  const [examDate, setExamDate] = useState(data.examDate);
  const [targetNetTotal, setTargetNetTotal] = useState(data.targetNetTotal);
  const [targetNets, setTargetNets] = useState<Record<string, number>>(data.targetNets);
  const [dailyReviewCap, setDailyReviewCap] = useState(data.dailyReviewCap);
  const [srDebtThreshold, setSrDebtThreshold] = useState(data.srDebtThreshold);
  const [theme, setTheme] = useState(data.theme);
  const [message, setMessage] = useState<string | null>(null);

  const [isSuccess, setIsSuccess] = useState(false);

  const mutation = useMutation({ mutationFn: updateSettings });

  async function handleSave() {
    setMessage(null);
    setIsSuccess(false);
    const payload: UpdateSettingsInput = {
      examDate,
      targetNetTotal,
      targetNets,
      dailyReviewCap,
      srDebtThreshold,
      theme: theme as "dark" | "light",
    };
    const result = await mutation.mutateAsync(payload);
    setIsSuccess(result.ok);
    setMessage(result.ok ? "Kaydedildi." : result.error);
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-2">
          <Label htmlFor="exam-date">Sınav Tarihi</Label>
          <Input id="exam-date" type="date" value={examDate} onChange={(e) => setExamDate(e.target.value)} />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="target-net-total">Hedef Net (Toplam)</Label>
          <Input
            id="target-net-total"
            type="number"
            step="0.5"
            min={0}
            max={120}
            value={targetNetTotal}
            onChange={(e) => setTargetNetTotal(Number(e.target.value))}
            className="tabular-nums"
          />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="daily-review-cap">SR Günlük Tavanı</Label>
          <Input
            id="daily-review-cap"
            type="number"
            min={10}
            max={100}
            value={dailyReviewCap}
            onChange={(e) => setDailyReviewCap(Number(e.target.value))}
            className="tabular-nums"
          />
          <p className="text-xs text-muted-foreground">Günlük en fazla tekrar kartı sayısı (10–100).</p>
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="sr-debt-threshold">SR Borç Eşiği</Label>
          <Input
            id="sr-debt-threshold"
            type="number"
            min={0}
            value={srDebtThreshold}
            onChange={(e) => setSrDebtThreshold(Number(e.target.value))}
            className="tabular-nums"
          />
          <p className="text-xs text-muted-foreground">Uyarı tetikleyen birikmiş tekrar sayısı.</p>
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="theme">Tema</Label>
          <select id="theme" value={theme} onChange={(e) => setTheme(e.target.value)} className="select-native">
            <option value="dark">Koyu</option>
            <option value="light">Açık</option>
          </select>
        </div>
      </div>

      <div className="border-t border-[var(--app-soft-line)] pt-5">
        <h3 className="mb-3 font-heading text-sm font-semibold text-foreground">Ders Bazlı Hedef Net</h3>
        {/* P1-B: "sınav soru sayısı" artık salt-okunur — subjects global
            katalog olduğundan kullanıcı başına düzenlenemez (bkz.
            application/settings.ts dosya başı notu). */}
        <div className="flex flex-col gap-2.5">
          {data.subjects.map((s) => (
            <div
              key={s.id}
              className="grid grid-cols-[minmax(0,1fr)_5.5rem_auto] items-center gap-3 rounded-lg border border-[var(--app-soft-line)] bg-[var(--app-surface-subtle)] px-3 py-2 text-sm sm:grid-cols-[minmax(0,1fr)_8rem_6rem]"
            >
              <span className="truncate font-medium text-foreground">{s.name}</span>
              <Input
                type="number"
                min={0}
                max={120}
                aria-label={`${s.name} hedef net`}
                value={targetNets[s.id] ?? 0}
                onChange={(e) => setTargetNets((prev) => ({ ...prev, [s.id]: Number(e.target.value) }))}
                className="tabular-nums"
              />
              <span className="text-right text-xs font-medium text-muted-foreground tabular-nums" aria-label={`${s.name} sınav soru sayısı`}>
                {s.examQuestionCount} soru
              </span>
            </div>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 border-t border-[var(--app-soft-line)] pt-4">
        <Button type="button" onClick={handleSave} disabled={mutation.isPending} data-primary-action className="min-h-11 sm:min-h-10">
          {mutation.isPending ? "Kaydediliyor…" : "Kaydet"}
        </Button>
        {message && (
          <span
            role={isSuccess ? "status" : "alert"}
            className={`text-sm font-medium ${isSuccess ? "text-success" : "text-danger"}`}
          >
            {message}
          </span>
        )}
      </div>
    </div>
  );
}
