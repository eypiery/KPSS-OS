import { Mail } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { AyarlarForm } from "./ayarlar-form";
import { ExportImportForm } from "./export-import-form";
import { PasswordForm } from "./password-form";
import { DeleteAccountSection } from "./delete-account-section";
import { getAyarlarData } from "./data";

/** Bölüm 6.13 — Ayarlar: sistemin tüm ayarlanabilir parametreleri tek yerde. */
export default async function AyarlarPage() {
  const data = await getAyarlarData();

  return (
    <div className="app-page">
      <div className="mx-auto max-w-4xl space-y-6">
        <header className="border-b border-[var(--app-line)] pb-6">
          <p className="app-eyebrow">Çalışma tercihleri ve hesap</p>
          <h1 className="app-page-heading mt-2">Ayarlar</h1>
          <p className="mt-2.5 max-w-2xl text-sm leading-6 text-muted-foreground">
            Sınav tarihini, hedef netlerini, aralıklı tekrar sınırlarını ve hesap güvenliğini tek yerden yönet.
          </p>
        </header>

        {!data ? (
          <section className="rounded-xl border-l-2 border-warning bg-[color-mix(in_srgb,var(--warning)_10%,var(--app-surface))] p-5 ring-1 ring-[var(--app-soft-line)]" role="status">
            <h2 className="font-heading text-base font-semibold text-foreground">Ayarlar şu an yüklenemedi</h2>
            <p className="mt-1.5 text-sm text-muted-foreground">
              Oturum bilgilerin veya çalışma parametrelerin alınamadı. Sayfayı yenileyip yeniden deneyebilirsin.
            </p>
          </section>
        ) : (
          <div className="space-y-6">
            <Card>
              <CardHeader className="border-b border-[var(--app-soft-line)]">
                <CardTitle>
                  <h2>Parametreler</h2>
                </CardTitle>
                <CardDescription>
                  Program, tekrar kuyruğu ve görünüm tercihlerini çalışma ritmine göre düzenle.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <AyarlarForm data={data} />
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="border-b border-[var(--app-soft-line)]">
                <CardTitle>
                  <h2>Hesap ve Güvenlik</h2>
                </CardTitle>
                <CardDescription>
                  Oturum e-posta adresini görüntüle ve parolanı güncelle.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-5">
                <div className="flex items-center gap-3 rounded-lg border border-[var(--app-soft-line)] bg-[var(--app-surface-subtle)] px-3.5 py-2.5">
                  <Mail className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-medium text-muted-foreground">Hesap e-postası</div>
                    <div className="truncate text-sm font-medium text-foreground">{data.email ?? "E-posta tanımlı değil"}</div>
                  </div>
                </div>
                <PasswordForm />
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="border-b border-[var(--app-soft-line)]">
                <CardTitle>
                  <h2>Veri Yedekleme</h2>
                </CardTitle>
                <CardDescription>
                  Çalışma geçmişini JSON olarak dışa aktar veya boş bir hesaba geri yükle.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <ExportImportForm />
              </CardContent>
            </Card>

            <DeleteAccountSection email={data.email} />
          </div>
        )}
      </div>
    </div>
  );
}
