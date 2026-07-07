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
  const [subjectWeights, setSubjectWeights] = useState<Record<string, number>>(
    Object.fromEntries(data.subjects.map((s) => [s.id, s.examQuestionCount])),
  );
  const [dailyReviewCap, setDailyReviewCap] = useState(data.dailyReviewCap);
  const [srDebtThreshold, setSrDebtThreshold] = useState(data.srDebtThreshold);
  const [theme, setTheme] = useState(data.theme);
  const [message, setMessage] = useState<string | null>(null);

  const mutation = useMutation({ mutationFn: updateSettings });

  async function handleSave() {
    setMessage(null);
    const payload: UpdateSettingsInput = {
      examDate,
      targetNetTotal,
      targetNets,
      dailyReviewCap,
      srDebtThreshold,
      theme: theme as "dark" | "light",
      subjectWeights: data.subjects.map((s) => ({
        subjectId: s.id,
        examQuestionCount: subjectWeights[s.id] ?? s.examQuestionCount,
      })),
    };
    const result = await mutation.mutateAsync(payload);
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
          />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="sr-debt-threshold">SR Borç Eşiği</Label>
          <Input
            id="sr-debt-threshold"
            type="number"
            min={0}
            value={srDebtThreshold}
            onChange={(e) => setSrDebtThreshold(Number(e.target.value))}
          />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="theme">Tema</Label>
          <select
            id="theme"
            value={theme}
            onChange={(e) => setTheme(e.target.value)}
            className="h-9 rounded-md border border-input bg-transparent px-3 text-sm"
          >
            <option value="dark">Koyu</option>
            <option value="light">Açık</option>
          </select>
        </div>
      </div>

      <div>
        <h2 className="mb-2 text-sm font-medium">Ders Bazlı Hedef Net ve Sınav Ağırlığı</h2>
        <div className="flex flex-col gap-2">
          {data.subjects.map((s) => (
            <div key={s.id} className="grid grid-cols-3 items-center gap-2 text-sm">
              <span>{s.name}</span>
              <Input
                type="number"
                min={0}
                max={120}
                aria-label={`${s.name} hedef net`}
                value={targetNets[s.id] ?? 0}
                onChange={(e) => setTargetNets((prev) => ({ ...prev, [s.id]: Number(e.target.value) }))}
              />
              <Input
                type="number"
                min={1}
                aria-label={`${s.name} sınav soru sayısı`}
                value={subjectWeights[s.id] ?? s.examQuestionCount}
                onChange={(e) =>
                  setSubjectWeights((prev) => ({ ...prev, [s.id]: Number(e.target.value) }))
                }
              />
            </div>
          ))}
        </div>
      </div>

      <div className="flex items-center gap-3">
        <Button type="button" onClick={handleSave} disabled={mutation.isPending}>
          {mutation.isPending ? "Kaydediliyor…" : "Kaydet"}
        </Button>
        {message && <span className="text-sm text-muted-foreground">{message}</span>}
      </div>
    </div>
  );
}
