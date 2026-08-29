# Kümeler

## Konu Kimliği
MAT-14

## Ana Konu
Kümeler

## Alt Konular
- Yok

## Öğrenme Hedefleri
- Küme işlemleri ve Venn şeması kullanmak
- Eleman sayısı problemleri çözmek

## Ön Koşullar
- MAT-01 Temel Kavramlar

## Sonraki Konular
- MAT-15 Permütasyon, Kombinasyon ve Olasılık

## KPSS Önemi
Orta

## Son 10+ Yıl Soru Eğilimi
Eleman sayısı (Venn) problemi olarak düzenli görülür.

> Not: Eğilim, web araştırmasıyla derlenen nitel gözlemdir; kesin sayısal dağılım, Source Library'de Onaylı ÖSYM dağılım kaynağıyla doğrulanacaktır.

## Kullanılacak Kaynaklar
### Kitaplar
- Editorial Source Library'de bu konuya atanmış **Onaylı** T-3/T-5 kaynak(lar) — *Kaynak Sorumlusu tarafından doldurulacak (Zero Fabrication: bu belge gerçek kitap adı uydurmaz)*

### Video kaynakları
- Editorial Source Library'de bu konuya atanmış **Onaylı** T-6 kaynak(lar) — *doldurulacak*

### Mevzuat
- Gerekmiyor (Matematik)

