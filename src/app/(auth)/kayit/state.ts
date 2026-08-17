/**
 * `actions.ts`'ten BİLEREK ayrı — o dosya `"use server"` modülüdür ve
 * Next.js böyle bir dosyada yalnızca async fonksiyon export edilmesine izin
 * verir (bkz. https://nextjs.org/docs/messages/invalid-use-server-value).
 * `SignUpState` (tip) ve `initialSignUpState` (runtime object) bu kuralı
 * ihlal ediyordu — canlı ortamda `A "use server" file can only export async
 * functions, found object.` hatasıyla ampirik olarak doğrulandı. Bu dosyada
 * `"use server"` YOKTUR.
 */

export type SignUpState = {
  status: "idle" | "check-email" | "error";
  error?: string;
  fieldErrors?: Partial<Record<"email" | "password" | "passwordConfirm", string>>;
};

export const initialSignUpState: SignUpState = { status: "idle" };
