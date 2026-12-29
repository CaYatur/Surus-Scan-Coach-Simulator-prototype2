# Sürüş Koçu — Scan Coach Simülatörü

Tarayıcıda çalışan, **güvenli sürüş ve tarama (ayna / omuz kontrolü) alışkanlıklarını ölçen ve koçluk yapan** 3B sürüş simülatörü.
Gerçek trafik kurallarına yakın bir şehirde sürersin; her oturumun sonunda ayrıntılı bir rapor alırsın ve puanların kişisel **Sürücü Karnesi**'ne işlenir.

> Vite + TypeScript + Three.js · harici görsel/ses dosyası yok (tüm modeller, dokular ve sesler prosedürel olarak üretilir) · veriler cihazda (localStorage) kalır — yalnızca Telefon Ekranı eşleştirildiğinde sürüş olayları şifreli olarak telefona aktarılır.

## Hızlı başlangıç

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # dist/ — göreli yollar, herhangi bir alt dizinde/statik hostta çalışır
npm run preview    # build önizleme (http://localhost:4173)
npm test           # birim testleri (Vitest)
```

`main` dalına her birleştirmede GitHub Actions (`.github/workflows/deploy.yml`) testleri ve derlemeyi çalıştırır, ardından `dist/`'i `gh-pages` dalına yayınlar (GitHub Pages bu daldan sunulur). PR'larda yalnızca test + derleme çalışır.

Mutlak bir taban yol gerekirse: `VITE_BASE=/scan-coach/ npm run build`.

## Neler var?

### İki harita
| Harita | Amaç |
|---|---|
| **Merkez Şehir** (~6 km², şehir çekirdeği ~1,6 km²) | Serbest sürüş + seçmeli görevler. Bulvarlar (refüjlü, 2+2 şerit), caddeler, tek yönlü yollar, park şeritli sokaklar, **iki dönel kavşak**, meydan, camiler, hastane, üniversite, çarşı, sanayi, parklar. Şehri çevreleyen **~10 km'lik D-200 çevre yolu** (2×3 şerit, beton bariyer, emniyet şeridi, bariyerler, geniş virajlar, üst geçit tabelaları), şehir dışında tarlalar, çiftlikler, orman, akaryakıt istasyonu ve lojistik merkezi. |
| **Eğitim Alanı** | Görev odaklı: kalibrasyon programı ve beceri atölyeleri. Işıklı bulvar, DUR levhalı sokak, park alanı (çizgili park yerleri, slalom). |

Şehir tamamen bildirimsel harita tanımlarından (`src/world/mapDefs.ts`) üretilir: şerit grafiği, kavşak kontrolü (sinyalizasyon / DUR / yol ver / dönel kavşak), yaya geçitleri, bloklar, binalar ve donatılar.

**Bölgesel hız sınırları** (levhalarla işaretli, bölgeye girince HUD uyarısı):

| Bölge / yol | Sınır |
|---|---|
| Yaya öncelikli çarşı | 20 |
| Sokak, okul bölgesi, hastane bölgesi (korna yasak), park çevresi, kampüs, dönel kavşak | 30 |
| Şehir merkezi (cadde/tek yön) | 40 |
| Cadde | 50 |
| Atatürk / Millet bulvarları | 60 |
| Kuşak yolu bulvarları | 70 |
| Yerleşim yeri dışı yollar | 90 |
| D-200 bölünmüş çevre yolu (kavşak yaklaşımında 70, virajda 90) | 110 |

### Görevler
- **Kalibrasyon:** 10 adımlı *Kalibrasyon Programı* (hızlanma, sola/sağa dönüş, şerit değişimi, tepki testi, DUR levhası, park) ve *Hızlı Kalibrasyon* (2 dk serbest). Kişisel sürüş profilini (Sürüş stili profili) çıkarır.
- **Beceri:** Ayna–Sinyal–Manevra atölyesi, park etme, tepki testi serisi.
- **Şehir:** Şehir turu, taksi (yolcu konforu), okul bölgesi (çocuk yaya olayı), yoğun saat (ani fren eden araç), gece sürüşü, yağmurlu yol, paralel park, bulvar şeritleri, **Çevre Yolu (D-200)** (bölünmüş yol, sollama, viraj), **Dönel Kavşaklar**, **Hız Bölgeleri Turu**, **Ambulansa Yol Ver**, **Anayol ve Tali Yol**.
- Serbest sürüşte **J** ile görev panosunu açıp bulunduğun yerden görev başlatabilirsin; **M** ile haritadan tıklayarak hedef seçebilirsin.
- Görev sonunda başarı/başarısızlık, yıldız (0–3), hedef listesi ve ölçüm satırları (ör. tepki süresi, park hizası) gösterilir.

### Sürüş ve araç
- Bisiklet modeli + lastik tutuş limiti (yağmurda azalır), tork eğrisi, el freni.
- **Kontrol ön ayarları** (Ayarlar → Kontroller):
  - **Kolay:** otomatik şanzıman (fren tuşuyla durup basılı tutunca geri vitese geçer), ABS, otomatik far, sinyal otomatik kapanır, hıza duyarlı direksiyon.
  - **Gelişmiş:** **manuel şanzıman + debriyaj** (vites 1–6 / R / N, sıralı vites yükselt-düşür; debriyaj yardımı kapalıysa vites debriyajsız girmez ve **motor stop edebilir**), fren yalnızca frendir, farlar elle.
  - **Özel:** şanzıman (otomatik / vites seçici P-R-N-D / manuel), debriyaj yardımı, ABS (kapalıyken sert frende tekerlek kilitlenir), otomatik far, otomatik sinyal kapanması ayrı ayrı.
- **Hız sabitleyici** (K, =/− ile ±5 km/h; fren/debriyaj/el freni iptal eder).
- **Tüm tuşlar yeniden atanabilir** (tıkla → yeni tuşa bas); yardım ekranı ve alt ipucu çubuğu atamalara göre güncellenir.
- Klavye (analog benzetimli), **gamepad** ve **direksiyon seti** (eksen eşleme + otomatik algılama sihirbazı; manuel modda 5. eksen debriyaj pedalı).
- Prosedürel araç modelleri: hatchback, sedan, station wagon, SUV, pikap, hafif ticari, taksi, dolmuş/minibüs, otobüs, kamyon, **TIR (çekici + dorse, virajda dorse gerçekçi şekilde içeriden döner)**, motosiklet (kurye), **polis** ve **ambulans** (tepe lambaları + siren).

### Trafik (botlar)
- IDM araç takibi; bölge hız sınırlarına uyar (ağır vasıtalar en fazla 85 km/h ve sağ şeritlerde kalır).
- Çok şeritli yollarda **sinyal vererek şerit değiştirir**: yavaş aracı soldan sollar, sonra sağa döner (bölünmüş yolda sağdan gitme kuralı); kavşak yaklaşımındaki düz çizgide şerit değiştirmez.
- Işık, DUR, yol ver kurallarına ve **dönel kavşakta içerideki araca** yol verir; dönüşlerde ve göbekten çıkarken sinyal verir.
- **Sirenli ambulans/polis** zaman zaman arkadan gelir (Ayarlar → Koçluk ile kapatılabilir); diğer araçlar sağa geçer veya kenara yanaşır, acil araç engeli soldan geçer.
- Yol tipine göre araç karışımı (çevre yolunda TIR/kamyon, merkezde taksi/dolmuş/motosiklet).

### İç mekân ve kameralar
6 kamera modu (**V**): sürücü koltuğu, eğitmen koltuğu, kaput, yakın/uzak takip, kuşbakışı.
Kokpitte canlı analog göstergeler, gerçekten dönen direksiyon ve eller, vites/el freni kolu, navigasyon ekranı, **gerçek zamanlı yansıtan iç dikiz ve yan aynalar**, yağmurda silecekler ve camda damlalar. FOV, koltuk yüksekliği/konumu, g-kuvveti baş hareketi ve fareyle serbest bakış ayarlanabilir.

### Tarama (scan) ölçümü — 3 mod
| Mod | Açıklama |
|---|---|
| **Bakış tuşları + sinyal** (varsayılan) | Z sol ayna, C sağ ayna, X iç dikiz, Shift+Z/C omuz kontrolü. Sürücünün başı gerçekten o yöne döner; bakış hedefe ulaşınca "kontrol" sayılır. |
| **Webcam kafa takibi** | MediaPipe Face Landmarker ile kafanı çevirerek aynalara bak. Görüntü cihazda işlenir; model ilk kullanımda CDN'den indirilir. |
| **Tek tuş (eski)** | Bakış tuşlarından herhangi biri = yön ayırt etmeyen tarama proxy'si (referans prototip ile uyumluluk). |

### Koçluk motoru
Canlı olay tespiti (`src/coach/monitor.ts`):
- **Manevralar:** şerit değişimi ve dönüşlerde *Ayna → Sinyal → Omuz → Manevra* sırası, geç/ters sinyal, açık unutulan sinyal, yanlış şeritten dönüş.
- **Yanlış pozitife dayanıklı şerit değişimi:** araç çizgiyi geçtiği an hazırlık (ayna/sinyal/omuz) kaydedilir, ama şerit değişimi ancak araç yeni şeride yerleşince (≈0,8 sn + çizgiden ≥0,9 m içeride) sayılır. Aracı dengelemek için yapılan küçük sağ-sol düzeltmeler veya çizgiye yaklaşıp geri dönmek şerit değişimi sayılmaz; iki kolu olan köşelerde ve çevre yolu virajlarında dönüş sinyali aranmaz.
- **Kurallar:** bölgeye göre hız (okul/hastane/çarşıda 3 km/h, diğer yollarda %10 tolerans), kırmızı ve riskli sarı ışık, DUR levhasında tam duruş, geçiş hakkı, yaya geçidinde yol verme, ters yön, kaldırım/refüj, gece far kullanımı, **düz çizgide şerit değiştirme**, **zikzak (sık şerit değiştirme)**, **emniyet şeridinde seyir**, **sağdan sollama**, **sol şeridi gereksiz işgal**, bölünmüş yolda **trafiği engelleyen yavaş seyir**, **korna yasağı** (okul/hastane), **kavşağı tıkama**, **dönel kavşakta yol vermeme / çıkışta sinyal vermeme**, **sirenli araca yol vermeme**, motor stop etme (manuel).
- **Güvenli sürüş:** araç/nesne/yaya çarpışmaları (şiddete göre), ramak kala (TTC), takip mesafesi (hızın yarısı kadar metre, en az bir araç boyu, ıslak zeminde %50 fazla), sert fren/hızlanma/viraj, tepki süresi.
- **Gözlem:** gerektiğinde ayna kontrolü (kalkış, yavaşlama, şerit değişimi, dönüş, sollama, katılım ve kavşak yaklaşımı öncesinde doğru kontrol yapılan durumların oranı), bakış disiplini (60 sn içinde 6'dan fazla gereksiz bakış ve 2,5 sn'den uzun bakışlar; yalnızca 90 sn hiç bakılmazsa bilgilendirme hatırlatması), kontrolsüz kavşaklarda yan tarama, girdi boşlukları (dikkat proxy'si).
- **Araç hâkimiyeti:** jerk RMS, boylamsal/yanal konfor, direksiyon yön değiştirme oranı (SRR), hız istikrarı, **şerit pozisyonu sapması (RMS)**.

Puanlama 5 bileşen: **Güvenli sürüş %30 · Kural %25 · Gözlem %20 · Araç hâkimiyeti %15 · Görev & güzergâh %10**. Kısa oturumlar düşük güvenle nötre çekilir; ağır ihlaller toplam puana tavan koyar.

### 🔶 Anayol / tali yol ve trafik levhaları
- Her yol **anayol** veya **tali yol** olarak sınıflanır. Şehirde tali yolların caddelere bağlandığı kavşaklar ışıksız öncelikli kavşaktır.
- Yolun türü ve yaklaşan kavşaktaki geçiş hakkı HUD'da, anayollar ve yol verilmesi gereken kollar haritada gösterilir.
- Tali yoldan çıkarken anayoldaki araca, sola dönerken karşıdan gelene yol verilmemesi ihlaldir. Botlar da bu kurallara uyar.
- **22 yeni levha:** anayol / anayol sonu, sollama yasağı, sola/sağa/U dönüşü yasağı, mecburi yönler, yaya ve çocuk uyarıları, kaygan yol, yol çalışması, park ve duraklama yasağı, yön ve yer levhaları.
- Dönüş yasakları, mecburi yön, sollama ve park/duraklama yasakları puanlanır; yasak dönüşler navigasyon ve bot rotalarından çıkarılır. Görevler ekranında **levha tanıma testi** vardır.

### 🛡️ Sürüş asistanları
Ayarlar → **Asistanlar**:
- **Ön çarpışma uyarısı** (varsayılan açık) ve **otomatik acil fren** (varsayılan kapalı): araçları ve yoldaki yayaları dikkate alır; müdahaleler raporda listelenir.
- **Hayalet araç:** aynı görevdeki ya da haritadan seçilen aynı rotadaki en iyi / önceki sürüşü yarı saydam araç olarak oynatır, HUD'da süre ve mesafe farkını gösterir.

### 🧠 Psikoteknik alıştırma alanı
Ana menüden açılan 13 kısa alıştırma: sürekli ve seçici dikkat, görsel bellek, görsel süreklilik, muhakeme, koordinasyon, çarpışma tahmini, el ve fren tepkisi, çevresel görüş, hız/mesafe tahmini, trafik tutumu, sabır ve stres. Fren tepkisi ile sabır/stres (yavaş araç, önüne kırma, uzun kırmızı ışık) simülatörde yapılır. Tek tek, kısa veya tam batarya olarak çalıştırılır; geçmiş profil bazında cihazda saklanır, CSV/JSON olarak dışa aktarılır.
> İçerik ve hedefler özgündür. Eğitim amaçlıdır; resmî psikoteknik değerlendirme veya psikolojik teşhis değildir.

### 📍 İl seçimi
81 il plaka kodlarıyla seçilebilir. Yol ağı aynı kurgusal şehirdir; seçim yer ve bazı cadde adlarını, yön levhalarını, araç plakasını ve yedi coğrafi bölgeye göre hava eğilimini, arazi, bitki örtüsü ve bina renklerini değiştirir.

### Rapor ve karne
- Rapor sekmeleri: özet (5 eksen + radar, koç önerileri, güçlü yönler), olay zaman çizelgesi, hız renkli rota haritası, hız/ivme/takip mesafesi grafikleri, tüm alt metrikler (bölünmüş yol kuralları, dönel kavşak, özel bölgeler, geçiş üstünlüğü dahil), **bölge bazında hız uyum tablosu**, kişisel profil karşılaştırması.
- Dışa aktarma: bağımsız HTML rapor, 10 Hz telemetri CSV, oturum JSON.
- Karne: EWMA ile güncellenen genel not ve 5 eksen, gelişim grafiği, rozetler, son oturumlar, kişisel sürüş profili; profiller JSON olarak dışa/içe aktarılabilir.

### 📱 Telefon: Canlı Koç Ekranı (ikinci ekran)
Oyunu bilgisayarda oynarken telefonu **canlı uyarı ekranı** olarak bağlayın:
1. Telefonda aynı sayfayı açın — telefon algılanır ve ana ekranda **QR kod + 8 haneli kod** çıkar (çıkmazsa **Ayarlar → Telefon Ekranı**).
2. Bilgisayarda **Telefonu Bağla** (ana menü, duraklatma menüsü veya Ayarlar → Telefon Ekranı) → telefonun QR kodunu bilgisayarın kamerasına gösterin. Kamera yoksa kodu elle yazın.
   *Ters yön de çalışır:* bilgisayarın gösterdiği QR'ı telefonun kendi kamerasıyla okutursanız telefon doğrudan bağlanır.
3. Telefon tam ekran **Canlı Koç** paneline geçer: hız göstergesi + hız sınırı levhası, vites ve sinyaller, canlı puan halkası ve 5 bileşen, kaza / ihlal / uyarı / olumlu sayaçları, görev hedefleri, filtrelenebilir olay akışı, oturum bitince rapor kartı.
   Kaza ve ciddi ihlallerde ekran renkli yanıp söner, büyük uyarı kartı çıkar; isteğe göre **titreşim, ses ve Türkçe sesli okuma**. Telefondan oyunu **duraklatıp devam ettirebilirsiniz**. Ekran açık tutulur (Wake Lock); sayfa yenilense de eşleşme hatırlanır.

**Güvenlik ve gizlilik**
- Site statik olduğu için cihazlar MQTT-over-WebSocket sunucuları üzerinden haberleşir (`src/link/`). Varsayılan olarak herkese açık sunucular (EMQX, HiveMQ, Mosquitto — hangisi erişilebilirse) kullanılır; **okul/deney kullanımı için kurum içi sunucu önerilir:** derlemede `VITE_LINK_BROKER=wss://… npm run build` (GitHub Actions'ta depo değişkeni `VITE_LINK_BROKER`) veya Ayarlar → Telefon Ekranı → Gelişmiş.
- **Uçtan uca şifreleme:** 10 karakterlik eşleşme kodu hiç gönderilmez; PBKDF2 ile ondan anlamsız bir kanal adı ve ayrı bir AES-GCM anahtarı türetilir. Tüm mesajlar şifreli ve kimlik doğrulamalıdır; sahte veya değiştirilmiş mesajlar (ör. sahte “duraklat” komutu) reddedilir, zaman damgası + sıra numarası tekrar oynatmayı engeller. QR bağlantısında kod URL'nin `#` kısmındadır (sunucuya gitmez).
- WebCrypto yalnızca güvenli bağlamda çalışır: sayfa **HTTPS veya `localhost`** üzerinden açılmalıdır (GitHub Pages uygundur); aksi halde eşleşme açılmaz, düz metne geri düşülmez.
- Telefona **profil adı gönderilmez**. Bilgisayarda canlı ipuçları kapalıysa telefona olay, puan ve rapor da gönderilmez (yalnızca hız/durum). Deney modunda eşleşme tamamen kilitlidir.
- Kayıtlı eşleşme yalnızca son **15 dakika** içinde kullanıldıysa (ör. sayfa yenileme) kendiliğinden sürer; daha eskisi unutulur — paylaşılan bilgisayarda önceki kişinin telefonu bağlı kalmaz.

