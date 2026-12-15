"use client";

import { useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useMutation } from "@tanstack/react-query";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter } from "@/components/ui/card";
import { ChipToggle } from "@/components/ui/chip-toggle";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  createWrongAnswer,
  deleteWrongAnswer,
  updateWrongAnswer,
} from "@/actions/wrong-answers";
import { PhotoField } from "./photo-field";
import type { SubjectOption, TopicOption, WrongAnswerListItem } from "./data";
import { DIFFICULTY_LABELS, MISTAKE_REASON_LABELS, MISTAKE_REASON_LIST, STATUS_LABELS } from "./labels";

type DifficultyValue = "kolay" | "orta" | "zor";

type FormState = {
  subjectId: string;
  topicId: string;
  source: string;
  difficulty: DifficultyValue;
  mistakeReason: string;
  correctReasoning: string;
  tags: string;
};

const EMPTY_FORM: FormState = {
  subjectId: "",
  topicId: "",
  source: "",
  difficulty: "orta",
  mistakeReason: "",
  correctReasoning: "",
  tags: "",
};

function itemToForm(item: WrongAnswerListItem): FormState {
  return {
    subjectId: item.subjectId,
    topicId: item.topicId,
    source: item.source ?? "",
    difficulty: item.difficulty,
    mistakeReason: item.mistakeReason,
    correctReasoning: item.correctReasoning,
    tags: item.tags.join(", "),
  };
}

