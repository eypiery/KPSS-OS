import { z } from "zod";

/**
 * Client (kayit/page.tsx) ve server (kayit/actions.ts) AYNI şemayı import
 * eder — iki ayrı validation tanımının zamanla sapması riskini yapısal
 * olarak ortadan kaldırır. `server-only` YOK: bu modül bilerek izomorfik
 * (client component'ten de import edilebilir).
 *
 * Supabase Dashboard'daki gerçek Auth password policy (min length + karakter
 * seti) bu değerlerle EN AZ aynı sıkılıkta ayarlanmalı — aksi halde bu
 * şemadan geçen bir parola Supabase tarafında `weak_password` ile
 * reddedilebilir (bkz. `signup-errors.ts`, bu durum kullanıcıya gerçek bir
 * hata olarak gösterilir, sessizce yutulmaz).
 */
export const PASSWORD_MIN_LENGTH = 10;

export const emailSchema = z.string().trim().min(1, "E-posta gerekli.").email("Geçerli bir e-posta girin.");

export const passwordSchema = z
  .string()
  .min(PASSWORD_MIN_LENGTH, `Parola en az ${PASSWORD_MIN_LENGTH} karakter olmalı.`)
  .regex(/[a-z]/, "Parola en az bir küçük harf içermeli.")
  .regex(/[A-Z]/, "Parola en az bir büyük harf içermeli.")
  .regex(/[0-9]/, "Parola en az bir rakam içermeli.")
  .regex(/[^A-Za-z0-9]/, "Parola en az bir sembol içermeli.");

export const signUpSchema = z
  .object({
    email: emailSchema,
    password: passwordSchema,
    passwordConfirm: z.string().min(1, "Parola tekrarı gerekli."),
  })
  .refine((data) => data.password === data.passwordConfirm, {
    message: "Parolalar eşleşmiyor.",
    path: ["passwordConfirm"],
  });

export type SignUpFormValues = z.infer<typeof signUpSchema>;