### 🧪 Deney modu (pilot çalışma: koçluk açık / kapalı)
Ayarlar → **Deney**: anonim **katılımcı kodu** (ör. `P012`, gerçek isim kabul edilmez), **koşul** (Geri bildirim / Kontrol) ve isteğe bağlı sabit **oturum tohumu** (aynı tohum = aynı trafik ve yaya akışı). Sürüş sırasında bu alanlar kilitlidir.
- **Kontrol** koşulunda HUD puanı, koçluk uyarıları (yazılı ve sesli), olay akışı, tarama göstergesi, sürücü karnesi ve oturum sonu raporu gösterilmez; oturum sonunda yalnızca nötr bir “Oturum tamamlandı” ekranı çıkar. Sürüş yine izlenir, telemetri kaydedilir.
- Deney oturumları adlı profillerin karnesine yazılmaz; telefon eşleşmesi kilitlidir. Çarpışma asistanı ve hayalet araç her iki koşulda da kapalıdır; alıştırma alanı, levha testi ve il seçimi gizlenir, her zaman genel şehir kullanılır.
- Oturum sonunda **otomatik dışa aktarım** (kapatılabilir): `P012_kontrol_<görev>_<zaman>_telemetri.csv` (her satırda katılımcı, koşul, görev, tohum), `_oturum.json` (`meta` alanıyla) ve tek satırlık `_ozet.csv`.
- **Deney özeti CSV** sütunları: `scan_before_maneuver_rate` (manevra öncesi doğru ayna kontrolü oranı), `max_mirror_gap_s`, `near_miss_ttc_count`, `min_ttc_s`, `speeding_time_s`, `speeding_severe_time_s`, çarpışma, kırmızı ışık, genel puan, görev başarısı ve ek sütunlar (`need_scan_rate`, `excess_glances`, `long_glances`, `follow_below_required_s`, `min_gap_m`, `priority_violations`, `sign_violations` …). Tüm oturumların özet satırları tarayıcıda da saklanır: Ayarlar → Deney → “Tüm deney özetlerini indir”.

