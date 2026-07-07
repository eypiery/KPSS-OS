"use client";

import { useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useMutation } from "@tanstack/react-query";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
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
import { cn } from "@/lib/utils";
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
  topics,
  editingId,
  initialForm,
  initialPhotoPath,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  subjects: SubjectOption[];
  topics: TopicOption[];
  editingId: string | null;
  initialForm: FormState;
  initialPhotoPath: string | null;
  onSaved: () => void;
}) {
  const [form, setForm] = useState<FormState>(initialForm);
  const [error, setError] = useState<string | null>(null);
  // Bölüm 6.8 (Should, RT2-14): foto yalnızca kayıt zaten varken eklenebilir
  // (Storage yolu `{userId}/{wrongAnswerId}.jpg`). Yeni kayıtta ilk "Kaydet"
  // sonrası dönen id ile foto alanı açılır; dialog hemen kapanmaz.
  const [savedId, setSavedId] = useState<string | null>(editingId);

  const createMutation = useMutation({ mutationFn: createWrongAnswer });
  const updateMutation = useMutation({ mutationFn: updateWrongAnswer });
  const isPending = createMutation.isPending || updateMutation.isPending;

  const topicsForSubject = topics.filter((t) => t.subjectId === form.subjectId);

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

    if (editingId) {
      const result = await updateMutation.mutateAsync({ id: editingId, ...payload });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      onOpenChange(false);
      onSaved();
    } else {
      const result = await createMutation.mutateAsync(payload);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      // Yeni kayıt: dialog açık kalır, foto alanı yeni id ile devreye girer.
      setSavedId(result.data.id);
    }
  }

  function handleDone() {
    onOpenChange(false);
    onSaved();
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{editingId ? "Yanlışı Düzenle" : "Yanlış Ekle"}</DialogTitle>
        </DialogHeader>

        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-2">
            <Label>Ders</Label>
            <div className="flex flex-wrap gap-1.5">
              {subjects.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setForm((f) => ({ ...f, subjectId: s.id, topicId: "" }))}
                  className={cn(
                    "rounded-full border border-border px-3 py-1 text-sm",
                    form.subjectId === s.id ? "bg-accent text-accent-foreground" : "text-muted-foreground",
                  )}
                >
                  {s.name}
                </button>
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
              className="h-9 rounded-md border border-input bg-transparent px-3 text-sm"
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
                <button
                  key={reason}
                  type="button"
                  onClick={() => setForm((f) => ({ ...f, mistakeReason: reason }))}
                  className={cn(
                    "rounded-md border border-border px-2 py-2 text-sm",
                    form.mistakeReason === reason
                      ? "bg-accent text-accent-foreground"
                      : "text-muted-foreground",
                  )}
                >
                  {MISTAKE_REASON_LABELS[reason]}
                </button>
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
              className="h-9 rounded-md border border-input bg-transparent px-3 text-sm"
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

          {savedId && <PhotoField wrongAnswerId={savedId} initialPhotoPath={initialPhotoPath} />}

          {error ? (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          ) : null}
        </div>

        <DialogFooter>
          {savedId && !editingId ? (
            <Button type="button" onClick={handleDone}>
              Bitti
            </Button>
          ) : (
            <Button type="button" disabled={isPending} onClick={handleSave}>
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

  const topicsForFilter = topics.filter((t) => !filterSubject || t.subjectId === filterSubject);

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

  async function handleDelete(id: string) {
    const result = await deleteMutation.mutateAsync(id);
    if (result.ok) {
      setItems((prev) => prev.filter((i) => i.id !== id));
    }
  }

  function refreshAfterSave() {
    // Sunucu tarafında `revalidatePath` yapıldı; bu ekranda tam listeyi RSC'den
    // yeniden almak için basitçe sayfayı yeniden yükletmek yerine, yeni kayıt
    // dialog kapanınca kullanıcı listeyi manuel yenileyebilir (Bölüm 20'de bu
    // ekran için optimistic-update zorunluluğu yok — yalnızca Quick Log'da var).
    window.location.reload();
  }

  return (
    <div className="flex flex-col gap-4 p-6">
      <div className="flex items-center justify-between">
        <h1 className="text-lg font-medium">Yanlış Defteri</h1>
        <Button type="button" onClick={openAddDialog}>
          Yanlış Ekle
        </Button>
      </div>

      <div className="flex flex-wrap gap-2">
        <select
          value={filterSubject}
          onChange={(e) => {
            setFilterSubject(e.target.value);
            setFilterTopic("");
          }}
          className="h-9 rounded-md border border-input bg-transparent px-2 text-sm"
        >
          <option value="">Tüm dersler</option>
          {subjects.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>

        <select
          value={filterTopic}
          onChange={(e) => setFilterTopic(e.target.value)}
          className="h-9 rounded-md border border-input bg-transparent px-2 text-sm"
        >
          <option value="">Tüm konular</option>
          {topicsForFilter.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>

        <select
          value={filterReason}
          onChange={(e) => setFilterReason(e.target.value)}
          className="h-9 rounded-md border border-input bg-transparent px-2 text-sm"
        >
          <option value="">Tüm nedenler</option>
          {MISTAKE_REASON_LIST.map((r) => (
            <option key={r} value={r}>
              {MISTAKE_REASON_LABELS[r]}
            </option>
          ))}
        </select>

        <select
          value={filterStatus}
          onChange={(e) => setFilterStatus(e.target.value)}
          className="h-9 rounded-md border border-input bg-transparent px-2 text-sm"
        >
          <option value="">Tüm durumlar</option>
          {(Object.keys(STATUS_LABELS) as ("acik" | "cozuldu")[]).map((s) => (
            <option key={s} value={s}>
              {STATUS_LABELS[s]}
            </option>
          ))}
        </select>

        <Input
          placeholder="Etiket ara…"
          value={filterTag}
          onChange={(e) => setFilterTag(e.target.value)}
          className="h-9 w-32"
        />

        <Input
          placeholder="Ara…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="h-9 w-48"
        />
      </div>

      {filtered.length === 0 ? (
        <p className="text-sm text-muted-foreground">Kayıt bulunamadı.</p>
      ) : (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((item) => (
            <Card key={item.id} size="sm">
              <CardContent className="flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-sm font-medium">
                    {item.subjectName} · {item.topicName}
                  </span>
                  <Badge variant={item.status === "cozuldu" ? "default" : "outline"}>
                    {STATUS_LABELS[item.status]}
                  </Badge>
                </div>
                <Badge variant="outline" className="w-fit">
                  {MISTAKE_REASON_LABELS[item.mistakeReason as keyof typeof MISTAKE_REASON_LABELS] ??
                    item.mistakeReason}
                </Badge>
                <p className="text-sm text-muted-foreground">{item.correctReasoning}</p>
                <div className="flex justify-end gap-2 text-xs">
                  <button type="button" onClick={() => openEditDialog(item)} className="underline">
                    Düzenle
                  </button>
                  <button type="button" onClick={() => handleDelete(item.id)} className="underline">
                    Sil
                  </button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <WrongAnswerDialog
        key={editingItem?.id ?? "new"}
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        subjects={subjects}
        topics={topics}
        editingId={editingItem?.id ?? null}
        initialForm={editingItem ? itemToForm(editingItem) : EMPTY_FORM}
        initialPhotoPath={editingItem?.photoPath ?? null}
        onSaved={refreshAfterSave}
      />
    </div>
  );
}
