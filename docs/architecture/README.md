# Architecture — Index

**Canonical mimari doküman:** [`KPSS_OS_Architecture_v2.0.md`](./KPSS_OS_Architecture_v2.0.md)

KPSS-OS çok kullanıcılı, uzun vadeli bir öğrenme platformudur (learning + AI + games + social + gamification). Yeni bir işe başlamadan önce bu dokümanı oku — özellikle Bölüm 7 (Domain Boundaries: "bu kod nereye yazılır?") ve Bölüm 19 (Top 10 Architectural Invariants).

| Doküman | Durum | Kapsam |
|---|---|---|
| [`KPSS_OS_Architecture_v2.0.md`](./KPSS_OS_Architecture_v2.0.md) | **Canonical** | Platform mimarisi, teknoloji seçimi, domain sınırları, evrim/migration planı |
| [`KPSS_OS_Architecture_Final_v1.0.md`](./KPSS_OS_Architecture_Final_v1.0.md) | Superseded (tarihsel referans) | KPSS domain modelinin kaynağı (net, hakimiyet, disiplin, SR merdiveni, devir, insight motoru — bu kısımlar hâlâ geçerli). "Tek kullanıcı" ürün/altyapı çerçevesi **geçersiz** |
| [`Knowledge_Engine_Technical_Architecture.md`](./Knowledge_Engine_Technical_Architecture.md) | Geçerli, ayrı bounded context | İçerik *üretim* governance mimarisi (Author/Reviewer/AI Agent rolleri) — öğrenme *platformunun* çalışmasını değil, öğrenme *içeriğinin* nasıl üretildiğini yönetir |
| [`atlas-teaching-system.md`](./atlas-teaching-system.md) | Geçerli, ayrı bounded context | Tarih/Coğrafya harita-öğretim bileşen standardı (frontend) |

**Kural:** Bir doküman "tek kullanıcı", "kişisel araç" veya benzeri v1-varsayımlarından bahsediyorsa, bu artık ürün gerçeğini yansıtmıyordur — v2.0'a bak.
