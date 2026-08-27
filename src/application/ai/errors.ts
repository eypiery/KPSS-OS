import { DomainError } from "@/application/safe-error";

/**
 * AI-COACH-BACKEND-A — Güvenli, kullanıcı-dostu Türkçe domain hataları.
 * Ham HTTP, veritabanı veya sağlayıcı sızıntısı içermez.
 */

export class AiNotAuthenticatedError extends DomainError {
  constructor(message = "Oturum açmanız gerekiyor.") {
    super(message);
    this.name = "AiNotAuthenticatedError";
  }
}

export class AiInvalidMessageError extends DomainError {
  constructor(message = "Mesaj metni geçerli değil veya izin verilen sınırı aşıyor.") {
    super(message);
    this.name = "AiInvalidMessageError";
  }
}

export class AiThreadNotFoundError extends DomainError {
  constructor(message = "Konuşma bulunamadı.") {
    super(message);
    this.name = "AiThreadNotFoundError";
  }
}

export class AiThreadForbiddenError extends DomainError {
  constructor(message = "Bu konuşmaya erişim yetkiniz yok.") {
    super(message);
    this.name = "AiThreadForbiddenError";
  }
}

export class AiRateLimitedError extends DomainError {
  constructor(message = "Çok hızlı istek gönderiyorsun. Biraz sonra tekrar dene.") {
    super(message);
    this.name = "AiRateLimitedError";
  }
}

export class AiProviderNotConfiguredError extends DomainError {
  constructor(message = "AI sağlayıcısı henüz yapılandırılmamış.") {
    super(message);
    this.name = "AiProviderNotConfiguredError";
  }
}

export class AiProviderUnavailableError extends DomainError {
  /**
   * AI-COACH-NVIDIA-COMPAT-A — dahili tanı amaçlı, ASLA kullanıcıya/istemciye
   * gösterilmez (`toSafeError` yalnızca `.message`i çıkarır). API anahtarı
   * veya Authorization başlığı ASLA burada saklanmaz — yalnızca HTTP durum
   * kodu (ör. 404 "model bulunamadı" ile genel 5xx'i ayırt etmek için).
   */
  readonly httpStatus?: number;

  constructor(
    message = "AI servisi şu anda yanıt vermiyor. Lütfen daha sonra tekrar dene.",
    httpStatus?: number,
  ) {
    super(message);
    this.name = "AiProviderUnavailableError";
    this.httpStatus = httpStatus;
  }
}

export class AiProviderTimeoutError extends DomainError {
  constructor(message = "AI servisi zaman aşımına uğradı. Lütfen daha sonra tekrar dene.") {
    super(message);
    this.name = "AiProviderTimeoutError";
  }
}

export class AiProviderInvalidResponseError extends DomainError {
  constructor(message = "AI servisinden geçersiz yanıt alındı.") {
    super(message);
    this.name = "AiProviderInvalidResponseError";
  }
}
