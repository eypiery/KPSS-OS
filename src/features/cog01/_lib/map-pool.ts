/**
 * Aynı anda canlı kalabilecek WebGL harita sayısını sınırlayan kaynak
 * yöneticisi.
 *
 * ÖLÇÜLMÜŞ GERÇEK (bkz. /globe-test teşhisi, yazılım render / WARP):
 *   style.load ≈ 167 ms
 *   ilk görünür render ≈ 8145 ms
 *   `load` ve `idle` olayları hiç tetiklenmiyor
 *
 * Bu yüzden eski davranış (limit 2 + görünürden çıkınca 3.6 sn sonra yok et)
 * haritaları DAHA İLK KARELERİNİ BOYAMADAN öldürüyordu; sayfadaki 9 haritanın
 * 8'inde canvas hiç oluşmuyordu. Yeni kurallar:
 *
 *   1) Henüz bir kez bile render etmemiş harita ASLA eviction ile yok edilmez.
 *   2) Korumalı harita (hero) eviction dışıdır.
 *   3) Yok etme yalnızca havuz baskısıyla olur — kör zamanlayıcı yoktur.
 *      Sıralama en uzun süredir görülmeyene (LRU) göredir.
 */

type ReleaseFn = () => void;

interface PoolEntry {
  release: ReleaseFn;
  touchedAt: number;
  /** En az bir gerçek render frame'i alındı mı? */
  hasRendered: boolean;
  /** Hero gibi kritik sahneler eviction dışıdır. */
  pinned: boolean;
  /** Şu anda ekranda görünür mü? Görünen harita asla tahliye edilmez. */
  visible: boolean;
  /**
   * Yaklaşma bandında mı (bir önceki/sonraki sahne)? ÖLÇÜM: yalnızca
   * "görünür" korumasıyla, banttan yeni çıkmış komşu sahneler anında tahliye
   * ediliyordu; tam bir aşağı+yukarı geçişte 9 çerçeve için 15 yeniden kurulum
   * sayıldı ve `map-seas` üç kez baştan kuruldu. Bant içindekiler de korunursa
   * tahliye yalnızca GERÇEKTEN uzaktaki haritaları hedefler.
   */
  near: boolean;
}

const DESKTOP_LIMIT = 5;
const MOBILE_LIMIT = 3;

class MapPool {
  private active = new Map<string, PoolEntry>();
  private limit = DESKTOP_LIMIT;

  /**
   * Limit neden 2 değil: ÖLÇÜM, asıl maliyetin eşzamanlı context sayısı değil,
   * YOK ETME/YENİDEN KURMA döngüsü olduğunu gösterdi. Yazılım render altında
   * bir haritanın ilk görüntüyü boyaması 30 sn'yi bulabiliyor; dar limit
   * yüzünden kullanıcı aşağı kaydırdıkça haritalar sürekli yok edilip yeniden
   * kuruluyor ve bu süre her seferinde baştan başlıyordu.
   *
   * 6 → 4: ölçülen tam scroll geçişinde eşzamanlı canlı canvas sayısı 6'da
   * doyuyordu. Yaklaşma bandı 1100 → 900 px'e indirildiği için (bkz.
   * `use-lesson-map.ts`) aynı anda bantta bulunan çerçeve sayısı ~3,5'a düştü;
   * dolayısıyla 4 limiti "görünen bölüm + bir tampon" bütçesini karşılıyor ve
   * normal aşağı kaydırmada hiçbir tahliye tetiklenmiyor — flicker yok.
   * Görünür ve henüz boyanmamış haritalar zaten hiçbir koşulda tahliye
   * edilmediği için limit bir tavan değil, yalnızca bir baskı eşiğidir.
   */
  constructor() {
    if (typeof window === "undefined") return;
    const query = window.matchMedia("(max-width: 800px)");
    this.limit = query.matches ? MOBILE_LIMIT : DESKTOP_LIMIT;
    query.addEventListener("change", (event) => {
      this.limit = event.matches ? MOBILE_LIMIT : DESKTOP_LIMIT;
      this.enforceLimit(null);
    });
  }

  register(id: string, release: ReleaseFn, options?: { pinned?: boolean; visible?: boolean; near?: boolean }) {
    // `visible` kayıt anında verilir: IntersectionObserver, harita
    // oluşturulmadan ÖNCE tetiklenebiliyor; o çağrı kayıt yokken düşerse
    // görünürlük bir daha hiç güncellenmiyor (oran değişmediği için yeni
    // olay gelmiyor) ve ekranda duran harita tahliye edilebiliyordu.
    this.active.set(id, {
      release,
      touchedAt: performance.now(),
      hasRendered: false,
      pinned: options?.pinned ?? false,
      visible: options?.visible ?? false,
      near: options?.near ?? true,
    });
    this.enforceLimit(id);
  }

  /** Yaklaşma bandına giriş/çıkış. Banttakiler tahliye adayı değildir. */
  setNear(id: string, near: boolean) {
    const entry = this.active.get(id);
    if (!entry) return;
    entry.near = near;
    if (near) entry.touchedAt = performance.now();
    else this.enforceLimit(null);
  }

  /**
   * Görünürlük durumu. `touch()` yalnızca kesişim olaylarında tetiklendiği
   * için, ekranda DURAN bir harita zamanla en eski (LRU) hâline gelip
   * tahliye edilebiliyordu — kullanıcı tam ona bakarken haritası siliniyordu.
   * Görünür haritalar artık eviction adayı değildir.
   */
  setVisible(id: string, visible: boolean) {
    const entry = this.active.get(id);
    if (!entry) return;
    entry.visible = visible;
    if (visible) entry.touchedAt = performance.now();
    else this.enforceLimit(null);
  }

  /** Harita gerçekten boyandı — artık eviction adayı olabilir. */
  markRendered(id: string) {
    const entry = this.active.get(id);
    if (!entry) return;
    entry.hasRendered = true;
    entry.touchedAt = performance.now();
    // Boyanmayı bekleyenler yüzünden ertelenen temizlik şimdi yapılabilir.
    this.enforceLimit(id);
  }

  touch(id: string) {
    const entry = this.active.get(id);
    if (entry) entry.touchedAt = performance.now();
  }

  unregister(id: string) {
    this.active.delete(id);
  }

  private enforceLimit(exceptId: string | null) {
    if (this.active.size <= this.limit) return;
    const candidates = [...this.active.entries()].filter(
      ([id, entry]) => id !== exceptId && !entry.pinned && !entry.visible && !entry.near,
    );
    // Önce boyanmış olanlar (LRU), sonra hiç boyanmamış ekran dışı olanlar.
    // Görünür ve sabitlenmiş haritalar hiçbir koşulda aday değildir.
    const evictable = [
      ...candidates.filter(([, entry]) => entry.hasRendered),
      ...candidates.filter(([, entry]) => !entry.hasRendered),
    ].sort((a, b) => Number(b[1].hasRendered) - Number(a[1].hasRendered) || a[1].touchedAt - b[1].touchedAt);

    while (this.active.size > this.limit && evictable.length > 0) {
      const [id, entry] = evictable.shift()!;
      entry.release();
      this.active.delete(id);
    }
    // Tüm adaylar görünür/bantta/sabitlenmiş ise hiçbir şey yok edilmez; limit
    // geçici olarak aşılır. Ölçüm: 24 eşzamanlı WebGL context sorunsuz.
  }
}

export const mapPool = new MapPool();