### ✅ Testler
`npm test` (Vitest) — `tests/`:
- **TTC / ramak kala:** TTC hesabı, 1,6 / 0,9 sn eşikleri, 6 sn tekrar sayılmama, uzaklaşan/uzak/yavaş durumlar.
- **Şerit değişimi tespiti:** gerçek şehir yol ağı üzerinde ayna+sinyal ile doğru manevra, sinyalsiz/aynasız ihlal, geç sinyal; yanlış pozitif koruması (şerit içinde yalpalama, çizgiyi kısa süre aşıp dönme, düşük hız, yeni şeritte tutunmadan dönme).
- **Tarama penceresi:** ayna kontrol penceresi, “tek tuş” modu, `maxGap`, ayna/dk oranı.
- **Puan:** 5 bileşen ağırlıkları, ağırlıklı genel puan, ağır ihlal tavanları (yaya 20, ağır kaza 40, kırmızı ışık 72, …).
- **Yeni özellikler:** metre tabanlı takip mesafesi, gerektiğinde ayna kontrolü, anayol/tali yol ve levha kuralları, çarpışma asistanı, hayalet araç, il verisi, alıştırma puanlaması ve geçmişi.
- **Deney dışa aktarımı** ve **Canlı Koç şifrelemesi** (anahtar türetme, kurcalama/ters yön reddi, tekrar oynatma koruması).