### ÖSYM çıkmış soruları
- Son 10+ yıl KPSS Önlisans GY çıkmış soruları — T-1, Primary (Library'de kayıtlanacak)

## Ham Not
Kaynak tabanı: MEB notları + KPSS yayın anlatımları (çoklu kaynak; çelişki yok).

- Küme: iyi tanımlanmış nesneler topluluğu. Eleman: kümedeki her nesne.
- s(A): A kümesinin eleman sayısı (kardinalite).
- Boş küme: ∅ veya {}; eleman sayısı 0. Her kümenin alt kümesidir.
- Alt küme: A'nın her elemanı B'de ise A ⊆ B.
- n elemanlı bir kümenin alt küme sayısı: 2ⁿ. Öz alt küme sayısı: 2ⁿ − 1 (kendisi hariç). Boş küme dahil.
- r elemanlı alt küme sayısı: C(n, r).
- Birleşim A∪B: A veya B'de olan elemanlar. Kesişim A∩B: hem A hem B'de olanlar.
- Fark AB (A−B): A'da olup B'de olmayanlar.
- Tümleyen A': evrensel kümede olup A'da olmayanlar.
- Eleman sayısı (içerme-dışlama): s(A∪B) = s(A) + s(B) − s(A∩B).
- Üç küme: s(A∪B∪C) = s(A)+s(B)+s(C) − s(A∩B) − s(A∩C) − s(B∩C) + s(A∩B∩C).
- Ayrık kümeler: A∩B = ∅ → s(A∪B) = s(A) + s(B).
- s(AB) = s(A) − s(A∩B). Yalnız A'da olanlar = s(A) − s(A∩B).
- De Morgan: (A∪B)' = A'∩B'; (A∩B)' = A'∪B'.
- Venn şeması: iki/üç daire ile bölgeler; "yalnız", "en az bir", "hiçbiri" ifadeleri bölgelerle okunur.
- "En az biri" = s(A∪B); "hiçbiri" = evrensel − s(A∪B).

## Çalışma Notu
### 1. Temel Kavramlar
- s(A) = eleman sayısı; ∅ eleman sayısı 0, her kümenin alt kümesi.
- Alt küme sayısı 2ⁿ · öz alt küme 2ⁿ−1 · r'li alt küme C(n,r).

### 2. İşlemler
- ∪ birleşim (veya), ∩ kesişim (ve), \ fark, ′ tümleyen.
- De Morgan: (A∪B)′ = A′∩B′ ve (A∩B)′ = A′∪B′.

### 3. Eleman Sayısı Formülleri (en sık soru)
- İki küme: s(A∪B) = s(A) + s(B) − s(A∩B).
- Üç küme: tekli topla − ikili kesişimleri çıkar + üçlü kesişimi ekle.
- Ayrık: kesişim ∅ ise toplam doğrudan.

### 4. Venn Bölge Dili
| İfade | Bölge |
|---|---|
| yalnız A | s(A) − s(A∩B) |
| en az biri | s(A∪B) |
| hiçbiri | evrensel − s(A∪B) |
| tam olarak biri | s(A∪B) − s(A∩B) |

### 5. Çözüm Yolu
- Problemlerde Venn çiz, EN İÇTEKİ (üçlü kesişim) bölgeden dışa doğru doldur; çift sayımı önler.

## Konu Özeti
Kümeler, KPSS'de büyük ölçüde eleman sayısı (Venn şeması) problemleriyle sorulur; teori kısmı alt küme sayıları ve işlem tanımlarıyla sınırlıdır.

Temel kavramlar: s(A) bir kümenin eleman sayısıdır; boş kümenin eleman sayısı 0'dır ve boş küme her kümenin alt kümesidir. n elemanlı bir kümenin alt küme sayısı 2ⁿ, öz alt küme sayısı (kendisi hariç) 2ⁿ − 1'dir; tam r elemanlı alt küme sayısı ise C(n, r) ile bulunur.

İşlemler dört tanedir: birleşim (veya), kesişim (ve), fark (A'da olup B'de olmayan) ve tümleyen (evrenselde olup kümede olmayan). De Morgan kuralları işlem tümleyenlerini çevirir: (A∪B)' = A'∩B' ve (A∩B)' = A'∪B'.

Sınavın çekirdeği eleman sayısı formülüdür: s(A∪B) = s(A) + s(B) − s(A∩B) — kesişimin bir kez fazla sayıldığı için çıkarılması. Üç kümede tekli sayılar toplanır, ikili kesişimler çıkarılır, üçlü kesişim geri eklenir. Ayrık kümelerde (kesişim boşsa) toplam doğrudan alınır.

Venn şeması problemlerinde ifadeler bölgelere çevrilir: "yalnız A" = s(A) − s(A∩B); "en az biri" = s(A∪B); "hiçbiri" = evrensel küme − s(A∪B). Çözümde en içteki (üçlü kesişim) bölgeden dışa doğru doldurmak çift sayımı önler.

## Workbook Kartları
1. **S:** n elemanlı bir kümenin alt küme sayısı kaçtır? **C:** 2ⁿ.
2. **S:** n elemanlı bir kümenin öz alt küme sayısı kaçtır? **C:** 2ⁿ − 1 (kümenin kendisi hariç tutulur).
3. **S:** s(A∪B) formülü nedir? **C:** s(A) + s(B) − s(A∩B).
4. **S:** Boş kümenin eleman sayısı ve alt küme sayısı kaçtır? **C:** Eleman sayısı 0; alt küme sayısı 2⁰ = 1 (yalnız kendisi).
5. **S:** "Yalnız A kümesinde olan" elemanların sayısı nasıl bulunur? **C:** s(A) − s(A∩B).
6. **S:** İki kümeden "en az birinde" bulunanların sayısı hangi ifadeye eşittir? **C:** s(A∪B).
7. **S:** De Morgan kurallarına göre (A∪B)' neye eşittir? **C:** A' ∩ B'.
8. **S:** A ve B ayrık kümelerse s(A∪B) nedir? **C:** s(A) + s(B) (kesişim boş olduğundan çıkarılacak terim yoktur).
9. **S:** n elemanlı kümenin tam r elemanlı alt küme sayısı nasıl bulunur? **C:** C(n, r) — kombinasyonla.
10. **S:** Üç kümede s(A∪B∪C) formülünde üçlü kesişim hangi işaretle yer alır? **C:** Artı (+) — tekliler toplanır, ikililer çıkarılır, üçlü geri eklenir.

## Karıştırılan Bilgiler
- **Alt küme (2ⁿ) vs öz alt küme (2ⁿ−1):** öz alt kümede yalnız kümenin KENDİSİ dışlanır; boş küme öz alt kümedir.
- **Birleşim formülünde işaret:** kesişim ÇIKARILIR (bir kez fazla sayıldığı için); eklemek en yaygın hatadır.
- **"En az biri" vs "tam olarak biri":** ilki s(A∪B), ikincisi s(A∪B) − s(A∩B); ikisi karışır.
- **∈ (eleman) vs ⊆ (alt küme):** eleman "içinde", alt küme "kapsanır"; {a} ⊆ A ama a ∈ A.
- **De Morgan yönü:** tümleyen alınca ∪ ile ∩ yer değiştirir; aynı kalır sanmak hatadır.

## Dikkat Edilecek Noktalar
- Venn problemlerinde verilenler çoğu kez "yalnız", "sadece" nitelemeli bölgelerdir; s(A) ile "yalnız A" karıştırılırsa denklem yanlış kurulur.
- "En az bir dil bilen" tipli sorularda hiçbirini bilmeyenler evrensel kümeden çıkarılır; toplam kişi sayısı = bilen(A∪B) + hiçbirini bilmeyen.
- Üç kümeli Venn'de doldurmaya en içten (üçlü kesişim) başlanmazsa dış bölgeler çift sayılır.
- Alt küme sayısı sorularında "belirli bir elemanı bulunduran/bulundurmayan alt kümeler" tipinde o eleman sabitlenir, kalan n−1 eleman üzerinden 2ⁿ⁻¹ hesaplanır.
- Boş kümenin her kümenin alt kümesi olduğu, "kaç alt küme" sorularında sık atlanır.

## Editör Kontrol Listesi
- [ ] Kaynak doğrulandı
- [ ] Alt konular tamam
- [ ] Eksik bilgi yok
- [ ] KPSS dışı bilgi yok
- [ ] Workbook üretimine hazır