function WrongAnswerDialog({
  open,
  onOpenChange,
  subjects,
  subjectIndexById,
  topics,
  editingItem,
  initialForm,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  subjects: SubjectOption[];
  subjectIndexById: Map<string, number>;
  topics: TopicOption[];
  editingItem: WrongAnswerListItem | null;
  initialForm: FormState;
  onSaved: (item: WrongAnswerListItem) => void;
}) {
  const editingId = editingItem?.id ?? null;
  const [form, setForm] = useState<FormState>(initialForm);
  const [error, setError] = useState<string | null>(null);
  // Bölüm 6.8 (Should, RT2-14): foto yalnızca kayıt zaten varken eklenebilir
  // (Storage yolu `{userId}/{wrongAnswerId}.jpg`). Yeni kayıtta ilk "Kaydet"
  // sonrası dönen id ile foto alanı açılır; dialog hemen kapanmaz.
  const [savedId, setSavedId] = useState<string | null>(editingId);

  const createMutation = useMutation({ mutationFn: createWrongAnswer });
  const updateMutation = useMutation({ mutationFn: updateWrongAnswer });
  const isPending = createMutation.isPending || updateMutation.isPending;

  const formSubjectIndex = subjectIndexById.get(form.subjectId);
  const topicsForSubject = topics.filter((t) => t.subjectIndex === formSubjectIndex);

  function handleOpenChange(next: boolean) {
    if (next) {
      setForm(initialForm);
      setSavedId(editingId);
    }
    onOpenChange(next);
  }

  async function handleSave() {
    setError(null);
    if (!form.subjectId || !form.topicId || !form.mistakeReason || !form.correctReasoning.trim()) {
      setError("Ders, konu, hata nedeni ve doğru düşünce zorunlu.");
      return;
    }

    const tags = form.tags
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);

    const payload = {
      subjectId: form.subjectId,
      topicId: form.topicId,
      source: form.source.trim() || null,
      difficulty: form.difficulty,
      mistakeReason: form.mistakeReason as (typeof MISTAKE_REASON_LIST)[number],
      correctReasoning: form.correctReasoning.trim(),
      tags,
    };

    const subjectName = subjects.find((s) => s.id === form.subjectId)?.name ?? "";
    const topicName = topicsForSubject.find((t) => t.id === form.topicId)?.name ?? "";

    if (editingId && editingItem) {
      const result = await updateMutation.mutateAsync({ id: editingId, ...payload });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      onOpenChange(false);
      onSaved({
        ...editingItem,
        subjectId: form.subjectId,
        subjectName,
        topicId: form.topicId,
        topicName,
        source: payload.source,
        difficulty: payload.difficulty,
        mistakeReason: payload.mistakeReason,
        correctReasoning: payload.correctReasoning,
        tags,
      });
    } else {
      const result = await createMutation.mutateAsync(payload);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      // Yeni kayıt: dialog açık kalır, foto alanı yeni id ile devreye girer.
      setSavedId(result.data.id);
      onSaved({
        id: result.data.id,
        subjectId: form.subjectId,
        subjectName,
        topicId: form.topicId,
        topicName,
        source: payload.source,
        difficulty: payload.difficulty,
        mistakeReason: payload.mistakeReason,
        correctReasoning: payload.correctReasoning,
        tags,
        status: "acik",
        consecutiveCorrect: 0,
        photoPath: null,
      });
    }
  }

  function handleDone() {
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{editingId ? "Yanlışı Düzenle" : "Yanlış Ekle"}</DialogTitle>
        </DialogHeader>

        <div className="flex flex-col gap-3.5">
          <div className="flex flex-col gap-2">
            <Label>Ders</Label>
            <div className="flex flex-wrap gap-1.5">
              {subjects.map((s) => (
                <ChipToggle
                  key={s.id}
                  selected={form.subjectId === s.id}
                  onClick={() => setForm((f) => ({ ...f, subjectId: s.id, topicId: "" }))}
                  className="min-h-10 sm:min-h-9"
                >
                  {s.name}
                </ChipToggle>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="wa-topic">Konu</Label>
            <select
              id="wa-topic"
              value={form.topicId}
              onChange={(e) => setForm((f) => ({ ...f, topicId: e.target.value }))}
              disabled={!form.subjectId}
              className="select-native min-h-10"
            >
              <option value="">Konu seçin</option>
              {topicsForSubject.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-2">
            <Label>Hata Nedeni</Label>
            <div className="grid grid-cols-2 gap-1.5">
              {MISTAKE_REASON_LIST.map((reason) => (
                <ChipToggle
                  key={reason}
                  variant="block"
                  selected={form.mistakeReason === reason}
                  onClick={() => setForm((f) => ({ ...f, mistakeReason: reason }))}
                  className="min-h-10 sm:min-h-9"
                >
                  {MISTAKE_REASON_LABELS[reason]}
                </ChipToggle>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="wa-reasoning">Doğru Düşünce</Label>
            <Textarea
              id="wa-reasoning"
              value={form.correctReasoning}
              onChange={(e) => setForm((f) => ({ ...f, correctReasoning: e.target.value }))}
            />
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="wa-source">Kaynak (opsiyonel)</Label>
            <Input
              id="wa-source"
              value={form.source}
              onChange={(e) => setForm((f) => ({ ...f, source: e.target.value }))}
            />
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="wa-difficulty">Zorluk</Label>
            <select
              id="wa-difficulty"
              value={form.difficulty}
              onChange={(e) => setForm((f) => ({ ...f, difficulty: e.target.value as DifficultyValue }))}
              className="select-native min-h-10"
            >
              {(Object.keys(DIFFICULTY_LABELS) as DifficultyValue[]).map((d) => (
                <option key={d} value={d}>
                  {DIFFICULTY_LABELS[d]}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="wa-tags">Etiketler (virgülle ayrılmış, opsiyonel)</Label>
            <Input
              id="wa-tags"
              value={form.tags}
              onChange={(e) => setForm((f) => ({ ...f, tags: e.target.value }))}
            />
          </div>

          {savedId && (
            <PhotoField wrongAnswerId={savedId} initialPhotoPath={editingItem?.photoPath ?? null} />
          )}

          {error ? (
            <p role="alert" className="text-sm text-[var(--danger)]">
              {error}
            </p>
          ) : null}
        </div>

        <DialogFooter>
          {savedId && !editingId ? (
            <Button type="button" size="lg" onClick={handleDone} className="min-h-11">
              Bitti
            </Button>
          ) : (
            <Button type="button" size="lg" disabled={isPending} onClick={handleSave} className="min-h-11">
              {isPending ? "Kaydediliyor…" : "Kaydet"}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function YanlislarClient({
  initialItems,
  subjects,
  topics,
}: {
  initialItems: WrongAnswerListItem[];
  subjects: SubjectOption[];
  topics: TopicOption[];
}) {
  const searchParams = useSearchParams();
  const [items, setItems] = useState(initialItems);
  const [dialogOpen, setDialogOpen] = useState(searchParams.get("ekle") === "1");
  const [editingItem, setEditingItem] = useState<WrongAnswerListItem | null>(null);

  const [filterSubject, setFilterSubject] = useState("");
  const [filterTopic, setFilterTopic] = useState("");
  const [filterReason, setFilterReason] = useState("");
  const [filterStatus, setFilterStatus] = useState("");
  const [filterTag, setFilterTag] = useState("");
  const [search, setSearch] = useState("");

  const deleteMutation = useMutation({ mutationFn: deleteWrongAnswer });

  // Perf: `topics` artık her satırda 36 baytlık `subjectId` yerine `subjects[]`
  // içindeki konuma işaret eden küçük bir `subjectIndex` taşıyor (bkz. `data.ts`
  // perf notu) — bu harita, filtre/dialog'un eskisiyle birebir aynı sonucu
  // üretmesi için `subjectId` (form/filtre state'i) ile `subjectIndex` arasında
  // çeviri yapar.
  const subjectIndexById = useMemo(() => new Map(subjects.map((s, i) => [s.id, i])), [subjects]);
  const filterSubjectIndex = subjectIndexById.get(filterSubject);
  const topicsForFilter = topics.filter((t) => !filterSubject || t.subjectIndex === filterSubjectIndex);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return items.filter((item) => {
      if (filterSubject && item.subjectId !== filterSubject) return false;
      if (filterTopic && item.topicId !== filterTopic) return false;
      if (filterReason && item.mistakeReason !== filterReason) return false;
      if (filterStatus && item.status !== filterStatus) return false;
      if (filterTag && !item.tags.some((t) => t.toLowerCase().includes(filterTag.toLowerCase())))
        return false;
      if (query) {
        const haystack = `${item.subjectName} ${item.topicName} ${item.correctReasoning} ${item.source ?? ""}`.toLowerCase();
        if (!haystack.includes(query)) return false;
      }
      return true;
    });
  }, [items, filterSubject, filterTopic, filterReason, filterStatus, filterTag, search]);

  function openAddDialog() {
    setEditingItem(null);
    setDialogOpen(true);
  }

  function openEditDialog(item: WrongAnswerListItem) {
    setEditingItem(item);
    setDialogOpen(true);
  }

  const router = useRouter();

  // Optimistic silme: satır tıklanır tıklanmaz listeden kalkar; sunucu
  // reddederse (nadir — RLS/FK) geri eklenir. Önceki davranış (await sonrası
  // filtrele) kullanıcıya round-trip süresince "sildim mi silmedim mi"
  // belirsizliği yaşatıyordu.
  async function handleDelete(id: string) {
    const removed = items.find((i) => i.id === id);
    setItems((prev) => prev.filter((i) => i.id !== id));
    const result = await deleteMutation.mutateAsync(id);
    if (!result.ok && removed) {
      setItems((prev) => [removed, ...prev]);
    }
  }

  // Kayıt/güncelleme sonrası tam sayfa reload yerine (eski davranış tüm
  // JS/CSS'i yeniden indirip backend'de kazanılan hızı boşa çıkarıyordu):
  // yeni/güncellenmiş satır anında local state'e yazılır, RSC verisi ise
  // `router.refresh()` ile arka planda (bloklamadan) tazelenir.
  function handleSaved(item: WrongAnswerListItem) {
    setItems((prev) => {
      const exists = prev.some((i) => i.id === item.id);
      return exists ? prev.map((i) => (i.id === item.id ? item : i)) : [item, ...prev];
    });
    router.refresh();
  }

  const openCount = useMemo(() => items.filter((i) => i.status === "acik").length, [items]);
  const resolvedCount = items.length - openCount;
  const hasActiveFilter =
    Boolean(filterSubject || filterTopic || filterReason || filterStatus || filterTag || search);

  function resetFilters() {
    setFilterSubject("");
    setFilterTopic("");
    setFilterReason("");
    setFilterStatus("");
    setFilterTag("");
    setSearch("");
  }

  return (
    <div className="app-page flex flex-col gap-6">
      <header className="flex flex-col gap-5 border-b border-[var(--app-line)] pb-7 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="app-eyebrow">Düzeltme alanı</p>
          <h1 className="app-page-heading mt-3">Hatanın izini silme. Mantığını düzelt.</h1>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-muted-foreground">
            Yanlışları nedenleriyle yakala; aynı düşünce hatasının tekrarını engelle.
          </p>
        </div>
        <Button
          type="button"
          size="lg"
          data-primary-action
          onClick={openAddDialog}
          className="min-h-11 w-fit shrink-0"
        >
          <Plus className="size-4" aria-hidden="true" />
          Yanlış ekle
        </Button>
      </header>

      <section aria-label="Yanlış defteri özeti" className="grid grid-cols-3 gap-3">
        <div className="rounded-xl border border-[var(--app-soft-line)] bg-[var(--app-surface)] px-4 py-3">
          <span className="block text-xs text-muted-foreground">Toplam kayıt</span>
          <strong className="mt-1 block text-xl font-semibold text-foreground tabular-nums sm:text-2xl">
            {items.length}
          </strong>
        </div>
        <div className="rounded-xl border border-[var(--app-soft-line)] bg-[var(--app-surface)] px-4 py-3">
          <span className="block text-xs font-medium text-[var(--danger)]">Açık</span>
          <strong className="mt-1 block text-xl font-semibold text-foreground tabular-nums sm:text-2xl">
            {openCount}
          </strong>
        </div>
        <div className="rounded-xl border border-[var(--app-soft-line)] bg-[var(--app-surface)] px-4 py-3">
          <span className="block text-xs font-medium text-[var(--success)]">Çözüldü</span>
          <strong className="mt-1 block text-xl font-semibold text-foreground tabular-nums sm:text-2xl">
            {resolvedCount}
          </strong>
        </div>
      </section>

      <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-[var(--app-soft-line)] bg-[var(--app-surface)] p-3">
        <select
          aria-label="Ders filtresi"
          value={filterSubject}
          onChange={(e) => {
            setFilterSubject(e.target.value);
            setFilterTopic("");
          }}
          className="select-native min-h-11 w-full sm:min-h-9 sm:w-auto"
        >
          <option value="">Tüm dersler</option>
          {subjects.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>

        <select
          aria-label="Konu filtresi"
          value={filterTopic}
          onChange={(e) => setFilterTopic(e.target.value)}
          className="select-native min-h-11 w-full sm:min-h-9 sm:w-auto"
        >
          <option value="">Tüm konular</option>
          {topicsForFilter.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>

        <select
          aria-label="Hata nedeni filtresi"
          value={filterReason}
          onChange={(e) => setFilterReason(e.target.value)}
          className="select-native min-h-11 w-full sm:min-h-9 sm:w-auto"
        >
          <option value="">Tüm nedenler</option>
          {MISTAKE_REASON_LIST.map((r) => (
            <option key={r} value={r}>
              {MISTAKE_REASON_LABELS[r]}
            </option>
          ))}
        </select>

        <select
          aria-label="Durum filtresi"
          value={filterStatus}
          onChange={(e) => setFilterStatus(e.target.value)}
          className="select-native min-h-11 w-full sm:min-h-9 sm:w-auto"
        >
          <option value="">Tüm durumlar</option>
          {(Object.keys(STATUS_LABELS) as ("acik" | "cozuldu")[]).map((s) => (
            <option key={s} value={s}>
              {STATUS_LABELS[s]}
            </option>
          ))}
        </select>

        <Input
          aria-label="Etiket ara"
          placeholder="Etiket ara…"
          value={filterTag}
          onChange={(e) => setFilterTag(e.target.value)}
          className="min-h-11 w-full sm:min-h-9 sm:w-36"
        />

        <Input
          aria-label="Yanlışlarda ara"
          placeholder="Ara…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="min-h-11 w-full sm:min-h-9 sm:w-48"
        />

        {hasActiveFilter && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={resetFilters}
            className="min-h-11 sm:ml-auto sm:min-h-9"
          >
            Temizle
          </Button>
        )}
      </div>

      {filtered.length === 0 ? (
        <div className="border-l-2 border-[var(--section-accent)] bg-[var(--app-surface)] px-5 py-6">
          <p className="font-medium text-foreground">
            {items.length === 0
              ? "Henüz yanlış kaydı eklenmemiş."
              : "Seçili filtrelere uyan kayıt bulunamadı."}
          </p>
          <p className="mt-1.5 text-sm text-muted-foreground">
            {items.length === 0
              ? "Çözemediğin veya hata yaptığın soruları doğru mantığıyla buraya kaydet."
              : "Filtreleri sıfırlayarak tüm kayıtları yeniden görebilirsin."}
          </p>
          {items.length === 0 ? (
            <Button type="button" size="lg" onClick={openAddDialog} className="mt-4 min-h-11">
              İlk yanlışı ekle
            </Button>
          ) : (
            <Button type="button" variant="outline" size="lg" onClick={resetFilters} className="mt-4 min-h-11">
              Filtreleri sıfırla
            </Button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((item) => (
            <Card
              key={item.id}
              size="sm"
              className="justify-between border-t-2 border-t-[var(--section-accent)] bg-[var(--app-surface)]"
            >
              <CardContent className="flex flex-col gap-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <span className="block text-xs font-medium text-muted-foreground">
                      {item.subjectName}
                    </span>
                    <h2 className="mt-0.5 break-words text-sm font-semibold text-foreground">
                      {item.topicName}
                    </h2>
                  </div>
                  <Badge
                    variant={item.status === "cozuldu" ? "default" : "outline"}
                    className="shrink-0"
                  >
                    {STATUS_LABELS[item.status]}
                  </Badge>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge variant="outline" className="w-fit">
                    {MISTAKE_REASON_LABELS[item.mistakeReason as keyof typeof MISTAKE_REASON_LABELS] ??
                      item.mistakeReason}
                  </Badge>
                  {item.source && (
                    <span className="text-xs text-muted-foreground">{item.source}</span>
                  )}
                </div>

                <p className="break-words text-sm leading-relaxed text-muted-foreground">
                  {item.correctReasoning}
                </p>
              </CardContent>

              <CardFooter className="flex items-center justify-end gap-1 bg-[var(--app-surface-strong)] py-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => openEditDialog(item)}
                  className="min-h-10 gap-1.5 sm:min-h-8"
                >
                  <Pencil className="size-3.5" aria-hidden="true" />
                  Düzenle
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => handleDelete(item.id)}
                  className="min-h-10 gap-1.5 text-[var(--danger)] hover:bg-[var(--danger)]/10 hover:text-[var(--danger)] sm:min-h-8"
                >
                  <Trash2 className="size-3.5" aria-hidden="true" />
                  Sil
                </Button>
              </CardFooter>
            </Card>
          ))}
        </div>
      )}

      <WrongAnswerDialog
        key={editingItem?.id ?? "new"}
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        subjects={subjects}
        subjectIndexById={subjectIndexById}
        topics={topics}
        editingItem={editingItem}
        initialForm={editingItem ? itemToForm(editingItem) : EMPTY_FORM}
        onSaved={handleSaved}
      />
    </div>
  );
}