### Grafik
Gökyüzü + güneş/ay, gölgeler, PBR malzemeler, ortam yansımaları, bloom, FXAA/SMAA, zaman (sabah/öğle/gün batımı/gece) ve hava (açık/bulutlu/yağmur/sis). Gece aydınlatılmış pencereler, sokak lambası ışık havuzları ve gerçek far ışıkları.
**Kalite ön ayarları** (Düşük/Orta/Yüksek/Ultra) ilk açılışta GPU'ya göre otomatik önerilir.

## Kontroller (varsayılan — hepsi Ayarlar → Kontroller'den değiştirilebilir)

| Tuş | İşlev | Tuş | İşlev |
|---|---|---|---|
| W / ↑ | Gaz | Z / X / C | Sol ayna / iç dikiz / sağ ayna |
| S / ↓ | Fren (Kolay modda durunca basılı: geri) | Shift + Z / C | Omuz kontrolü |
| A / D, ← / → | Direksiyon | Q / E | Sol / sağ sinyal |
| Boşluk | El freni | G | Dörtlü flaşör |
| H | Korna | L / I | Farlar / silecek |
| F / R / N / P | Vites D / R / N / P (vites seçici) | K, = / − | Hız sabitleyici, ±5 km/h |
| 1–6, PgUp/PgDn ( ] / [ ) | Manuel vites | B | Debriyaj (manuel, yardım kapalı) |
| V | Kamera | M | Harita / hedef seç |
| J / Tab | Görev panosu | U | HUD modu |
| ⌫ Geri | Aracı şeride al | Esc | Duraklat |
| F1 | Yardım | O | Kafa takibini merkezle |

