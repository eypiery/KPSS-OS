/**
 * Red Team Wave 2 — C-13 (BOUND-01). Kullanıcı-kontrollü metin/dizi
 * alanlarının adlandırılmış üst sınırları.
 *
 * İLKE: eğitim içeriğini GEREKSİZ yere kısıtlama. Bu sınırlar "kullanıcıyı
 * engellemek" için değil, sınırsız bir alanın depolama/işlem tarafında
 * açık uçlu bırakılmasını önlemek içindir — hepsi gerçekçi kullanımın çok
 * üzerinde seçilmiştir. Aşan girdi SESSİZCE KIRPILMAZ; açık ve güvenli bir
 * doğrulama mesajıyla reddedilir (kullanıcı ne olduğunu bilir).
 *
 * TÜREV TABANI (canlı/seed ölçümleri, 2026-08-18): global katalog 6 ders /
 * 104 konu. Dizi sınırları bu gerçek kardinalitelere hareket payı
 * eklenerek verilmiştir.
 */

/** 6 gerçek ders var; katalog büyümesi için hareket payı. */
export const MAX_EXAM_SUBJECT_RESULTS = 20;
/** 104 gerçek konu var; katalog büyümesi için ~2× hareket payı. */
export const MAX_EXAM_TOPIC_RESULTS = 200;

/** Deneme adı / yayınevi gibi kısa serbest metinler. */
export const MAX_NAME_LENGTH = 200;
/** Serbest not alanları (deneme notu, iptal gerekçesi). */
export const MAX_NOTE_LENGTH = 2_000;
/**
 * "Doğru düşünce" ve workbook kart yüzleri GERÇEK eğitim içeriğidir —
 * bilinçli olarak cömert tutulur (uzun bir çözüm anlatımı rahatça sığar).
 */
export const MAX_LEARNING_TEXT_LENGTH = 5_000;

export const MAX_TAG_COUNT = 20;
export const MAX_TAG_LENGTH = 50;

/** SOCIAL-S1 §6 — görünen ad/biyografi. Kullanıcı adının kendi sınırları (`domain/social/username.ts`) burada DEĞİL — format/rezerve mantığıyla birlikte, kendi policy modülünde yaşar. */
export const MAX_DISPLAY_NAME_LENGTH = 50;
export const MAX_BIO_LENGTH = 160;

/** SOCIAL-S2 §8 — gönderi metni (manuel veya doğrulanmış gönderiye eklenen serbest yorum). */
export const MAX_CAPTION_LENGTH = 500;

/** SOCIAL-S4 §7 — yorum gövdesi. */
export const MAX_COMMENT_BODY_LENGTH = 500;

/** SOCIAL-S6 §2 — kullanıcı arama sorgusu. Alt sınır aşırı geniş/pahalı sonuç kümelerini önler; üst sınır username/displayName'in kendi üst sınırlarını (30/50) zaten aşan bir girdinin hiçbir şeyle eşleşemeyeceğini erken reddeder. */
export const MIN_SEARCH_QUERY_LENGTH = 2;
export const MAX_SEARCH_QUERY_LENGTH = 50;

/** AI-COACH-BACKEND-A — AI Koç kullanıcı mesajı ve konuşma sınırları */
export const MAX_AI_MESSAGE_LENGTH = 1_000;
export const MAX_AI_THREAD_TITLE_LENGTH = 100;
export const MAX_AI_ASSISTANT_CONTENT_LENGTH = 5_000;

/** AI-COACH-MULTI-MODEL-A — Muse Glimmer'a gönderilen soru fotoğrafı için sunucu-taraflı üst sınır (kod çözülmüş bayt). */
export const MAX_AI_IMAGE_BYTES = 4 * 1024 * 1024;
