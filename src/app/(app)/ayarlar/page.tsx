import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { AyarlarForm } from "./ayarlar-form";
import { ExportImportForm } from "./export-import-form";
import { PasswordForm } from "./password-form";
import { DeleteAccountSection } from "./delete-account-section";
import { getAyarlarData } from "./data";

/** Bölüm 6.13 — Ayarlar: sistemin tüm ayarlanabilir parametreleri tek yerde. */
export default async function AyarlarPage() {
  const data = await getAyarlarData();

  return (
    <div className="flex flex-col gap-4 p-6">
      <h1 className="text-lg font-medium">Ayarlar</h1>

      {!data ? (
        <p className="text-sm text-muted-foreground">Veri yüklenemedi.</p>
      ) : (
        <>
          <Card>
            <CardHeader>
              <CardTitle>Parametreler</CardTitle>
            </CardHeader>
            <CardContent>
              <AyarlarForm data={data} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Hesap</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              <p className="text-sm text-muted-foreground">{data.email}</p>
              <PasswordForm />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Veri Yedekleme</CardTitle>
            </CardHeader>
            <CardContent>
              <ExportImportForm />
            </CardContent>
          </Card>

          <DeleteAccountSection email={data.email} />
        </>
      )}
    </div>
  );
}