Gamepad: sol çubuk direksiyon, RT gaz, LT fren, B el freni, LB/RB sinyal, sağ çubuk ayna/omuz bakışı, Y kamera, X dörtlü, R3 hız sabitleyici; manuel modda D-pad ↑/↓ vites.

## VR modu (WebXR)

Siteyi WebXR destekleyen bir tarayıcıda **HTTPS** üzerinden açın. **Ayarlar → VR** sekmesi her platformda bulunur; konfor, kontrol ve performans ayarları buradan yapılır. Tarayıcı `immersive-vr` destekliyorsa (Oculus Quest 2, PC VR, destekleyen telefonlar) **VR'a gir** seçeneği bu sekmede, ana menüde ve duraklatma menüsünde çalışır. Destek yoksa sekmedeki düğme kapalı kalır ve ne gerektiği açıklanır. Kod `src/vr/` altındadır.

- Sürücü koltuğuna oturan, aracı izleyen kamera; görüşü ortalama, konfor karartması (kapalı / hafif / güçlü) ve ufuk kilidi.
- Ana menü, serbest sürüş, görevler, ayarlar, duraklatma, harita, görev panosu ve oturum raporu VR içinde açılır.
- Kokpitte hız, vites, navigasyon, görev ve uyarı göstergeleri.
- Ayna ve omuz kontrolü başınızı çevirerek yapılır.
- Quest 2 performans profili: gölge ve son işleme kapalı, daha az trafik, kısa çizim mesafesi, seyrek ve düşük çözünürlüklü aynalar, destekleniyorsa sabit foveasyon.
- Deney modunun kontrol koşulunda puan, kontrol göstergesi, olay titreşimi ve rapor gizlenir. Deney ayarları VR'a girmeden önce yapılır.

