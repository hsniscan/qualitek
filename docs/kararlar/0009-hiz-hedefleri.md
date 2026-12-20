# 0009: Hız hedefleri

Durum: onaylandı (20 Aralık 2026).

## Bağlam

Ekranların açılma süresi kullanıcıyı rahatsız eden sınırın altında kalmalıdır. "Olabildiğince hızlı" ölçülemez; ekranlar yapılırken neyin yeterli sayılacağı baştan belli olmalıdır.

## Karar

Her ekran ve işlem aşağıdaki sürelerle ölçülür. Süre, kullanıcının hareketinden sonucu ekranda görmesine kadar geçen zamandır.

| Durum | Hedef |
| --- | --- |
| Tıklamaya tepki (düğme, hücre seçme, menü açma) | 0,2 saniyenin altında |
| Bir ekrandan ötekine geçiş, liste süzme ve sıralama | 1 saniyenin altında |
| Sitenin ilk açılışı | 2,5 saniyenin altında |
| Toplu işlem (1.000 hücrelik yazma) | 3 saniyenin altında, ilerleme göstergesiyle |

- Ölçüm hedef ölçekte yapılır: tek projede 100.000 kayıt ve 110 alan (`docs/04-veri-tabani-semasi.md`, "Hız").
- 1 saniyeyi aşması beklenen her işlem ilerleme gösterir; kullanıcı beklediğini bilir.
- Bir ekranı getiren iş, o ekranın süresini ölçen bir denemeyle biter. Hedefi tutmayan ekran bitmiş sayılmaz; tutmuyorsa nedeni ve seçenekler kullanıcıya yazılır.

## Gerekçe

- 0,2 saniyenin altı anında hissedilir; 1 saniyeye kadar kullanıcının dikkati dağılmaz. Kullanılabilirlik araştırmalarının yerleşik sınırlarıdır.
- İlk açılış ve tıklama tepkisi için sınırlar, Google'ın site hızı ölçütlerinde "iyi" sayılan değerlerdir (en büyük içeriğin görünmesi 2,5 saniye, etkileşim tepkisi 0,2 saniye).
- Liste süzme ve toplu yazma hedefleri ilk hız denemesinde ölçüldü ve tuttu (243 ms ve 279 ms).

## Vazgeçilen seçenek

| Seçenek | Neden değil |
| --- | --- |
| Sayı vermeden "hızlı olsun" demek | Ölçülemez; hangi ekranın yeterli olduğu tartışmaya kalır |
| Her ekran için ayrı hedef | Ekranlar henüz yok; dört genel sınır hepsini kapsar, gerekirse ekran bazında sıkılaştırılır |

## Açık kalan

Aynı anda çok kullanıcı varken bu sürelerin tutup tutmadığı henüz ölçülmedi (`docs/04`, "Ölçülmeyenler").
