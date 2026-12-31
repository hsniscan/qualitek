# 0005: NDT ilişkisi tek yerde; toplanan değerin genişlemesi

Durum: **onaylandı** (19 Aralık 2026). Tanım şeması dokümanında 18 Aralık'ta alınan "Değiştirilecek bir yapı" kararının uygulanışı.

## Bağlam

Aynı ilişki iki yerde tutuluyordu: kaynağın NDT alan grubunda yöntem başına talep, rapor, tarih ve sonuç; talep ve raporda da kaynak listesi. İki taraf kurallarla eşitleniyordu. Bu, "hiçbir bilgi iki yerde yazılmaz" ilkesine aykırıydı.

## Karar

1. **İlişki yalnız talep ve raporda durur.** Her kaynağın sonucu, hata bilgisi ve film numarası rapor bağının ek alanlarıdır (`through`). Kaynaktaki yöntem alanları (talep no, rapor no, rapor tarihi, sonuç, hata detayı, tipi ve boyu, film no) bu bağlardan toplanan değerlerdir. İki eşitleme kuralı kaldırıldı. Gereken yüzde saklanan alan olarak kalır.
2. **Toplanan değer bağın ek alanını okuyabilir.** `field: "link.<ad>"`, toplamın yürüdüğü bağın `through` alanını okur.
3. **Grubun o anki öğesi değer olarak kullanılabilir.** Alan grubu içindeki bir toplanan değerin `where` koşulunda `{method}` gibi yer tutucu, grubun listesine bağlı bir seçim alanıyla karşılaştırılabilir.
4. **`count_distinct`.** Toplanan değerde ve göstergede farklı değerlerin sayısı. "Kaynakçı başına günlük ortalama inch-dia" (PR-1) bununla yazıldı.
5. **`order_by`.** `latest` ve `previous` toplamları isteğe bağlı bir sıralama alanı alır (tarih, tarih-saat, sayı ya da otomatik numara). Verilmezse motor kaynağın oluşturulma zamanına göre sıralar. NDT alanları rapor ve talep tarihine göre sıralanır; böylece geçmiş raporlar karışık sırayla yüklense de "en son" doğru çıkar.
6. **Türetilen alanda `update` tetikleyicisi.** `update:<toplanan alan>` tetikleyicisi, yeniden hesaplanan değer değiştiğinde çalışır. Ceza kaynağı kuralı (`update:rt.result`) buna dayanır.
7. **Tek değer tutan toplam, kaynağının tipini taşır.** `latest`, `previous`, `min` ve `max` toplamlarıyla karşılaştırılan sabitler kaynağın seçim listesine göre denetlenir.
8. **Faz 1'de weld log, NDT sonuç sütunları hariç yüklenir** (proje sahibi onayı, 20 Aralık 2026). Mevcut weld log Excel'i NDT sütunlarını da taşıyorsa bu sütunlar yüklenmez: içe aktarma eşleştirmelerinde hiç yoktular ve artık toplanan değerdirler. Geçmiş NDT sonuçları Faz 2'de NDT raporlarının içe aktarılmasıyla gelir. Faz 1'in geçiş ölçütü buna göre daraltıldı (`docs/01-mimari.md`, `docs/05-faz1-is-listesi.md`). Vazgeçilen: NDT raporu içe aktarmasını Faz 1'e almak; Faz 1'i belirgin biçimde uzatırdı.

   > **Değişti (31 Aralık 2026, karar 0034 §5).** Proje sahibi: dosyada NDT sonucu varsa alınır. Değer aynı alanda "yüklenmiş değer" olarak durur; ilişki yine yalnız talep ve raporda tutulur, rapor gelince hangisinin gösterileceğini karar 0034 söyler. Bu maddenin gerisi eski haldir.

## Sonuçlar

- Hiçbir içe aktarma bu alanlara yazmıyordu; bir yükleme yolu kapanmadı.
- Weld log tablosunda bu sütunlar artık elle düzenlenemez; sonuç yalnız NDT raporuna girilir.
- Talep ve rapor sütunları numarayı gösterir, kayda bağlantı değildir. Tablodan rapora tıklayarak geçmek için kaydın kendisini döndüren bir toplam gerekir; eklenmedi, `docs/bekleme-listesi.md` dosyasına yazıldı.
- Toplanan değerler Faz 2'de hesaplanır. Faz 1'de NDT sütunları, NDT göstergeleri ve talebin raporlanan adedi boş görünür.

## Vazgeçilen seçenek

Kaynaktaki alanları saklanan veri olarak bırakıp eşitleme kurallarını korumak: iki tarafın ayrışması yalnız kuralların doğruluğuna bağlı kalır ve her yeni yöntem iki kural daha ister.