| İşlev | Touch kumandası |
|---|---|
| Direksiyon | Sol çubuk sola / sağa (veya "Direksiyonu tut" modunda kavrama tuşuyla tutup çevirme) |
| Gaz / Fren | Sağ tetik / Sol tetik |
| Sinyal | Sağ çubuk sola / sağa |
| İleri (D) / Geri (R), manuelde vites | Sağ çubuk yukarı / aşağı |
| El freni | A (basılı tut) |
| Korna | B (basılı tut) |
| Farlar | X |
| Duraklat | Y |
| Dörtlü | Sağ çubuğa bas |
| Görüşü ortala | Sol çubuğa bas |
| Hız sabitleyici | Sağ kavrama (tutma modunda duraklatma menüsü) |
| Debriyaj (manuel) | Sol kavrama (tutma modunda sol çubuk aşağı) |
| Harita, görev panosu, aracı şeride alma, silecek | Duraklatma menüsü |
| Menüler | İşaret edip tetik; çubukla gezinme, A onay, B geri |

### Telefonla VR (Cardboard tipi gözlük)

VR kumandası bulunmadığında kontroller şöyledir:

- **Bluetooth oyun kumandası:** VR açıkken de bağlanabilir; bağlanma ve kopma VR içinde bildirilir. Kopunca sürüş duraklatılır. Düzen yukarıdaki tabloyla aynıdır. Ek olarak LB/RB sinyal, Start duraklatma, Select görüşü ortalama, yön tuşu yukarı hız sabitleyici, yön tuşu aşağı debriyajdır.
- **Menüler:** kumanda (çubuk veya yön tuşları, A onay, B geri), ekrana dokunma / gözlük tuşu ya da bir öğeye yaklaşık 1,5 saniye bakma. Bakarak seçme ayarlardan kapatılabilir.
- Kumanda yokken sürüş ekranında dokunmak duraklatma menüsünü açar. Sürmek için kumanda gerekir.
- Telefonlarda varsayılan olarak en hafif **Telefon** performans profili seçilir.

