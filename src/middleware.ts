import { NextResponse, type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";

export async function middleware(request: NextRequest) {
  // Server Action çağrıları (Next.js'in `next-action` header'ıyla işaretlediği
  // POST'lar) zaten kendi içinde `auth.getUser()` ile aynı ağ doğrulamasını
  // yapıyor (bkz. `actions/*.ts`) ve gerekirse kendi çerez yenilemesini kendi
  // yapabiliyor (Server Action'larda `cookies().set()` mümkün — Server
  // Component'lerin aksine). Bu istekler için middleware'de tekrar
  // `updateSession` çalıştırmak aynı Supabase Auth ağ isteğini iki kez atmak
  // demek; her tıklamada çift gecikme yaratıyordu. Sayfa GET'lerinde davranış
  // değişmiyor — yalnızca action POST'ları burada atlanıyor.
  if (request.headers.has("next-action")) {
    return NextResponse.next();
  }
  return updateSession(request);
}

export const config = {
  matcher: [
    /*
     * `(app)` korumalı grubu ve `(auth)/giris` dışındaki her şeyi eşleştir;
     * statik dosyalar ve Next.js iç yollarını hariç tut.
     */
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