VR modu tarayıcıda taklit edilen bir Quest 2 (IWER) ve taklit telefon VR'ı ile denendi; gerçek gözlükte veya telefonda henüz test edilmedi. İl seçimi, çarpışma asistanı, hayalet araç ve yol önceliği bilgileri VR içinde de vardır. Psikoteknik alıştırma alanı, levha tanıma testi, profil oluşturma, ayrıntılı rapor ve dışa aktarma için VR dışındaki arayüz kullanılır.

## Proje yapısı

```
src/
  core/       matematik, ayarlar + kalite profilleri, güvenli depolama
  world/      harita tanımları, yol ağı (şerit grafiği), şehir/bina üretimi, dokular, ortam
  vehicle/    araç dinamiği, prosedürel modeller, kokpit, kamera rig'i, aynalar
  traffic/    trafik ışıkları, IDM tabanlı yapay zekâ trafiği, yayalar, instanced çizim
  missions/   A* rota, navigasyon, görev çalıştırıcı ve görev kataloğu
  coach/      olay tespiti, tarama takibi, telemetri, puanlama, profil/karne
  psych/      psikoteknik alıştırma testleri, puanlama ve geçmiş
  game/       oturum (ana döngü), harita paketi ve hayalet araç kaydı
  ui/         HUD, menüler, rapor, grafikler, harita çizimi
  link/       telefon ⇄ bilgisayar bağlantısı (MQTT/WebSocket, uçtan uca şifreli), QR, Canlı Koç ekranı
  vr/         WebXR modu: kumanda eşlemesi, baş kontrolü, dünya içi menüler ve gösterge
  audio/      sentezlenmiş sesler + Türkçe sesli yönlendirme
tests/        Vitest birim testleri
```

## Notlar
- Tarama ölçümleri davranışsal proxy'lerdir; klinik göz takibi değildir.
- Eğitim ve farkındalık amaçlı bir prototiptir; gerçek sürüş eğitiminin yerini tutmaz.
