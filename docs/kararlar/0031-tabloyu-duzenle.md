# 0031: Tabloyu düzenle (İş 6b)

Durum: **6b-1 yazıldı** (26 ve 27 Aralık 2026); **6b-2'nin tarifi yazıldı, tarafsız denetimin bulguları işlendi, Adım 1 yazıldı** (27 Aralık 2026). Proje sahibi taslak resimleri gördü, sorularını cevapladı (sonda). 6b-2'yi kodlayan §1, §3 ile §9'u, "6b-1'in tarifi"nin "Yazıldı" bölümlerini ve "6b-2'nin tarifi"ni okur; sonraki parçaların sınırları §9'dadır.

## Bağlam

Proje sahibinin 55. kararı: yetkili kişi projenin tablosuna sütun ekler, adını değiştirir, kullanılmayanı kaldırır; herkes görür, geri alınabilir. 70. karar kaynakçı yerlerini de buraya bağladı. Yapay zekâ (Faz 3), Excel'den tablo kurma (İş 8b) ve firma kalıbı (İş 7b) aynı yolu kullanır.

**Kodda bulunan ve tasarımı belirleyenler**

1. Rol değişikliği aynı işin eşidir: istek niyet taşır, yamayı sunucu kurar, önce etki sorulur, kilit altında yeniden sorulur (karar 0014 §13; `apps/api/src/projects/roles/flow.ts`).
2. Tanımda olmayan alanın değeri her yazmadan sağ çıkar (`change-records.ts`); geçmiş, arama ve işlem listesi onu kimseye söylemez.
3. Tanım sürümü görüş damgasına girer: sürüm değişince açık her tablo bir sonraki cevapta baştan okunur. O anda `TableScreen` bütün `ReadyTable`'ı söker; içindeki pencereler ve yazılanlar da gider (§6).
4. `app_definition_activate`, geri alınan yamanın **rol** yaması olduğunu sormaz; günlük 50 değişiklik sınırı da bütün yamaları sayar. Tek tür yama varken doğruydu.
5. `record_change` üzerinde alan adına göre dizin yoktur: "bu alana hiç yazıldı mı" sorusu bütün geçmişe sorulursa, cevabı "hayır" olduğunda bütün satırlar okunur.
6. Hazır weld log ekranda 129 sütundur (33 düz, 8 taraf, 88 NDT); liste isteği en çok 200 sütun taşır.

## Karar

### 1. Kim yapar

**Rolleri değiştirebilen kişi** (132. karar): etkin hesap sahibi ya da yönetici rolü taşıyan etkin üye. Rota türü `{ kind: 'roles' }`, kilit `app_definition_lock`; ikinci bir ölçüt yazılmaz. Yalnız `definition: "edit"` taşıyan rol düzenleyemez.

Arşivli projede yapılamaz. Ekran yetkiyi hesaplamaz: görünümün cevabı yalnız yapabilene, etkin projede ve hücresine yazılan (`edit: "inline"`) tabloda `design: true` taşır. Pencereyle doldurulan tabloda düğme yoktur: forma yazılmayan sütunu orada kimse dolduramazdı.

### 2. Ekrandaki akış

"Sütunlar" penceresinin üstünde "Yalnız sizin ekranınız" (bugünkü gizle, taşı), altında ayrı renkte "Projedeki herkes için" ve "Tabloyu düzenle" düğmesi durur. İkinci bölüm yalnız yetkisi olana çizilir. Düzenleme sağdan açılan panelde yapılır (telefonda tam ekran); her adımda "Projedeki herkes için" şeridi vardır ve son düğmenin adında "herkes için" geçer.

1. **Liste:** tablonun sütunları, "Sütun ekle"; son değişiklik bu yoldan yapıldıysa "Geri al".
2. **Form:** ad, tür, türün ayarı, yeri ("... sütununun sağında"; önerilen, etkin hücrenin sütunu).
3. **"Kaydetmeden önce":** etki (§5). Bu sayfadan önce hiçbir şey yazılmaz.
4. Kaydedince panel açık kalır, "eklendi" der, "Geri al" sunar. Kapanınca tablo yeni sütuna gider.

### 3. Sütun: tür, ad, kimlik, yer

| Ekrandaki ad | Tanımda | Sorulan | Parça |
| --- | --- | --- | --- |
| Metin | `text` | Yok | 6b-1 |
| Sayı | `number` | Birim (yok, mm, in, m, kg, °C, bar, %), ondalık (0 ile 3) | 6b-1 |
| Tarih | `date` | "Yapılmış bir işin tarihi" (`happened`) | 6b-1 |
| Evet / hayır | `boolean` | Yok | 6b-1 |
| Seçenek listesi, kişi, firma | `choice`, `user`, `party` | Liste; öteki ikisinde yok. Firmada yazar: "Kaydı o firmaya açmaz, yalnız bilgidir." | 6b-3 |

- Eklenen alan zorunlu olamaz (eski kayıtların hepsi eksik kalırdı), varsayılan değer ve `pattern` almaz (kişinin yazdığı düzenli ifade sunucuyu kilitleyebilir). Tür sonradan değişmez.
- **Ad:** baştaki ve sondaki boşluk atılır, 1 ile 60 harf; satır sonu, denetim harfleri ve görünmeyen ya da boş görünen harfler reddedilir. Aynı **kayıt türünde** aynı görünen ikinci ad açılmaz: büyük küçük harf ve i, ı, I, İ ayrımı projenin dili ne olursa olsun sayılmaz (`tables/names.ts`; rol adlarının ölçütünden sıkıdır): süzgeçte, geçmişte ve Excel'de ayırt edilemezlerdi. Projenin bütün dillerine aynı yazılır.
- **Kimliği sunucu üretir:** `field_` ve 12 rastgele onaltılık hane. İstekte kimlik kabul edilmez, addan türetilmez: "Paint" kaldırılıp aynı adla yenisi açılınca eski değerler belirmez.
- Alan `"custom": true` taşır: projede eklendi. Paket dosyasında reddedilir (iki doğrulayıcıda).
- Yama dört yere yazar: `record_types/<tür>/fields`, bu tablonun `columns` ve `filters` listeleri, rollerin alan listeleri (§4). Forma ve ayrıntıya yazılmaz; kayıt sayfası (İş 7) hiçbir bölümde geçmeyen `custom` alanı "Ek alanlar" başlığında çizer.
- **Yer**, `columns` listesinin bir ögesinin sağıdır; grup tek öge sayılır. Başka modülün kattığı sütunlar (`extensions`) o listede değildir, sağlarına yer verilemez ve panel onları önermez.
- **Sınır:** tablo açılmış haliyle 180 sütunu aşamaz (409 `table_full`). 200'ü aşan tablo kimseye açılmazdı.

### 4. Yeni sütunu kim görür, kim yazar

- **İç rol** (`party_scope: "all"` ve `party_kind: "main_contractor"`): görür; kaydı değiştirebiliyorsa yazar. Tür için `visible_fields` listesi varsa alan o listeye de eklenir.
- **Dış rol** (öteki hepsi; "Salt okunur" da, çünkü her taraftan kişiye verilebilir): **görmez** (131). Sonradan "Roller" ekranından açılır; eklerken açmak 6b-3'tedir.

**Gizleme bütün dış rollere yazılır, türü bugün okusun okumasın** (`hidden_fields`), gördüğü alanları sayan (`visible_fields` listesi olan) role de: liste sonradan kaldırılırsa sütun yine gizli kalır. Yoksa altı ay sonra "Roller"de o role okuma işareti koyan yönetici, eklenmiş bütün sütunları da açardı. Etki sayfası yalnız kaydı okuyabilen rolleri gösterir.

**Baştan açılan her yeni rolde `custom` alan gizli başlar** (`startingHidden`); yönetici rolü açarken açar. Bugün yalnız geniş kapsamlı bir rolden gizli olan alan gizli başlıyor. "Bir dış rolden gizliyse" koşulu yetmezdi: dış rollerin hepsi kaldırılmış projede sütunun gizli olduğu hiçbir yerde yazmaz.

Hiçbir rolün **var olan** alandaki yetkisi değişmez; `editable_by` bu yoldan yazılmaz.

### 5. Kaydetme ve araya giren değişiklik

İstek tek niyet taşır. Onaysız istek etkiyi döndürür ve hiçbir şey yazmaz: hangi tablo ve yer, hangi rol görür, yazar, görmez, kural tablosuysa "kuralın hesabına girmez", ilk değişiklikse "bundan sonra paket kurulumu geri alınamaz". Bu parçada etki yalnız niyet ile temel sürümden çıkar (roller tanımdadır); bu yüzden `seen` özeti yoktur, `baseVersionId` yeter. Sayı ya da kişi taşıyan etki (6b-2) onu getirir.

- Geçerli sürüm temel sürüm değilse 409 `definition_changed`: form durur, özet yeniden gösterilir. Kendiliğinden birleştirilmez.
- **Eski tanım:** proje eski paket sürümüyle kurulduysa tanımı bugünün kurallarından geçmeyebilir. Panel bunu **açılırken** söyler (`isOutdated`), form doldurulduktan sonra değil; istek de `definition_outdated` alır.
- **"Uygula" sürerken** kaydetme 503 alabilir. Panel aynı `id` ile sabırla yineler (`askPatiently`) ve "Şu anda başka bir değişiklik kaydediliyor" der.
- Sınırlar: projede 24 saatte 50 tablo değişikliği (rol değişikliğinden ayrı sayılır, geri alma sayılmaz), kişi başına saatte 60 istek, aynı anda üç.

**Geri alma** yalnız geçerli sürümü yazan tablo değişikliği içindir (araya rol değişikliği girdiyse `not_latest`) ve **yalnız hiç yazılmamış sütunda** yapılır. Bir kez bile yazıldıysa, sonradan boşaltılsa ya da kayıt çöpte olsa da, 409 `column_in_use`: "Bu sütuna bilgi yazılmış, bu yüzden geri alınmadı." 6b-2 gelince cümle "Sütunu kaldır"ı gösterir.

**"Yazıldı mı" sorusu dardır.** Alanın kimliği sürümle doğar ve istemci onu ancak sürüm kaydolunca öğrenir; sürümden önce ona yazılmış olamaz. Bu yüzden yalnız sürümden sonra yazılmış kayıtlara (`updated_at`, `record_project_type_updated`) bakılır, onların ise bütün geçmişine (`record_change_record_seq`); geçmiş satırının saatine bakılmaz, çünkü saat geri alınınca `changed_at` da geri gider. İkisi de var olan dizindir. **Kayıtlarda sınır bir dakika geriden başlar:** `updated_at` yazan işlemin başlangıç anıdır; sürümden önce başlayıp kilit bekleyen bir yazma, yeni sütunu doldurulmuş kaydı sonra yazınca onu sürümden eski gösterir ve değer görülmeden kalkardı. Aynı pay saatin biraz geri alınmasını da karşılar. Panel açılırken ve kilit altında aynı soru sorulur.

### 6. O sırada çalışanlar: yazılan kaybolmaz

Etkinleştirme proje kilidini ister; yazan istekler ya önce biter ya sonra yeni tanımla başlar (karar 0018). Açık sekmeler değişikliği sonraki cevaptaki damgadan anlar ve tabloyu baştan okur. **Bu kusur "Tabloyu düzenle"den önce de vardır:** rol değişikliği de tanımı değiştirir. Bu yüzden 6b-1'in ilk ve ayrı yayımlanan adımıdır.

| Ekranda ne var | Tablo yenilenince |
| --- | --- |
| Ekleme penceresi, "Değiştir" penceresi (karar 0023, "3c'nin notları"), hücreden kayıt açma penceresi, "Tabloyu düzenle" paneli | **Yerinde durur**, odak ve yazılan içindedir. Altındaki satırlar her zamanki gibi hemen kalkar (karar 0021 §3) |
| Açık hücre kutusu, yeni satır, telefonun sayfası | Bugünkü söz: metin kaydolur, taslakta ya da "kaydedilmedi" listesinde durur. Bir tur yazan kişi yerinden kalkar |
| Geçmiş paneli, silme sorusu, "Silinenler", süzgeç ve sütun arama kutusu | Kapanır; kayda gidecek yazı taşımaz. Yoldaki silmenin sonucunu kuyruk söyler |

**Duran pencere eski yetkiyle iş yapmaz.** Yeni tanım okununca:

- Pencerenin formu (`view.form`, kullandığı listelerle) **aynıysa** pencere sürer; "Değiştir" kaydı bir kez yeniden okur (çakışmadaki `readAgain` yolu). Sütun eklemek formu değiştirmez, olağan hal budur.
- **Farklıysa**, tablo ya da kayıt kişiye kapandıysa pencere kilitlenir: "Bu form siz yazarken değişti. Yazdıklarınız yukarıda; pencereyi kapatıp yeniden açın." Yalnız kişinin yazdıkları okunur ve kopyalanır; kayıttan okunmuş değerler kalkar.

Gönderilen her kayıt sunucuda yeni tanımla denetlenir.

### 7. Veri tabanı

Sıradaki göç (bugün `0031`):

- `definition_patch.about_table boolean not null default false`. Eski satır **güncellenmez**: karar verilmiş satır donuktur, tetikleyici tablo sahibini de durdurur. Kurulum yine tabanının boş olmasından tanınır.
- `app_definition_activate` aynı gövdeyle yeniden yazılır, bir koşul eklenir: yama ve geri aldığı yama `about_table = false`. Bugün tablo yamasını rol geri alması diye kabul ederdi.
- `app_definition_activate_table(p_token_hash, p_project_id, p_patch_id)`: yama, sürüm ve kişi koşulları 0014 §14'teki rol sütunuyla aynıdır, `about_table = true` ister. "Yönetici, güçlü role dokunamaz" kuralı **alınmaz**: yönetici yeni sütunu güçlü bir dış rolden de gizleyebilmelidir.

**İkinci savunma izin listesidir**, "değişmeyecekler" listesi değil: sayılmayan her yer (içe aktarmanın onay rolleri, türün modülü, grubun `repeat_over` değeri) sessizce geçerdi. Kapalı yardımcı `app_table_added_field(önce, sonra)` iki sürüm arasında doğan tek alanı bulur, onu ve kimliğinin §3'te sayılan yerlerdeki yazımını siler; kalan, önceki sürümle **birebir aynı** değilse `invalid_patch`. Boş kalan liste ile hiç olmayan liste eşittir. Ayrıca:

- alan yalnız `type`, `label`, `custom`, `unit`, `decimals`, `happened` taşır, `custom` doğrudur, tür §3'ün açık türlerindendir. Değerlere de bakılır: `label` projenin bütün dillerinde ve yalnız onlarda, 1 ile 60 harflik düz metin; `unit` §3'ün listesinden; `decimals` 0 ile 3 arası tamsayı; `happened` yalnız `true`. Birim listesi iki yerdedir (`COLUMN_UNITS` ve göç), birlikte değişir: `design.db.test.ts` sunulan her birimi kaydeder;
- kimlik rollerde yalnız kendi türünün listesindedir (aynı alan adı başka türde de bulunabilir); her dış rolün `hidden_fields` listesinde adıyla durur ve hiçbirinin `visible_fields` listesinde yoktur.

Geri almada iki sürüm yer değiştirir ve §5'in dar sorusu kilit altında burada sorulur (`column_in_use`). **Sorunun başladığı anı geri alınan yama söylemez:** sunucu yama satırına istediği saati yazabilir ve aynı sürüm için ikinci bir satır ekleyebilir. Sınır, geçerli sürümü yazdığını söyleyen **bütün** yamaların en eski `decided_at` değeridir: sürümü yürürlüğe koyan gerçek satır o anda yazılmıştır, silinemez ve değişemez; uydurma satır sınırı yalnız geriye çekebilir. Alanı geçerli sürümün getirmiş olması da aranır (ondan önceki sürümde yoktur), yoksa daha eski bir sütun, araya giren bir geri almanın sürümü üstünden kaldırılabilirdi. Soru tek işlevdedir, `app_column_is_written`; sunucu aynısını panel açılırken kapsamında sorar. Liste her parçayla genişler.

### 8. Güvenlik ve hız

- İstemciden yalnız niyet gelir; tanım parçası, yol ve kimlik gelmez. Bilinmeyen anahtar 400. `after` tablonun kendi `columns` listesinden biri olmalıdır. Yazılan ad günlüğe girmez.
- Yama kurulunca doğrulayıcı kilitten önce koşar. Reddederse ve tanım önceden de geçmiyorsa `definition_outdated`, yoksa `column_rejected`. Geri almada koşmaz: dönülen tanım yürürlükteydi.
- Etki ve kaydetme 1 saniyenin, düğme tepkisi 0,2 saniyenin altında (karar 0009), 100.000 kayıtta. Kayıt satırına dokunulmaz.

### 9. Sonraki parçalar

Her parça kendi tarifini kodlanmadan önce alır; buradakiler bağlayıcı sınırlardır.

**6b-2: ad değiştir, kaldır, geri getir**

- *Ad:* yalnız `label` değişir; paketten gelen sütunun ve anahtarın da. Kimlik aynı kaldığı için değer, bağ, süzgeç, kural ve geçmiş yerinde durur.
- *Kaldırma arşivdir:* alan `fields` içinden türün `archived_fields` bölümüne **taşınır**; işaretle yerinde bırakılmaz, yoksa işareti sormayı unutan her kod sütunu gösterirdi. Değerler ve bağlar yerinde kalır, hiçbir kayda yazılmaz. Süresi ve kalıcı silme yoktur.
- *Arşiv ne saklar:* alanın tanımı; kaldırılan **her yazım** olduğu gibi (`entry`: `welders[0]`, `-weld_date`, `{ field, with }`, başka türdeki yol, içe aktarma başlığı) ve iki yandaki komşuları; hangi rolün **hangi listesinde hangi yolun** yazdığı. Geri getirince listede bulunmayan ya da sonradan açılmış dış rol için gizli yazılır. Doğrulayıcı arşivdeki alanın içini de denetler. Rol kaldırma arşivdeki listeleri de temizler (`ROLE_LISTS`), ama `editable_by` boş kalsa da silinmez: listesi olmayan alanı herkes yazar.
- *Ne kaldırılamaz* (yeri adıyla söylenir): anahtar, firma alanı, zorunlu alan, `party_access`, `parent`; **bağ türündeki alan** (bağlı kayıt görünmeyen bağ yüzünden silinemez kalırdı); kural (`exception_field`, `do.set`, `prefer`, `on`, `collect`, `source_field`, `target_field` dahil), doldurma, iş akışı, gösterge, ölçü, hesaplanan ve toplanan alan (`through`, `from`, `by`, `order_by`), koşul, matris ekseni, hazır süzgeç, pano (`filters`, `group_by`, `cards`), `reads_as` metinleri, `data_sources`, içe aktarmanın `match` ölçütü, şablon, zamanlanmış iş, 3D; son görünen sütun.
- *Ne temizlenir ve saklanır:* `columns`, `filters`, `sort`, `frozen`, `describe`, `new_row`, `extensions` (`fields`, `filters`), bekleyen işin `editable` listesi, form ve ayrıntı bölümü, içe aktarma sütunu.
- *Yer taraması* iki listedir: şemadaki yol taşıyan yerler (şemaya yenisi girerse test düşer) ve serbest metin yerleri. Güvenlik ağı: alan çıkarılmış tanım doğrulayıcıdan geçmezse kaldırma reddedilir. `compileRecords` yeni sorun üretirse (`key_ambiguous` dahil) de reddedilir ve nedeni söylenir.
- *Etki* "kaç kayıtta dolu" sayısını kilitten önce sayar; `seen` onu taşımaz, çünkü sayı her dakika değişir ve alan dolu da boş da olsa arşive gider. Sayım çöptekileri saymaz, cümle bunu söyler.
- *Geri getirme:* eski yerine (iki komşusu da yoksa sona), değerleriyle. Ad bu arada alındıysa yeni ad formda, etkiden önce istenir ve niyetin parçasıdır.
- *Yeni satır:* `unknown_field` alan hücre taslaktan ayrılıp "kaydedilmedi" listesine tek başına düşer, satır öteki değerleriyle yeniden denenir. Bugün satır bütünüyle kilitlenirdi. Kuyruk sütunun adını da saklar (bugün "Başka bir tablonun sütunu" yazar). Bunu kişi değil program yapar; karar 0024 §5'e yazılır.
- *Yalnız yazan kişi:* yazma cevabı damga taşımaz; `unknown_field` alan yazma tablonun tanımını yeniden okutur.
- Dolmuş sütunun eklenmesini geri almak artık "Sütunu kaldır"a götürür.

**6b-6: ortak düzen** (134, 145 ile 147). Herkes için sıra ve "herkes için gizle"; alan türde, sütun tabloda kalır, görünümün `layout` bölümü değişir ("6b-6'nın tarifi"). Öne alındı: hazır weld log'da kurallara bağlı olmadığı için kaldırılabilecek yedi alanın yalnız üçü (NOI no, NOI date, NOI result) tablonun sütunudur; kullanılmayan ötekileri ekibin önünden ancak bu parça kaldırır.

**6b-3: kim görecek ve üç tür daha** (149 ile 152; "6b-3'ün tarifi"). Tarifle değişen iki şey: kişi eklerken kendi seçeneklerini de yazar, birkaç sütunu birden eklemek İş 8b'ye kaldı. Etki sayfasında her dış rol için "Görmez", "Görür", "Görür ve yazar"; rolün yapamayacağı seçenek çizilmez. Var olan listeden seçenek, kişi, firma. Tek kaydetmede birkaç sütun (İş 8b ister): aralarında "sağına" sırası istekteki sırayla verilir, aynı sütuna iki niyet reddedilir.

**6b-4: seçenek listeleri** (177 ile 180; "6b-4'ün tarifi"). Seçenek adı, ekleme (hep sona), kapatma (`active: false`), açma; silme ve sıralama yok. Kapalı seçenek yeni kayıtta sunulmaz, eskisinde okunur. Liste ortaktır, etki kullanan bütün tabloları sayar. Seçeneği anan yerleri (`default`, hazır süzgeç, gösterge koşulu, `only_for`, kural, akış, şablon) doğrulayıcı söyler, şemaya yenisi girerse test düşer; anılan ve kural tablosunun satırında aranan seçenek kapatılamaz, yeri söylenir. Kural tablosunda kullanılan listeye eklenince, yeni seçeneği yalnız bütün seçeneklere uyan kuralların kapsadığı yazılır. Üstünde alan grubu kurulu liste (NDT yöntemleri) yalnız ad değişikliğine açıktır. `settings.` ile başlayan varsayılanı doğrulayıcı bu parçada reddeder; bugün geçip türü yazılamaz yapar. Yeni liste kurmak 6b-3'te sütun eklerken geldi.

**6b-5: kaynakçı yerleri ve alan grubu** (70, 135, 181 ile 183; "6b-5'in tarifi"). Yerin adı ve üst başlığı değişir; yeni yer **hep sona** eklenir (`max` ile `slot_labels` birlikte, en çok 12), tablodaki sırasını `columns` verir. Yalnız son yer ve ancak hiçbir kayda **bir kez bile** yazılmadıysa kalkar (tarifle sıkılaştı). Dolu yerin adı değişirse "312 kayıtta bu yerdeki kaynakçı artık Fill altında görünür" yazar. İçinde hesaplanan ya da kuralın yazdığı alan olmayan gruba (Side 1, Side 2) alan eklenir, bütün öğelerde belirir.

## Öteki işlere etkisi

- **Excel (İş 8, 8b):** yeni sütun içe aktarma eşlemesine kendiliğinden girmez; yükleme ekranı başlığı adla bulur. Başlık dosyaya her zaman metin yazılır (`=` ile başlayan ad formül olmaz).
- **NDT kuralları:** eklenen alan ölçüt ya da hedef olmaz. Bekleyen "Uygula" onayı tanım sürümünü taşıdığı için yeniden sorulur (karar 0030).

## Ne ters gidebilir

| Tehlike | Koruma |
| --- | --- |
| Eski sütunun değeri yeni sütunda belirir | Kimliği sunucu üretir (§3) |
| Dış firma sütunu sonradan kendiliğinden görür | Bütün dış rollere yazılan gizleme, `startingHidden` (§4) |
| Tablo yolu yetki değiştirmenin arka kapısı olur | İzin listesi, `about_table` (§7) |
| Geri alma yazılmış bilgiyi yok eder | Yazılmışsa reddedilir; kilit altında yeniden sorulur (§5) |
| Kilit altındaki soru şantiyeyi bekletir | Dar soru (§5) |
| Formun yarısındaki kişinin yazdıkları gider | Pencere tablonun üstünde yaşar (§6) |
| Daralan yetkinin eski bilgisi pencerede kalır | Form farklıysa kilit, "Değiştir"de yeniden okuma (§6) |

## Vazgeçilen seçenekler

| Seçenek | Neden değil |
| --- | --- |
| Dış rolü alanın kendisinde söylemek (`internal: true`) | "Roller" ekranının yanında ikinci bir yetki kaynağı olurdu |
| Yeni sütunu herkese açık başlatmak | Okunan bilgi geri alınamaz |
| `manage_users` taşımayan düzenleyici | Kendi kilidini ve ikinci bir yetki kuralını ister; 132. karar istemiyor |
| Arşivi 6b-1'de kurmak | İlk parçayı ikiye katlar; boş sütunu geri almak yanlış eklemeyi karşılar |
| Pencere açıkken yenilemeyi ertelemek | Daralan yetkinin eski satırları pencerenin arkasında dururdu (karar 0021 §3) |
| Eski sürüme dönerek geri getirmek | Araya giren öteki değişiklikler de geri giderdi |

## 6b-1'in tarifi

Ön koşul: PR 106 ("Değiştir" penceresi) ana daldadır. Adımlar sırayla yapılır; her biri testleriyle ayrı işlenir. Satır sayıları testlerle birlikte tahmindir.

### Adım 1: tanım değişince yazılan kaybolmaz (ayrı yayımlanır, yaklaşık 600 satır)

1. **Önce test.** `apps/web/src/grid/write/writing-random.test.tsx`: `step()` içine "tanım değişti" adımı. Panel sökülür ve aynı kuyruk, `wasInRef` ve `looseRef` ile, bir sütunu eksik ya da fazla görünümle yeniden çizilir; testin sonundaki "her metin bir yerde" sorusu aynen sorulur. Uzun koşu `TYPING_RUNS=400`. Yanına yeni `modules/table-renewed.test.tsx`: üç pencere, damga değişimi (K1, K2).
2. **Düzeltme.** `ReadyTable` içindeki üç pencerenin açık hali ve çizimi `TableScreen` düzeyine çıkar (`modules/use-add-record.tsx`, `use-record-change.tsx`, `use-open-target.tsx`; öneri: `ReadyTable`'ın kardeşi yeni `modules/TableWindows.tsx`). Düğmeler tabloda kalır, pencereyi açma işlevini yukarıdan alır. Bileşen son hazır görünümü tutar; `use-table.ts` okurken de sökülmez, yalnız sayfa ya da görünüm değişince sökülür (`leave()` o zaman çağrılır). `useOpenTarget` bugün `writes` nesnesi değişince pencereyi kapatır; yenilenen tablonunkini alır.
3. Yeni tanım gelince §6'nın iki maddesi: karşılaştırma kanonik JSON ile, kilitli hal `form/RecordFormDialog.tsx` ve `form/use-record-form.ts` içinde (var olan `isLocked` genişler). Cümle `messages-form.ts`.
4. `use-table.ts`: ilk satırdan önce gelen ikinci sürümde hata yerine en çok üç kez yeniden okunur (bugün bir).

**Yazıldı (26 Aralık 2026).** Kararın sustuğu yerde seçilenler:

- Tablo yeniden okunurken "Kaydet"e basılırsa istek bekler, tablo okununca gider; form o arada başka olduysa hiç gitmez. Böylece pencereden eski tanımla istek çıkmaz.
- Kilit pencere kapanana kadar sürer: tanım geri alınsa da okunmuş değerler geri gelmez.
- Formu tümüyle kapanan kişiye "yeniden açın" denmez: "Bu form size artık açık değil." Kayıt kapandıysa bugünkü "silinmiş ya da size artık açık değil" sözü yazar. İsteği cevapsız kalmış pencere bunu da söyler.
- Tablo ağ hatasıyla okunamazsa pencere kilitlenmez; giden kaydı sunucu yeni tanımla denetler.
- **Tablo ya da bölüm kişiye bütünüyle kapanırsa** sayfa "Bu bölüm bulunamadı" der ya da bölümün sonraki tablosuna geçer; içine bir şey yazılmış pencere kilitli olarak üstünde kalır, boş pencere sessizce kapanır. Bunun için `ModulePage` o adreste açılmış tabloyu menüden çıksa da sökmez (`isGone`); tablo yeniden açılırsa baştan okunur, pencere kilitli kalır.
- **Tablosunu adında söylemeyen adreste** (`/m/ndt`; sol menü hep bunu verir) kişi açık tablosu menüde durdukça onda kalır: menüde ondan önce gelen bir tablo açılsa ya da geri verilse de sayfa oraya geçmez, isteyen sekmesine basar. Kapanmış ilk tablonun üstünde kilitli pencere varsa o da adres değişene kadar durur.
- **Sunucu "burada başka kişi var" derse** pencere o anda gider; kim olduğu sorulamasa da geri gelmez, içindeki yazı da: okunmuş değerler başkasının önünde duramaz.
- Pencere tablo okunurken kapatılırsa odak gelen tablodadır.
- "Kaydet" yoldayken form değişirse okunmuş değerler cevap gelene ya da beklemekten vazgeçilene kadar pencerede durur, sonra kilitlenir.

### Adım 2: saf hesap (yaklaşık 450 satır)

- **Şema:** `schema/definition.schema.json`, `field_common.custom` (`const: true`); `pnpm codegen:definition`. "Pakette `custom` olmaz" kuralı `tools/validate.py` ve `libs/definition/src/validator/fields.ts` içinde, bozma örneğiyle; `pnpm check:parity`; `docs/03`.
- **Motor:** yeni `libs/engine/src/tables/`: `planAddColumn(definition, niyet, fieldId)` yamayı, yeni tanımı ve etkiyi ya da ret kodunu verir; dış rol ölçütü `isOutsideRole` buradadır. Sütun sayısı derlenmiş tablodan (`compileAccess(...).tables`) okunur. Yama karar 0006 biçimindedir.
- `libs/engine/src/roles/starting-hidden.ts`: `custom` alan her türde gizli başlar.
- `libs/engine/src/access/view-definition.ts`: `design`; `ANSWER_FORM` bir artar. Değeri `gate.ts` içindeki `askView` verir (`manageRoles`, etkin proje, `inline`).

**Yazıldı (26 Aralık 2026).** Tarifin sustuğu ya da koddan ayrıldığı yerler:

- **"Pakette `custom` olmaz" kuralı birleştirmededir** (`tools/compose.py` ve `libs/definition/src/compose/package-load.ts`, `check_package`), doğrulayıcıda değil: doğrulayıcı birleşmiş tanımı görür ve orada paketten gelen alan ile projede eklenen ayırt edilemez. `validate.py --package` ve sunucunun açılışı aynı yoldan geçer; bozma örnekleri `testing/compose-cases.ts` içindedir ve `check:parity` iki dili karşılaştırır.
- **İsteğin biçimini `parseNewColumn` denetler** (rol değişikliğindeki `parseRoleChange` gibi); Adım 3'ün `input` dosyası onu çağırır. Türüne ait olmayan ayar (metinde birim) da bilinmeyen anahtardır. `happened` yalnız `true` yazılır, değilse gönderilmez.
- **"Aynı görünen ad"** türün alanlarının adlarına, grup alanının öğesiyle adına ("RT (Radiography), Result"), bağın yer adlarına ve o türün tablolarındaki başlıklara karşı sorulur; bağlı kaydın tek başına duran başlığı ("Test date") da bunlardandır.
- **Yerler** `columnPlaces` ile verilir; `after` sütunun tanımdaki yazımıdır, katlı gelen grupta `group:<kimlik>`. Dondurulmuş bir sütunun sağına konan sütun, ekranda dondurulmuşların hepsinden sonra durur.
- `endsInstallUndo` motorun etkisinde yoktur: bunu yalnız veri tabanı bilir, Adım 3 ekler. "Yazar", kaydı değiştirebilen ya da yalnız yeni kayıtta doldurabilen roldür.
- `design` değerini `viewDefinition` kendisi verir (`fills` ve `bin` gibi; `askView` arşivli projede kayıt modelini zaten vermez). `ANSWER_FORM` 17 oldu.
- Tanımı görebilen dış kişi (`definition: "view"`; hazır rollerde yoktur) alanın adını "Roller" sayfasında okur. Orada bugün de bütün gizli alanların adı durur; değer görünmez.

### Adım 3: göç ve rotalar (yaklaşık 850 satır)

- **Göç** §7'deki gibi. Yanında: `db/src/kysely.ts`; `exposure.ts`, `lock-paths.ts`, `membership-inactive.test.ts`, `project-deleted-paths.test.ts` listeleri; `docs/04`.
- **Sunucu:** yeni `apps/api/src/projects/tables/` (`routes`, `input`, `flow`, `sql`, `outcomes`). `roles/change-sql.ts` içindeki `readDocument`, `findWriter`, `lockDefinition` ve `writeChange` çağrılır; `writeChange` yalnız bir `aboutTable` değeri alır. `changeWait` ve `isRoleChange` artık `about_table = false` ister; tablo değişikliğinin kendi sayımı vardır. Rotalar `route-table.test.ts` ve `test-support/project-bodies.ts` içine yazılır.

| Rota (`/api/projects/:projectId` altında, `access: { kind: 'roles' }`) | İstek | Cevap |
| --- | --- | --- |
| `GET /views/:viewId/design?person=<kişi kimliği>` | | 200 `{ baseVersionId, isOutdated, places: [{ after, label }], undo: null \| { patchId, label, at, isUsed } }` |
| `POST /views/:viewId/columns` | `{ id, person, baseVersionId, column: { label, type, unit?, decimals?, happened?, after }, confirmed: boolean }` | `confirmed: false`: 200 `{ result: 'effect', effect: { table, after, sees, writes, hidden, isRuleTable, endsInstallUndo } }`, roller etiketleriyle. `true`: 201 `{ result: 'applied', change: { id, versionId, field, at } }` |
| `POST /views/:viewId/columns/revert` | `{ id, person, patchId }` | 201 `{ result: 'applied', change }` |

**`person`** sayfayı açan kişinin kimliğidir, üçünde de zorunludur (eksikse ya da kimlik değilse 400 `validation_failed`, alan `person`). Oturum başka sekmede başkasına geçtiyse kayıt rotalarındaki cevap verilir: 409 `person_changed` (karar 0024 §4, `records/same-person.ts`). Proje açılmadan ve saatlik sınırdan önce sorulur: projeden hiçbir şey söylemez, yeni kişinin hakkından düşmez.

Aynı `id` ile aynı niyet ilk cevabı 200 ile alır; niyet `impact` içinde kimliksiz saklanır, çünkü her deneme başka kimlik üretir.

**Sıra** (`roles/flow.ts` gibi): oturumdaki kişi istekteki kişi mi; saatlik sınır; aynı `id`; proje etkin mi; günlük sınır; yama ve doğrulayıcı; onay yoksa etki ve çıkış; `app_definition_lock` (hesap satırı, projenin sırası, proje satırı); aynı `id` yeniden; proje durumu ve sürüm yeniden; geri almada "yazıldı mı"; sürüm, yama (`about_table`), işlem satırı; `app_definition_activate_table`. Kayıt satırı kilitlenmez.

| Kod | HTTP | Ne zaman |
| --- | --- | --- |
| `validation_failed` | 400 | Biçim, bilinmeyen anahtar, listede olmayan `after` ya da birim |
| `forbidden` | 403 | Rolleri değiştiremeyen kişi |
| `not_found` | 404 | Proje, tablo ya da yama yok; tablo `inline` değil |
| `project_archived`, `conflict`, `definition_changed`, `definition_outdated`, `not_latest` | 409 | Rol değişikliğindeki anlamlarıyla |
| `person_changed` | 409 | Sayfa bir kişi için istiyor, oturum başkasının |
| `column_name_taken`, `table_full`, `column_in_use` | 409 | §3, §3, §5 |
| `column_rejected` | 422 | Doğrulayıcı reddetti; nedeni günlükte |
| `rate_limited`, `table_change_limit_reached` | 429 | Kişinin saatlik, projenin günlük sınırı |
| `service_busy` | 503 | Kilit beklenemedi; aynı `id` ile yinelenir |

`invalid_patch` 500'dür. Yeni kodlar `apps/web/src/api/contract.ts` ve iki dilde metinlere yazılır.

**Yazıldı (26 Aralık 2026).** Göç `0031_table_columns.sql`, sunucu `apps/api/src/projects/tables/`. Tarifin sustuğu ya da koddan ayrıldığı yerler:

- **"Yazıldı mı" sorusu tek işlevdir** (`app_column_is_written`; `SECURITY DEFINER` değil, uygulama kapsamında çağırır). Tarifteki `record_change_record_changed` dizini 0026'da kalkmıştı; geçmiş `record_change_record_seq` ile, kayıt kimliklerinin listesiyle bir kez okunur. Kayıt kayıt okumak 10.000 kayıtta 4 saniyenin üstündeydi.
- **Kilit altındaki soruyu yalnız `app_definition_activate_table` sorar**; sunucu onu ikinci kez sormaz, yoksa proje aynı cevabı iki kez beklerdi. "O andan beri" sorusunun başlangıcı §7'dedir (geçerli sürümü yazan yamaların en eski `decided_at` değeri).
- **Geri alma tablosuna bağlıdır:** başka tablonun yaması bu adreste 404'tür, panel başka tabloda yapılmış son değişikliği geri alınacak diye göstermez.
- Arşivli projede panelin açılışı da 409 `project_archived` alır. Rol yamasının kimliği tablo yolunda `not_latest` alır (rol yolundaki gibi).
- İstekte tanınmayan üst düzey anahtar da 400'dür; adı cevapta yinelenmez (`?`).
- `error_definition_changed`, `error_definition_outdated` ve `error_not_latest` metinleri rolden söz eder; panel (Adım 4) kendi cümlesini yazar, "Roller" sayfası gibi.
- `db/src/kysely.ts` değişmedi: `definition_patch` orada yoktur.
- **Yayım notu:** göç sunucudan önce ve sunucu dururken ya da sakin saatte uygulanır. `alter table definition_patch` açık duran bir işlemi süresiz bekler (`lock_timeout` yok); o sırada bu tabloyu okuyan "Roller" ve paket kurulumu da bekler. Kayıt yazma bu tabloya dokunmaz. Kendisi 5.000 yama ve 100.000 kayıtla 0,1 saniyenin altındadır; yarıda kalırsa iz bırakmaz.

### Adım 4: ekran (yaklaşık 700 satır)

Yeni `apps/web/src/table-design/` (`DesignPanel`, `ColumnForm`, `EffectPage`, `use-table-design.ts`, `messages-design.ts`), `api/views-client.ts` içinde üç çağrı. Panelin durumu Adım 1'in `TableWindows` düzeyindedir, kodu düğmeye basılınca yüklenir (`import()`). `ColumnsPanel.tsx` ikinci bölümü ve düğmeyi çizer (`GridPanel` üzerinden bir öge olarak geçer), etkin sütunu söyler. Panel `FullPanel` ile açılır. "Geri al" sütunda bilgi varsa kapalı durur ve nedenini yazar.

**Yazıldı (26 Aralık 2026).** Ne yaptığını ekransız `design-run.ts` söyler (öteki pencerelerin `...-run.ts` dosyaları gibi), sayfaya `modules/use-design-panel.tsx` bağlar. Tarifin sustuğu ya da koddan ayrıldığı yerler:

- **Tür kendiliğinden seçilmez**, çünkü sonradan değişmez; kutuların altında bu yazar. Sayıda virgülden sonra en çok 3 basamak, tarihte "Yapılmış bir işin tarihi" işaretli başlar.
- **Yer:** hiçbir hücrede durmayan kişiye tablonun sonu önerilir. Katlı ya da açık gelen grup tek yerdir.
- **Özet sayfası** kayıt sayısını yazmaz (etki yalnız tanımdan çıkar) ve sütunun yalnız boşken geri alınabildiğini söyler.
- **Araya giren değişiklik:** özet görülmeden önce ise sessizce yeni sürümle sorulur; görüldükten sonra ise özet yenilenir, bunu söyler ve yeniden onay ister. Seçilen yer kalkmışsa forma dönülür. Ard arda üç yenilemeden sonra durur ve söyler.
- **Cevap kaybolursa** istek aynı kimlikle bir kez daha gider; yine gelmezse "bilinmiyor" yazar. O haldeyken "Geri dön" kapalıdır (başka ad ikinci sütun açardı); kişi yeniden dener ya da bırakır, bırakınca tablo ve liste yeniden okunur.
- **Yetki giderse** panel yerinde kalır ama tanımdan okunmuş her şey kalkar; yalnız kişinin yazdığı ad durur. Bunu ilk söyleyen cevap yeter (`forbidden`, `not_found`): tablonun yeniden okunması beklenmez, tablo da o anda yeniden okunur.
- **"Geri al" yalnız yanında adı yazan değişikliği geri alır.** Ad da düğme de tek yerden, sunucunun söylediği son değişiklikten çıkar (`changeOf`); düğme ekranda okunan değişikliğin kimliğini verir, `design-run.ts` başkasını göndermez. Başkası araya girince "eklendi" yazısı kalkar, onunkinin adı gelir ve düğme 0,7 saniye basış almaz. Geri alma yoldayken gelen okuma beklemeye alınır.
- Üst üste gelen basışlar: her yeni sayfanın düğmeleri 0,7 saniye basış almaz (`useQuiet`); "Devam"a çift basmak sütunu eklemez.
- Eklenen sütun, sayfa açık kaldıkça tabloda açık mavi durur.
- Panelin üç isteği de sayfayı açan kişinin kimliğini taşır. `person_changed` gelince panel o anda kapanır ve kimin oturumda olduğu sorulur; öğrenilemezse tablonun üstünde söylenir.
- Kayıt ekleme penceresi olan tabloda özet, sütunun o pencerede çıkmadığını söyler (§6: sütun eklemek formu değiştirmez).
- Geri alınmış ya da kişiye kapanmış sütuna yazılan metin "kaydedilmedi" listesinde "Tabloda artık olmayan bir sütun" adıyla durur.

### Kabul ölçütleri ve testleri

| No | Ölçüt | Test |
| --- | --- | --- |
| K1 | Ekleme, "Değiştir" ve hücreden açma penceresinde yazılan ve odak, damga değişince yerindedir; kayıt sonra gider. Satırlar o anda kalkar | `modules/table-renewed.test.tsx` |
| K2 | Form değiştiyse ya da tablo kapandıysa pencere kilitlenir, yazılan okunur, okunmuş değer kalkar | aynı dosya |
| K3 | Tanım değişikliği adımıyla hiçbir metin sessizce kaybolmaz | `writing-random.test.tsx` |
| K4 | Dört türün her biri kod değişmeden tabloda, süzgeçte, yeni satırda ve telefon sayfasında doldurulur, geçmişe yazılır | `e2e/tests/table-design.spec.ts`; türler için `tables/design.db.test.ts` |
| K5 | Hazır on bir rolün yeni alanı görmesi ve yazması elle yazılmış tabloyla aynıdır; öteki alanlarda `accessDiff` boştur | `libs/engine/tests/tables/ready-roles.test.ts` |
| K6 | Türü okumayan dış role sonradan okuma verilince ve baştan yeni rol açılınca (dış rol hiç kalmamışken de) sütun gizlidir | aynı klasör, `later-roles.test.ts` |
| K7 | Dış roldeki kişinin cevabı, damga dışında, alanı hiç olmayan tanımınkiyle aynıdır | `libs/engine/tests/view-hidden.test.ts` |
| K8 | `confirmed: false` hiçbir satır yazmaz; aynı `id` ilk cevabı alır; başka niyetle `conflict` | `apps/api/src/projects/tables/design.db.test.ts` |
| K9 | Her ret kodunun bir testi; istekte kimlik 400; 180. sütun geçer, 181. `table_full` | aynı dosya |
| K10 | Hiç yazılmamış sütun geri alınınca tanım önceki sürümle birebir aynıdır | aynı dosya |
| K11 | Yazılmış, boşaltılmış, çöpteki kayıtta yazılmış sütun `column_in_use`; "Geri al" sorulduktan sonra, kilit beklenirken yazılan da; sürümden önce başlamış bir işlem kaydı sonradan yazdıysa da | aynı dosya; `db/tests/table-design.test.ts` |
| K12 | Yönetici olmayan, pasif, başka projeden kişi reddedilir; tablo yaması rol yolundan, rol yaması tablo yolundan geçmez ve geri alınmaz | `db/tests/table-design.test.ts` |
| K13 | İzin listesi dışındaki her fark `invalid_patch`: rol yetkisi, `imports`, tür modülü, `editable_by` ya da `computed` taşıyan alan, dış role açık alan, ikinci alan | aynı dosya, tablo halinde |
| K14 | Aynı anda iki düzenleyen: ikincisi `definition_changed` alır, formu dolu durur | `design.db.test.ts`, `table-design/design-panel.test.tsx` |
| K15 | Eski tanımlı projede panel açılırken söyler (donmuş eski paketle) | aynı iki dosya |
| K16 | 100.000 kayıtta ekleme, etki ve geri alma (sürümden sonra 10.000 kayıt değişmişken de) 1 saniyenin altındadır | `bench/records/run.ts --columns` |

### Bozma testleri

Şunlardan her biri tek tek bir testi düşürmelidir: pencereyi `ReadyTable` içine geri koymak (K1); form karşılaştırmasını atlamak (K2); gizlemeyi yalnız türü okuyan rollere yazmak, `startingHidden` içindeki `custom` koşulunu kaldırmak (K6); kimliği addan üretmek; `about_table` koşulunu rol işlevinden, sonra tablo işlevinden çıkarmak (K12); SQL'deki karşılaştırmayı, alanın anahtar listesini ve dış rol koşulunu ayrı ayrı kaldırmak (K13); boş liste ile olmayan listeyi farklı saymak (K10); "yazıldı mı" sorusunu yalnız kilitten önce sormak, geçmiş yerine alanın bugünkü değerine bakmak, çöptekileri dışarıda bırakmak, bir dakikalık payı kaldırmak (K11).

### Deneme senaryosu

Yayımdan önce proje sahibinin deneme projesinin tanımının güncel olduğu (`isOutdated`) denetlenir; değilse senaryo yeni açılan projede yapılır.

1. Weld log'da "Sütunlar", altta "Tabloyu düzenle", "Sütun ekle". Ad "Paint date", tür Tarih, "Devam".
2. Özeti okuyun: kimler görecek, kimler görmeyecek. "Herkes için ekle".
3. "Geri al"a basın: sütun kalkar. Yeniden ekleyin.
4. İki satırda doldurun, sayfayı yenileyin: değerler durur.
5. "Tabloyu düzenle"yi açın: "Geri al" artık kapalıdır ve nedenini yazar. Dolu sütunu kaldırmak sonraki parçada gelir.

## 6b-2'nin tarifi

Ad değiştir, kaldır, geri getir. Bağlayıcı sınırlar §9'dadır; ayrılan yerler "Ayrılıklar" başlığında gerekçesiyle durur. Sayılar ve süreler hazır paketle (355 KB'lık tanım, 25 yazılan tablo, 100.000 kaynak) ölçüldü.

### Adımlar

Her adım testleriyle ayrı işlenir, ayrı denetlenir ve tek başına yayımlanabilir. Satırlar testlerle birlikte tahmindir.

| Adım | İçinde | Dosyalar | Bekler | Satır |
| --- | --- | --- | --- | --- |
| **1** | Kapanan sütun yeni satırı kilitlemez; kuyruk sütunun adını saklar | `apps/web/src/grid/write/`, `modules/table-writing.test.tsx` | yok | 450 |
| **2** | Ad değiştirme: hesap, göç `0032`, rotalar, tek sütunun sayımı | `libs/engine/src/tables/` ve testleri, `db/`, `apps/api/src/projects/tables/`, `apps/web/src/api/`, `table-design/test-design.ts` | yok | 850 |
| **3** | Ad değiştirme: ekran. **İlk görünen yayım** | `apps/web/src/table-design/`, `modules/` (`window-lock.ts`, `table-renewed.test.tsx`) | 2 | 750 |
| **4** | Arşivin şeması: iki doğrulayıcı, paket yasağı, sahiplik | `schema/`, `libs/definition/`, `tools/`, `docs/03`; motorda yalnız iki test dosyası: `tests/roles/role-lists.test.ts`, `tests/tables/support.ts` | yok | 500 |
| **5** | Kaldırma ve geri getirmenin hesabı | `libs/engine/src/tables/` ve testleri, `tools/fixtures/field_seen.json` | 2, 4 | 450 |
| **6** | Göç `0033`, rotalar, arşivin sayımı, ölçüm | `db/`, `apps/api/src/projects/tables/`, `apps/web/src/api/`, `bench/` | 5 | 650 |
| **7** | Kaldırma ve geri getirme: ekran. **İkinci görünen yayım** | `apps/web/src/table-design/`, `api/`, `e2e/` | 1, 3, 6 | 850 |

Yan yana yazılabilir: 1, 2 ve 4; sonra 3 ile 5; sonra 3 ile 6 (hiçbiri ötekinin dosyasına dokunmaz; `tests/tables/support.ts` yalnız 4'ündür). 5 ile 6 aynı anda yazılmaz. Web'in sunucuyla ortak dosyaları (`api/contract.ts`, `api/views-client.ts`, `messages.ts` içindeki genel hata cümlesi) sunucu adımında (2, 6) değişir; 3 onları hazır bulur ve `api/` klasörüne dokunmaz. Adım 2 `TableDesign` tipine zorunlu alan eklediği için `test-design.ts` dosyasını da günceller; Adım 6'nın eklediği alanlar 3 ile çakışmasın diye tipte isteğe bağlıdır, 7 onları zorunlu yapar.

### Adım 1: kapanan sütun yeni satırı kilitlemez

Bugün rol değişikliğinde de olan kusurdur, bu yüzden önce ve ayrı çıkar. Yeni satırı sunucu `unknown_field` ile bütünüyle reddeder (hiçbir şey yazılmamıştır), satır taslak olarak kilitlenir.

- Yeni `gone-cells.ts`, `write-state.ts` içindeki `answered`'dan çağrılır: `create` için gelen ret `unknown_field` ise ve `trouble.fields` taslağın hücrelerini (alan, öğe, yer) gösteriyorsa **yalnız kodu `unknown_field` olan** hücreler taslaktan ayrılır.
  - Kişinin yazdığı hücre (`isTypedCell`) "kaydedilmedi" listesine tek başına düşer: `kind: 'update'`, `phase: 'listed'`, aynı kayıt. Gelen, varsayılan ve kilitli hücre sessizce kalkar.
  - Satır öteki değerleriyle, **yeni istek kimliğiyle**, `trouble: null` ve `phase: 'draft'` ile sürer; her zamanki kurallarla (`readied`) kendiliğinden gider. Her tur en az bir hücre ayrıldığı için döngü biter; hiçbir hücre eşleşmezse bugünkü davranış kalır.
  - Ayrılan hücre satırı **bekletmez**: `holding`, `unknownIn` ve `isToldOf` nedeni `unknown_field` olan listelenmiş hücreyi saymaz; telefonun sayfasında (`isOfPage`) da. "Yeni satırın hücresi tek başına bırakılamaz" kuralının tek istisnasıdır: yanında "Kopyala" ve "Bırak" vardır.
  - Satırda kişinin yazdığı başka değer kalmadıysa satır bugünkü gibi durur ("Satırdan vazgeç").
  - Cevabı kaybolmuş istek (`isUnsure`) ayrılmaz: önce ne olduğu öğrenilir.
- **Sütunun adı:** `PendingCell.heading?: Label`, değer hücreye konurken görünümün sütunundan yazılır; sekme deposunda da durur, olmayan eski kayıt okunur. `ProblemList` sırayla sütunu, `heading`'i, bugünkü cümleyi (`column_gone`, `column_unnamed`) dener.
- **"Yalnız yazan kişi" (§9) için kod yazılmaz:** `unknown_field` alınca `WriteStatus` bugün de satırları yeniden okutur (`onOutdated`), o cevap ya damgayla ya `unknown_field` ile tanımı yeniden okutur. Yalnız testi yazılır: üç satıra yazan kişinin ekranından sütun, ilk retten sonra kalkar.
- Karar 0024 §5'e bir madde yazılır.

**Yazıldı (27 Aralık 2026).** Tariften ayrılan ve tarifin sustuğu yerler:

- **Numaranın parçası (`key`) ya da kaydın firması (`shares`) olan sütunda hücre ayrılmaz,** satır bugünkü gibi durur: spool'suz açılan kaynak `ISO-1 / W07` olurdu (karar 0024 §5). "Sütunu kaldır" bu sütunlara zaten izin vermez; yalnız rol değişikliğinde olur.
- Satırda kişinin yazdığı başka değer kalmıyorsa hücre de ayrılmaz: satır, hatası ve "Satırdan vazgeç"iyle bugünkü gibi durur. Önceki satırdan gelen numara, üstünde Enter'a basılmadıkça yazılmış sayılmaz.
- Cevabı kaybolmuş isteğin ardından gelen ret satırı kilitlemez: satır bütün değerleriyle, yeni istek kimliğiyle bir kez daha gider; hücre ancak o isteğin kendi cevabıyla ayrılır.
- Ret başka hataları da taşıyorsa hatanın sırasına bakılmaz: kapanan sütunun hücresi ayrılır, ötekini satırın sonraki cevabı söyler. Bütün bir alan grubu kapandıysa cevap grubun adını taşır, o gruptaki bütün hücreler ayrılır.
- `unknownIn` ayrılan hücreyi **saymayı sürdürür**: saymasa, kapanan sütunda aranan adın altında duran eski değer satırla gönderilirdi. Onun yerine `isChanging` saymaz: ayrılan hücreyle gelmiş değer ekranda kalır ve kaydolur.
- Kapanan sütunda aranan ad (`resolve` cevabı `unknown_field`) aynı kurala uyar; ayrılan hücrenin değeri sonraki yeni satıra gelmez.
- **"Kod yazılmaz" denen yerde bir sayaç var** (`outdated`): yalnız kendiliğinden gelen değer kalktıysa listeye satır düşmez, tablo da yeniden okunmazdı; kişi her satırda kaydolmayan bir değer görürdü. Sayaç artınca tablo yeniden okunur.
- Son yazılanı da listeden bırakılan satır, başlanmamış satır gibi kendiliğinden kalkar.
- **Ayrılan hücre satırının numarasını da taşır** (`grid/write/row-number.ts`, denetimin bulgusu): tablo tam bu yüzden yeniden okunur ve kaydın sayfası gelene kadar numarasını kimse bilmez. Numara değiştikçe (yazılınca, geri alınınca, başkası değiştirince) yenilenir, sekme deposunda da durur. Yalnız numara hücresinin metnidir; bağlı kaydın adı (izometri) saklanmaz.

### Adım 2: ad değiştirme, hesap ve sunucu

**Hesap** (`libs/engine/src/tables/rename.ts`): `planRenameColumn(definition, { view, field, label }, compiled)`.

- **Hangi sütunun adı değişir:** tablonun `columns` ya da `extensions[].fields` listesinde **düz alan kimliği** olarak duran ve türün `fields` bölümünde bulunan alan. Yazılan 25 tabloda bu, 267 sütunun 242'sidir. Grup, sıralı yer (`welders[0]`), bağın öbür ucundaki alan (`iso.revision`) ve motorun alanı (`inspection_state`) değişmez. Bunu yalnız `ownColumns(definition, table)` söyler; kaldırma da onu kullanır.
- Yalnız `record_types/<tür>/fields/<alan>/label` değişir, projenin bütün dillerine aynı ad yazılır. Ad kuralları `parseNewColumn`'dakidir: `labelProblem` dışarı açılır, ikinci bir ölçüt yazılmaz.
- **"Aynı görünen ad"** `isNameTaken`'dır, alanın kendisi sayılmaz: `namesOf` yeni bir `without` değeri alır ve o alanın adını, yer adlarını, yolu o alan olan sütunları atlar (yoksa "Paint"i "PAINT" yapmak reddedilirdi). Soru, sütunları bu alana bağla ulaşan öteki türler için de sorulur (`iso.revision` başlığı weld log'da "Revision" yazar).
- Ad hiçbir dilde değişmiyorsa `validation_failed` (`label`, `same`). Tablo yoksa `not_found`; alan bu tablonun kendi sütunu değilse `validation_failed` (`field`, `enum`). 404 verilmez: panel 404'ü "tablo size kapandı" diye okur.
- Yama, ters yama, doğrulayıcı, `definition_outdated` ve `column_rejected` `planAddColumn`'daki gibidir; ortak son bölüm `finish.ts` içine çıkar.

**Göç `0032_column_labels.sql`** (`app_table_added_field` gövdesi değişmez):

- Kapalı `app_table_label_fits(p_label, p_languages)`: §7'nin ad denetimi (bütün diller, yalnız onlar, 1 ile 60 harf).
- Kapalı `app_table_renamed_field(p_before, p_after)`: `record_types.*.fields.*` içinde `label` değeri ayrılan **tek** alanı bulur; yeni ad uygunsa ve ilk belgeye o ad konunca ikincisi **birebir** çıkıyorsa satır döner.
- `app_definition_activate_table` yeniden yazılır (`create or replace`; imza ve yetkiler durur). `applied`: eklenen ya da adı değişen alan bulunmalıdır.
- **`reverted` için iki koşul birden aranır, yoksa `invalid_patch`:** sonucun belgesi, geçerli sürümün `parent_id` belgesine (üst belge) eşittir **ve** üst belgeden geçerli sürüme geçiş izin verilen tablo farklarından biridir (burada eklendi ya da adı değişti). Fark eklenen alansa ayrıca bugünkü `column_in_use` sorulur, aynı başlangıç anıyla. "Alanı geçerli sürüm getirmiş mi" sorusu bu koşulun içinde kalır, ayrıca yazılmaz.
  - Eşitlik tek başına yetmez: geçerli sürümü bir **tablo** değişikliğinin yazdığını yalnız yama satırı söyler, hatalı sunucu aynı sürüm için uydurma bir satır ekleyebilir. Rol değişikliği tablo yolundan geri alınır, alınmış bir yetki geri gelirdi (denendi).
  - Fark tek başına yetmez: geri getirilmiş, yazılmış sütun "ekleme geri alınıyor" diye arşive konmadan bütünüyle düşürülebilirdi (denendi).
- Kilit, zaman ve kişi koşulları değişmez; hiçbir kayıt satırına bakılmaz.

**Sunucu:** `sql.ts` içindeki `action` listesine `rename_column` girer; `impact`: `{ action, view, type, field, label, was }`. Aynı `id` sorusunda karşılaştırılan niyet `field` ve `label`'dır. `isColumnUsed` yalnız `add_column` için sorulur. Günlük 50 sınırı ve saatlik 60 istek ortaktır. `designHandler` ve `addHandler`'ın yanındaki yeni işleyiciler `rename.ts` dosyasına yazılır (`handlers.ts` büyümez). Tablonun görünüm cevabı biçim değiştirmez, `ANSWER_FORM` artmaz.

**Yazıldı (27 Aralık 2026).** Göç `0032_column_labels.sql`, hesap `tables/rename.ts` ve `own-columns.ts`, sunucu `projects/tables/rename.ts`. Tarifin sustuğu ya da koddan ayrıldığı yerler:

- **Bağ sütununun sayısı ayrı sorudur** (`filledCount`): bağın değeri kaydın `data` bölümünde değil `record_link` satırlarındadır, tarifteki sorgu her bağ sütununa 0 derdi. Kayıttan çıkan, silinmemiş bir bağ varsa kayıt dolu sayılır. `filledCounts` bağa `null` verir; arşive bağ giremediği için Adım 6 bununla karşılaşmaz.
- **64 harflik alan kimliği:** SQL sütun adı 63 harfte kesilir, sorgu o alanı boş görürdü. Böyle bir alan varsa değer `data -> alan` ile okunur.
- **Öteki türlerde ad sorusu** yalnız sütunun alanın kendi adıyla yazıldığı yerde sorulur (`iso.revision`). `welders[0].stamp` gibi bir sütunun başlığı yerin adıdır, orada çakışma aranmaz.
- **`of` yalnız doğruysa yazılır:** o kayıt türünün, bu alanı kendi sütunu olarak taşıyan yazılan bir tablosu yoksa (hazır pakette `test_package.test_date`) konmaz; yoksa ekran adın değişmediği bir yeri gösterirdi. Yerin adıyla yazılan sütunda da yoktur.
- **`tables`**, içinde herhangi bir başlığı değişen her tablodur; bağın adı değişince o bağdan geçen sütunları taşıyan tablo da sayılır.
- **Proje bugün iki aynı görünen ad taşıyorsa** (weld log'un kendi "Zone" sütunu ve bağdan gelen "Zone"), alanın adını yalnız büyük küçük harfle değiştirmek de `column_name_taken` alır. Hazır paketlerde böyle bir sütun yoktur.
- **`column_name_taken` adın nerede kullanıldığını söyler:** `details.takenIn` `{ kind: 'table' | 'records', label }`. `table`: o adı gösteren tablo (önce kişinin bulunduğu, sonra bu sütunu bağdan gösteren tablo); `records`: ad hiçbir tabloda sütun olmayan bir alanındır, `label` kayıt türünün adıdır. Eklemede de aynı işlevden (`takenIn`) gelir; web tipinde `ApiError.takenIn`. Bugünkü ekran onu okumaz, Adım 3 cümleyi ondan kurar.
- `sees`, kaydı okuyan rollerden sütunu görenlerdir. `GET .../columns/:field` arşivli projede `project_archived` verir. Üç istek sınırı yazan üç rota ile sütun sayfasında ortaktır; `design` girmez.
- **K26'nın birinci sırası ve eklemedeki ikizi** `db/tests/table-labels.test.ts` içindedir: `table-design.test.ts` 800 satırı aşmıştı ve değişmeden geçmesi istendi.
- **Bugünkü ekran** ad değişikliğini bilmez; şerit onu "eklendi" diye anlatırdı. Adım 3'e kadar `changeOf` son değişiklik ad değişikliğiyse şeridi çizmez.
- **Ölçüldü** (100.000 kayıt, yedi koşunun ortancası, en uzunu ayraçta): sütun sayfası 0,24 saniye (0,28), bağ sütununda 0,23 (0,23), etki 0,20 (0,22), kaydetme 0,22 (0,27), geri alma 0,11 (0,12).

### Adım 4: arşivin şeması

`record_type.archived_fields`: anahtarı alan kimliği olan nesne; değeri `archived_field`:

```json
"noi_no": {
  "field": { "type": "text", "label": { "tr": "NOI no", "en": "NOI no" } },
  "places": [
    { "at": ["views", "weld_log_grid", "columns"], "entry": "noi_no", "before": "test_package.test_date", "after": "noi_date" },
    { "at": ["imports", "weld_log_import", "columns"], "key": "NOI no", "entry": "noi_no" }
  ],
  "roles": {
    "qc_engineer": { "sees": true, "listed": false, "in": [] },
    "subcon_quality": { "sees": false, "listed": false, "in": ["hidden_fields"] },
    "third_party": { "sees": false, "listed": true, "in": [] }
  }
}
```

| Parça | Anlamı |
| --- | --- |
| `field` | Alanın tanımı, bayt bayt (`$ref: field`) |
| `places[].at` | Listenin yeri: metin ve sayılardan yol. `extensions` öğesi modülünün adıyla, form bölümü sıra numarasıyla adreslenir (bölümleri değiştiren iş yoktur) |
| `entry` | Kaldırılan yazım olduğu gibi, her zaman metin. `fields` listesi boşaldığı için bütünüyle kalkan `extensions` öğesi ayrıca kendi satırını alır: `at` = `[..., "extensions"]`, `entry` = modülün adı |
| `before`, `after` | İki yandaki komşunun adı (metnin kendisi ya da `group:<kimlik>`); uçtaysa yoktur. Komşu, **arşivdekiler de yerindeymiş gibi düşünülen listeden** yazılır (Adım 5) |
| `key` | Yalnız içe aktarma: Excel başlığı. Nesnede sıra yoktur, komşu yazılmaz |
| `roles` | Kaldırıldığı an var olan **her** rol. `sees`: rol alanı o gün görüyor muydu; `listed`: rolün o tür için `visible_fields` listesi var mıydı (boş da olsa); `in`: alanın adıyla yazdığı listeler (`hidden_fields`, `readonly_fields`, `visible_fields` sırasıyla). Üçü de her zaman yazılır |

**`sees` ne demektir.** Dördü birden doğruysa `true`, yoksa `false`:

1. türün modülü (`record_types.<tür>.module`; alanın kendi modülü değil) `modules` bölümünde vardır ve rolün `modules` listesindedir;
2. rolün `records.<tür>` listesi vardır ve içinde `read` vardır;
3. rolün `hidden_fields.<tür>` listesinde alan yoktur (liste yoksa ya da boşsa koşul sağlanır);
4. rolün `visible_fields.<tür>` listesi **yoktur** ya da alan içindedir (boş liste "hiçbirini görmez" demektir).

Bu, bugünkü yetki hesabının alan için verdiği cevaptır (`hasModule`, `actions`, `hides`), iki şey sayılmadan. Kapsam (`party_scope`) sayılmaz: hangi kayıtları gördüğü ayrı sorudur. Hesaplanan alana kaynağından **bulaşan** gizlilik de sayılmaz: geri gelen alan yine kaynağına uyar. Kaynak o gün gizliydi ve bugün de gizliyse alan kapalıdır; kaynak bu arada role açıldıysa alan da açılır. Sütun hiç kaldırılmasaydı da aynısı olurdu ("Bilinen sınırlar"). TypeScript (`tables/field-seen.ts`) ve SQL (`app_role_sees_field`, Adım 6) aynı örnek dosyasını okur: `tools/fixtures/field_seen.json`, `role_power.json` gibi.

- **Doğrulayıcı** (Python `tools/archived_fields.py`, TypeScript `validator/archived-fields.ts`; `where` = `record_types.<tür>.archived_fields.<alan>`): arşivdeki alan `checkField` ile canlı alan gibi denetlenir (liste, formül, koşul); kimliği türün canlı alanı, grubu, grup öğesi ya da motorun ayırdığı ad olamaz (`archived_field_is_live`); bağ ya da `table` olamaz, `editable_by` ve `roles` taşıyamaz (`archived_field_kind`). `places` yolları ve `roles` anahtarları **çözülmez**: aylar sonra eskimiş olabilir, geri getiren hesap karar verir.
  - Sonuç: arşivdeki hesaplanan alanın dayandığı alan kaldırılamaz; nedeni ekranda söylenir (Adım 7).
- **Rol listeleri:** arşivde rol listesi taşıyan alan bulunamadığı için `ROLE_LISTS` değişmez ve `removeRole` arşive dokunmaz. Kaldırılmış rolün kaydı durur; rolün kimliği rastgeledir ve yeniden kullanılmaz, kaldırma geri alınırsa kayıt doğru rolü bulur. `role-lists.test.ts` şemayı dolaşırken `archived_fields` altına inmez, gerekçesi bu maddedir.
- **Sahiplik:** `ownership/parts.ts` ve `tools/parts.py` arşivi türün kendi içeriğinden çıkarır ve her arşiv alanını `['field', tür, alan]` parçası olarak verir; `whereToPart` `archived_fields` yolunu da tanır. Yoksa başka modülün kattığı alan (kaynakçı tablosunda `first_rt_status`) arşive girince yanlış modülden sayılır ve tanım reddedilir.
- **Paket yasağı** birleştirmededir (`check_package` ve `package-load.ts`, `custom` gibi): `package.archived_fields`. Bozma örnekleri `testing/compose-cases.ts` ve yeni `break-cases-archived.ts` ile Python karşılığında; `pnpm codegen:definition`, `pnpm check:parity`, `docs/03`.
- Arşivi okuyan başka kod yoktur: yetki, kayıt modeli, görünüm ve menü yalnız `fields` okur. `everythingToldTo` testi bunu iki tanımla (arşivli, alanı hiç olmamış) karşılaştırır.

**Yazıldı (27 Aralık 2026).** Tarifin sustuğu ya da koddan ayrıldığı yerler:

- **Zorunlu alan da arşive giremez** (`required: true`, `archived_field_kind`). §9 onu zaten kaldırtmaz, tarif doğrulayıcıya yazmamıştı. Gerekli çıktı: kural doldurmanın hesabı (`compile-fills.ts`, `decidingNames`) türün bütününü dolaşır, arşive de girer; orada koşullu zorunlu bir alan dursaydı koşulunda adı geçen alanı (`vt_rate` gibi) kural dolduramaz olurdu. Yasak o yolu tek başına kapatmaz: serbest değer olan `default` içine de aynı biçim yazılabilir. Asıl güvence Adım 5'te koda taşındı: `decidingNames` `archived_fields` bölümüne girmez. Yasak yine kalır.
- **"Motorun ayırdığı ad"** yalnız sabit adlar değildir: türün durum alanı, `held_by` alanı ve adım kişileri de canlı alan sayılır.
- **Sahiplik hatasının yeri** arşivi söyler (`record_types.<tür>.archived_fields.<alan>`); parça adından yapılsaydı alanı hiç bulunmadığı `fields` altında gösterirdi.
- `archived_fields` boş nesne olabilir (doğrulayıcı geçirir); boşalınca bölümü kaldırmak geri getiren hesabın işidir. Pakette boşu da reddedilir.
- `places[].at` en az bir öğelidir, `in` listesinde bir ad bir kez geçer; komşu ile `key` birlikte yazılmış mı diye bakılmaz.
- Testler: bozma örnekleri `ar1` ile `ar20` (`tools/break_archived.py`, `break-cases-archived.ts`), geçerli örnek `ok_archived`, paket yasağı `archived_fields_in_package`; arşivli tanım ile alanı hiç olmamış tanımın karşılaştırması `libs/engine/tests/tables/archived-fields.test.ts` (hazır 25 tablo, on bir rol). Adım 5 arşivli tanımı `support.ts` içindeki `withArchived` ile kurar.

### Adım 5: kaldırma ve geri getirmenin hesabı

**Yer taraması.** Alan adının geçebildiği her yer iki tabloda durur (`tables/field-places.ts`). Test, şemayı `role-lists.test.ts`'teki gibi dolaşır; `id`, `path`, `column`, `field_ref`, `value`, düz metin ve bu türden anahtar taşıyan her yer ya bu tablolarda ya da testin "alan değildir" listesinde olmalıdır, yoksa düşer. `views/*/filters` ve `views/*/columns` tabloda ve panoda/matriste ayrı anlam taşır: dolaşım görünümün tipini de yazar. "Alan değildir" listesine girenlerden kolay karışanlar: `steps[].operation.output`, `rows.over`, `tolerance.column`, `summary`, `sample`; `default` serbest değerdir, `this.` ile başlayan değeri test ayrıca dener.

*Temizlenen ve saklanan (yalnız bunlar; hepsi düz metin listesidir):*

| Yer | Not |
| --- | --- |
| Tablo: `columns`, `filters` | Başka türün tablosundaki yol da (`iso.area`) |
| Tablo ve form: `extensions[].fields`, `.filters` | `filters` boşalırsa anahtarı, `fields` boşalırsa öğe kalkar; `extensions` listesinin kendisi boş kalabilir |
| Form: `sections[].fields` | |
| Bekleyen iş: `columns` | |
| İçe aktarma: `columns` | Anahtarı (başlık) ve değeri |
| Rol: `hidden_fields`, `readonly_fields`, `visible_fields` | Liste boşalsa da **kalır**: boş `visible_fields` "hiçbirini görmez", olmayanı "hepsini görür" demektir |

*Engelleyen:*

| Bölüm | Yerler |
| --- | --- |
| Tür | `key`, `party_field`, `party_access` (`field`, `via[].link`, `.party`, `.whole.fields`, `.whole.link`, `.whole.party`), `measures`, `describe` |
| Alanın kendisi | Zorunluysa, bağ ya da `table` ise, `editable_by` ya da `roles` listesi taşıyorsa |
| Başka alan (`fields`, `field_groups[].fields`, `through`, `columns` içinde; arşivdeki alan da) | `visible_when`, `formula`, `from`, `where`, `field`, `order_by`, `by` |
| İş akışı | `guards[].when`, `steps[].repeat.until`, `inspection_plans[].when` |
| Kural | `on` (`update:<alan>`), `when`, `lookup.match` (`field`, `in`, `from`, `to`), `do[]`: `set`, `to`, `row` (anahtar ve değer), `values` (anahtar ve değer), `task.values`, `collect`, `candidates.where`, `prefer`, `source_field`, `target_field`, `notify.to` (`field:`); `check`, `exception_field` |
| Gösterge (ve `variants[]`) | `where`, `when`, `count`, `sum`, `avg`, `count_distinct`, `ratio.num` ve `.den` (`count`, `sum`, `where`, `count_distinct`), `formula`, `group_by`, `target.notify` |
| Tablo | `where`, `saved_filters[].where`, `sort`, `frozen`, `new_row` (`carry`, `with`, `from`, `next`); sütun tablonun son sütunuysa |
| Öteki görünümler | ayrıntının tamamı (`header`, `sections`, `extensions`); bekleyen işte `editable`; formda `reads_as` ve alan bölümün **tek** alanıysa; panoda `filters`, `parts[].group_by`; matriste `rows`, `columns`, `cell` |
| Şablon | `where`, `bindings`, `tables[].rows`, `.columns`, `parts[].files` |
| Öteki | içe aktarmada `match` ve son sütun; `scene.sources[].from`, `.objects[].match`; `scene.layers[].color_by`, `.scale`, `.visible_when`; `data_sources[].fields`; `project.groupings[].groups[].when`; `schedules[].do.send.to`, `.notify.to` |
| Koşulun içi (yukarıdaki her koşulda) | `field`, `each`, `where`, değer olarak `this.`, `source.`, `item.`, `lookup.`, `link.` |

`custom` sütun, tablonun son sütunu olmadıkça bu engellerin hiçbirine takılmaz: bugün hiçbir yol `custom` bir alanı `sort`, `frozen` ya da öteki engelleyen listelere yazmaz (kişinin kendi sıralaması ve düzeni tanımda durmaz), sütun yalnız `columns`, `filters` ve rol listelerindedir. Bunu değiştiren iş o yeri "temizlenen" yapıp yapmayacağına karar verir.

*Serbest metin* (şema yalnız metin der, biçimi söylemez; ikinci liste): `rules[].do[].set`, `rollup.from`, `rollup.by`, düz metin `formula`, `dashboard.filters`, `dashboard.parts[].group_by`, `templates.tables[].rows`, `scene.layers[].color_by`, `reads_as` cümleleri (`{alan}`), `on`, `prefer`, `group_by` (`month:<alan>`), `notify` alıcıları. Şemaya bakan test bunları "yol" diye tanıyamaz; elle yazılı bu liste, düz metin taşıyan her yeni yerin sorulmasını sağlar.

**Kullanım sorusu denemedir, sözcük aranmaz** (aynı kimlik başka türde de bulunur: `area`, `company`). Temizlenmiş ve alanı `fields`'tan çıkarılmış tanım doğrulanır; öncekinde olmayan her hata bir yerdir, yeri hatanın `where` değeridir. Doğrulayıcının susacağı iki yer ayrıca sorulur:

1. Panonun `filters` listesi: doğrulayıcı süzgecin parçalardan **birinin** türünde çözülmesini yeterli sayar. Her parçanın türünde `AccessModel.steps` ile çözülür; bir adımı bu alansa engeldir.
2. Alıcı listelerindeki `field:<alan>` (`metrics`, `schedules`) hiç doğrulanmaz: metin olarak aranır.

Denendi: hazır 25 tabloda bu kurallarla kaldırılabilen 72 sütun çıkar. Doğrulayıcının yol notlarını da okuyan ikinci bir yöntem fazladan yer bulmadı. `weld` türünde §9'daki yedi alandır (`scope`, `vt_report_no`, `vt_date`, `noi_no`, `noi_date`, `noi_result`, `spool_release_form`); tabloda sütunu olan ilk üç NOI alanıdır.

`planArchiveColumn(definition, { view, field }, compiled)` sırası: tablo ve alan (`ownColumns`); alanın kendisi, anahtar, firma; temizleme; boş kalamayan liste (tablonun ve içe aktarmanın son sütunu, form bölümünün tek alanı); kullanım; yama ve doğrulayıcı; `compileRecords` öncekinde olmayan bir sorun üretiyor mu. Engel varsa **hepsi birden** döner: `column_not_removable`, `places: { kind, where, part? }[]`. `kind` ekrandaki yedi başlıktır, `where`'in başından çıkar; adları sunucu `labelsAt` ile ekler:

| `kind` | Başlık | İçinde |
| --- | --- | --- |
| `identity` | Kaydın numarası ya da firması | `key`, `party_field`, `party_access` |
| `link` | Başka tablodan seçilen sütun | bağ |
| `required` | Zorunlu alan | `required` |
| `rule` | Kurallar | kural, iş akışı, muayene planı, ölçü, gruplama, başka alanın hesabı ya da koşulu, `table` alanı, `editable_by` ve `roles` |
| `metric` | Göstergeler | gösterge, pano |
| `report` | Raporlar | şablon, zamanlanmış iş, dış veri |
| `screen` | Ekranlar | görünümlerin geri kalan yerleri, `describe`, içe aktarma, 3D |

`part` yalnız adı tek başına yetmeyen yerde vardır: `new_row`, `section`, `archived`.

**Komşu ve sıra.** Bir listenin **tam hali**, o listedeki arşivlenmiş yazımların (hangi türün arşivinde olursa olsun, `at` değeri aynı olanlar), aşağıdaki kuralla ve `before` komşusu yerinde olandan başlanarak yerine konmuş halidir. Kaldırırken `before` ve `after` bu tam halden yazılır. Geri getirirken:

1. `before` listede duruyorsa hemen sağına; arşivdeyse **onun** `before` değerine geçilir, listede duran ilkine kadar; zincir listenin başına varırsa başa.
2. Zincir ne listede ne arşivde olan bir ada gelirse aynı yol `after` ile yürünür ve hemen soluna konur; o da sonuçsuzsa sona.

Zincir aynı ada ikinci kez gelirse sonuçsuz sayılır. Böylece arka arkaya kaldırılan NOI no, NOI date ve NOI result hangi sırayla geri gelirse gelsin eski sırasında durur; yalnız doğrudan komşuya bakan kural onları ters dizerdi. Bu kural ayrı bir betikte denendi: üç sütunun bütün sıraları ve 20.000 rastgele kaldırma ve geri getirme dizisi eski sırasına döndü.

`planRestoreColumn(definition, { view, field, label? }, compiled)`:

1. Alan `fields`'a döner (`label` verildiyse bütün dillerde o ad); arşivde başka alan kalmadıysa `archived_fields` bölümü de kalkar. Ad alınmışsa `column_name_taken`; soru ad değiştirmedekinin aynısıdır, sütunları bu alana bağla ulaşan öteki türler için de sorulur.
2. `places` yazıldığı sırayla konur. Görünüm, form bölümü, içe aktarma ya da modül kalmadıysa ya da yol bugünkü tanımda çözülmüyorsa **o yazım** atlanır. Boşaldığı için kalkmış `filters` listesi ve `extensions` öğesi, içine ilk dönen yazımla yeniden kurulur; öğenin yeri, onu kaldıran sütunun arşivindeki satırdan okunur (öğe o sırada varsa o satır iş yapmaz).
3. **Roller.** Önce arşivdeki ve bugün de duran her rolde `in` listelerindeki yazımlar geri konur; `visible_fields` yalnız rolün **bugün de** o listesi varsa (yoksa liste doğar, rol öteki her şeyi görmez olurdu). O gün adıyla gizli olan böylece gizli, salt okunur olan salt okunur kalır. `visible_fields` yazımı, alan o rolde kaynağından bulaşan gizlilikle zaten gizliyse konmaz (geri konan da, aşağıda iç role eklenen de); yoksa doğrulayıcı `visible_field_depends_on_hidden` ile bütün geri getirmeyi reddederdi. Sonra rolün **bugünkü** haline göre (`isOutsideRole`):
   - **Dış rol:** alanı görecek olan, ama arşivde `sees: true` yazmayan her rolde alan gizli yazılır (`hidden_fields`): sonradan açılmış, kopyalanmış ya da o gün kaydı okuyamayan rol ayrılmaz. Alan `custom` ise, arşivde hiç olmayan dış role türü okumasa da gizli yazılır (§4). "Görecek olan" burada Adım 4'teki dört koşuldur (`field-seen.ts`), bulaşma sayılmaz; SQL aynısını sorar. Gerçek yetkiyle sorulsaydı hesap gizlemez, SQL reddeder, geri getirme kilitlenirdi.
   - **İç rol:** gizleme **yazılmaz**, `custom` alanda da; sonradan açılmış ya da o gün türü okuyamayan iç rol sütunu görür (karar 143). Rolün bugün `visible_fields` listesi varsa ve o gün yoktuysa (arşivde `listed: false` ya da rol arşivde yok) ve alan adıyla gizli değilse, o listeye eklenir; §4'ün sütun eklemedeki kuralıdır. O gün de listesi olup alanı saymayan rolde liste olduğu gibi kalır.
4. Sütunu geri dönen herhangi bir tablo 180'i aşıyorsa `table_full`. Doğrulayıcı ve `compileRecords` yeni sorun üretirse `column_rejected`.

Etki: `{ kind, label, tables: Label[], places: ('filter' | 'form' | 'queue')[], sees, hidden, skipped: number }`. `sees` ve `hidden` yeni tanımın gerçek yetkisinden (bulaşma dahil) çıkar ve kaydı okuyabilen rolleri adıyla taşır; sonradan açılmış iç rol de `sees` içindedir.

**Değişmez:** hiçbir şey araya girmeden kaldırılıp geri getirilen tanım, öncekiyle birebir aynıdır; öteki alanlarda `accessDiff` boştur. Tek fark rol listesinin **içindeki** sıra olabilir (yazım sona eklenir); o sıra hiçbir şey söylemez ve `roles/meaning.ts` onu fark saymaz. Araya bir şey girmediyse rollere `in` dışında hiçbir şey yazılmaz: görecek her rol arşivde `sees: true`, listesi olan her rol `listed: true` yazar.

`planAddColumn` yeni kimliği arşivdekilere karşı da sorar.

**Yazıldı (27 Aralık 2026).** `tables/archive.ts` (kaldırma), `restore.ts` (geri getirme), `removal.ts` (engeller), `field-places.ts` (yer tabloları), `list-order.ts` (komşu ve sıra), `field-seen.ts` (`roleSeesField`), ortak listeler `column-lists.ts` ve `archived.ts`. Hazır 25 tabloda kaldırılabilen sütun 72 çıktı, 72'si de birebir geri geldi. Tarifin sustuğu ya da koddan ayrıldığı yerler:

- **Aynı modülün iki `extensions` öğesi:** `at` hangisini söylediğini ayıramaz. Böyle bir görünümde o modülün öğesindeki sütun kaldırılamaz, engel öğenin yeridir (`views.<görünüm>.extensions[n]`, `screen`). Geri getirirken modülün iki öğesi varsa o yazım atlanır. Birleştirme aracı bugün iki öğe üretmez.
- **Başkasının süzgeci:** `extensions` öğesinin tek alanı kaldırılıyor, ama öğenin `filters` listesinde başka alan kalıyorsa sütun kaldırılamaz (aynı yer): öğe alansız duramaz, kalksa öteki sütunun süzgeci de giderdi. Tersine, öğede yalnız süzgeci olan alan, öğe başka alanla birlikte kalkmışken önce geri gelirse süzgeci atlanır ve `skipped` sayılır.
- **Doğrulayıcının sustuğu yer üçtür:** panonun `filters` listesi, alıcı listeleri ve **göstergenin `formula` değerindeki alan adı** (yalnız öteki göstergeler sorulur; `when` koşulunun içi de okunur). İç içe `cases[].when` dördüncüsüydü; doğrulayıcı iki dilde düzeltildi (`f1_when_in_args`, `f2_when_in_value`). Hiçbiri bir şey söylemezse son olarak yetki hesabının bağımlılıkları sorulur (`workedOutFrom`): alanı kaynak sayan alan varsa sütun kaldırılamaz. Panonun `parts[].group_by` listesini doğrulayıcı göstergeninkiyle karşılaştırır, alanı çözmez; o da burada sorulur. Alıcıdaki `field:<alan>` düz metin olarak değil, göstergenin, şablonun ya da iş akışının kayıt türünde çözülerek aranır; tür bilinmiyorsa ad yeter.
- **Engel sayılmayanlar:** `workflows.*.state_field` ve `held_by.field`. Doğrulayıcı bu adların `fields` içinde tanımlanmasına izin vermez, bir sütun onlara hiç denk gelmez. `default` değişmezdir, `this.` ile başlasa da alan göstermez.
- **Tam halin sırası:** `before` komşusu yerinde olandan başlamak gerekmez; her yazım duran en yakın komşusunun yanına girdiği için sonuç sıraya bağlı değildir (20.000 rastgele adım).
- **Alan kaldırılınca rollerde çıkan hatalar** (`roles.…`; görünen listesindeki alanın kaynağı gitti gibi) başka bir engelin sonucudur; başka engel varken listeye yazılmaz.
- **Boş liste:** görünümün kendi `filters` listesi boşalsa da `[]` olarak kalır; yalnız `extensions` öğesinin `filters` anahtarı kalkar. Geri getirme eksik listeyi iki durumda da yeniden kurar.
- **Adı gizli listesinde de olan** alan, kaynağı gizli bir rolde `visible_fields` listesine geri konur: doğrulayıcı bunu reddetmez, konmasaydı tanım birebir dönmezdi.
- **Kayıt modelinin yeni sorunu** `column_rejected` verir (`problems`: kod ve yer). Yazmayı durdurmayan sorun (`default_inactive`: varsayılan seçenek arada kapatılmış) engel değildir.
- **Geri getirmede sıra:** doğrulayıcı, ad, 180 sınırı, kayıt modeli. Ad ve sınır, sütun yerine konmuş tanımda sorulur; bağdan görünen tablolar ancak orada bellidir.
- **Etki** kaldırmada da aynı biçimdedir (`StandingEffect`; `kind: 'archive' | 'restore'`): `sees` ve `hidden` sütunun durduğu tanımdan, yani kaldırmadan önceki halden çıkar. Adım 6'nın sütun sayfası `removal` için `planArchiveColumn` çağırır, ikinci bir işlev yoktur.
- `isOutdated` bir tanımı bir kez doğrular ve cevabını hatırlar: kaldırılamayan sütunda ikinci doğrulama yapılmaz.
- Testler: `field-places.test.ts` (şema `schema-places.ts`, her yerin uydurma tanımı `place-cases.ts` ve `place-cases-rules.ts`), `list-order.test.ts`, `archive.test.ts`, `archive-roles.test.ts`, `ready-removable.test.ts`, `archive-random.test.ts` (elle hesap `archive-by-hand.ts`), `field-seen.test.ts`; K30'un hesap yarısı `outside-random.test.ts` içindedir.
- **Adım 6 için:** `column_not_removable` ayrı bir tiptir (`NotRemovable`), `TableRefusal` içinde değildir: sunucunun ret tablosu onu ancak rotasıyla birlikte ister. `app_role_sees_field` `tools/fixtures/field_seen.json` dosyasının `definitions` ve `cases` bölümlerini okur; hiçbir satırda `null` vermez.

### Adım 6: göç ve rotalar

**Göç `0033_column_archive.sql`**, kapalı yardımcılar:

- `app_role_sees_field(p_definition, p_role, p_type, p_field)`: Adım 4'teki dört koşul; eksik anahtar `false` verir, `null` değil. `field_seen.json` ile sınanır.
- `app_only_lost(p_before, p_after, p_field, p_own)`: ikinci liste ilkinden yalnız alanı anan **düz metin** yazımların çıkmasıyla mı doğmuş; kalanların sırası aynıdır. Listede nesne de bulunabilir (weld log'un `columns` listesinde `{ "group": "ndt", "summary": [...] }`), bu yüzden öğeler `jsonb` olarak karşılaştırılır: nesne alanı anmaz, kaybolmaz ve değişmez. "Anan yazım" türü bilir: alanın kendi türünün görünümünde (`p_own`) `<alan>`, `<alan>.…` ve bir bağdan sonra gelen `….<alan>` ya da `….<alan>.…` (seçeneğin `.label` yazımı); başka türünkinde **yalnız** bağdan sonra gelenler. Yoksa isometric'in alanı kaldırılırken Line list'in kendi `area` sütunu da düşebilirdi.
- `app_table_archived_field(p_before, p_after)`, satır yalnız şunların hepsi doğruysa döner:
  1. `record_types`, `views`, `imports`, `roles` dışındaki her şey eşit.
  2. Tek bir alan bir türün `fields` bölümünden çıkmış, aynı türün `archived_fields` bölümüne girmiş, `field` değeri eskisiyle birebir; bağ ve `table` değil, `key`, `party_field` ve zorunlu değil, `editable_by` ve `roles` taşımıyor. Türlerde başka fark yok.
  3. Görünümlerin ve içe aktarmaların kümesi aynı. Kayıp (`app_only_lost`) yalnız Adım 5'in temizlenen saydığı tip ve listede kabul edilir: tabloda `columns`, `filters`; formda `sections[].fields` (bölüm sayısı ve öteki anahtarları eşit); bekleyen işte `columns`; tablo ve formda `extensions` (öğe ya da öğenin `filters` anahtarı, bütün yazımları alanı anıyorsa kalkabilir); içe aktarmada `columns`. Öteki her anahtar ve öteki her görünüm tipi eşittir. Bekleyen işin türü iş akışından okunur.
  4. Rollerin kümesi aynı; her rolden yalnız bu alanın adı çıkmış, liste kalmış; arşivin `roles` bölümü, veri tabanının **eski belgeden kendisi hesapladığı** değere (`sees`, `listed` ve `in`) eşit. Geri getirmede kimin göreceğine bu bölüm karar verdiği için sunucunun sözüne bırakılmaz.
- `app_table_restored_field(p_before, p_after)`: 1 ile 3 iki belge yer değiştirerek; alanın adı ayrılabilir (`app_table_label_fits`). Roller: yalnız bu alanın adı eklenmiş, `visible_fields` listesi doğmamış; arşivdeki ve bugün de duran rolde `in` içindeki gizli ve salt okunur yazımlar geri gelmiş. `visible_fields` yazımı yalnız `in` söylüyorsa, ya da rol **iç** ise ve arşivde `listed: true` yazmıyorsa eklenmiş. **Yeni belgede alanı gören her dış rol (`app_role_sees_field`) arşivde `sees: true` yazar**; alan `custom` ise arşivde olmayan her dış rolde adıyla gizlidir. "Dış rol", yeni belgedeki rolle, `app_table_added_field` içindeki koşuldur (`isOutsideRole`'ün eşi). Fazladan gizleme kabul edilir.
- `app_definition_activate_table`:
  - `applied` dört farktan (eklendi, adı değişti, kaldırıldı, geri geldi) biri olmalıdır. Eklenen alanın kimliği o türün `archived_fields` bölümünde varsa `invalid_patch`.
  - `reverted` kuralı 0032'dekidir, dört farkla: sonuç üst belgeye eşittir **ve** üst belgeden geçerli sürüme geçiş bu dördünden biridir. Kaldırmanın ya da geri getirmenin geri alınmasında "yazıldı mı" **sorulmaz**, çünkü değer her durumda kayıtta kalır.
- Kilit altında kayıt sayılmaz. `docs/04`, `exposure.ts`, `helpers/table-change.ts` güncellenir.
- **Yayım notu:** göç yalnız işlev kurar, tablo kilitlemez; sunucudan önce uygulanır, eski sunucu yeni işlevle çalışır. **İlk kullanımdan sonra eski sunucuya dönülmez:** bir ad değiştikten sonra eski sunucu `rename_column` işlemini tanımaz ve panel 500 verir (Adım 2 için de geçerlidir); bir sütun kaldırıldıktan sonra eski şema `archived_fields` taşıyan tanımı reddeder, tablo ve rol değişikliği durur.

**Rotalar** (`access: { kind: 'roles' }`, hepsi `person` ister ve `samePerson` sorar; `/api/projects/:projectId` altında):

| Rota | İstek | Cevap | Adım |
| --- | --- | --- | --- |
| `GET /views/:viewId/design` | bugünkü | Eklenir: `columns: [{ field \| null, place, label, isKey?, isCustom?, why?, of?: Label }]` (tablonun bütün sütun yazımları, sonra `extensions`; `field: null`: adı bu parçada değişmez; `of`: bağlı kayıttan gelen sütunda, adının değiştiği tablonun adı; `why`: adı neden değişmez), `archived: number` (türün kaldırılmış alanı); `undo` içine `is: 'add' \| 'rename' \| 'archive' \| 'restore'` ve ad değişikliğinde `was` | 2; `archived` 6 |
| `GET /views/:viewId/columns/:field?person=&baseVersionId=` | | 200 `{ field, label, type, unit?, isCustom, sees: NamedRole[], filled: number \| null, removal: { isAllowed, places: [{ kind, labels: Label[], part? }] } }` | 2; `removal` 6 |
| `POST /views/:viewId/columns/rename` | `{ id, person, baseVersionId, field, label, confirmed }` | 200 `effect: { kind: 'rename', label, was, tables, endsInstallUndo }`; 201 `applied` | 2 |
| `POST /views/:viewId/columns/archive` | `{ id, person, baseVersionId, field, confirmed }` | 200 `effect` (Adım 5) ve `endsInstallUndo`; 201 | 6 |
| `GET /views/:viewId/archived-columns?person=` | | 200 `{ baseVersionId, columns: [{ field, label, type, unit?, filled, at, by: string \| null, isNameTaken }] }`, son kaldırılan önce | 6 |
| `POST /views/:viewId/columns/restore` | `{ id, person, baseVersionId, field, label?, confirmed }` | 200 `effect`; 201 | 6 |
| `POST /views/:viewId/columns/revert` | bugünkü | bugünkü; dört değişikliğin hepsini geri alır | 2, 6 |

- **Sıra** `tables/flow.ts`'teki sıradır, değişmez. İki yeni `GET` geçerli sürüm `baseVersionId` değilse 409 `definition_changed` verir (arşiv listesi kendi sürümünü söyler). İkisi de `atOnce` sınırına girer (kişi başına 3); kaldırılabilirlik cevabı sürüm, tür ve alanla `createRecent` içinde saklanır. Sütun sayfasının cevabında önce sayım sorgusu yola çıkarılır, kaldırılabilirlik o beklenirken hesaplanır: süre ikisinin toplamı değil büyüğüdür (deneme doğrulaması 0,15 ile 0,2 saniye işlemci tutar, sayım 0,3 ile 0,7 saniye sürer).
- **`seen` yoktur.** Etkinin tanımdan çıkan kısmını `baseVersionId` bağlar; değişen tek şey sayıdır ve §9 onu dışarıda bırakır. Sayı yalnız iki `GET` cevabındadır, onayda yeniden sayılmaz.
- **Kim, ne zaman:** alanı arşive **son koyan** değişiklikten: `archive_column` yaması ya da bir `restore_column` yamasını geri alan yama (`reverts_patch_id`); alan `impact` içindeki `type` ve `field` ile bulunur. Ad `personNames(actorFor({ access, userId, seesPeople: true }))` ile gelir: bu rotaya giren herkes kişileri zaten görür (hesap sahibi ya da `manage_users` taşıyan rol). İkinci bir ad sorgusu yazılmaz.
- `designHandler`'da son değişikliğin adı, alan arşivdeyse `archived_fields` içinden okunur; bugünkü `fieldNode` orada boş döner.
- Günlüğe yazılan yalnız kimlik, işlem, kod ve yerlerdir; ad ve sayı yazılmaz.

**Sayım** (`libs/engine/src/records/read/filled-counts.ts`, `filledCounts`; kayıt satırına giden her sorgu motordadır; Adım 2'de bir alanla, burada çok alanla çağrılır): türün silinmemiş kayıtlarında değeri `null` ve `[]` olmayanlar.

```sql
select count(*) filter (where x."noi_no" not in ('null'::jsonb, '[]'::jsonb))::int as n0, ...
  from record r cross join lateral jsonb_to_record(r.data) as x("noi_no" jsonb, ...)
 where r.project_id = $1 and r.type = $2 and r.deleted_at is null
```

Ölçüldü (geçici veri tabanı, 103.000 kaynak, uygulama rolü ve satır güvenliği açık, ortanca): tek alan 0,3 saniye; satırlar 4 KB'a şişirilince 0,7 saniye; on alan birden, bu yazımla 0,4 ile 0,5 saniye. Alan başına ayrı `data -> alan` ya da `jsonb_each` 0,8 ile 3,6 saniye sürdü: satır her alan için yeniden açılıyor. Plan sıralı okumadır, var olan dizinler (`record_key_order_live`) yardım etmez.

Alan kimlikleri `sql.id` ile yazılır. `computed`, `rollup` ve `table` türünde sayılmaz, `filled: null` döner. Yeni dizin gerekmez. Sayı kişinin kayıt yetkisine bakmaz: rolleri değiştirebilen kişi her sütunun adını "Roller" sayfasında zaten okur, kendisine kapalı sütunda yeni öğrendiği yalnız sayıdır (yönetici kendi rolünü değiştiremez; "Bilinen sınırlar"). Bir alan iki kez verilmez, sorgu düşerdi: Adım 6 listeyi arşivden kurarken alanları tekil tutar.

| Kod | HTTP | Ne zaman |
| --- | --- | --- |
| `validation_failed` | 400 | Biçim, bilinmeyen anahtar; bu tabloda (ya da arşivde) olmayan alan; değişmeyen ad |
| `column_not_removable` | 409 | Kaldırılamaz; `details.places` |
| `column_name_taken`, `table_full` | 409 | Yeni ad ya da geri gelen sütunun adı alınmış; 180 sınırı |
| `definition_changed`, `definition_outdated`, `not_latest`, `project_archived`, `conflict`, `person_changed` | 409 | 6b-1'deki anlamlarıyla |
| `column_in_use` | 409 | Yalnız eklemenin geri alınmasında |
| `column_rejected` | 422 | Doğrulayıcı reddetti; nedeni günlükte |
| `forbidden`, `not_found`, `rate_limited`, `table_change_limit_reached`, `service_busy` | | 6b-1'deki gibi |

**Göç yazıldı (27 Aralık 2026).** `0033_column_archive.sql`. Tarifin sustuğu ya da koddan ayrıldığı yerler:

- **İki yardımcı daha var:** iki yönün ortak kısmı (madde 1 ile 3) `app_table_moved_field`, `extensions` listesi `app_only_lost_extensions` içindedir. İkisi de uygulamaya kapalıdır. `app_role_sees_field` rolün kimliğini değil kendisini alır, `roleSeesField` gibi.
- **Fazladan salt okunurluk kabul edilmez:** geri gelirken `readonly_fields` yalnız arşivdeki `in` söylüyorsa yazılır. Fazladan gizleme her rolde kabul edilir.
- **`filters`:** boşalan liste `[]` da kalabilir, bütünüyle de kalkabilir; ikisi aynı şeyi söyler. Bekleyen işin `columns` anahtarı ise kalkamaz.
- **Boş arşiv:** `archived_fields: {}` iki yönde de hiç olmayanla aynı sayılır; hesap onu geri getirirken kaldırır.
- **Alanın kendi ayrıntısı:** `required` ya yoktur ya `false`; `key` ya yoktur ya listedir; `party_field` ya yoktur ya metindir. Başka tipte bir değer reddedilir.
- **Sorulmayanlar:** arşivdeki `places` değerinin içi (yalnız liste olduğu sorulur), tablonun son sütunu ve yazımın geri konduğu sıra. Üçünü sunucu ve doğrulayıcı bilir; yanlışı veri kaybettirmez.
- **Bağdan sonraki ad çözülmez:** `<bağ>.area` hangi türün `area` alanıdır diye bakılmaz (tarif de böyle der). Hatalı sunucu, isometric'in `area` alanını kaldırırken başka bir türe bağdan geçen `….area` sütununu da düşürebilir; sütun görünümden gider, değer durur, geri alınır.
- Arşivdeki kimlikle ekleme, geri alınan eklemede de reddedilir.
- Testler: `db/tests/column-archive.test.ts` (farkların tablosu, roller, `field_seen.json`), `column-archive-flow.test.ts` (yürürlüğe koyma, geri alma, sıra 2), `column-archive-ready.test.ts` (hazır 72 sütunun hepsi için hesabın ürettiği belgeler; motor kaynaktan okunur, `@qualitek/db` ona bağımlı olmaz).

**Rotalar yazıldı (27 Aralık 2026).** `projects/tables/archive.ts` (kaldırma, geri getirme, arşiv listesi), `removal.ts` (neyin tuttuğu, adlarıyla), `sql.ts` içinde `takenAway` (kim, ne zaman); motorda `tables/archived-columns.ts` ve `access/changer-names.ts`. Web'de yalnız tipler ve istekler vardır. Tarifin sustuğu ya da koddan ayrıldığı yerler:

- **`places` tekildir:** aynı kural ya da gösterge sütunu birkaç yerinde kullanıyorsa bir kez yazılır (başlık, adlar ve `part` aynıysa aynı şeydir). Yoksa ekranın "ve 4 tane daha" sayısı şişerdi. `labels` dıştan içe sıralıdır (`Yeni kural`, `Not`), adı olmayan yerde boş olabilir. Ret (`details.places`) ile sütun sayfası aynı biçimi ve aynı işlevi kullanır.
- **Doğrulayıcının reddettiği sütun** (`column_rejected`, `definition_outdated`) sütun sayfasında `isAllowed: false` ve boş `places` verir; nedeni yalnız günlüktedir. Ekran bu durumda engel listesi yerine genel bir cümle yazar (Adım 7).
- **`isNameTaken`** her sütun için geri getirmeyi baştan sona hesaplamaz (sütun başına 0,17 saniye). Ad önce aynı kayıtların tablolarında sorulur; sütun başka kayıtların tablosunda da duruyorduysa tanım, doğrulanmadan, sütun yerindeyken yeniden sorulur. Arşivdeki iki sütunun aynı adı taşıması "alınmış" sayılmaz: hangisi önce dönerse adı o alır. Liste sürüm ve tabloyla saklanır; sayı ve kişi saklanmaz.
- **"Son koyan" sürüm numarasıyla bulunur**, zamanla değil: `created_at` işlemin başladığı andır, sırada bekleyen değişikliğinki daha eski olabilir. `at` yine o yamanın `created_at` değeridir.
- **Sütun sayfasının iki işi:** sayım sorgusu gönderildikten sonra (`setImmediate`) kaldırılabilirlik hesaplanır; hesap sürüm, tür ve alanla saklanır, engelleri adlarıyla birlikte taşır.
- **Geri getirmede ad:** `label` yalnız gönderildiyse saklanır (`impact.label`) ve aynı `id` sorusunda karşılaştırılır. `null` ad değildir, 400 alır. Geri getirme geri alınınca sütun arşive **ilk** adıyla döner.
- **Günlük:** kaldırılamayan sütunda `column kept` satırı yerleri yazar, en çok 20; içe aktarma başlığı addır, yazılmaz.
- **`design.undo`** kaldırılan sütunun adını arşivden okur (`columnLabel`). Ekran kaldırma ile geri getirmeyi Adım 7'den beri kendi cümleleriyle söyler.
- **Ölçüldü** (100.000 kayıt, yedi koşunun ortancası, en uzunu ayraçta): kaldırılabilen sütunun sayfası 0,23 saniye (0,28), kaldırılamayanınki 0,34 (0,40), kaldırmanın etkisi 0,17 (0,23), kaydedilmesi 0,24 (0,31), üç sütunlu arşiv listesi 0,28 (0,30), geri getirmenin etkisi 0,20 (0,23), kaydedilmesi 0,26 (0,28), geri alınması 0,13 (0,15).

### Adım 3 ve 7: ekran

`design-run.ts` 496 satırdır: önce davranışı değişmeden bölünür. Sorma, onay, belirsiz cevap, geri alma ve kişi değişmesi **tek akışta** kalır ve dört niyeti taşır (`Change`: `add`, `rename`, `archive`, `restore`); yeni bir akış kopyalanmaz. Aynı niyet hep aynı istek kimliğiyle sorulur. Sayfalar: `list`, `form`, `effect` (bugünkü); `column`, `archived`, `name` (yeni). Adım 3'te sütun sayfası yalnız adı değiştirir ya da adın neden değişmediğini yazar; kaldırma bölümü, engel listesi, arşiv, geri getirme ve dolu sütunun "Sütunu kaldır" düğmesi Adım 7'dedir.

| Sayfa | İçinde |
| --- | --- |
| **Liste** | "Sütun ekle"nin yanında "Kaldırılmış sütunlar" (yalnız `archived` 0'dan büyükse). **Her** satırda sağda ok, satırın bütünü düğmedir. Alt yazı: anahtarda "Kaydın numarasında, kaldırılamaz"; `isCustom` ise "Tarih, projede eklendi". `of` taşıyanda "Başka tablonun sütunu" |
| **Sütun** (başlık: sütunun adı) | "Sütunun adı" kutusu, imleç içinde ve metin seçili. Paketten gelende altında "Hazır paketten gelen sütunun da adını değiştirebilirsiniz." Gri kutu: "Yalnız başlık değişir. Bu sütunda yazılı **312 kayıt** olduğu gibi kalır." "Ne yazılıyor": tür ve "Sütunun türü sonradan değişmez. Başka tür gerekiyorsa yeni sütun ekleyin." "Kimler görüyor": roller ve "“Roller” sayfasından değişir." Altta kaldırma bölümü ya da engel (aşağıda). Düğmeler "Vazgeç", "Devam" |
| Adı değişmeyen sütun (`field: null`; başlık yine sütunun adı) | Nedeni yazar (cümleler "Adım 3 yazıldı" altında). `of` varsa "**Bu sütunun adı şimdilik değiştirilemez.**" ve altında "Adı {of} tablosunda değişir." Kutu ve kaldırma bölümü yoktur, sunucuya bir şey sorulmaz. Düğme "Geri dön" |
| Kaldırılabiliyorsa | "Bu sütuna gerek kalmadı mı?" "Kaldırılan sütun herkesin ekranından kalkar. İçinde yazılanlar arşivde durur, sütun sonra geri getirilebilir." Düğme "Sütunu kaldır" |
| Kaldırılamıyorsa | "**Bu sütun kaldırılamaz.** Program onu şuralarda kullanıyor:" ve madde madde, yedi başlıktan (Adım 5) geçerli olanlar, başlık başına bir satır: "Kurallar: NDT requirement", "Göstergeler: Welded joints, Reject rate ve 4 tane daha", "Raporlar: Official weld log", "Ekranlar: Weld log, yeni satır", "Ekranlar: kural ekleme penceresinin Note bölümü", "Kaydın numarası ya da firması", "Başka tablodan seçilen sütun", "Zorunlu alan". Arşivdeki hesaplanan sütun kullanıyorsa: "Kaldırılmış Reject rate sütunu değerini buradan hesaplıyor. O sütun geri getirilse de bu sütun kaldırılamaz." Altında "Görmek istemiyorsanız “Sütunlar” ile kendi ekranınızda gizleyin." |
| **"Kaydetmeden önce"**, ad | "Paint system adı Coating system olacak." "Yeni ad tablolarda, süzgeçlerde, kayıt pencerelerinde ve geçmişte görünür. Yazılmış bilgiler değişmez." `endsInstallUndo` cümlesi. Düğmeler "Geri dön", "Herkes için değiştir" |
| **"Paint system kaldırılsın mı?"** | "312 kayıtta dolu" (0 ise "Hiçbir kayıtta dolu değil", `null` ise "Değerini program hesaplar") ve "Yazılanlar silinmez, arşivde kalır. Sütunu geri getirince hepsi yerinde olur. Silinmiş kayıtlar bu sayıda yoktur." "Nerelerden kalkar": "Weld log tablosu, süzgeçler, kayıt penceresi ve geçmiş. Herkesin ekranından."; birden çok tabloda adları tek tek. "Şu anda bu sütuna yazan biri varsa": "Yazdığı kaydedilmez, program bunu ona söyler. Öteki sütunlara yazdıkları kaydedilir." "Sonra fikriniz değişirse": "“Tabloyu düzenle” içindeki “Kaldırılmış sütunlar” listesinden geri getirirsiniz. Süresi yoktur." Düğmeler "Vazgeç", kırmızı "Herkes için kaldır" |
| **"Kaldırılmış sütunlar"** | Satırda ad; "Metin, 312 kayıtta dolu" ya da "Tarih, boş"; "Can Deneme kaldırdı, 26.12.2026 14:20" (ad söylenemiyorsa yalnız tarih); "Geri getir". Altında "Geri gelen sütun eski yerinde, içindeki bilgiyle açılır. Kendi firmanızın rolleri onu görür; kaldırılmadan önce gizlenmiş olduğu rolde gizli kalır. Dış firmaların rolleri onu ancak eskiden de görüyorsa görür." Listede hesaplanan sütun varsa eklenir: "Değerini program hesaplayan sütunu, hesaba giren sütunlar kendisine açık olan rol görür." Tablo adı başlığın altındadır: liste, aynı kayıtların öteki tablolarında kaldırılanı da taşır |
| **"Sütunun yeni adı"** (yalnız `isNameTaken`) | "Bu kayıtlarda aynı adlı bir sütun var. Geri gelecek sütuna başka bir ad verin." Kutuda eski ad seçili. "Vazgeç", "Devam" |
| **"Kaydetmeden önce"**, geri getirme | Ad ve kaç kayıtta dolu; "Eski yerine döner: Weld log tablosu, süzgeçler, kayıt penceresi."; `skipped` varsa "Eski yerlerinden biri artık yok, orada görünmez."; "Kimler görecek": görecek her rol adıyla, sütun yokken açılmış iç roller de; altında "Siz “Roller” sayfasından açmadıkça görmez". "Geri dön", "Herkes için geri getir" |

- **Son değişiklik şeridi** `changeOf`'tan çıkar: "{was} adı {name} oldu.", "{name} kaldırıldı.", "{name} geri getirildi."; geri alınınca "Sütunun adı yeniden {was} oldu.", "Sütun herkesin tablosuna döndü.", "Sütun yeniden kaldırıldı, içindekiler arşivde."
- **Dolu sütunun eklenmesi:** şeritteki düğme "Geri al" yerine "Sütunu kaldır" olur ve kaldırma sayfasını açar; cümle "Bu sütuna bilgi yazılmış, bu yüzden geri alınamaz. Gerek kalmadıysa kaldırabilirsiniz."
- **Beklerken:** sütun sayfası adla hemen açılır (ad listede vardır), sayı ve kaldırma bölümü "Okunuyor…" ile gelir; ad kutusuna o sırada yazılabilir, gelen cevap yazılanı ve odağı değiştirmez. Sayı okunamazsa ad yine değişir, kaldırma bölümü "Yeniden dene" der.
- **Odak ve çift basış** bugünkü yoldadır: her sayfa `turn` artırır, odak kutuya, kutu yoksa başlığa gider, yeni gelen düğmeler `useQuiet` ile 0,7 saniye basış almaz. "Sütunu kaldır"a çift basmak sütunu kaldırmaz. Geri dönünce odak, açılan satırdadır.
- **Kaybolan söz yok:** adı değişmiş kutuyla geri dönmek ya da kapatmak sorar (`isKept`); "Sütunu kaldır"a basıp "Vazgeç" demek yazılan adı yerinde bulur.
- **Araya giren değişiklik** 6b-1'deki gibi: sütun bu arada kalktıysa listeye dönülür ve "Bu sütun artık tabloda yok." yazar. Onay yalnız okunan özetin sürümüyle gider.
- Metinler `messages-design.ts` ve yeni `messages-columns.ts` içinde iki dildedir; `contract.ts`'teki yeni kodların cümlesi `design-text.ts`'tedir.
- **Açık pencereler ad değişince kilitlenmez** (Adım 3): `window-lock.ts` içindeki `isSameForm` formun yalnız yazılarını (`label`, `help`, `emptyLabel`, `description`, cümle metni) saymaz; pencere yeni adla sürer. Yoksa bir başlık değişikliği, o sırada kayıt ekleyen herkesin penceresini kilitlerdi. Alan, sıra, kural ya da seçenek değişirse kilit bugünkü gibidir.

**Adım 3 yazıldı (27 Aralık 2026).** `design-run.ts` bölündü: durum ve sözler `design-state.ts`, okuma ve yetkinin gitmesi `design-desk.ts`, geri alma `take-back.ts`, sütun sayfasının okunması `column-reading.ts`; sorma, onay ve belirsiz cevap tek akışta kaldı ve iki niyeti taşır (`Change`: `add`, `rename`). Adım 7 öteki ikisini oraya ekler. Sayfalar `ColumnList.tsx` ve `ColumnPage.tsx`, metinler `messages-columns.ts` içindedir. Tarifin sustuğu ya da koddan ayrıldığı yerler:

- **Liste tablonun bütün sütunlarını gösterir** (`design.columns`), başka modülün kattığını da. 6b-1'in listesi yalnız yanına sütun eklenebilen yerleri gösteriyordu.
- **Adını değiştirmeden "Devam"** ad istemez, önce sütunun bugünkü adını okur. Kutuya dokunulmadıysa sayfa yeni adı alır ve "Sütunun adı zaten bu. Yeni bir ad yazın." yazar; dokunulduysa yazılan kalır ve bugünkü adla karşılaştırılır. Tanım yeniden okununca da böyledir (`columnBy`, `design-desk.ts`).
- **Geri almanın sonucu bilinmiyorken** bir satır ya da "Sütun ekle" açılırsa, ya da listeye dönülürse, liste ve tablo yeniden okunur.
- **Adın neden değişmediğini** sunucu söyler (`why`, `own-columns.ts`): `heading` "Bu, 8 sütunun ortak başlığı. Ortak başlıkların adı şimdilik değiştirilemez."; `repeated` "Bu, birlikte duran birkaç sütundan biri. Böyle sütunların adı şimdilik tek tek değiştirilemez."; `linked` "Bilgisi başka bir kayıttan gelir."; `program` "Bu sütunu program doldurur." `of`, kayıt türünün değil adın değiştiği tablonun menüdeki adıdır; birden çoksa menüde ilk gelen.
- **Roller** sütun sayfasında ve sütun ekleme özetinde ada göre sıralanır, "Roller" sayfasındaki gibi.
- **Ad geri alınınca** şerit "Sütunun adı yeniden {eski} oldu." yazar.
- **Özet sayfası**, ad birden çok tabloda değişiyorsa o tabloları da sayar ("Yeni adın görüneceği tablolar"); sunucu bunu `tables` ile zaten söyler.
- **Alınmış ad** nerede alındığını söyler (`takenIn`): "Weld log tablosunda bu adla bir sütun var." ya da "Weld kayıtlarında bu ad kullanılıyor, ama hiçbir tabloda sütun olarak durmuyor." Sütun eklerken de aynı cümle çıkar.
- **Sayı okunamazsa** kutunun altında bu ve "Yeniden dene" yazar. O sırada bir istek yoldaysa sayfanın cevabı ona karışmaz; geri dönünce yeniden okunur.
- **Eski paketle kurulmuş projede** satırların oku yoktur, sayfa açılmaz: yukarıdaki not nedenini söyler.
- **Sütun bu arada kalktıysa** listeye dönülür, "Bu sütun artık tabloda yok." yazar ve arkadaki tablo da yeniden okunur; yazılmış ad kalmaz.
- **6b-1'in üç cümlesi iki değişikliğe de uyacak biçimde değişti:** eski paket notunun sonu ("Tabloları düzenlemek için yeni bir proje açın."), `not_latest` ("Geri alınmadı: siz bakarken projede başka bir değişiklik yapılmış.") ve cevabı kaybolan geri alma ("değişikliğin geri alınıp alınmadığı bilinmiyor").
- **Tarayıcı testi** `e2e/tests/table-names.spec.ts` içindedir: bir kurulum en çok 10 kişi kaydeder, `table-design.spec.ts` doluydu. Telefondaki adımlar orada kaldı; ortak yardımcılar `e2e/src/table-design.ts`.
- **Açık pencere** kilitlenmez ve yeni adları o anda yazar (`useFormNow`); hücreden açma penceresi de. Karşılaştırmada yalnız adı bilinen yerlerdeki, dil başına metin olan değer sayılmaz.

**Adım 7 yazıldı (27 Aralık 2026).** Akış yine tektir (`design-run.ts`, `Change` dört niyeti taşır); arşiv listesinin okunması `archive-reading.ts`, cümlelerin kurulması `removal-text.ts`, metinler `messages-removal.ts` içindedir. Sayfalar: sütun sayfasının kaldırma bölümü `RemovalPart.tsx`, liste `ArchivedList.tsx`, yeni ad `NewNamePage.tsx`, iki özet `StandingEffectPage.tsx`. Tarifin sustuğu ya da koddan ayrıldığı yerler:

- **Engel listesi boşsa** (`isAllowed: false`, `places` boş): "**Bu sütun şimdilik kaldırılamıyor.** Projenin ayarları buna izin vermiyor. Hiçbir şey değişmedi." Gizleme önerisi yazılmaz.
- **Engellerin adları:** bir başlıkta üçe kadar ad yazılır, fazlası "ilk ikisi ve n tane daha". Kuralda en içteki, ötekilerde en dıştaki ad yazılır. "Kaydın numarası", "Başka tablodan seçilen", "Zorunlu alan" adsızdır. İçinde virgül olan ad varsa araya noktalı virgül konur. Form bölümü "Yeni kural penceresinin Note bölümü" diye yazılır.
- **Geri getirme listenin sürümüyle sorulur** (`archived-columns` kendi `baseVersionId` değerini söyler), öteki üç değişiklik tablonunkiyle. Sürüm değişince hangisi soruluyorsa o yeniden okunur. Sütun bu arada geri geldiyse listede "Bu sütun artık kaldırılmış sütunlar arasında yok." yazar; adı bu arada alındıysa yeni ad sorulur.
- **Yeni ad kutusunda eski adla "Devam"** adı göndermez: ad bu arada boşaldıysa sütun olduğu gibi döner, boşalmadıysa kutunun altında yazar.
- **Şeritteki "Sütunu kaldır"** önce sütunun sayfasını açar, üstüne özeti getirir; "Vazgeç" o sayfaya döner. Sayı özetten sonra gelebilir ("Kaç kayıtta dolu olduğu okunuyor…"), okunamazsa özetin içinde "Yeniden dene" vardır. Sütun, adıyla bulunur: `design.undo` alanın kimliğini taşımaz, aynı kayıtlarda iki sütun aynı adı taşıyamaz.
- **"Yeniden dene" sütun sayfasında bir tanedir**, kaldırma bölümündedir; sayıyı da o okur.
- **"Kaldırılmış sütunlar" sayfasında "Geri dön"** düğmesi vardır (resimde yoktu), listedeki öteki sayfalar gibi. Eski paketle kurulmuş projede listenin düğmesi çizilmez.
- **"Nerelerden kalkar"** yalnız sütunun gerçekten durduğu yerleri sayar: süzgeçte ve formda olmayan "NOI date" için "Weld log tablosu ve geçmiş."
- **Kaldırınca** şeridin altında "İçindekiler arşivde duruyor. “Kaldırılmış sütunlar” listesinden geri getirebilirsiniz." yazar.
- **Testler:** dört niyetin ortak testi `removal-run.test.ts`, sayfalar `removal-pages.test.tsx`, cümleler `removal-text.test.ts`, tarayıcı `e2e/tests/table-removal.spec.ts` (`table-design.spec.ts` 10 kişiyle doluydu).
- **Ölçüldü** (20 kaynak, tarayıcıda, sayfa görününceye kadar): sütun sayfası ve liste 0,03 ile 0,04 saniye, özetler 0,22, kaydetme 0,33 ile 0,34.

### Geçmiş, geri alma, süzgeç ve ötekiler

| Konu | Kaldırılınca | Geri gelince |
| --- | --- | --- |
| Kayıttaki değer, `record_change` | Dokunulmaz; tanımda olmayan alanın değeri her yazmadan sağ çıkar | Yerindedir |
| Satırın geçmişi, işlem listesi, arama | Sütunun değişikliği kimseye, yöneticiye de söylenmez | Eskileri de görünür. Ad değişince eski satırlar yeni adla yazar |
| Eski işlemi geri alma, Ctrl+Z | O alan `field_gone` ile atlanır ve söylenir; kayıt silinmez | Yalnız bu alana dokunmuş işlem yeniden alınabilir. İşlemin başka değişikliği geri alındıysa bu alan için yeniden alınamaz (`already_reverted`); eski değer satırın geçmişinden "Eski değeri yaz" ile konur |
| Seçili süzgeç, sıra, adres | `kept-query` düşürür ve bugünkü cümleyi söyler | Kendiliğinden gelmez |
| Kişisel düzen | Adı bir sonraki kayıtta silinir (bilinen sınır) | Gizleme gelmez |
| Kural, "Uygula" şeridi | Kuralın kullandığı alan kaldırılamaz; açık onay sürüm değiştiği için yeniden sorulur | |
| Açık "Ekle", "Değiştir" penceresi | Alan formdaysa pencere kilitlenir (§6), yazılan okunur | |
| Excel eşlemesi | Başlık arşive gider (ad değişince başlık eski kalır: `docs/bekleme-listesi.md`) | Döner |
| Yeni rol, rol kopyası | Arşivdeki alanı bilmez | Dış rolde gizli, "Roller"den açılır; iç rol görür |

**Sızma:** kaldırılmış alanın adı, kimliği, sayısı ve değeri yalnız üç yönetici cevabındadır (`design`, `columns/:field`, `archived-columns`). Görünüm, kayıt, geçmiş, işlem, arama, seçenek ve "Roller" cevabı, alanı hiç olmamış tanımınkiyle aynıdır (damga dışında). `view-hidden.test.ts`, `outside-random.test.ts` ve `outside.db.test.ts` üç hal için genişler: dış role kapalı sütun kaldırıldı; dış rolün **gördüğü** paket sütunu kaldırıldı (değer hiçbir cevapta kalmaz, yeni rotalar 403); geri geldi (kapalı olan kapalı, açık olan açık). Geri getirme, o gün görmeyen ya da sonradan açılmış hiçbir **dış** role bir şey açmaz.

### 6b-2'nin kabul ölçütleri

| No | Ölçüt | Test |
| --- | --- | --- |
| K17 | Yeni satırda kapanan sütunun hücresi listeye tek başına düşer (adıyla), satır öteki değerleriyle bir kez kaydolur; telefonun sayfasında da. Yalnız yazan kişinin ekranından sütun kalkar | `grid/write/gone-cells.test.ts`, `new-rows-random.test.tsx` ("sütun kapandı" adımı), `modules/table-writing.test.tsx` |
| K18 | Paketten gelen, anahtar olan ve `custom` sütunun adı değişir; tanımda yalnız `label` ayrılır; kendi adının başka yazılışı kabul, başkasınınki `column_name_taken` | `libs/engine/tests/tables/rename.test.ts` |
| K19 | Ad değişince değer, süzgeç, kural sonucu ve geçmiş durur; geri alınca tanım birebir döner, sütuna yazılmış olsa da | `projects/tables/rename.db.test.ts` |
| K20 | Ad değişirken açık ekleme ve "Değiştir" penceresi kilitlenmez, yeni adı yazar; alan çıkınca kilitlenir | `modules/table-renewed.test.tsx` |
| K21 | Arşiv kuralları iki dilde aynı sonucu verir; pakette reddedilir; başka modülün alanı arşivde sahiplik hatası vermez | `check:parity`, `break-cases-archived.ts`, `compose-cases.ts` |
| K22 | Şemada alan adı taşıyan her yer iki listeden birindedir; engelleyen **her** yere alan konunca kaldırma o yeri söyler, temizlenen her yere konunca kaldırılır ve geri gelir; panonun süzgeci, aynı kimlik öteki parçanın türünde varken de engeldir | `libs/engine/tests/tables/field-places.test.ts` (yerler şemadan üretilir) |
| K23 | Hazır 25 tablonun kaldırılabilen 72 sütunu elle yazılmış listeyle aynıdır (weld log: NOI no, NOI date, NOI result); isometric "Area" ve NDT rules "Note" kaldırılamaz, yerleri söylenir | `ready-removable.test.ts` |
| K24 | Kaldırıp geri getirmek tanımı birebir geri verir (rol listesinin iç sırası dışında); **yan yana üç sütun, her kaldırma ve her geri getirme sırasında** (36 sıra; listenin başında, ortasında, sonunda) eski sırasına döner; rastgele tanımda, araya ekleme, ad, başka kaldırma ve rol değişikliği girince yer ve roller elle hesaplananla aynıdır; öteki alanların yetkisi hiç değişmez | `archive.test.ts`, `archive-random.test.ts` (uzun koşu `ARCHIVE_ROUNDS=400`) |
| K25 | Kaldırıldığı gün görmeyen (adıyla gizli, listesinde yok, okuma izni ya da modülü yok) ve sonradan açılan **dış** rol geri gelen sütunu görmez, arada okuma izni alsa da; o gün gören görür. Yalnız kaynağı gizli olduğu için görmeyen bu sayıma girmez: kaynak arada ona açıldıysa hesaplanan sütunu da görür, sütun hiç kaldırılmasaydı da görürdü. Sonradan açılan ya da o gün okuyamayan **iç** rol görür (`custom` alanı da; sonradan doğmuş `visible_fields` listesine eklenir), o gün adıyla gizli olan ya da listesi alanı saymayan ve o listesi duran iç rol görmez. `visible_fields` listesi doğmaz; kaldırılmış rol atlanır. `sees` iki dilde aynı cevabı verir. Hesaplanan alanın kaynağı arada `visible_fields` listeli bir rolden gizlenmişse sütun yine geri gelir, o role yazılmaz | `archive-roles.test.ts`; `field_seen.json` okuyan `field-seen.test.ts` ve `db/tests/column-archive.test.ts` |
| K26 | İzin listesinin dışındaki her fark `invalid_patch`: başka sütunun kaybı, sıra, görünümün `where` ya da `edit` değeri, rolün başka alanı, `roles` bölümünde yalan (`sees`, `listed`, `in` ayrı ayrı), bağ, anahtar, zorunlu, rol listesi taşıyan alan, değişmiş `field`, `sees: true` yazmayan dış role açık dönüş, iç rolün gizlisinin ya da listesinin söylenmeden açılması, başka türün aynı adlı sütununun kaybı, arşivdeki kimlikle ekleme. Ayrıca iki sıra: **(1)** rolden yetki alınır, o sürüm için uydurma tablo yaması yazılır, tablo yolundan geri alınır; **(2)** sütun eklenir, yazılır, kaldırılır, geri getirilir, geri getirme alan arşive konmadan geri alınır. (1), üyesi olan bir rolün eklenmesiyle de denenir. (1) göç 0032 ile, (2) 0033 ile yazılır. Geçmesi gereken haller arasında, öğesinin tek süzgeci olan `first_rt_status` ile listesinde grup nesnesi duran weld log'un `noi_no` sütunu da vardır; nesnenin kaybolması ya da değişmesi `invalid_patch` verir | `db/tests/column-archive.test.ts`, tablo halinde; (1) `db/tests/table-design.test.ts` |
| K27 | Yazılmış sütun kaldırılır, geri gelir, değerler ve geçmiş yerindedir; kaldırma geri alınır; arada yazılan 400 alır, hiçbir kaydın sürümü değişmez | `projects/tables/archive.db.test.ts` |
| K28 | Sayı elle sayılanla aynıdır: `null`, `[]`, `0`, `false`, `""`, çöpteki kayıt, başka tür, başka proje | aynı dosya |
| K29 | Her ret kodunun testi; aynı `id` ilk cevabı alır; `confirmed: false` hiçbir satır yazmaz; iki yönetici, `person_changed` | aynı dosyalar |
| K30 | Kimseye sızmaz (üç hal) | `view-hidden.test.ts`, `outside-random.test.ts`, `outside.db.test.ts` |
| K31 | Adı değişmeyen sütunun satırı açılır ve nedenini yazar, kutusu ve kaldırma düğmesi yoktur; çift basış hiçbir değişikliği onaylamaz; geç gelen sayı yazıyı ve odağı bozmaz; şeritteki ad geri alınanındır; cevap kaybolunca ikinci değişiklik yapılmaz | `removal-run.test.ts` (dört niyet), `design-run.test.ts`, `name-run.test.ts`, `column-pages.test.tsx`, `removal-pages.test.tsx` |
| K32 | 100.000 kayıtta sütun sayfasının cevabı, etki, kaydetme ve arşiv listesi 1 saniyenin altında | `bench/records/run.ts --columns` |
| K33 | Uçtan uca: ad değiştir, kaldır, geri getir, değer yerinde; telefonda da | `e2e/tests/table-removal.spec.ts` |

### 6b-2'nin bozma testleri

Her biri tek tek bir testi düşürmelidir:

- Hesap: deneme doğrulamasını, sonra panonun süzgeç sorusunu atlamak (K22); türe bakmadan sözcük aramak (K23, `area`); boşalan `visible_fields` listesini silmek; listesi olmayan role `visible_fields` yazmak; komşuyu yalnız duran listeden yazmak, sonra arşivdeki `before` için zinciri yürümemek (K24); `sees`'te modülü, okuma iznini, sonra listeyi sormamak; gizlemeyi iç role de, sonra yalnız arşivde olmayan role yazmak; iç rolün yeni listesine eklememek, sonra `listed` sormadan eklemek (K25); arşiv alanını canlı işaretle yerinde bırakmak (K30).
- SQL: `app_only_lost` içinde sırayı, sonra alanın türünü (`p_own`) sormamak; kaybı her görünüm tipinde kabul etmek; `roles` bölümünü sunucudan almak; `sees` ve `listed` koşullarını, dış rol koşulunu, `field` eşitliğini, `visible_fields` doğmaz kuralını ayrı ayrı kaldırmak; geri almada üst belgeyle eşitliği hiç sormamak, sonra yalnız eklenmeyenlerde sormak (sıra 2), sonra farkın türünü sormamak (sıra 1) (K26); eklemenin geri alınmasında "yazıldı mı" sorusunu düşürmek (K11).
- Sunucu: `baseVersionId`'yi yeni `GET`'lerde sormamak; çöptekileri saymak; `[]` değerini dolu saymak (K28).
- Ekran: `useQuiet`'i kaldırmak; geç cevabın kutuyu yazması (K31); `isSameForm`'da yazıları saymak, sonra alan yolunu da saymamak (K20); ayrılan hücrenin telefon satırını bekletmesi, cevabı bilinmeyen satırdan hücre ayırmak (K17).

### 6b-2'nin deneme senaryosu

1. Weld log'da "Sütunlar", "Tabloyu düzenle". "NOI no" satırına basın, adını "Notice no" yapın, "Devam", "Herkes için değiştir". Tabloda başlık değişti; "Geri al" eski adı getirir.
2. İki satırda "NOI date" doldurun. "Tabloyu düzenle", "NOI date", "Sütunu kaldır". Özette "2 kayıtta dolu" yazar. "Herkes için kaldır": sütun gitti.
3. "Diameter"ı açın: kaldırılamaz, nerede kullanıldığı yazar.
4. "Kaldırılmış sütunlar", "NOI date", "Geri getir", "Herkes için geri getir": sütun eski yerinde, iki tarih duruyor.
5. İkinci bir tarayıcıda yeni kaynak satırı yazarken sütunu kaldırın: o satır kaydolur, yalnız o hücreye yazılan "kaydedilmedi" listesinde adıyla durur.

### Ayrılıklar

| §9 ya da onaylı resim | Tarif | Neden |
| --- | --- | --- |
| `sort`, `frozen`, `describe`, `new_row`, bekleyen işin `editable` listesi ve ayrıntı bölümü temizlenir | Bunlar **engeller**; yeri söylenir | Bunlar temizlense kaldırılabilecek 73 hazır sütundan yalnız biri bu yerlerde geçiyor: isometric "Area", weld log'un yeni satırına kendiliğinden gelir. İç içe yazımları saklayıp geri kurmak bütün işin en kırılgan parçası olurdu |
| Form bölümündeki alan temizlenir | Bölümün **tek** alanıysa sütun kaldırılamaz, yeri söylenir (hazır pakette yalnız NDT rules tablosunun "Note" sütunu) | Boş bölüm şemada yasak; bölümü bütünüyle kaldırmak öteki bölümlerin numarasını, dolayısıyla arşivdeki yerleri kaydırırdı |
| `editable_by` boş kalsa da silinmez; rol kaldırma arşivi `ROLE_LISTS` ile temizler | `editable_by` ya da `roles` taşıyan alan ve `table` alanı kaldırılamaz; rol kaldırma arşive dokunmaz | Hazır pakette örneği yok, `custom` sütun hiç taşımaz. Taşısaydı, rolün yetkisi daralınca sütun bir daha geri gelemezdi |
| Geri getirince listede bulunmayan ya da sonradan açılmış dış rol için gizli yazılır | O gün gördüğü arşivde yazmayan **her** dış rol için | Türü o gün okuyamayan dış rol, yalnız listelere bakınca "görüyordu" sayılırdı |
| §4: baştan açılan her yeni rolde `custom` alan gizli başlar | Bu, rolü **açarken** geçerlidir. Geri getirirken sonradan açılmış iç rolde alan gizli yazılmaz | Proje sahibi: kendi firmamız görsün (karar 143) |
| §5: "etki (6b-2) `seen` özetini getirir" | `seen` yok | §9 sayıyı özetten çıkardı; geriye kalanı `baseVersionId` bağlıyor |
| Etki sayıyı kilitten önce sayar | Sayı etkide değil, sütun sayfasının ve arşiv listesinin cevabında | Onayda ikinci kez sayılmaz, kaydetme 100.000 kayıtta hızlı kalır |

## 6b-6'nın tarifi (27 Aralık 2026)

Proje sahibi on taslak resmi onayladı (kararlar 145 ile 147). Üç adım; ilk ikisi birlikte (ekranda bir şey değişmez), üçüncüsü ayrı yayımlanır. Göç getirdiği için tasarım ve kod birer kez denetlenir.

### Ne yapar

- **"Tablodan çıkarma" değil, "herkes için gizle".** "Çıkar" ile "kaldır" sahada karışırdı. Üç ayrı söz: *gizle* (yalnız kendi ekranım), *herkes için gizle* (ortak düzen), *kaldır* (arşiv, 6b-2).
- Ortak düzen iki şeydir: sütunların sırası ve hangilerinin gizli **başladığı**. Yetki değildir: gizli başlayan sütunu, onu görebilen herkes "Sütunlar"dan kendi ekranında açar (145).
- **Ortak düzen değişince herkes ona geçer** (146): kişilerin o tablodaki kendi sırası ve gizlemeleri geçersiz olur, ekran bunu bir kez söyler. "Sık satır" ve açık gruplar kalır. Sütun ekleme, ad, kaldırma ve geri getirme kişisel düzeni bozmaz; yalnız ortak düzenin değişmesi bozar.
- Yalnız o tablo değişir. Dondurulmuş sütunlar taşınmaz ve gizlenmez. **Yeni kayıtta gereken sütun herkes için gizlenemez**, taşınabilir: yoksa hiç kimse satırını kaydedemezdi.

### Ortak düzen nerede durur

Görünümün yeni ve isteğe bağlı bölümünde (`view_grid.layout`), tanımın içinde:

```json
"layout": { "id": "3f9a0c71be24", "order": ["company", "area", "wps"], "hidden": ["fluid_code"] }
```

- **`columns` listesine dokunulmaz.** §9 "yalnız görünümün listesi değişir" diyordu. Üç neden: `columns` bir grubu tek öge yazar (`group:sides`, ekranda Side 1 ve Side 2); başka modülün kattığı sütun (`extensions`) o listede hiç yoktur; listeden düşen sütun, kişinin kendi ekranında da açılamazdı.
- `order` ve `hidden`, tablonun **açılmış** sütunlarının yollarıdır (`side_1.heat_no`, `welders[0]`), kişisel düzendekiyle aynı. Sıra `columns`'ınkiyle aynıysa `order` boş yazılır.
- **`id`** her kaydedişte sunucunun ürettiği 12 onaltılık hanedir. Kişisel düzen hangi `id` üstüne kurulduğunu taşır; başkasıysa sırası ve gizlemeleri sayılmaz. Kimsenin satırına topluca yazılmaz. "Hazır düzene dön" de bölümü silmez, `order` ve `hidden` boş, yeni bir `id` yazar: silseydi eski kişisel düzenler geri dönerdi. Geri alma ise eski belgeyi, dolayısıyla eski `id` değerini getirir: bu arada kendi düzenini yeniden kaydetmemiş kişinin düzeni de geri gelir.
- **Tabloda olmayan ad hata değildir, bir şey söylemez.** Sütun kaldırılınca düzende adı kalır; geri gelince eski yerine ve gizliliğine döner. Bu yüzden arşivin `places` bölümü, `CLEANED_PLACES` ve 0033'ün işlevleri değişmez. Yeni alanın kimliği rastgele olduğu için eski adla çakışmaz. Düzen yeniden kaydedilirken **bugün sütun olmayan adlar** eski solundakinin yanında ve gizliliğiyle taşınır; yalnız hazır düzene dönülürse (sıra hazır, gizli yok) onlar da silinir.
- **Düzende listelenmeyen sütun** (sonradan eklenen), `columns`'ta solunda durduğu şeyin sağına girer. Solundaki dondurulmuşsa kayan bölümün başına, grupsa grubun ekrandaki **son** bloğunun sağına. Komşu, arşivdekiler de yerindeymiş gibi düşünülen listeden bulunur (`list-order.ts`, 6b-2'deki gibi): komşusu kaldırılan sütun yerinden oynamaz.
- Paket dosyası `layout` taşıyamaz (iki doğrulayıcı, `custom` gibi): hazır sıra `columns`'tır.
- Tanımdaki `layout` olduğu gibi hiçbir cevaba konmaz: içinde kişinin görmediği ya da kaldırılmış sütunun adı olabilir.

### Adım 1: şema, hesap, görünümün cevabı

- **Şema ve iki doğrulayıcı:** `layout` yalnız `view_grid` içinde; üç anahtar da zorunlu, `id` `^[0-9a-f]{12}$`, listeler tekrarsız ve en çok 400 yol (sınırı aşan eski adlar taşınmaz). Yolun var olup olmadığı **sorulmaz**. `docs/03` ve `tools/` aynı işte. `field-places.test.ts` yeni yeri "alan değildir" listesinde, nedeniyle ister.
- **Tek hesap:** `arrangement.ts` içindeki blok ve sıra işlevleri (`blocksOf`, `inOrder`, `arrangedBlocks`) `libs/engine/src/arrange/` altına taşınır; web onları `@qualitek/engine/arrange` yolundan alır (`./records` gibi). İkinci bir kopya yazılmaz. Üst başlık altındaki komşular bölünmez.
- **Derleme:** `compileAccess` tablonun `columns` listesini ortak sıraya koyar, gizli başlayanı `startsHidden` ile işaretler. `withNeeded` bundan sonra, bugünkü gibi çalışır. "Tabloyu düzenle"nin listesi ve "sağında" yerleri de ortak sıradadır; grup, ilk sütununun yerinde durur.
- **Görünümün cevabı:** sütunda `hidden: true` (yalnız kişinin gördüğü sütunda), cevapta `layout`: geçerli `id` ya da `null`. `ANSWER_FORM` artar.
- **`planArrange(definition, { view, order, hidden }, id, compiled, model)`** (`tables/arrange.ts`; `model`: kayıt modeli), saf: yama, yeni tanım ve etki ya da ret.
  - `order` taşınabilen bütün sütunları birer kez saymalı, `hidden` onlardan olmalı; yoksa `validation_failed`. Sunucu sırayı blokları bölmeden yeniden kurar ve onu yazar.
  - Reddedilenler: yeni kayıtta gereken sütunu gizlemek, görünen son sütunu gizlemek, hiçbir şeyi değiştirmemek (`same`). "Gereken": `isNeeded` işlevinin kişiye bakmayan bölümü (zorunlu, varsayılanı ve koşulu yok, dosya değil) ayrı bir işleve çıkar ve ikisi onu kullanır; ikinci bir ölçüt yazılmaz. Kendi firmasının kendiliğinden yazılması istisnası kişiye bağlıdır, burada sayılmaz: Firma gereklidir. Yalnız satır eklenebilen tabloda sorulur (`edit: "inline"`, kalıcı süzgeci yok). Bir alan birkaç sütundaysa hepsi gereklidir.
  - Etki: `moved` (taşınan blok ve yeni solu), `hidden`, `shown` (yeniden açılan), `filledUnseen` (gizlenenlerden `new_row.carry` ile kendiliğinden gelenler). Taşınan, en az sayıda blok oynatılarak bulunur: bir sütunu öne almak ötekileri "taşındı" saymaz.

### Adım 2: göç, rota, kişisel düzen

- **Göç `0034_table_layout.sql`:** `app_table_arranged(önce, sonra)`, tek bir `grid` görünümünün yalnız `layout` bölümü başkaysa o görünümü verir; bölümün biçimine ve `id` değerinin değiştiğine de bakar. `app_definition_activate_table` beşinci izinli fark olarak onu tanır; geri almanın iki koşulu aynen geçerlidir. Tablo açılmaz, kilit almaz. Sütunun gerekli ya da dondurulmuş olduğunu yalnız sunucu denetler: hatalı sunucu en çok bir sütunu gizli başlatır, veri ve yetki değişmez.
- **Rota:** `POST .../views/:viewId/layout`, gövde `{ id, person, baseVersionId, order, hidden, confirmed }`, türü `roles`; akış `changeTable`, eylem `arrange_columns`. Onaysız istek etkiyi döndürür. Aynı istek, `order` ve `hidden` aynıysa aynı istektir. Geri alma bugünkü `columns/revert`. `impact` içinde `field` yalnız sütun eylemlerinde zorunludur; bu eylem `view`, `type`, istenen düzen ve üç sayı taşır.
- **`GET .../design`** ayrıca `layout: { columns, hidden, ready }` taşır: ortak sırada bütün sütunlar (yol, ad, üst başlık, dondurulmuş mu, gerekli mi), gizli olanlar ve hazır sıra. `undo.is` `arrange` olabilir, `label` yerine sayıları taşır.
- **Kişisel düzen** (`views/arrangement.ts`), göç istemez:
  - Kayıt ve gövde iki yeni ve **isteğe bağlı** değer taşır: `layout` (kişinin ekranındaki cevabın `id` değeri; yoksa `null`) ve `shown` (yoksa boş).
  - **Ortak düzenden yalnız fark saklanır:** `hidden` kişinin ayrıca gizlediği, `shown` herkes için gizliyken kişinin açtığıdır. Tam liste saklansaydı, kişinin o gün görmediği sütun rolü genişleyince ya da arşivden dönünce onda açık sayılırdı.
  - **Cevapta `arrangement.hidden` bugünkü gibi hep dizidir** ve çözülmüştür: gizli başlayanlar, eksi `shown`, artı `hidden`; yalnız kişinin gördüğü sütunlar. `null` gönderilmez: açık duran eski sekme cevabı okuyamaz, hiçbir tablo açılmazdı. Eklenen her değer (`wasReset`, sütundaki `hidden`, `layout`) eski ekranın görmezden geldiği yeni bir addır.
  - Okurken `layout` geçerli değilse `hidden`, `shown` ve `order` sayılmaz, `open` ve `dense` kalır; bir şey gerçekten geçersiz olduysa `wasReset: true` eklenir.
  - **Yazarken** sunucu gelen `layout` değerini geçerlisiyle değiştirmez: araya ortak düzen girdiyse kayıt eski sayılır, doğrusu budur. Saklı satır geçerli `id`'yi taşıyorsa, eski `id` ile gelen kayıt yazılmaz (cevap yine olağandır): beklemiş bir istek, kişinin yeni düzen üstüne kurduğunu ezmez.
  - Web bu adımda yalnız bu iki değeri okuyup gönderir (`views-client.ts`, `arrangement.ts`); ekranda bir şey değişmez. Bu bölümden önce yazılmış satırda `layout` yoktur, `null` sayılır: ortak düzen hiç kurulmamış tabloda herkesin düzeni bugünkü gibi durur.

### Adım 3: ekran

| Yer | İçinde |
| --- | --- |
| **"Tabloyu düzenle" listesi** | "Sütun ekle" ile "Kaldırılmış sütunlar" arasında "Sıra ve görünüm". Gizli başlayan sütunun alt yazısına "herkes için gizli" eklenir |
| **"Sıra ve görünüm"** | "Sütunu tutup sürükleyin ya da “Taşı”ya basın. Kutusunu boşalttığınız sütun herkesin tablosunda gizlenir." Altında "Kendi ekranımdaki düzeni al" ve "Hazır düzene dön" (ikisi de yalnız taslağı değiştirir). "Her zaman solda duranlar: …". Satır: tutamaç, kutu (gerekende kilit ve "yeni kayıtta gerekli"), ad, "taşındı" ya da "herkes için gizli", "Taşı". Değişen satır renkli. Grup bugünkü oklu satırdır, içi açılır. Düğmeler "Vazgeç", "Devam" |
| "Taşı" | Satırın altında "Yeni yeri": "En başta" ya da "… sütununun sağında"; "Bir yukarı", "Bir aşağı". Sürükleyemeyen herkesin yolu budur |
| **"Kaydetmeden önce"** | "Yeri değişen": "**WPS**, Diameter sütununun sağına geçer." (beşten çoksa ilk beşi ve sayı). "Herkes için gizlenen": adlar; "İçlerindeki bilgi silinmez, öteki ekranlarda hiçbir şey değişmez. İsteyen, “Sütunlar” ile kendi ekranında yine açar."; `filledUnseen` varsa "Yeni satırda bugünkü gibi kendiliğinden dolmayı sürdürürler; dolan değer tabloda görünmez." (yalnız bir bölümü doluyorsa adlarıyla). "Yeniden görünen". "Kimin ekranı değişir": "Weld log tablosunu gören herkesin; taşeron ve işveren dahil." ve "Herkes bu düzene geçer: kişilerin kendi ekranında yaptığı sıra ve gizlemeler kalkar. Program bunu onlara söyler; isteyen sonra kendi ekranını yine değiştirir." "Değişmeyenler": "Kimin hangi sütunu görebildiği, “Roller” sayfasındaki gibi kalır. Öteki tablolar da kendi düzeninde kalır." `endsInstallUndo` cümlesi. Düğmeler "Geri dön", "Herkes için kaydet" |
| **Son değişiklik şeridi** | "Ortak düzen değişti." ve "1 sütun taşındı, 2 sütun herkes için gizlendi."; "Geri al". Geri alınınca "Ortak düzen eski haline döndü." |
| **Sütun sayfası** | "Bu sütun tabloda durmasın mı?" altında iki kutu: "Yalnız tabloda yer kaplamasın", "Herkesin tablosunda gizlenir. Bilgisi silinmez, öteki ekranlarda bir şey değişmez; isteyen kendi ekranında açar.", "Herkes için gizle" (gizliyse "Herkes için göster"); "Projede hiç kullanılmıyor", "Her ekrandan kalkar, kimse kendi ekranında açamaz. İçinde yazılanlar arşivde durur, sütun sonra geri getirilebilir.", "Sütunu kaldır". Kaldırılamayanda ikinci kutunun yerinde bugünkü engel durur; "kendi ekranınızda gizleyin" önerisi kalkar. Gerekende birinci kutu yoktur. Düğme doğrudan "Kaydetmeden önce"ye götürür |
| **Ekipteki kişinin tablosu** | `wasReset` ise tablonun üstünde bir kez: "**Bu tablonun ortak düzeni değişti.** Kendi yaptığınız sıra ve gizlemeler kalktı. “Sütunlar” ile yine değiştirebilirsiniz." ve "Tamam". "Tamam" ya da ilk kişisel değişiklik düzeni yeni `layout` ile kaydeder ve şerit kalkar. Değiştirenin kendi açık sayfasında çizilmez |
| **"Sütunlar" penceresi** | Gizli sütunda "herkes için gizli" ya da "sizde gizli"; "Baştaki düzene dön" yerine "Ortak düzene dön"; alttaki cümle "Sütunları ve ortak düzeni değiştirin." |

- Akış `design-run.ts` içindeki tek akıştır: `Change`'e `arrange` eklenir; `SAVING`, `DONE`, `CHANGE_KEYS` tabloları da. Taslak `layout-draft.ts` (saf), sayfa `LayoutPage.tsx`, metin `messages-layout.ts`.
- "Kendi ekranımdaki düzeni al": kişinin **o andaki** sırası ve gizlemeleri taslağa geçer. Güncel düzen bugün yalnız `GridPanel` içindeki durumdadır, panele tablonun okunduğu andaki gider; bu yüzden `TableWindows` düzeyine çıkarılıp panele verilir. Kendi rolünden gizli sütunun yeri ve kutusu değişmez; gereken sütun gizliyse açık gelir ve bu söylenir.
- Sürükleme işaretçi olaylarıyla yazılır, bağımlılık eklenmez: yalnız tutamaçtan başlar (telefonda liste kayar), kenarda liste kendiliğinden kayar, Escape bırakır. Taşımanın sonucu sesli okunur (`columns_place`), odak taşınan satırda kalır.
- Taslak değişmişken geri dönmek ya da kapatmak sorar (`isKept`). Tanım bu arada değiştiyse taslak kalır, yeni sütunlar yerine girer, kalkanlar düşer ve bu söylenir; özet yeniden gösterilmeden onay gitmez.
- Kişinin açık tablosu bugünkü damga yolundan yenilenir; formu değişmeyen pencere kilitlenmez.

### 6b-6'nın kabul ölçütleri

- [ ] **K34** Ortak sıra ve gizleme, kendi düzeni olmayan herkeste görünür; dış rolde de, yalnız kendi gördüğü sütunlarla. Onaysız istek hiçbir şey yazmaz.
- [ ] **K35** Düzen değişince kişisel sıra ve gizleme kalkar, `open` ve `dense` kalır, haber bir kez çıkar. Düzen değişirken yolda olan kişisel kayıt ne yeni düzeni ne kişinin onun üstüne kurduğunu bozar.
- [ ] **K36** Kişi herkes için gizli sütunu kendi ekranında açar, bütün sütunları açık da tutabilir; başkasının cevabı değişmez. O sırada göremediği gizli sütun, rolü genişleyince ya da arşivden dönünce onda da gizli başlar.
- [ ] **K37** Geri alma eski düzeni ve bu arada yeniden kaydedilmemiş kişisel düzenleri getirir. "Hazır düzene dön" eskilerini getirmez.
- [ ] **K38** Hiçbir kayıt, rol, süzgeç, form ve başka tablo değişmez; `columns` birebir aynı kalır. Göç işlevi `layout` dışındaki her farkı `invalid_patch` ile geri çevirir.
- [ ] **K39** Gerekli, dondurulmuş ve son görünen sütun gizlenemez; ret elle atılmış istekte de gelir.
- [ ] **K40** Düzende adı olan sütun kaldırılıp geri getirilince eski yerine ve gizliliğine döner, arada düzen yeniden kaydedilse de. Eklenen sütun seçilen yerin sağındadır: solundaki dondurulmuş, grup ya da taşınmış olsa da; o komşu kaldırılınca yerinden oynamaz. Grup hiçbir sırada bölünmez (rastgele sınama).
- [ ] **K41** Hiçbir cevap, kişinin görmediği ya da kaldırılmış sütunun adını düzen yüzünden söylemez: böyle bir adı taşıyan düzenin cevabı, taşımayanınkiyle aynıdır (`outside.db.test.ts`).
- [ ] **K42** Rolleri değiştiremeyen, başka projedeki ve arşivli projedeki istek reddedilir; aynı istek iki kez uygulanmaz. Bu sürümden önce açılmış sekme tabloyu okumayı ve düzenini kaydetmeyi sürdürür (eski cevap şemasıyla ve eski gövdeyle sınanır).
- [ ] **K43** Sürükleme, "Taşı", klavye ve telefon aynı sonucu verir; 86 sütunda taslakta taşıma 0,2, özet ve kaydetme 1 saniyenin altındadır.

**Bozma testleri:** `id` karşılaştırması kalkarsa K35; `shown` saklanmazsa ya da tam liste saklanırsa K36; bugün sütun olmayan adlar taşınmazsa K40; eski `id` ile gelen kayıt yazılırsa K35; "hazır düzen" bölümü silerse K37; göç işlevi `columns` farkına izin verirse K38; gereken sütun denetimi kalkarsa K39; `layout` cevaba olduğu gibi konursa K41 düşmelidir.

Testler: `libs/engine/tests/arrange/`, `tables/arrange.test.ts`, `db/tests/table-layout.test.ts`, `projects/tables/layout.db.test.ts`, `arrangement.db.test.ts`, web'de `layout-draft.test.ts` ve `layout-pages.test.tsx`, tarayıcıda `e2e/tests/table-layout.spec.ts`.

### 6b-6'nın deneme senaryosu

1. TEST-001'de Weld log'u açın, "Sütunlar"dan kendi ekranınızda iki sütunun yerini değiştirin.
2. "Tabloyu düzenle", "Sıra ve görünüm": WPS'i Diameter'ın sağına sürükleyin, Fluid code'un kutusunu boşaltın, "Devam". Özeti okuyun, "Herkes için kaydet".
3. Tablo yeni sırada, Fluid code yok; sizin iki değişikliğiniz de kalkmış olmalı.
4. "Sütunlar"dan Fluid code'u açın: yalnız sizde görünür. Başka bir kişiyle girin: onda gizlidir.
5. "Tabloyu düzenle"de "Geri al" deyin: eski sıra döner.

### 6b-6'nın bilinen sınırları

- Düzen bütün roller için tektir; role göre ayrı düzen yoktur.
- Haberde "Tamam"a basan ya da ekranını yeniden değiştiren kişinin eski düzeni, geri almayla dönmez.
- Gizli sütun yeni satıra önceki satırdan ya da bağdan gelmeyi sürdürür (karar 139'un aynısı, artık herkes için); özet bunu söyler.
- Kişisel düzenin okunup yazılması kilitsiz iki çağrıdır: eski ve yeni `id` taşıyan iki kayıt tam aynı anda gelirse eskisi yenisini ezebilir. Sonuç yalnız o kişinin düzeninin sıfırlanması ve haberin yeniden çıkmasıdır.
- Yöneticinin kendi rolünden gizli sütunun adı, "Tabloyu düzenle"nin bugünkü listesindeki gibi burada da görünür.
- Yan yana iki sütun kaldırılmışken aralarına eklenen sütunun hangisinin yanına konduğu tanımdan anlaşılamaz; o yokken yerine sütun eklenmiş bir sütun geri gelince de yeni sütun onun yanına geçebilir. Düzen yeniden kaydedilince düzelir.
- Sıra hazır sırayken (`order` boş) dondurulmuş sütunun sağına eklenen sütun, bugünkü gibi `columns` listesindeki yerinde durur, kayan bölümün başında değil: boş `order` hazır sıra demektir.
- Bir düzen kaydedildikten sonra eski sunucuya dönülmez: eski şema `layout` taşıyan tanımı reddeder.

### 6b-6'nın kodlanınca netleşenleri

- `planArrange` işlevinin son değeri bir türün modeli değil, derlenmiş bütün kayıt modelleridir (`CompiledRecords`): çağıran, tablonun türünü bilmeden verir.
- Komşu aranırken arşivdeki sütun yalnız kaldırıldığı gün hemen sağında duran sütun için sayılır. "Arşivdekiler de yerindeymiş gibi" harfi harfine uygulanınca eklenen sütun, seçilen yerin değil kaldırılmış komşunun yanında çıkıyordu (K40).
- Eski ad bir üst başlığın altındaysa taşınırken grubun içinde kalır; eski ad taşınıyorsa sıra hazır sıra olsa da `order` dolu yazılır, yoksa adın yeri kaybolurdu.
- Reddin nedeni `problems` içindedir: `needed`, `last`, `same`; yeni ret kodu yoktur. Düzen bir sütunun değişikliği olmadığı için uygulanan değişikliğin cevabında `field` yoktur.
- **Kimin taşındığı** (Adım 3): yan yana iki sütun yer değiştirince en az sayı ikisini de açıklar. İstek isteğe bağlı `taken` listesi taşır (kişinin eliyle taşıdığı bloklar ve sütunlar); eşitlikte onlar "taşındı" sayılır, yoksa WPS'i bir yukarı alan kişi "Wall thickness taşındı" okurdu. Yalnız özetin sözüdür: saklanmaz, isteğin aynılığına girmez, tabloda olmayan ad bir şey söylemez.
- Gizli başlayan sütunun sayfasında ilk kutu "Herkes için gizli" der ("Yalnız tabloda yer kaplamasın" ters okunurdu); tek sütun gizlenince cümle tekildir. Adı buradan değişmeyen sütunun sayfasında iki kutu yoktur, o "Sıra ve görünüm"den gizlenir.
- Haberi, o sayfa açıkken ortak düzeni kendisi değiştirmiş kişi görmez; sayfayı yeniden açınca kendi düzeni kalkmışsa ona da bir kez çıkar. "Sık satır" ve grup açmak da ilk kişisel değişiklik sayılır ve haberi kaldırır.

## 6b-3'ün tarifi (28 Aralık 2026)

Proje sahibi yedi taslak resmi onayladı (kararlar 149 ile 152). Üç adım; ilk ikisi birlikte (PR A, ekranda bir şey değişmez), üçüncüsü ayrı (PR B). Yetki ve göç işi olduğu için tasarım ve kod birer kez denetlenir.

### Ne yapar

- Sütun eklerken üç tür daha: **seçenek listesi**, **kişi**, **firma**. Seçenekler projedeki hazır bir listeden gelir ya da kişi onları o anda **kendisi yazar** (149; 6b-4'ten öne alındı, yalnız eklerken).
- "Kaydetmeden önce" sayfasında her dış rol için "Görmez", "Görür", "Görür ve yazar". Baştaki hal hep "Görmez" (131 değişmedi).
- **Olmayanlar:** tek kaydetmede birkaç sütun (151; İş 8b'ye kaldı, geri alma hep tek sütundur); kaydedilmiş listeye seçenek ekleme, ad, kapatma (6b-4); eklenmiş sütunun hakkını buradan değiştirme ("Roller"); birden çok seçenek (`many`), kişide rol süzgeci (`roles`), varsayılan değer.

### Haklar nasıl yazılır

Sunucu her **dış** rol için (ölçüt `isOutsideRole`) üç halden birini yazar; iç rollerde §4 aynen kalır.

| Seçilen | `hidden_fields` | `readonly_fields` | `visible_fields` listesi varsa |
| --- | --- | --- | --- |
| Görmez (seçilmeyen de) | yazılır | yazılmaz | yazılmaz |
| Görür | yazılmaz | **hep** yazılır | eklenir |
| Görür ve yazar | yazılmaz | yazılmaz | eklenir |

- "Görür" seçilince `readonly_fields`, rol bugün kaydı değiştiremese de yazılır. Gizlemenin türü okuyamayan role de yazılmasıyla aynı neden (§4): altı ay sonra o role değiştirme izni veren yönetici, eski sütunları da yazılır yapardı.
- `editable_by` yine yazılmaz; hiçbir rolün **var olan** alandaki yetkisi değişmez.
- **Kim seçilebilir:** yalnız bu kaydı bugün okuyabilen dış rol; "Görür ve yazar" yalnız kaydı ekleyebilen ya da değiştirebilen rolde. Hazır pakette weld log için bu yalnız Taşeron kalite sorumlusudur. Okuyamayan dış rol listede çizilmez, gizli yazılır.
- **"Roller"in yasakları burada da geçer** (karar 0014 §12): hesap sahibi olmayan yönetici güçlü role ve kendi rolüne hak vermez, kendisinde olmayan hakkı da veremez. Yoksa dış firmadaki bir yönetici, sütunu kendi rolüne açıp sonradan yazılanları okurdu. Ölçüt `roles/permission.ts` içindedir (`refuseTarget`, `giveableRights`), ikinci kez yazılmaz; verilebilen haklar **sonuç tanımından** okunur, çünkü eski tanımda alan yoktur. `checkRoleRights` olduğu gibi çağrılmaz: yeni alan yöneticinin kendi rolünü de değiştirdiği için her eklemeyi reddederdi. Kilit altında, kişinin o andaki rolleriyle yeniden sorulur (`readPerson`). Seçilebilenler her rol için ayrı ayrı, yalnız o rolün açıldığı sonuçtan hesaplanır: bütün dış rollerin açık sayıldığı tek bir varsayımsal tanım, dış firmadaki yöneticiye olmayan hak verirdi. Açılamayan rolün satırında yalnız "Görmez" yazar, seçim kutusu yoktur.
- Hak **alan** içindir, satır kapsamını açmaz: rol sütunu yalnız bugün gördüğü kayıtlarda görür. Sayfa bunu söyler.

### Kendi yazılan liste

```json
"option_lists": { "list_3f9a0c71be24": { "label": { "tr": "Shift", "en": "Shift" }, "module": "weld_log", "custom": true,
  "items": [ { "id": "option_1", "label": { "tr": "Day", "en": "Day" } }, { "id": "option_2", "label": { "tr": "Night", "en": "Night" } } ] } }
```

- Kimliği sunucu üretir: `list_` ve 12 onaltılık hane; seçenekler `option_1`, `option_2`. İstekte kimlik kabul edilmez. `module`, kayıt türünün modülüdür. `label` sütunun ilk adıdır ve **hiçbir cevapta söylenmez**: sütunun adı değişince liste eski adla kalır, dış role eski adı söylerdi.
- 2 ile 30 seçenek. Her seçeneğin ve sütunun adı aynı ölçütten geçer (`labelProblem`), bütün dillere aynı yazılır; aynı görünen iki seçenek reddedilir (`names.ts` ölçütü).
- `custom: true` yalnız burada yazılır; paket dosyasında reddedilir (iki doğrulayıcı, alandaki `custom` gibi). Seçilecek listeler arasında **çıkmaz**: bir sütuna ait listedir.
- Sütun kaldırılınca liste yerinde durur (arşivdeki alan onu anar), geri gelince yine odur. Eklemeyi geri almak üst belgeye döndüğü için listeyi de kaldırır.

### Adım 1: şema ve hesap

- **Şema, iki doğrulayıcı, `docs/03`:** `option_lists.*.custom` (yalnız `true`), paket yasağı (`customFields` döngüsü `option_lists` bölümüne de bakar; `package-load.ts`, `tools/compose.py`).
- **`tables/column.ts`:** `NewColumn` üç tür daha. `choice` ya `list` (hazır listenin kimliği) ya `options` (metinler) taşır, ikisi birden ya da hiçbiri reddedilir. `user` ve `party` ek değer taşımaz.
- **`tables/plan.ts`:** `planAddColumn(definition, { view, column, open }, ids, person, compiled)`. `person`: ekleyen, o andaki rolleriyle. `open`: `[{ role, may: 'see' | 'write' }]`, yoksa boş. `ids`: `{ field, list }`, ikisini de çağıran üretir. Liste sorunları `validation_failed` (`list`: `enum`), hak sorunlarının hepsi tek kuraldır (`open`: `enum`): tanınmayan, iç, okuyamayan, yinelenen ya da bu kişinin açamayacağı rol ve yazamayan role `write`.
- **Seçilebilecek listeler `choiceLists(definition, view)`** (`columnLists` başka bir işlevdir)**:** `custom` olmayan ve en az bir açık seçeneği olan listeler; kimlik, ad, açık seçeneklerin adları. Sahiplik denetimi (`ownership`) listeyi bu tabloda kabul etmiyorsa liste çıkmaz: seçilip kaydedilemeyen liste gösterilmez (bütün hazır tablolar ve listeler üzerinde sınanır). Başka bölümün listesi bu yüzden çıkmaz (weld log'da 37 liste vardır; "Departman" ve "Öncelik" yoktur); kişi aynı seçenekleri kendisi yazar.
- **Etki** rolleri **sonuç tanımından** okur (bugünkü gibi) ve ayrıca `outside` taşır: her okuyan dış rol için ad, seçilebilenler (`may`: `see`, `write`; açılamayan rolde boş), kapsam (`reach`: `own`, `assigned`, `all`) ve sonuçta ne olduğu. `outside` içindeki roller öteki bölümlerde (`sees`, `writes`, `hidden`) yinelenmez; eski sekme için cevapta o üç liste bugünkü gibi kalır, ayırmayı ekran yapar. `readersOf` ikinci kez yazılmaz.
- `outside-random.test.ts` içindeki "dış role söylenmez" sınaması, açılmayan roller için aynen; açılan rolde yalnız o alan, başka hiçbir şey söylenir.

### Adım 2: göç ve rota

- **Göç `0035_column_kinds.sql`:** `app_table_added_field` yeniden yazılır (`create or replace`), başka işlev değişmez. Tablo açmaz, kilit almaz.
  - Türlere `choice`, `user`, `party` girer; `options` yalnız `choice` içinde ve zorunludur. `many`, `roles`, `default`, `required` ve listede olmayan her anahtar reddedilir.
  - `option_lists` ya birebir aynıdır (o zaman `options`, önceki belgede var olan ve `custom` olmayan bir listeyi gösterir) ya da tam bir yeni liste eklenmiştir: kimliği `^list_[0-9a-f]{12}$`, `custom: true`, modülü türünkiyle aynı, 2 ile 30 seçenek, seçenek yalnız `id` ve `label` taşır, kimlikler tekrarsız, adlar `app_table_label_fits` ölçütünden (0032) geçer, ve yeni alan onu gösterir.
  - Dış rol için üç hal tabloda yazdığı gibi: `hidden` varsa `readonly` ve `visible` yoktur; `hidden` yoksa rol alanı gerçekten görüyor olmalı (`app_role_sees_field`, 0033: kapalı modülü ve `visible_fields` listesini de sayar), `readonly` yoksa rolün `records.<tür>` dizisinde `create` ya da `update` bulunmalı. Alan üç listeden çıkarılınca kalan, önceki rolle birebir aynıdır; boş kalan `readonly_fields`, `hidden_fields` gibi, hiç olmayanla eşittir. İç rolde `readonly` yazılmış alan reddedilir.
  - Yöneticinin hangi rolü açmak istediğini ve açıp açamayacağını veri tabanı sormaz: hatalı sunucu en çok, seçilmemiş bir role **boş** bir sütunu açar.
- **Rota:** `POST .../views/:viewId/columns` gövdesi isteğe bağlı `open` taşır; yoksa bugünkü gibi hepsi gizli (eski sekme). **Onaysız istek `open` taşımaz** (taşırsa 400): seçilebilenler `outside` cevabından gelir. `impact` `open` değerini rol kimliğine göre sıralı saklar ve `ofColumn` şeması onu okur (eski satırda yok, boş sayılır); aynı istek, `column` **ve** `open` aynıysa aynı istektir. `GET .../design` ayrıca `lists` taşır.
- Geri alma, kaldırma, geri getirme ve ad değiştirme yeni türlerde de çalışır: `takenAway`, arşivin `roles` bölümü `readonly_fields` listesini zaten saklar (0033). Her tür için bir veri tabanı testi.
- **Satırın firması** (ekranda tek düzeltme, PR A içinde): `apps/web/src/grid/write/missing-cells.ts` satırın firmasını bugün "yazılabilen tek firma sütunu" diye tahmin eder. İkinci bir firma sütunu eklenince weld log'da doğru öneri kaybolur, firma sütunu olmayan fit-up ve weld submit tablolarında ise eklenen sütunun firması, hücreden açılan izometrinin **sahibi** diye önerilirdi. Sunucu, sütun türün `party_field` alanıysa `write` bilgisine `owner: true` yazar (`cell-write.ts`); ekran yalnız onu okur, tahmin etmez. `ANSWER_FORM` artar.
- **Yazma yolunun gerisi değişmez.** `choice`, `user`, `party` hücresi, süzgeci ve geçmişi bugün vardır; eklenmiş alanla sınanır. Firma sütunu kaydın sahibini (`party_field`) değiştirmez ve kaydı kimseye açmaz: `party_access` ve kapsam hesabı bu alana bakmaz, sınanır.

### Adım 3: ekran

| Yer | İçinde |
| --- | --- |
| **Form** | "Ne yazılacak" altında yedi tür; yeniler "Seçenek listesi" (listeden seçilir), "Kişi" (projedeki kişiler), "Firma" (projedeki firmalar). Seçenek listesinde "Seçenekler nereden gelsin?": "Hazır bir liste" (projede var olan), "Kendim yazacağım" (yalnız bu sütun için) |
| **Hazır liste** | Seçilmemişse "Liste seçin", seçilmişse adı, seçenekleri ve "Listeyi değiştir". Sayfa: "Hangi listeden seçilsin?", "Sütunda bu listedeki seçeneklerden biri seçilir.", arama (liste ya da seçenek adı), satırda ad ve ilk üç seçenek ("ve 5 seçenek daha"); "Geri dön", "Bu listeyi kullan". Geri dönünce formda yazılanlar durur |
| **Kendi listesi** | "Seçenekler": kutular, sıra (tutamaç ve klavye), "Çıkar", "Seçenek ekle"; Enter yeni kutu açar. "Bu sütunda yalnız buradaki seçenekler seçilebilir. Sütun boşken geri alıp düzeltebilirsiniz." Boş kutu gönderilmez |
| **"Kaydetmeden önce"** | Bugünkü bölümler; "Görür ve yazar" başlığı "Kendi firmanızda görür ve yazar" olur (yazamayan iç rol "Kendi firmanızda görür, yazamaz"). Sonra "Dış firmaların rolleri": "Siz açmadıkça görmezler. İsterseniz şimdi açın; “Roller” sayfasından sonra da değişir." ve her rol için seçim kutusu; yapamayacağı seçenek çizilmez, açılan satır renkli. Firma türünde "Kaydı o firmaya açmaz, yalnız bilgidir." |
| **Açılan role göre notlar** | Yazan ve `own`: "**Taşeron kalite sorumlusu** kendi firmasının kayıtlarında görür ve yazar; ona verilmiş kayıtlarda yalnız görür." Yalnız gören ve `own`: "… kendi firmasına ait ya da ona verilmiş kayıtlarda görür." `assigned`: "… kendisine atanan ve kendi açtığı kayıtlarda görür" (yazan ise "görür ve yazar"). Firma türünde ve yazarken: "Firma seçerken projedeki **bütün firmaların adını** görür." (150). Kişi türünde, kapsamı `all` olmayan ve yazan rolde: "Kişi seçerken yalnız kendi firmasının kişilerini görür." |

- Akış `design-run.ts` içindeki tek akıştır. `open`, `add` değişikliğinin parçasıdır ve **özet sayfasında** değişir; sayfa yeniden sorulmaz, notlar etkinin `outside` değerinden çizilir. Onay o anda ekranda duran seçimle gider; `open` yalnız onayda gönderilir.
- İstek kimliği değişikliğe bağlıdır: `open` değişirse yeni kimlik. Kayıt yoldayken (`work`) ve sonucu bilinmiyorken (`isUnsettled`) seçim kutuları kapalıdır: yoksa aynı sütun iki kez eklenirdi.
- Tanım bu arada değiştiyse özet yenilenir; ekran seçimi yeni `outside` değerine göre süzer: hâlâ seçilebilen haklar durur, seçilemeyen "Görmez"e döner ve bu söylenir.
- Yazılmış seçenekler, seçilmiş liste ve açılmış haklar kapatırken sorulur (`isKept`).

### 6b-3'ün kabul ölçütleri

- [ ] **K44** Üç yeni tür eklenir, hücrede, yeni satırda ve telefonda yazılır, süzülür, geçmişte adıyla okunur; boşken geri alınır, kaldırılıp geri gelir. Onaysız istek hiçbir şey yazmaz.
- [ ] **K45** Seçilmeyen her dış rol sütunu hiçbir cevapta duymaz (`outside.db.test.ts`); liste adı ve seçenekleri de. Açılan rol yalnız o sütunu fazladan görür.
- [ ] **K46** "Görür" seçilen rol yazamaz; elle atılmış yazma isteği de reddedilir; role sonradan değiştirme izni verilince de. "Görür ve yazar" yalnız kendi kapsamındaki kayda yazar.
- [ ] **K47** Yazamayan role "write", okuyamayan, iç ya da olmayan role her hak reddedilir; retler birbirinden ayrılmaz. Dış firmadaki yönetici sütunu kendi rolüne ve güçlü role açamaz, kendisinde olmayan hakkı veremez; istek elle atılınca da, araya rol değişikliği girince de.
- [ ] **K48** Kendi yazılan liste yalnız o sütundadır: seçilecek listelerde çıkmaz, adı hiçbir cevapta geçmez, geri alınca kalkar, sütun arşivdeyken durur.
- [ ] **K49** Göç işlevi tarifin dışındaki her farkı `invalid_patch` ile geri çevirir: var olan listenin değişmesi, iki liste, kullanılmayan liste, `many`, `roles`, iç rolde `readonly`, yazma izni olmayan dış rolde yazılır alan, başka alanın hakkı.
- [ ] **K50** Hiçbir rolün var olan alandaki hakkı, hiçbir kayıt ve başka tablo değişmez. Firma sütunu kaydı kimseye açmaz ve hücreden açılan kaydın firması diye önerilmez; asıl firma önerilmeye devam eder (weld log ve fit-up submit).
- [ ] **K51** `open` taşımayan eski istek bugünkü gibi çalışır; aynı istek iki kez uygulanmaz; `open` farklıysa `conflict`.
- [ ] **K52** Seçilecek her liste gerçekten kaydedilebilir (bütün hazır tablolar).
- [ ] **K53** Ekran klavyeyle ve telefonda (375) kullanılır; form ve liste sayfası 0,2, özet ve kaydetme 1 saniyenin altındadır (§8; 100.000 kayıt).

**Bozma testleri:** açılmayan role `hidden_fields` yazılmazsa K45; "Görür"de `readonly_fields` yazılmazsa K46; `write` yazamayan role verilirse, sonra kişinin kendi rolü sorulmazsa K47; `owner` yerine tek firma sütunu sayılırsa K50; `custom` liste seçileceklerde çıkarsa K48; göç dış rolün üç halini sormazsa K49; `open` aynılıktan çıkarsa K51 düşmelidir.

Testler: `tables/column.test.ts`, `plan.test.ts`, `open.test.ts`, `outside-random.test.ts`, `db/tests/table-column-kinds.test.ts`, `projects/tables/kinds.db.test.ts`, `outside.db.test.ts`, `view-hidden.test.ts`, `ready-roles.test.ts` (üç hal, hazır roller), web'de `missing-cells`, `column-draft.test.ts` ve `kinds-pages.test.tsx`, tarayıcıda `e2e/tests/table-kinds.spec.ts`.

### 6b-3'ün deneme senaryosu

1. TEST-001'de Weld log'da "Sütunlar", "Tabloyu düzenle", "Sütun ekle". Adı "Shift", "Seçenek listesi", "Kendim yazacağım": Day, Night. "Devam".
2. Özette Taşeron kalite sorumlusu için "Görür ve yazar" seçin, notu okuyun, "Herkes için ekle".
3. Bir kaynağın Shift hücresinden Night seçin; süzgeçte de görün.
4. Taşeron olarak girin: kendi firmasının kaynaklarında Shift görünür ve yazılır. İşveren olarak girin: Shift yoktur.
5. Aynı yolla "PWHT company" adında bir firma sütunu ekleyin; notta bütün firmaların adını göreceği yazar.

### 6b-3'ün kodlanınca netleşenleri

- Seçilebilen haklar her rol için ayrı tanım kurulmadan hesaplanır: verilebilenler, bütün dış rollerin **kapalı** olduğu tanımdan okunur. Rastgele turlarda sonuç "Roller"in cevabıyla bire birdir.
- Göç, seçenek kimliğini `option_<sayı>` biçiminde ister. Kaydın firmaları ayrı bir tabloda değil, `record` satırının üç sütunundadır; K50 onlarla sınanır.
- `open` boşsa saklanmaz ve onaysız istekte boş liste de reddedilir. Açılarak eklenen sütun için, aynı kimlikle `open` taşımayan istek `conflict` alır: cevabı kaybolan onay aynen yinelenir.
- Ekranda: web istemcisi sunucunun `list`, `options` ve `open` alan adlarını atar; ret, istekten anlaşılıp ilgili kutuya yazılır. Onayda gelen `validation_failed` özeti yeniden sordurur: açılamayan hak böyle düşer ve söylenir.
- Özet hazır listenin ilk üç seçeneğini, kişinin yazdıklarının hepsini sayar. Kapsamı `all` olan rolde firma notu rolün adıyla başlar. Hazır liste sayfasında odak başlıktadır: telefonda klavye listeyi örterdi.

### 6b-3'ün bilinen sınırları

- Kendi yazılan listeye sonradan seçenek eklenemez, adı değişmez (6b-4). Sütun boşken geri alınıp yeniden eklenir; doluysa kaldırılıp yenisi açılır.
- Hazır liste ortaktır: 6b-4'te kapatılan ya da adı değişen seçenek bu sütunda da öyle olur.
- Firma sütununu yazan taşeron bütün firmaların adını görür (150); hücrede yazılı firma adını sütunu gören herkes okur. Kişi sütununda, kişi listesi rolün bugünkü kapsamıyladır.
- Eklenmiş firma ya da kişi sütununda dar kapsamlı rolün süzgeci yalnız kendi firmasını ve kişilerini önerir; hücrede başka firmanın adını okusa da onunla süzemez (bugünkü firma sütunlarındaki gibi).
- Bir sütun bu türlerden biriyle eklendikten sonra eski sunucuya dönülmez: eski şema `custom` listeyi, eski göç işlevi yeni türün geri alınmasını tanımaz.

## 6b-4'ün tarifi (30 Aralık 2026)

Proje sahibi dört taslak resmi onayladı (kararlar 177 ile 180). Tasarım denetlendi (30 Aralık 2026): iki ciddi bulgu, kuralda yazılı seçenek (karar 180) ve kısa adla çakışan ad, aşağıya işlendi. Üç parça, her biri ayrı PR: A motor ve doğrulayıcı, B göç ve sunucu, C ekran. A ile B'de ekranda bir şey değişmez. Göç ve tanım işi olduğu için A ile B'nin tasarımı ve kodu birer kez, C bir kez denetlenir.

### 6b-4 ne yapar

- Sütun sayfasında "Seçenekler" ve "Seçenekleri düzenle". Seçeneğin adı değişir, seçenek eklenir, kapatılır, açılır. Hepsi tek kaydetmede birlikte gider ve birlikte geri alınır.
- Kapatılan silinmez: eski kayıtta okunur ve durur, yeni kayıtta seçilemez.
- **Olmayanlar:** silme, sıralama (178: yeni seçenek sona eklenir), renk, iki dilde ayrı ad, tablosuz yeni liste, liste adını değiştirme, sütunu olmayan listeler (ret nedenleri, kontrol ayarları).

### Hangi liste, nereden, kim

- **Kim:** yalnız §1'in kişisi (`access: { kind: 'roles' }`), etkin projede. Liste başka modülün tablolarında da kullanılıyorsa ayrıca izin sorulmaz: aynı kişi bütün modüllerin rolünü zaten değiştirebilir. Değişecek bütün tabloların adını görür (ad değiştirmenin özetindeki gibi).
- **Nereden:** `ownColumn` ile bulunan ve türü `choice` olan her sütundan (tek ya da çok seçenekli). Hesaplanan, başka kayıttan okunan ve grubun altındaki sütunda bölüm çizilmez. Liste istekte söylenmez, sunucu onu alandan okur.
- **Kendi yazılan (`custom`) liste** aynı yoldan düzenlenir. Adı burada da hiçbir cevaba konmaz; sayfa sütunun adını yazar.
- **Yalnız adı değişen liste:** `record_types.*.field_groups.*.repeat_over` ya da bir tablo alanının `rows.over` değeri onu gösteriyorsa. Seçenekleri birer sütun ya da satırdır; ekleme, kapatma ve açma reddedilir. Hazır pakette böyle bir sütun NDT requests ve NDT reports tablosunun yöntemidir.
- **Son açık seçenek** kapatılamaz: sonuçta en az bir açık seçenek kalır. Aynı kaydetmede yenisi ekleniyorsa kapanabilir.
- **Üst sınır** açık ve kapalı birlikte **200** (yeni sabit `MAX_LISTED`). Sütun eklerken yazılan listenin sınırı 30 kalır; sonra buradan büyür. Bölge, class ve fluid code listeleri sahada 30'u aşar. 200'ü aşmış hazır listede ad, kapatma ve açma çalışır, yalnız ekleme reddedilir.

### Ad ve kimlik

- Ad `labelProblem` ölçütünden geçer (1 ile 60 harf) ve projenin bütün dillerine aynı yazılır. Dokunulmayan seçenek gönderilmez, iki dildeki ayrı adları olduğu gibi durur.
- Seçeneğin `short` değeri varsa ad değişince **silinir**: form onu adın yerine yazar, eski ad formda kalırdı.
- Yeni ya da değişen ad, sonuçtaki öteki bütün seçeneklerle (kapalılar da) her dilde `looks` ile karşılaştırılır. Karşılaştırma ötekilerin `short` değerine, adın parantez içi ve dışı parçalarına ve seçeneğin kimliğine de bakar: "Butt weld (BW)" varken "BW" eklenebilseydi, hücreye yazılan ya da yapıştırılan her "BW" sessizce yenisine giderdi. Bu parçalama (`optionNameParts`, `records/model/option-name.ts`) motordadır, web oradan alır. Yeni adın kendi parçaları da ötekilerin **kimliğiyle** karşılaştırılır (hücre metni en son kimlikle arar); yalnız parantez parçası ortak olan iki ad ("Butt weld (shop)", "Butt weld (field)") serbesttir: hücre hangisi olduğunu sorar. Aynı kaydetmede iki adın yer değiştirmesi serbesttir. Pakette zaten benzer duran, dokunulmamış iki ad hata değildir. Çakışan kapalıysa cevap bunu söyler: kişi yenisini eklemez, eskisini açar.
- Kapalı seçeneğin adı değişmez; açılırken değişebilir. Bir seçenek aynı istekte hem kapatılıp hem adlandırılamaz.
- **Kimliği sunucu üretir:** `option_` ve 12 onaltılık hane; istekte kimlik kabul edilmez. `option_31` gibi sıra numarası verilmez: rastgele kimlik geri alınan bir ekleme ile sonrakini karıştırmaz ve "kullanıldı mı" sorusunu kesin yapar.
- **Yeri sondadır:** yeni öğe dizinin sonuna yazılır. Öğelerden biri `order` taşıyorsa yenisi en büyüğünden bir fazlasını alır, hiçbiri taşımıyorsa (`custom` liste) yazılmaz. Kapatma `active: false` yazar, açma anahtarı siler.

### Seçeneğin anıldığı yerler

Yazı araması yapılmaz: `other` yedi listede, `rt` hem yöntem hem test türüdür. Seçeneği kimin andığını, koşuldaki alanı zaten çözen **doğrulayıcı** söyler. `State` yeni bir `optionUses: { where, list, option }[]` toplar; `notes` içine yazılmaz, çünkü onu sahiplik denetimi okur. `optionUses(definition)` (`libs/definition`) tek koşuda bütün listelerin kullanımını verir, seçenek başına yeniden doğrulama yapılmaz (bir koşu 0,15 saniyedir).

| Yer | Bugün doğrulanıyor mu | Not |
| --- | --- | --- |
| Alanın `default` değeri (grup, bağ, tablo sütunu ve arşivdeki alan dahil) | Evet | |
| Grup alanının `only_for` değeri | Evet | Listesi zaten yalnız ad değişikliğine açıktır |
| Bütün koşullar: `is`, `is_not`, `in` | Evet, alan `choice` ise | Kural, akış, gösterge, hazır süzgeç, gruplama, şablon, `visible_when`, `where` |
| Koşulda `contains` ve `shares` | **Hayır** | Çok seçenekli alanda sık geçer |
| Seçenekli hesaplanan (`computed`) alana bakan koşul | **Hayır** | Alanın `options` değeri okunur |
| `settings.x`: ayarın değeri (`text_list` ise her biri); koşulda, kuralın yazdığı değerde ve 3D ölçeğinde | **Hayır** | Yer, onu kullanan yerdir |
| `choice` türündeki ayarın `value` değeri; kuralın `else` ayarındaki `block` ve `warn` | Evet | |
| Hesaplanan alanın `cases` değerleri | Yalnız en üsttekiler | İç içe olanlar da toplanır |
| Kuralın yazdığı değerler: `do.*.to`, `values.*`, `task.values.*` | Evet | |
| 3D katmanın `scale` değerleri (`color_by` alanıyla) | `is`, `is_not`, `in` için evet | |

- Toplama **hata eklemez**: "Hayır" yazan yerlerde eskiden geçen tanım yine geçer, yoksa kurulu projeler `definition_outdated` olurdu. Python doğrulayıcısı kullanım toplamaz, bu yüzden değişmez.
- `libs/engine/src/tables/option-places.ts` şemada seçenek anabilen yerlerin listesidir. `option-places.test.ts`, `schemaPlaces` çıktısının tamamını "seçenek anar" ve "anmaz" diye ikiye ayırır; **şemaya yeni bir yer girerse** ikisinden birine yazılana kadar düşer. "Anar" listesindeki her yer için bir örnek tanım, seçeneğin o yerde bulunduğunu sınar. Aynı testte iki tuzak vardır: aynı kimlikli seçenek başka listede, aynı kimlikli alan aynı türde; ikisi de engel sayılmaz.
- Yerin türünü `kindOf`, adını `keptBy` (sunucuda `removal.ts`) söyler; ikisi yeniden yazılmaz.
- **Kural tablosunun satırında, kuralın aradığı alanda (`rules.*.lookup.match`) yazılı duran seçenek kapatılamaz** (karar 180). Yoksa kapalı sınıftaki izometriye eklenen kaynağın sınıfı boş gelir, kaynak genel satıra düşer ve NDT oranı uyarısız inerdi. Silinmemiş satırlar sayılır; soru sütun sayfasında, özette ve **kilit altında yeniden** sorulur (`checkLocked`), çünkü satır tanımda değil kayıttadır. Yeri tablonun adıyla söylenir: "NDT rules (3 satır)". Kuralın yalnız **verdiği** değer engel değildir.

### Parça A: doğrulayıcı ve hesap (yaklaşık 600 satır)

- **`settings.` ile başlayan varsayılan:** `libs/definition/src/validator/fields.ts` ve `tools/validate.py` her türde `default_is_setting` hatası verir; `choice` alanda yalnız o yazılır, `default_not_in_option_list` ayrıca yazılmaz. Bozma örneği iki dilde ortak listeye girer (`break-cases-checks.ts`, `tools/break_tests.py`), `docs/03` ve karar 0019 "Bilinen sınırlar" güncellenir. Hazır ve yayımlanmış hiçbir pakette yoktur; bir projede varsa o tür bugün zaten yazılamıyordu.
- **`optionUses`** yukarıdaki gibi.
- **`tables/options.ts`:**
  - `optionFacts(definition, { view, field }, compiled)`: `onlyNames`, `limit`, `items` (sırasıyla `id`, `label`, `isOpen`, kapatılmasını engelleyen `places`), `tables` (listeyi sütununda gösteren bütün tablolar; bağlı kaydın sütunu da, yeter ki tablonun `columns` bölümünde olsun; grubu ya da sabit satırı bu listeyle kurulu tablolar da: RT ve UT Weld log'da sütun başlığıdır), `ruleTables` (kuralın bu listeyle **aradığı** kural tabloları: `type`, `label`, `appliesTo`; yalnız verilen liste girmez, çünkü uyarı onda doğru olmazdı). Ad değişince özette söylenen yerler de `places` ile aynıdır; planın etkisinde `renamed[].usedIn` olur. `list` yalnız sunucunun sayımı içindir, cevaba konmaz.
  - `planEditOptions(definition, asked, ids, compiled)`: `asked` `{ view, field, names, added, closed, opened }`; `ids` eklenenler için çağırandan gelir. Yama, ters yama, tanım ve etki döner; sonu `finish`'tir. Hiçbir şey değişmiyorsa `validation_failed` (`options`: `same`).
  - `optionFields(definition, list)`: sayımın soracağı yerler (tür, yol, üst alan mı, grup, bağın ek alanı ya da tablo sütunu mu). Arşivdeki alan sayılmaz: kimse görmüyor.
  - `lookedUpFields(definition, list)`: kural tablolarında kuralın aradığı alanlar; satır sorusu (karar 180) onlara bakar.
- **Ret kodları:** `refusal.ts`, `index.ts` ve onların `apps/api` `outcomes.ts` içindeki satırları bu parçadadır, yoksa sunucu derlenmez. `option_in_use` (`ACTIVATE_FAILURES`) B'dedir. `option_not_closable`, `column_not_removable` gibi ayrı bir ret tipidir (`NotClosable`): yerlerin adını sunucu koyar.
- **`records/read/option-counts.ts`:** `optionCounts(tx, projectId, places, options)`, her seçenek için onu taşıyan **kayıt** sayısı. Aynı kayıtta iki alanda duruyorsa bir sayılır; çöptekiler sayılmaz; hesaplanan alan sayılmaz. Türün kayıtları bir kez okunur; seçenek başına ayrı sayım ve `count(distinct)` yapılmaz. Alanlar `filled-counts.ts` gibi `jsonb_to_record` ile bir kez açılır. Kayıtlar önce taşıdıkları değerlere göre gruplanır, seçenekler her farklı grupta bir kez ayrılır (kayıt başına ayırmaktan dört kat hızlı: dört tür, 100.000 kayıt, 200 seçenek 0,2 ile 0,3 saniye); bağın ek alanı ya da tablo satırı olan türde (kayıt, seçenek) çiftlerinin `union`'ı sayılır. `ruleRows(tx, projectId, lookedUpFields, options)` kural tablosunun satırlarını tür tür sayar.

Testler: `tables/options.test.ts`, `option-places.test.ts`, `option-counts.test.ts`, `outside-random.test.ts` (seçenek düzenlenmiş tanımla), iki doğrulayıcının bozma örnekleri.

### Parça B: göç ve sunucu (yaklaşık 800 satır)

**Göç `0040_option_lists.sql`** (tablo açmaz, kayıt değiştirmez):

- `app_table_options_edited(önce, sonra)`: değişen tek listeyi ve eklenen kimlikleri döndürür; aşağıdakilerden biri tutmazsa satır döndürmez (`invalid_patch`):
  - `option_lists` dışında her şey ve öteki bütün listeler birebir aynıdır; değişen listede yalnız `items` farklıdır;
  - eski öğeler aynı sırada, aynı kimlikle durur, yalnız `label`, `short` ve `active` farklı olabilir. `label` değiştiyse `app_table_label_fits` ölçütünden (0032) geçer ve `short` yoktur; değişmediyse `short` aynıdır. `active` ya yoktur ya `true` ya `false`;
  - yeni öğeler sondadır, kimlikleri `^option_[0-9a-f]{12}$` ve tekrarsızdır, yalnız `id`, `label` ve kuralına uygun `order` taşır; ekleme varsa toplam 200'ü geçmez;
  - en az bir öğe açıktır;
  - liste `repeat_over` ya da `rows.over` ile kullanılıyorsa öğe eklenmemiş ve `active` değişmemiştir.
- `app_option_is_written(p_project_id, p_options text[], p_since)`: `app_column_is_written` ile aynı biçim, aynı bir dakikalık pay ve aynı dizinler (türler geçerli tanımdan). Sürümden sonra yazılmış kayıtların geçmişinde `new_value ?| p_options` mı? Geçmişte değer alan alan yazılır, hep tek metin ya da metin dizisidir; yazı araması yapılmaz. Kimlik rastgele olduğu için bu kesindir; bağın ek alanındaki ve tablo satırındaki değeri de bulur.
- `app_definition_activate_table` 0036'daki gövdesiyle yeniden yazılır: yedinci izinli fark `app_table_options_edited`; geri almada eklenen kimliklerden biri yazılmışsa `option_in_use`. An, geri alınan yamadan değil `added_at` değerinden okunur (§7).
- Veri tabanı, seçeneğin bir kuralda anılıp anılmadığını ve iki adın benzeyip benzemediğini **sormaz**; bunlar sunucunundur (6b-2'deki sınırın aynısı).

**Rotalar** (`projects/tables/options.ts`; ikisi de `roles`, `person` ister, `atOnce` içindedir):

| Rota | Gövde ya da cevap |
| --- | --- |
| `GET .../views/:viewId/columns/:field?person&baseVersionId` (var olan) | `choice` sütunda ek olarak `options: { onlyNames, limit, items: [{ id, label, isOpen, keptBy }], tables, ruleTables }`. `keptBy` öğesi sütununkiyle aynıdır (`kind`, `labels`, `part`); kural tablosunun satırları `{ kind: 'rule_rows', labels, rows }` olarak gelir. Yeni okuma rotası açılmaz. `optionUses` sürüm başına saklanır (tek koşu bütün listeleri verir); kural satırı sorusu saklanmaz |
| `POST .../views/:viewId/columns/options` | `{ id, person, baseVersionId, field, names: [{ option, label }], added: [label], closed: [option], opened: [option], confirmed }`. Dört liste de hep vardır, boş olabilir; her biri en çok 200 öğedir. Bilinmeyen anahtar 400. Gövde sınırı bu rotada 128 KB'dir (`OPTIONS_BODY_LIMIT_BYTES`): olağan 8 KB ile kırk uzun ad birlikte kaydedilemezdi |
| Aynı rota, onaysız | `effect: { kind: 'options', renamed: [{ was, label, filled, usedIn, losesShort }], added: [label], closed: [{ label, filled }], opened: [label], onlyNames, tables, ruleTables, endsInstallUndo }` |
| Aynı rota, onaylı | 201 `applied` (yinelenen istekte 200) |
| `POST .../columns/revert` (var olan) | Değişmez |

**İşlem sırası** `changeTable` akışının aynısıdır (`flow.ts`): eski istek, sürüm, hesap ve doğrulama; onaysızsa sayım ve cevap; onaylıysa kilit, yeniden sorma, yazma, yürürlüğe koyma. Onaylı istek sayım yapmaz. Eklenen seçeneğin kimliği onaysız istekte de üretilir ama cevaba konmaz.

**Özet ile onay arasındaki yarış:** `baseVersionId` yeter, `seen` yoktur. Bir seçeneği anan kural, liste ve sütun tanımdadır; biri değişirse sürüm değişir ve `definition_changed` gelir. Tek istisna kural tablosunun satırlarıdır: kilit altında yeniden sorulur, bu arada yazıldıysa `option_not_closable` gelir. Kayıt sayısı onaya girmez: o arada yazılan kayıt eski adla ya da artık kapalı seçenekle kalır, ikisi de okunur.

**`impact`:** `{ action: 'edit_options', view, type, field, asked: { names, added, closed, opened }, counts: { renamed, added, closed, opened } }`. `closed`, `opened` ve `names` kimliğe göre sıralı saklanır; `added` gönderildiği sırada. Aynı istek, `field` ve `asked` aynıysa aynı istektir. Yazılan adlar günlüğe girmez.

**Yeni eylemin yazılacağı yerler** (web dosyaları C'dedir)**:** `sql.ts` (`told` birleşimi, `fieldOf`), `handlers.ts` (`DONE`, `undoOf`: `isUsed` yalnız eklenen varsa `app_option_is_written` ile), `outcomes.ts` (`ACTIVATE_FAILURES`, `FAILURE_ANSWERS`, `refusalReply`, `TableEffect`), `before-scope.ts`, `input.ts`, `routes.ts`; motorda `refusal.ts` ve `index.ts`; web'de `api/views-client.ts`, `design-state.ts` (`Stage`, `Work`, `Change`, `Done`, `Undo`), `design-run.ts` (`SAVING`, `DONE`), `design-text.ts` (`CHANGE_KEYS`, ret cümleleri), `DesignPanel.tsx`, `ChangeBand.tsx`; `outside.db.test.ts` cevap listesi; yeni göç işlevleri için `db/tests/helpers/exposure.ts`, `helpers/table-change.ts`, `membership-inactive.test.ts`, `project-deleted-paths.test.ts` ve `db/migrations/README.md`; `.claude/rules/tabloyu-duzenle.md` (yolu `003*` yazdığı için göç dosyası da eklenir).

| Ret | Durum | Ne zaman | Ekrandaki cümle |
| --- | --- | --- | --- |
| `validation_failed` | 400 | Ad kuralı (`names.0`, `added.1`: `minLength`, `maxLength`, `pattern`, `type`); kapalı kalan seçeneğe yeni ad (`names.0`: `closed`); tanınmayan seçenek ya da sütun (`enum`); hiç değişiklik yok (`options`: `same`); son açık seçenek (`closed`: `last`); yalnız ad değişen liste (`options`: `only_names`); aynı seçeneğe çelişen iki iş (`options`: `twice`) | Kutunun altında ya da "Seçenekler" başlığının altında |
| `option_name_taken` | 409 | Aynı görünen ad, kısa adı ya da parantez parçası aynı olan ad. `details: { at, isOpen, like }` | "Bu ad “Butt weld (BW)” ile karışır." / "Bu ad kapalı seçeneklerde var. Yenisini eklemek yerine onu açın." |
| `option_not_closable` | 409 | Bir yerde anılan ya da kural tablosunun satırında aranan seçenek. `details: { options: [{ option, keptBy }] }`, hepsi birden | Aşağıdaki "Kapatılamaz" cümlesi |
| `options_full` | 409 | 200 sınırı. `details: { limit }` | "Bir listede en çok 200 seçenek olabilir." |
| `option_in_use` | 409 | Geri alırken eklenen seçenek kullanılmış | "Eklediğiniz seçenek kullanılmış, bu yüzden geri alınmadı. İsterseniz seçeneği kapatın." |
| Var olanlar | | `definition_changed`, `definition_outdated`, `not_latest`, `project_archived`, `conflict`, `person_changed`, `table_change_limit_reached`, `column_rejected`, `invalid_patch` | Bugünkü cümleleri |

**Geri alma:** yalnız geçerli sürümü yazan değişiklikse ve eklenen seçeneklerden hiçbiri bir kayda **bir kez bile** yazılmadıysa (sonradan silinse ya da kayıt çöpte olsa da). Değişikliğin **açtığı** seçenek o arada bir kural tablosunun satırına yazıldıysa da geri alınmaz: geri almak onu kapatırdı (karar 180); kilit altında sorulur, `option_not_closable` gelir, panelde `undo.isKept` doğrudur. Bunun dışında ad, kapatma ve açma verisiz geri döner; birlikte kaydedilenler birlikte geri alınır, parçası alınmaz. Paket kurulumunu geri alma yolu, bu değişiklik ilkse kapanır; özet bugünkü cümleyle söyler (`endsInstallUndo`).

**Dış role sızma:** yeni bilgiler (`options`, etki, sayılar, tablo adları, kapalı seçenekler) yalnız `roles` türündeki rotalardadır. Dış rol, gördüğü sütunun seçeneklerini bugünkü gibi adlarıyla ve `active` değeriyle okur; kapatılan seçenek süzgeçte ve eski kayıtta gerekli olduğu için onda da vardır. Sütunu görmeyen rol seçenekten, eklenen addan ve listeden hiçbir cevapta haber almaz (`outside.db.test.ts`).

**Hız** (karar 0009; 100.000 kayıt, `bench/records --columns` içine eklenir): sütun sayfası, özet ve kaydetme 1 saniyenin altında. Ölçüm dört türde kullanılan ve bütün seçenekleri birden değişen bir listeyle yapılır. Kaydetme hiçbir kayda yazmaz.

Testler: `db/tests/table-options.test.ts`, `projects/tables/options.db.test.ts`, `outside.db.test.ts`, `replies.test.ts`.

### Parça C: ekran (yaklaşık 800 satır)

Dosyalar: `OptionsPart.tsx` (sütun sayfasındaki kutu), `OptionsPage.tsx`, `OptionsEffectPage.tsx`, `options-draft.ts` (saf taslak: `names`, `added`, `closed`, `opened`; ilk haline dönen değişiklik düşer), `messages-options.ts`. Akış `design-run.ts` içindeki tek akıştır (`is: 'options'`); `OptionsEditor.tsx` sütun eklerken kullanılır ve değişmez.

| Yer | İçinde (tr / en) |
| --- | --- |
| **Sütun sayfası** | "Seçenekler" / "Options", açık seçeneklerin adları (ilk 10'u, sonra "ve 5 seçenek daha" / "and 5 more"), "Seçenekleri düzenle" / "Edit options". Sütunun adı değiştirilip kaydedilmediyse düğme önce kapanırken sorulan soruyu sorar |
| **Düzenleme** | Geri bağı sütunun adıdır. Birden çok tabloda kullanılıyorsa: "Bu liste **4 tabloda** kullanılıyor: … Hepsinde birlikte değişir." / "This list is used in **4 tables**: … It changes in all of them." Tek tabloda cümle yazılmaz |
| **Satır** | Ad kutusu ve "Kapat" / "Turn off"; yeni satırda "Çıkar" / "Remove" (yalnız kutuyu kaldırır). "Seçenek ekle" / "Add option" en sona boş kutu açar, Enter de açar; boş kutu gönderilmez. "Kapat"a basılan satır "Kapalı seçenekler" / "Options turned off" altına iner, yazılmış yeni ad eski haline döner; "Aç" / "Turn on" yerine getirir. Kapalı yoksa başlık çizilmez |
| **Not** | "Kapatılan seçenek silinmez: eski kayıtlarda okunur, yeni kayıtta seçilemez." / "An option that is turned off is not deleted: old records still show it, new records cannot use it." |
| **Kapatılamaz** | Düğme soluktur, altında: "Kapatılamaz, şurada kullanılıyor: …" / "It cannot be turned off. It is used in: …" Yer adları `removal-text.ts` işlevlerinden gelir |
| **Son açık** | "En az bir seçenek açık kalmalıdır." / "At least one option must stay on." |
| **Yalnız ad** | "Kapat" ve "Seçenek ekle" çizilmez: "Bu listenin her seçeneği için ayrı bilgi tutuluyor. Burada yalnız adları değişir." / "Separate information is kept for each option of this list. Only the names can be changed here." |
| **Kural uyarısı** | Listenin `ruleTables` değeri boş değilse her yeni satırın altında ve özette bir kez: "Yeni seçeneği yalnız bütün seçeneklere uyan kurallar kapsar. Başka kural gerekiyorsa “NDT rules” tablosuna satır ekleyin." / "Only rules that apply to every option cover the new one. If it needs another rule, add a row to “NDT rules”." |
| **Özet** | "Adı değişenler" / "Renamed": "Area 01 → Tank sahası", "1.204 kayıtta yeni adıyla okunur." / "1,204 records will show the new name."; "Eklenen" / "Added"; "Kapanan" / "Turned off": "810 kayıtta yazılı, orada okunmaya devam eder. Yeni kayıtta seçilemez. İstediğiniz zaman yeniden açabilirsiniz." / "810 records use it and will still show it. New records cannot use it. You can turn it on again at any time."; "Açılan" / "Turned on": "Yeni kayıtta yeniden seçilebilir." / "New records can use it again."; "Değişen tablolar" / "Tables that change"; "Girilmiş hiçbir bilgi silinmez." / "Nothing that was entered is deleted." Adı değişen seçenek bir kuralda, göstergede ya da süzgeçte anılıyorsa: "Şurada da kullanılıyor: …" / "Also used in: …"; kısa adı varsa "Kısa adı (RT) kalkar." / "Its short name (RT) goes." Yalnız adı değişen listede sayı yerine "Sütun başlıklarında yeni adıyla okunur." / "Column headings will show the new name." Sayı 0 ise "Hiçbir kayıtta yazılı değil." / "No record uses it." Boş bölüm çizilmez |
| **Düğmeler** | "Vazgeç", "Devam"; özette "Geri dön", "Herkes için kaydet" / "Save for everybody" |
| **Şerit** | "“Area” sütununun seçenekleri değişti." / "The options of “Area” were changed." ve "Geri al"; eklenen seçenek kullanılmışsa düğme yerine `option_in_use` cümlesi. Açılan seçenek o arada bir kural satırına yazıldıysa (`undo.isKept`, geri almada `option_not_closable`) düğme yerine "Açtığınız seçenek kural tablosunda kullanılıyor, bu yüzden geri alınamaz." / "The option you turned on is used in a rule table, so this cannot be undone."; ikisi birdense eklenenin cümlesi yazılır. Geri alınınca "“Area” sütununun seçenekleri eski haline döndü." / "The options of “Area” are as they were." |

Tanım bu arada değiştiyse özet yenilenir; taslakta artık bulunmayan seçenek düşer ve söylenir. Yazılan kaybolmaz, kapatırken sorulur (`isKept`). Kişinin gördüğü ad ekranın dilindekidir; kutuya dokunulmadıysa öteki dildeki ad değişmez.

**Açık pencereler ve hücreler:**

| Durum | Ne olur |
| --- | --- |
| Açık ekleme, "Değiştir" ve hücreden açma penceresi | **Kilitlenmez.** `window-lock.ts` alanın `options` dizisini karşılaştırmaya katmaz (`short` da bununla düşer) ve cümlenin (`reads_as`, `sentence.ts`) `names` dizisini de katmaz; test NDT rules formuyla yapılır; pencere yeni adları ve seçenekleri gösterir. Bugün eklenen ya da kapanan her seçenek pencereyi kilitlerdi |
| Pencerede ya da kuyrukta seçilmiş duran, arada kapanan seçenek | Seçili görünür; kaydederken `inactive_option` gelir: "Bu seçenek artık kullanılmıyor." Pencerede düzeltilir, hücrede "kaydedilmedi" listesine düşer |
| Pencerede seçilmiş seçeneğin adı değişirse | Kimlik aynı kalır; alanın altında "Bu seçeneğin adı değişti: Area 01 → Tank sahası" / "This option has a new name: Area 01 → Tank sahası" yazar. İki ad yer değiştirdiyse kişi yanlış bölgeyi sessizce kaydetmez |
| Geri alınan eklemeden sonra seçili kalan seçenek | Kutu boş görünür, "Seçtiğiniz seçenek geri alındı." / "The option you chose was taken back." yazar; kaydederken `unknown_option` |
| Kapalı seçenekli eski kaydın başka alanını düzenleme | Serbest; seçenek yerinde kalır. Başka seçeneğe geçince geri dönülemez |
| Çok seçenekli alanda kapalı olan bir değer | Ötekiler eklenip çıkarılırken kalır, çıkarılırsa geri konamaz |
| Yeni satıra önceki satırdan ya da bağlı kayıttan taşınan (`new_row.carry`) kapalı seçenek | **Taşınmaz, hücre boş kalır** (karar 179). Yoksa kapalı bölgedeki izometriye eklenen her kaynak kaydedilemezdi |
| Kopyalayıp yapıştırma | Kapalı seçeneğin adı yapıştırılınca bugünkü gibi `inactive_option`; hücrede zaten varsa kabul edilir |
| Süzgeç | Kapalı seçenek "kullanılmıyor" notuyla süzgeçte durur (bugünkü davranış) |
| Ctrl+Z ile kapalı seçeneğe dönme | "Kaydedilmedi" listesine düşer; işlemin geri alınması (sunucuda) kapalı seçeneği geri koyar (karar 0019) |

Testler: `options-draft.test.ts`, `options-run.test.ts`, `options-pages.test.tsx`, `window-lock` ve `cell-writes` testleri, tarayıcıda `e2e/tests/table-options.spec.ts`.

### 6b-4'ün kabul ölçütleri

- [x] **K54** Ad değişir, seçenek eklenir, kapatılır ve açılır; dördü tek kaydetmede birlikte gider. Onaysız istek hiçbir şey yazmaz; aynı istek iki kez uygulanmaz. (`options.db.test.ts`, `db/tests/table-options.test.ts`, `options-run.test.ts`, `e2e/tests/table-options.spec.ts`)
- [x] **K55** Yeni seçenek hücrede, formda ve süzgeçte listenin sonundadır; kapatılıp açılan yerine döner. (hücre ve süzgeç `e2e/tests/table-options.spec.ts`; form `modules/table-renewed.test.tsx`)
- [x] **K56** Kapalı seçenek eski kayıtta adıyla okunur, kaydın başka alanı düzenlenince kalır; yeni kayıtta, başka hücrede ve elle atılmış istekte seçilemez. (`options.db.test.ts`, `e2e/tests/table-options.spec.ts`)
- [x] **K57** Seçeneğin anıldığı her yer türü için bir ret testi vardır; ret bütün yerleri adıyla söyler. Kural tablosunda kuralın aradığı alanda yazılı seçenek kapatılamaz, onay beklerken yazılsa da (karar 180). Şemaya yeni yer girince test düşer. (`tests/tables/option-places.test.ts`, `options.db.test.ts`)
- [x] **K58** Başka listedeki aynı kimlik ve aynı adlı alan seçeneğin kapatılmasını engellemez. (motorun `tests/tables/option-places.test.ts` ve `options.test.ts` testleri)
- [x] **K59** Liste kullanan bütün tablolarda birlikte değişir; özet bu tabloları ve her seçenek için doğru kayıt sayısını yazar (çok seçenekli, grup, bağ ve tablo içindeki alan; iki alanda duran kayıt bir kez). (`options.db.test.ts`, `e2e/tests/table-options.spec.ts`)
- [x] **K60** Üstünde alan grubu ya da sabit satırlı tablo kurulu listenin yalnız adları değişir; ötekiler sunucuda ve veri tabanında reddedilir. (`tests/tables/options.test.ts`, `options.db.test.ts`, `db/tests/table-options.test.ts`)
- [x] **K61** Son açık seçenek kapatılamaz; 200 sınırı yalnız eklemeyi durdurur. (`tests/tables/options.test.ts`, `options.db.test.ts`, `db/tests/table-options.test.ts`)
- [x] **K62** Açık ya da kapalı bir seçenekle aynı görünen ad reddedilir; iki ad aynı kaydetmede yer değiştirebilir. "Butt weld (BW)" varken "BW" ve "Butt weld" eklenemez. Dokunulmayan seçeneğin iki dildeki adı değişmez; adı değişenin `short` değeri kalmaz. (`tests/tables/options.test.ts`, `ready-options.test.ts`)
- [x] **K63** Kendi yazılan liste aynı yoldan düzenlenir, adı hiçbir cevapta geçmez, seçilecek listelerde yine çıkmaz. (`tests/tables/options.test.ts`, `options.db.test.ts`)
- [x] **K64** Kural tablosunda kullanılan listeye eklenince uyarı satırın altında ve özette görünür. (`options-pages.test.tsx`; satırın altı ayrıca `e2e/tests/table-options.spec.ts`)
- [x] **K65** Sütunu görmeyen rol değişiklikten hiçbir cevapta haber almaz. Rolleri değiştiremeyen kişi iki rotada da reddedilir. (`outside.db.test.ts`, `options.db.test.ts`)
- [x] **K66** Özetten sonra tanım değiştiyse kaydedilmez, özet yenilenir ve yazılan durur. (`options.db.test.ts`, `options-run.test.ts`)
- [x] **K67** Geri alma, eklenen seçenek hiç yazılmadıysa dört değişikliği birlikte alır; yazıldıysa `option_in_use` (değer silinse, kayıt çöpte olsa, bağın ek alanında dursa da; geri alma beklerken yazılırsa da). (`options.db.test.ts`, `db/tests/table-options.test.ts`)
- [x] **K68** Göç işlevi tarifin dışındaki her farkı `invalid_patch` ile geri çevirir: iki liste, silinen ya da yeri değişen öğe, değişen kimlik, `color` ya da `order`, ortaya eklenen öğe, listenin adı, başka bölümde fark. (`db/tests/table-options.test.ts`)
- [x] **K69** `settings.` ile başlayan varsayılanı iki doğrulayıcı da reddeder; hazır ve yayımlanmış bütün paketler geçmeyi sürdürür. (`tools/break_tests.py`, `check:packages`)
- [x] **K70** Açık pencere kilitlenmez ve yeni seçenekleri gösterir; kapalı seçenek yeni satıra taşınmaz. (`modules/window-lock.test.tsx`, `table-renewed.test.tsx`, `new-rows-given.test.tsx`)
- [x] **K71** Hiçbir kayıt, rol, hak ve başka liste değişmez. (`options.db.test.ts`, `db/tests/table-options.test.ts`)
- [x] **K72** Ekran klavyeyle ve telefonda (375) kullanılır; basınca panel 0,2 saniyede tepki verir; sayfanın cevabı, özet ve kaydetme 1 saniyenin altındadır (100.000 kayıt). (`e2e/tests/table-options.spec.ts`; basınca tepki en çok 24 ms, 193 seçenekle, 30 Aralık 2026; 100.000 kayıtta sunucu en çok 475 ms, `bench/records --columns`)

**Bozma testleri:** `contains` ya da `settings.` değeri toplanmazsa K57; kullanım yazı aramasıyla bulunursa K58; kural satırı kilit altında sorulmazsa K57; ad kısa adla karşılaştırılmazsa K62; sayım alan başına toplanırsa K59; göç `repeat_over` sormazsa K60; kapalı ad karşılaştırmadan çıkarsa ve `short` silinmezse K62; `active` yalnız `false` yapılıp kullanım sorulmazsa K57; `app_option_is_written` yalnız kaydın bugünkü değerine bakarsa K67; `options` pencere karşılaştırmasına girerse K70; `asked` aynılıktan çıkarsa K54 düşmelidir.

### 6b-4'ün deneme senaryosu

1. Weld log'da "Sütunlar", "Tabloyu düzenle", "Area", "Seçenekleri düzenle". Area 01'in adını "Tank sahası" yapın, "Boru köprüsü" ekleyin, Area 03'ü kapatın. "Devam".
2. Özetteki kayıt sayılarını ve tabloları okuyun, "Herkes için kaydet".
3. Weld log ve Isometrics'te Area 01 artık "Tank sahası"dır; Area 03 yazılı eski kayıt aynen okunur, yeni satırda Area 03 seçilemez, "Boru köprüsü" en sondadır.
4. Aynı yoldan Area 03'ü açın: yeniden seçilir.
5. "Weld type" sütununda "Seçenekleri düzenle": BW ve GW kapatılamaz, nerede kullanıldığı yazar. "Piping class"ta NDT rules'ta yazılı bir sınıf da kapatılamaz. "Lap weld" ekleyince kural uyarısını okuyun, sonra vazgeçin.
6. "Boru köprüsü"nü bir kaynağa yazmadan önce son değişikliği "Geri al" ile deneyin; yazdıktan sonra geri alınamadığını görün.

### 6b-4'ün ayrılıkları

Taslaktan ya da §9'un ilk halinden ayrılan yerler:

- Kural uyarısı "Hiçbir kurala kendiliğinden girmez" demez: ölçütü boş bırakılmış kural satırı ("All") her seçeneği, yenisini de kapsar.
- "Kapatılamaz, aynı iki kural kullanıyor" kısaltması yapılmaz; her satır kendi yerlerini yazar.
- Taslaktaki Weld type tabloları örnekti; gerçek liste beş tablodadır (Weld log, Fit-up inspection, Weld inspection, Extracted welds, NDT rules). Butt weld'i iki kuraldan başka bir gösterge de kullanır.
- "Yeni liste" 6b-3'te sütun eklerken yapıldı, burada ayrıca yoktur.
- Kullanıldığı yerler sütun kaldırmadaki gibi alt alta listelenir, tek cümlede değil.
- Son açık seçenek "Kapat"a basınca değil "Devam"a basınca söylenir: kişi önce kapatıp sonra yenisini yazabilir.
- Sayfa açılınca hiçbir kutu seçilmez: seçilseydi ilk tuş ilk seçeneğin adının üstüne yazardı.
- Birden çok satır yapıştırılınca yeni seçeneğin kutusunda her satır ayrı seçenek olur; var olan seçeneğin kutusuna yalnız ilk satır yazılır.

### 6b-4'ün bilinen sınırları

- Sütunu olmayan listeler (ret nedenleri, kontrol ayarları) buradan düzenlenemez.
- Ad değişince iki dilde aynı yazılır; pakette iki dilde ayrı olan ad eşitlenir. Kısa adı olan seçenek formda da uzun adıyla görünür.
- Yanlış eklenip kullanılmış seçenek silinemez, kapatılır; kapalı da 200 sınırına sayılır.
- Çöpteki kural satırı seçeneğin kapatılmasını engellemez; satır (ya da satırdaki bir değişikliğin geri alınması) sonradan geri dönerse kapalı seçeneği arar ve yeni kayıt o seçeneği taşımadığı için genel satıra düşer.
- Kapalı seçeneği **veren** kural satırı değeri sessizce yazmaz (`checkValue`); hazır kurallar yalnız sayı verir.
- Koşulda `alan.label` ile seçeneğin **adına** bakan yer, ad değişince tutmaz olur; hazır pakette yoktur.
- Yayımdan önce açılmış sekmede panel, seçenek değişikliğinin cevabını okuyamaz; sayfa yenilenince düzelir.
- `today` yazılmış ya da türüne uymayan varsayılan (sayı alanında metin gibi) doğrulayıcıdan yine geçer ve o türü yazılamaz yapar (karar 0019). Bu parça yalnız `settings.` yazımını kapatır.
- İlk seçenek değişikliğinden sonra eski sunucuya dönülmez: eski sunucu `edit_options` eylemini okuyamaz.

## 6b-5'in tarifi (31 Aralık 2026)

Proje sahibi yedi taslak resmi onayladı (kararlar 181 ile 183). Üç parça, her biri ayrı PR: A motor ve doğrulayıcı, B göç ve sunucu, C ekran. A ile B'de ekranda bir şey değişmez. Girilmiş kaynakçılara en yakın iş budur: A ile B'nin tasarımı ve kodu birer kez, C bir kez denetlenir. Tasarım denetlendi (31 Aralık 2026): ciddi bulgu yok, on bir küçük bulgu aşağıya işlendi. Motor yalnız "yer" (`slots` taşıyan bağ) ve "grup" (`field_groups`) bilir; kaynakçı ve taraf paketin sözcüğüdür (kural 1).

### 6b-5 ne yapar

- **Yerler:** `slots` taşıyan alanın yerlerinin üst başlığı ve adı değişir, sona yeni yer eklenir, son yer hiç yazılmadıysa kalkar. Tek kaydetme, tek geri alma.
- **Grup:** tekrarlanan gruba alan eklenir, grubun her öğesinde belirir.
- **Olmayanlar:** yerlerin numarasını değiştirmek, iki yeri birleştirmek, aradaki yeri kaldırmak, bağlı değerleri başka yere taşımak, düz alana yer vermek ya da yerleri kaldırmak (docs/03), grup öğesinin adı (seçenek listesidir), gruba eklenen alanın adını değiştirmek, seçeneklerini düzenlemek ve doluyken kaldırmak (karar 183; bekleme listesi), yeni yer için içe aktarma başlığı.

### Yerin kimliği numarasıdır

- Bağ `record_link.position` ile bir numarada durur, geçmiş ve geri alma da o numarayla konuşur. **Hiçbir değişiklik numarayı değiştirmez ve hiçbir bağa yazmaz.** Tablodaki sıra `columns`, başlık `slot_labels` işidir.
- **Bir kez yazılmış yer kalkmaz**, sonradan boşaltılsa ve kayıt çöpte olsa da. Kalksa numarası sonra eklenen yere geçerdi: geçmiş eski kaynakçıyı yeni başlığın altında gösterir, eski işlemin geri alınması onu oraya yazardı. Karar 135'in "dolu yer kalkmaz" sözünden sıkıdır, onu kapsar.
- Yerli bağ başka yere taşınmaz: `slotsSet` eskisini kapatır, yenisini açar. Bu yüzden "bu yere yazıldı mı" sorusu, silinmiş bağları da sayarak `record_link` üzerinden kesin sorulur; geçmiş taranmaz. Bir test, yerli bağın `position` değerinin hiçbir yazmada ve geri almada değişmediğini korur.
- Kalkan yerin adı ortak düzenin (`layout.order`, `layout.hidden`) ve kartın düzeninin (`card_layout`: başlıkların `fields` listesi ve `hidden`) içinden de silinir: kalırsa aynı numarayla sonra eklenen yer gizli doğardı. Kişisel düzende kalabilir (bilinen sınır).

### Ad ve üst başlık

- Ad `labelProblem` ölçütünden geçer ve zorunludur. Üst başlık boş olabilir (yer tek satır başlık taşır), doluysa aynı ölçütten geçer. İkisi projenin bütün dillerine yazılır; dokunulmayan yer gönderilmez, iki dildeki adları olduğu gibi durur. Yalnız değişen kutu gönderilir: gönderilmeyen `group` ya da `label` iki dilde de aynı kalır.
- Yazılan üst başlık, sonuçta kalan başka bir yerin başlığıyla herhangi bir dilde aynı görünüyorsa (`looks`) o yerin **iki dildeki başlığı birlikte** alınır. Yoksa Türkçede aynı, İngilizcede farklı iki başlık olur ve `slot_groups_differ` kaydetmeyi reddederdi. Aynı kaydetmede birkaç yerin başlığı aynı yazıldıysa hepsi aynı değeri alır; karşılaştırma, bu istekte **değişmeyen** yerlerin başlıklarıyladır.
- `slot_labels` yazılmamış alanda ilk değişiklik bütün yerlerin bugünkü adını (`placeNames`) yazar.
- Sonuçtaki birleşik adlar ("Root, Welder 1") her dilde birbirinden farklı görünür. Kayıt türünün öteki sütunlarıyla `takenBeside` gibi karşılaştırılır, ama aynı alanın **bütün** yer sütunları (bağın ötesinden okuyanlar da) karşılaştırmadan çıkar: `readsField` onları tanımaz ve ad değiş tokuşu reddedilirdi. İki yerin adı aynı kaydetmede yer değiştirebilir.
- **`slot_group_split` kalkar** (iki doğrulayıcıda da): aynı başlıklı yerlerin numarası yan yana olmak zorunda değildir. Yoksa yeni yer hep sona geldiği için Root'a üçüncü kaynakçı eklenemezdi. Tablo üst başlığı zaten yan yana duran **sütunlara** çizer; aynı grup araya başka sütun girince iki kez yazılır. Yan yana olmaya dayanan tek yer kartın başlığıdır (`card/FieldBoxes.tsx`, `key={id}`): anahtara sırası eklenir. "Yan yana durur" sözü şemadan (`slot_label`), `column-names.ts` yorumundan ve docs/03'ten çıkar. "Sıra ve görünüm"de aynı adlı iki blok, içindeki yerlerin adıyla ayrılır. `slot_groups_differ` komşu yerler yerine **bütün yer çiftlerine** bakar.

### Sıra

- Yeni yerin sütunu, kişinin seçtiği sütunun sağına yazılır (`columns`), yalnız durulan tabloda. Kart, yerleri türün ilk tablosundaki sütun sırasıyla gösterir (`cards/compile.ts`; gruptaki `namesInTable` gibi), tabloda olmayan yer numara sırasıyla sona gelir. Başlık değişince ya da yer eklenince blokların komşuluğu değişebilir (`arrange/blocks.ts`): etki, **yeni tanım derlendikten sonraki gerçek sıradan** yazılır. `added[].after` yerin gerçekten sağında durduğu sütundur; başka sütunların yeri değiştiyse `moved` onları söyler.
- Grubun alanlarının sırası kimliktendir (`groupColumns`, saklanan tanımda anahtar sırası yoktur); `field_…` kimlikli yeni alan ortaya düşerdi. `field_common` yeni bir `order` (tam sayı, en az 1) alır: yalnız `custom` taşıyan ve grubun içinde duran alanda yazılabilir, başka yerde iki doğrulayıcı reddeder (`order_not_in_group`), pakette `custom` gibi yazılamaz. `groupColumns` önce bugünkülerini, sonra `order` taşıyanları sırasıyla verir. Yeni alan gruptaki en büyüğünden bir fazlasını alır. `order` taşıyan ve düzende adı geçmeyen grup sütunu, bir öncekinin değil **öğesinin son sütununun** sağına konur; ortak ve kişisel düzende aynı işlev (`arrange/`). Kartın sırası da (`cards/compile.ts`) `order` okur. Test, alanları alfabeden başka sırada olan düzenle yapılır.

### Kim görür, kim yazar

- **Yeni yer:** yetki alanın bütünündedir (docs/03); yeni bir hak doğmaz, hiçbir rol değişmez. Dış rol da bugün gördüğü bağın yeni yerini görür; özet bunu söyler.
- **Gruba eklenen alan** §4 ve 6b-3 gibidir: dış rolde gizli başlar, eklerken açılabilir. Rol listelerine `grup.alan` yazılır. Rol listesinde grubun bütünü yazılıysa ne olduğu `effective.ts` ile aynı okunur: iç rolün `visible_fields` listesi grubun kendisini taşıyorsa alan ayrıca yazılmaz; dış rolde `hidden_fields` satırı yine yazılır. Dış rol için dört durum sınanır: grubun bütünü `visible_fields`, `hidden_fields`, `readonly_fields` içinde ve hiçbirinde.

### Hangi gruba alan eklenir

- Grubun içinde `computed` ya da `rollup` alan, programın yazdığı ya da bir kuralın yazdığı (`do.set` ve kuraldan dolan) alan varsa eklenemez (`group_not_open`): NDT grubu böyledir. Kural tablosunun grubu da (NDT rules `rates`) kapalıdır: her öğe için sütun açılır, hiçbir kural okumazdı. Side 1 ile Side 2'nin grubu açıktır. Ölçüt motorda tek işlevdedir ve hazır paketlerdeki bütün gruplar için beklenen cevap testte elle yazılıdır.
- Yedi tür de açıktır, ad ve tür kuralları `parseNewColumn` ile aynıdır, `after` istenmez. Ad, grubun öteki alanlarıyla ve birleşik adlarla ("Side 1, Certificate no") karşılaştırılır.
- Grubu gösteren **her** tabloda ve formda belirir; 180 sütun sınırı bu tabloların hepsinde sorulur. Durulan tablonun `filters` listesine öğe başına bir yol eklenir (`side_1.field_…`).

### Parça A: doğrulayıcı ve hesap (yaklaşık 700 satır)

- Şema (`order`), üretilen tipler, iki doğrulayıcı, bozma örnekleri, docs/03; `slot_group_split` örnekleri artık geçen örnektir.
- `tables/slot-places.ts`: `placeFacts(definition, { view, field }, compiled)` (`limit`, `items`: numara, başlık, ad, sütunu bu tabloda var mı, kaldırılmasını engelleyen yerler) ve `planEditPlaces(definition, asked, compiled)`. `asked`: `{ view, field, names: [{ place, group?, label? }], added: [{ group, label, after }], removesLast }`. Yama, ters yama, tanım, etki; sonu `finish`.
  - Ekleme `max` ile `slot_labels`'ı birlikte büyütür, en çok 12 (`MAX_PLACES`; `places_full`). 12'yi aşmış hazır tanımda ad değişir, ekleme reddedilir. `after` durulan tablonun var olan sütunudur; aynı sütunun sağına birkaç yer gönderildiyse istekteki sırayla dizilir.
  - Kaldırma yalnız son yerde ve en az iki yer varken; aynı istekte ekleme varsa reddedilir. Son yer `columns`, `extensions.*.fields`, `imports.*.columns`, `layout` ve `card_layout` içinden silinir (hazır pakette "WELDER 4" başlığı onu anar); başka bir yerde (dondurma, sıralama, süzgeç, kırılım, şablon, form, matris, bekleyen iş) anılıyorsa `place_not_removable` yerin adıyla söyler (`keptBy`). Görünen son sütun kalkamaz. İçe aktarma başlığı silindiyse etki bunu söyler.
- `tables/group-field.ts`: `groupFacts` ve `planAddGroupField`; tür, liste, rol ve açma hesabı `column.ts`, `choice-lists.ts` ve `open.ts` işlevleridir, kopyalanmaz.
- `designColumns` yerli sütunda alanı (`places: 'welders'`), grup başlığında grubu ve açık olup olmadığını söyler. `ownColumns` değişmez.
- `records/read/place-counts.ts`: `placeCounts` (yer başına dolu kayıt; çöptekiler sayılmaz) ve `placesWritten` (bir kez bile yazılmış yerler; çöpteki kayıt ve silinmiş bağ dahil).
- Ret tipleri ve `outcomes.ts` satırları bu parçadadır, yoksa sunucu derlenmez.

### Parça B: göç ve sunucu (yaklaşık 800 satır)

**Göç `0041_places_and_group_fields.sql`** (tablo açmaz, kayıt değiştirmez; gerekirse yalnız dizin):

- `app_table_places_edited(önce, sonra)`: tek türün tek `slots` alanında yalnız `max` ve `slot_labels` farklıdır. Alanın türü, hedefi, `slots`, `many`, `through` ve adı aynıdır. `max` = ad sayısı. Büyüdüyse (en çok 12) o alanın yalnız yeni numaraları birer kez aynı türün tek bir tablosunun `columns` listesine girmiştir; ötekilerin sırası aynıdır. Bir küçüldüyse yalnız eski son numara (`alan[n]`, tam eşitlik) çıkmıştır: `columns`, `extensions.*.fields` ve `layout` yalnız `record_type` değeri bu tür olan tablolarda, `imports.*.columns` yalnız bu türün içe aktarmasında, `card_layout` yalnız bu türde. `layout.id` değişmez; boşalan `extensions` ve `columns` için 0033'teki kural geçerlidir. Hiç fark yoksa satır dönmez. Hem büyüyüp hem küçülemez. Her ad `app_table_label_fits` ölçütünden geçer; başka her fark satır döndürmez. **Veri tabanı ad değişikliği ile listeyi kaydırmayı ayıramaz** (yerin kimliği sırasıdır): korumayı sunucu verir. İstek yalnız numarayla ad söyler, bütün liste gönderilmez; özet, değişen her dolu yeri eski adı, yeni adı ve sayısıyla yazar.
- `app_place_is_written(p_project_id, p_type, p_field, p_places int[])`: o numaralarda, silinmiş olsa da, bir bağ var mı (`record_link`, kaydın türüyle). Güvenlik biçimi `app_column_is_written` gibidir.
- `app_table_added_field` gruptaki alanı da tanır ve `type` ile **yolu** (`alan` ya da `grup.alan`) döndürür: rol listelerinde bu yol aranır; grupta `columns` değişmez, `filters` yalnız bir tabloda ve yalnız `<grubun öğesi>.<alan>` yollarını en çok birer kez alır (tabloda sütunu olmayan öğenin yolu yazılmaz), alanın `order` değeri gruptaki en büyükten bir fazladır. "Rol görüyor mu" sorusu (`app_role_sees_field`) grup yolunda grubun adına da bakar; bugün yalnız tam eşitliği bilir. Grubun kapalı olduğu (`group_not_open`) veri tabanında sorulmaz, sunucunundur; ama hesaplanan alan içeren gruba ekleme reddedilir.
- `app_definition_activate_table`: sekizinci izinli fark. **Kaldırma uygulanırken** ve **eklemenin geri alınmasında** kalkan numaralar yazılmışsa `place_in_use`. Gruptaki alanın geri alınması `column_in_use` ile sorulur; `record_change.path` grupta `grup.alan` yazar (`change-path.ts`), bunu bir test korur.

**Rotalar** (`roles`, `person`, `atOnce`; akış `flow.ts`):

| Rota | Gövde ya da cevap |
| --- | --- |
| `GET .../columns/:field` (var olan) | `:field` yerli alanın kendi adıdır (`welders`; `designColumns` onu `places` ile söyler). Ek olarak `places: { limit, items: [{ place, group, label, name, isInTable, filled, isWritten, keptBy }] }`; `removal` hep kapalıdır |
| `POST .../views/:viewId/columns/places` | `{ id, person, baseVersionId, field, names, added, removesLast, confirmed }`; bilinmeyen anahtar 400 |
| Onaysız | `effect: { kind: 'places', renamed: [{ was, name, filled, imports }], added: [{ name, after }], removed: { name, imports } ya da null, moved: [ad], sees, writes, tables, endsInstallUndo }` |
| `POST .../views/:viewId/groups/:group/fields` | Sütun eklemenin gövdesi, `after` yok; `open` yalnız onayda. Etki `added` gibi, ek olarak `names` (öğe başına birleşik ad) ve `tables` |
| `POST .../columns/revert` | Değişmez |

- **`impact`:** `{ action: 'edit_places', view, type, field, asked, counts }` ve `add_column` (yol `grup.alan`). Panelin geri alma satırında (`undo.is`) `places` ve `add`. Gruba eklenen alanda satır `isInGroup: true` taşır: panel dolu sütunu adından bulup "Sütunu kaldır" önerir, aynı adlı düz bir sütun varsa yanlış sütunu gösterirdi; grup alanı doluyken kaldırılmaz (karar 183), yalnız gizlenir. Yazılan adlar günlüğe girmez. Yeni eylemin yazılacağı yerler 6b-4'teki listedir.
- **Yarış:** kaldırma, özetten sonra yere yazıldıysa kilit altında yeniden sorulur ve `place_in_use` gelir (kilit altında kimse kayıt yazamaz). Eski tanımla yola çıkan yazma, kalkan numarada `slot_out_of_range` alır. Ad değişirken yazılan kaynakçı numarasındaki yerde kalır.
- **Retler:** `validation_failed` (`names.0.label`, `added.1.group` … `minLength`, `maxLength`, `pattern`, `enum`; `places`: `same`, `last`, `twice`), `column_name_taken`, `places_full`, `place_not_removable`, `place_in_use`, `group_not_open`, `table_full` ve var olanlar.
- **Geri alma:** eklenen yer ya da alan bir kez bile yazılmadıysa bütünü geri döner; yazıldıysa ret gelir ve ad da geri alınmaz (parçası alınmaz). Kaldırmanın geri alınması yeri, adı, sütunu ve içe aktarma başlığını geri koyar.
- **Dış role sızma:** yeni bilgiler yalnız `roles` rotalarındadır. Gruptaki kapalı alan hiçbir cevapta geçmez: `outside.db.test.ts` hiç olmayan alanla karşılaştırır; `outside-random.test.ts` grup alanı da ekler.
- **Hız** (100.000 kayıt, 200.000 bağ): sayfa, özet, kaydetme 1 saniyenin altında (`bench/records --columns`). Silinmiş bağları da sayan sorunun uygun dizini yoktur: ölçüm **hiç yazılmamış** yeri sorar ve kilit altındaki süreyi ayrı yazar; 0,3 saniyeyi geçerse göçe `(project_id, field, position)` dizini eklenir.

### Parça C: ekran (yaklaşık 700 satır)

Taslak resimler geçerlidir. Panelin metni motorundur: "kaynak" yerine "kayıt" yazar, kaynakçıya özel cümle kurulmaz. Akış `design-run.ts` içindeki tek akıştır; dosyalar `PlacesPage.tsx`, `PlacesEffectPage.tsx`, `places-draft.ts`, `messages-places.ts`; grup için `ColumnForm.tsx` ile haklar sayfası yeniden kullanılır.

| Yer | İçinde |
| --- | --- |
| **Liste** | "Root, Welder 1" gibi her satır aynı sayfayı açar: alanın adı ve "yerler". Grup başlığı "Side 1 ve Side 2'ye sütun ekle" düğmeli sayfayı açar; kapalı grupta "Bu gruba sütun eklenemez: içinde programın yazdığı bilgiler var." |
| **Yer satırı** | "Üst başlık" ve "Adı" kutuları; altında "2.399 kayıtta dolu" ya da "Hiçbir kayıtta dolu değil". Satırlar tablodaki sıradadır. Var olan başlıklar kutuya öneri olarak gelir |
| **Yeni yer** | "Yer ekle"; "Tablodaki yeri" (varsayılan: aynı başlıklı son sütunun, yoksa son yerin sağı; kişi seçtiyse başlık değişince oynamaz); "Çıkar" |
| **Kaldır** | Yalnız son numaralı yerde. Dolu: "Kaldırılamaz: 412 kayıtta dolu."; yalnız geçmişte: "Kaldırılamaz: buraya daha önce yazılmış, geçmişte duruyor."; anılan: yerin adı. Yanında "Sıra ve görünüm"den gizleme önerisi |
| **Özet** | Adı değişenler: "Root, Welder 1 → Fill, Welder 1: 2.399 kayıtta bu yere yazılanlar artık yeni adın altında görünür."; yalnız üst başlığı aynı değişen yerler tek satırda. Adı değişen ya da kalkan yerin içe aktarma başlığını sunucu verir ama ekran yazmaz (Excel yükleme daha yok; bekleme listesi); `moved` doluysa "Şu sütunların yeri de değişir: …". Eklenen, kaldırılan, kim görür ve yazar, "Buraya yazılan, öteki yerlere yazılanlar gibi sayılır.", "Girilmiş hiçbir bilgi silinmez ve yer değiştirmez." |

- **Bekleyen yazma:** ekleme ve "Değiştir" penceresinde yer kutusu yoktur; yer hücrede, yeni satırda ve kartta yazılır. Bekleyen hücre yazıldığı andaki adı taşır (`PendingCell.heading`). Bu ad bugünkünden farklıysa yazma **kendiliğinden gönderilmez**: "Bu yerin adı değişti: Root, Welder 1 → Cap, Welder 1" yazar, kişi "Yine de kaydet" ya da "Sil" der. Açık hücrede, yeni satır taslağında, "kaydedilmedi" listesinde ve kartta aynıdır. Yoksa iki ad yer değiştirince kaynakçı sessizce yanlış yere yazılırdı; kalkıp başka adla yeniden eklenen numara da böyle korunur. **Sunucu da karşılaştırır:** sayfa tabloyu henüz yeniden okumadıysa değişikliği bilmez; bu yüzden istek yerin yazıldığı andaki adını da söyler (`set: [{ slot, id, name }]`, iki dilde, isteğe bağlı; boşaltırken de). Sunucu yazmanın gördüğü tanımla karşılaştırır, ortak dillerden biri farklıysa hiçbir şey yazmaz ve `place_renamed` der. Web bunu aynı soruya çevirir, tabloyu yeniden okur; "Yine de kaydet" yeni ad ekrana gelince çıkar. Cevabı kaybolan yeni satırda sorulan yerler her yeni adda yeniden hesaplanır: kişi yalnız okuduğu yeri onaylar; "Yine de kaydet" soruda yazmayan yere geçmez, o yer ayrıca sorulur. Geri alma numarayla ve geçmişle çalışır, adı sormaz ("6b-5'in bilinen sınırları").
- **Kalkan yere yazılmış yeni satır:** `gone-cells.ts` `slot_out_of_range` kodunu da tanır; yalnız o hücre "kaydedilmedi" listesine düşer, satır ötekilerle gider.
- **Açık pencere** ad değişince kilitlenmez ve yeni adı yazar; yer eklenip kalkınca formu değişen pencere bugünkü gibi kilitlenir.
- Kişisel düzen, süzgeç ve sıralama numarayla durduğu için ad değişince bozulmaz.

### 6b-5'in kabul ölçütleri

- [x] **K73** Yerin adı ve üst başlığı değişir; hiçbir kaydın verisi, bağı, `position` değeri, sürüm numarası ve geçmişi değişmez. (`tests/tables/slot-places.test.ts`, `places.db.test.ts`, `tests/db/slot-places.db.test.ts`)
- [x] **K74** Özet, değişen her yer için doğru kayıt sayısını yazar; çöptekiler sayılmaz. Adlar listede kaydırılırsa her dolu yer özette satır satır görünür; yeri değişen öteki sütunlar söylenir. (`tests/tables/slot-places.test.ts`, `places.db.test.ts`, `tests/db/slot-places.db.test.ts`, `places-pages.test.tsx`, `e2e/tests/table-places.spec.ts`)
- [ ] **K75** Yeni yer sona eklenir, seçilen sütunun sağında (blok onu başka yere götürüyorsa özet gerçek yerini söyler) ve kartta aynı sırada görünür, bütün kayıtlarda boştur; "Root" yazılınca Root'un üçüncü sütunu olur. Birkaç yer tek kaydetmede eklenir. Hücreden, yapıştırarak ve karttan yazılır. (Yapıştırma dışında sınandı: `tests/tables/slot-places.test.ts`, `ready-places.test.ts`, `places.db.test.ts`, `e2e/tests/table-places.spec.ts`. Yapıştırarak yazma programda henüz açık değildir.)
- [x] **K76** 12 sınırı yalnız eklemeyi durdurur; 180 sütun sınırı sorulur. (`tests/tables/slot-places.test.ts`, `places.db.test.ts`, `places-pages.test.tsx`)
- [x] **K77** Yalnız son yer ve yalnız hiç yazılmadıysa kalkar: dolu, boşaltılmış, çöpteki kayıtta duran ve özetten sonra yazılan yer kalkmaz (sunucuda ve veri tabanında). Kalkıp yeniden eklenen yer görünür ve boş doğar. (`places.db.test.ts`, `db/tests/table-places.test.ts`, `places-run.test.ts`, `e2e/tests/table-places.spec.ts`)
- [x] **K78** Yerin anıldığı her yer türü ya temizlenir ya kaldırmayı adıyla engeller; içe aktarma başlığı geri almada döner. (`tests/tables/slot-places.test.ts`, `places.db.test.ts`)
- [x] **K79** Aynı görünen iki birleşik ad reddedilir; iki ad yer değiştirebilir. Dokunulmayan yerin iki dildeki adı değişmez; var olan başlık yazılınca iki dili birlikte gelir. (`tests/tables/slot-places.test.ts`; istekte yalnız değişen kutu: `places-run.test.ts`)
- [ ] **K80** Yeni yere yazılan, bağı okuyan toplamlarda, süzgeçte, kırılımda ve kurallarda öteki yerler gibi sayılır (karar 182). (Süzgeç ve bağlı kayıtların sayısı sınandı: `tests/tables/slot-places.test.ts`, `places.db.test.ts`. Toplam, kırılım ve kural yeni yerle ayrıca sınanmadı.)
- [x] **K81** Side 1 ile Side 2'ye tek işlemde alan eklenir, ikisinde de son sütundur (sütunları yeniden dizilmiş tabloda da), ayrı ayrı yazılır, süzülür ve kartta görünür; art arda eklenenler ekleme sırasında durur. (`tests/tables/group-field.test.ts`, `group-field.db.test.ts`, `e2e/tests/table-places.spec.ts`)
- [x] **K82** İçinde programın yazdığı alan olan gruba eklenemez (sunucuda; hazır paketlerin bütün grupları testte). (`tests/tables/group-field.test.ts`, `ready-places.test.ts`, `group-field.db.test.ts`)
- [x] **K83** Gruptaki yeni alan dış role hiçbir cevapta söylenmez; açılınca yalnız açılan rol görür ya da yazar. Yeni yer hiçbir rolün hakkını değiştirmez. (`outside.db.test.ts`, `outside-random.test.ts`, `group-field.db.test.ts`, `ready-places.test.ts`)
- [x] **K84** Göç, tarifin dışındaki her farkı `invalid_patch` ile geri çevirir: ortadan kalkan yer, başka türün tablosundan çıkan sütun, iki alan, değişen hedef, başka tablonun sütunu, rol listesinde fazlası. (`db/tests/table-places.test.ts`, `table-group-fields.test.ts`)
- [x] **K85** Geri alma yazılmamışsa hepsini geri alır, yazılmışsa hiçbirini; onay beklerken yazılsa da. Aynı istek iki kez uygulanmaz; özetten sonra tanım değiştiyse kaydedilmez ve yazılan durur. (`places.db.test.ts`, `group-field.db.test.ts`, `places-run.test.ts`, `e2e/tests/table-places.spec.ts`)
- [x] **K86** Rolleri değiştiremeyen kişi bütün rotalarda reddedilir. (`places.db.test.ts`, `group-field.db.test.ts`, `db/tests/table-places.test.ts`)
- [x] **K87** Ad değişince açık pencere kilitlenmez; adı değişen yere yazılmış bekleyen değer sorulmadan kaydolmaz (hücre, yeni satır, liste, kart); kalkan yere yazılmış değer satırın geri kalanını tutmaz. (`renamed-places.test.ts`, `renamed-places-list.test.tsx`, `table-card-places.test.tsx`, `links.test.ts`, `places.db.test.ts`, `cell-places.spec.ts` hücre, yeni satır ve telefon sayfası; rastgele dizilerle `write-store-random.test.ts` ve `new-rows-random.test.tsx`; pencere `modules/window-lock.test.tsx` ve `table-renewed.test.tsx`, sütun adıyla: formda yer kutusu yoktur)
- [x] **K88** Klavyeyle ve telefonda (375) kullanılır; panel 0,2 saniyede tepki verir, sayfa, özet ve kaydetme 1 saniyenin altındadır. (`e2e/tests/table-places.spec.ts`; 31 Aralık 2026, 3.000 kaynaklı deneme projesi: basınca ilk tepki en çok 11 ms, özet en çok 281 ms, kaydetme 260 ms; 100.000 kayıtta sunucu en çok 775 ms, `bench/records --columns`)

**Bozma testleri:** `placesWritten` silinmiş bağları ya da çöpteki kaydı saymazsa K77; kaldırma kilit altında sorulmazsa K77; `layout` temizlenmezse K77; başlık iki dilde birlikte alınmazsa K79; `order` okunmazsa K81; rol listesine yol yerine alan adı yazılırsa K83; göç yalnız ad sayısına bakarsa K84.

### 6b-5'in kodlanınca netleşenleri (Parça C)

- Grup alanının özeti `after` taşımaz: birkaç yerde birden belirdiği için solunda tek bir sütun yoktur.
- Eklenen yer ve grup alanı da düz sütun gibi tabloda işaretlenir; panel kapanınca ilkine gidilir (`modules/columns-added.ts`).
- Yerlerin iki sayısı (`placeCounts`, `placesWritten`) sorulurken iç içe tarama kapatılır (`enable_nestloop`): kayıtları yeni yazılmış projede (deneme projesi) veri tabanı kayıtları az sanıyor, soru 3.000 kayıtta 6 saniye sürüyor ve sayfa açılmıyordu.
- Hazır paketlerde yer soran pencere yoktur (kaynak yeni satırda yazılır), bu yüzden yer eklemek bugün hiçbir pencereyi kilitlemez. Yerin hücresinden açılan "yeni kaynakçı" penceresi ad değişince sürer, yer kalkarsa yazılanlar yalnız okunur.

### 6b-5'in deneme senaryosu

Deneme projesinde, "Tabloyu düzenle": 1) "Root, Welder 1"e basın, iki Root'u "Root / Hot pass" yapın; özet 2.399 kayıt der; kaydedin. 2) "Yer ekle" ile Fill, Welder 1'i "Root / Hot pass, Welder 2"nin sağına ekleyin, bir kaynağa K-003 yazın. 3) Aynı sayfada Fill'in kaldırılamadığını görün. 4) Yazdığınızı silin: yine kalkmaz, nedeni yazar. 5) "Material"dan "Certificate no" ekleyin, Side 1 ve Side 2'ye ayrı değer yazın. 6) Kartta aynı sırayı görün.

### 6b-5'in bilinen sınırları

- Kişisel düzeninde kalkan numarayı gizlemiş kişide, aynı numarayla sonra eklenen yer gizli başlayabilir; "Sütunlar"dan açılır.
- Gruba eklenen alanın adı değişmez, seçenekleri düzenlenmez ve doluyken kaldırılmaz; herkes için gizlenir (karar 183).
- Yeni yer yalnız durulan tabloya eklenir; yerleri tek tek yazan başka tablo ya da form onu göstermez (hazır pakette yoktur).
- İlk yer değişikliğinden sonra eski sunucuya dönülmez.
- Veri tabanı, yerlerin adını kaydıran hatalı bir sunucuyu durduramaz; özet ve testler korur.
- Yerin adını söylemeyen istek (`name` yok) denetlenmeden kabul edilir: güncellemeden önce açılmış ve yenilenmemiş sayfa böyle gönderir.
- Sunucuya 20 saniyeden geç ulaşan eski istek, ad o arada eski haline döndüyse işlenir: değer yazıldığı adın altına gider.
- Sayfa ad değişikliğini henüz öğrenmediyse Ctrl+Z ve Ctrl+Y, kaydolmuş değeri numarasındaki yere sorulmadan yazar: geri alma isteği yalnız işlemi söyler, ad taşımaz. Sayfa öğrendiyse ikisi de durur ve nedenini yazar.
- Adı değişen yer, durulan tabloda sütun değilse (kartta yazıldı, kart kapandı) yeni ad öğrenilmez: "Yine de kaydet" çıkmaz, yalnız "Sil" kalır. Yazılan metin listede durur.

## Parçalar

Bu sırayla; her parça ayrı denetlenir ve yayımlanır. Adlar eski kayıtlar bozulmasın diye değişmedi.

| Sıra | Parça | İçinde | Satır (tahmin) | Denetim |
| --- | --- | --- | --- | --- |
| 1 | **6b-1** | Yazılanın korunması (ayrı yayım), sütun ekle, doldur, boşsa geri al; dört tür | 600 + 2.000 | Sıkı |
| 2 | **6b-2** | Ad değiştir, kaldır (arşiv), geri getir; yedi adım, iki görünen yayım | 4.500 | Sıkı |
| 3 | **6b-6** | Ortak sıra ve herkes için gizleme; üç adım, iki yayım | 2.200 | Göç ve kayıt: birer kez; ekran: bir kez |
| 4 | **6b-3** | Eklerken dış role açma, üç tür daha, kendi seçeneklerini yazma; üç adım, iki yayım | 2.200 | Sıkı (yetki) |
| | *Kayıt detayı* | İş 7; bu kararın parçası değil, sıradaki yeri burasıdır | | |
| 5 | **6b-4** | Seçenek listeleri; üç parça (motor, sunucu, ekran) | 2.200 | Göç ve sunucu: birer kez; ekran: bir kez |
| 6 | **6b-5** | Kaynakçı yerleri ve alan grubu; 2. aşamanın sonunda | 1.500 | Sıkı (veri) |

Sırayı proje sahibi 27 Aralık 2026'da seçti (karar 148): 6b-6, 6b-3, kayıt detayı; 6b-4 ve 6b-5, 2. aşamanın sonuna kaldı. Sütunu taşerona doldurtmak ve kişi ya da firma seçtirmek, yeni liste kurmaktan sık gerekir. 6b-5 sondadır: girilmiş kaynakçılara en yakın iş odur ve ötekiler onu beklemez.

## Bu işte olmayanlar

Sütun türünü değiştirme; zorunluluk ve varsayılan; formül ve toplam; dosya ve fotoğraf; başka tabloya bağ; otomatik numara; yeni tablo ya da bölüm açma; form bölümlerini düzenleme; iki dilde ayrı ad; kendi yazdığı birim; NDT yöntemi ekleme ve kapatma; arşivden kalıcı silme. İstenirse `docs/bekleme-listesi.md` üzerinden gelir.

## Bilinen sınırlar

- Boş sütun geri alınırken başkası ona yazıyorsa hücresindeki metin "kaydedilmedi" listesine düşer; yeni satırda doldurduysa da öyle, satır onsuz kaydolur. Satıra kişi yalnız o sütunu yazdıysa satır kaydolmaz: başka bir hücreyi doldurur ya da satırdan vazgeçer.
- Ayrılan hücrede **listeden seçilmiş** ad, tablo yeniden okununca "Listeden seçtiğiniz kayıt" olur ve kopyalanamaz: seçilen ad saklanmaz (karar 0024 §4), kapanan sütunun adını sunucu da söylemez. Elle yazılıp bulunan ad durur ve kopyalanır.
- Yoldaki satıra yazılan yeni bağ, yanında kapanmış bir sütunu da değiştiriyorsa (karar 0024 §5.1) değişikliğin tümü reddedilir ve listeye düşer; ayrılma yalnız satırın açılışındadır.
- Projeden bütünüyle çıkarılan kişide sayfa gider, açık pencere ve yazılan da; hiçbir şey söylenmez. Başka sayfaya geçince ve başka kişi oturum açınca da pencere gider: "Değiştir"de kaydedilmediği yalnız aynı tablo yeniden açılınca söylenir, eklemede ve hücreden açmada söylenmez.
- Oturum başka kişiye geçmiş, ama hem kimliği soran istek hem tablonun okunması ağ hatası veriyorsa okunmuş değerli pencere kalır: başka kişi olduğunu kimse söyleyememiştir. Tablosu kapanmış, kilitli pencere de kimliği soran istek cevap alana kadar durur; içinde yalnız önceki kişinin yazdıkları vardır.
- §7'nin izin listesi yalnız tablo yolunu korur. Rol yolu (`app_definition_activate`, 0020'den beri) iki sürümün rol dışında da aynı olduğunu sormaz: hatalı ya da ele geçmiş bir sunucu, tablo yaması olduğunu söylemeyen bir yamayla yazılmış sütunu düşürebilir ya da projenin dillerini değiştirebilir. Olağan sunucu bunu yapmaz; kapatmak ayrı bir iştir (`docs/bekleme-listesi.md`).
- "Yazıldı mı" sorusu, veri tabanı sunucusunun saati sütun eklendikten sonra bir dakikadan çok geri alınırsa o arada yazılanı görmeyebilir.
- Baştan açılan rolde eklenmiş sütunların kutusu iç rol için de boş başlar; "Roller" açarken bunu sayar.
- Dış kişi alanı görmez ama damga değiştiği için tablosu bir kez yenilenir.
- Sütun eklenir, adı değişir, ad geri alınırsa ekleme artık son değişiklik değildir ve "Geri al" çıkmaz; sütun kendi sayfasından kaldırılır, arşivde durur.
- 6b-2: kendi rolünden bir sütun gizlenmiş yönetici, sütun sayfasında o sütunun kaç kayıtta dolu olduğunu görür; değerleri görmez.
- 6b-2: kişisel düzen kaldırılan sütunun adını sonraki kaydında siler; sütun geri gelince kişinin gizlemesi gelmez. Arşivdeki alana dokunmuş eski bir işlem geri alınırsa o alan atlanır ve söylenir; işlemin başka değişikliği geri alındıysa sütun geri gelince de o alan için yeniden alınamaz, eski değer geçmişten elle yazılır.
- 6b-2, bilinen ve kabul edilmiş (karar 143): bir iç rolden gizli tutulan paket sütunu kaldırılır ve o sırada yeni bir iç rol açılırsa, yeni rol geri gelen sütunu görür; "Roller"den kapatılır.
- 6b-2: hesapta, kuralda ya da göstergede kullanılan alanın kaldırılmasını yalnız sunucu engeller, veri tabanı sormaz. Hatalı sunucu böyle bir alanı arşive koyabilir; değer durur, geri alınır ya da geri getirilir.
- 6b-2: arşivden kalıcı silme olmadığı için, arşivdeki hesaplanan sütunun dayandığı alan hiç kaldırılamaz. Kaynağı kendisine arada açılan rol, dış firmanınki de, geri gelen hesaplanan sütunu görür (sütun hiç kaldırılmasaydı da görürdü); geri getirmenin özeti rolü "görecekler" içinde sayar, kaynağı açan yöneticiye o an bir şey söylenmez.

## Proje sahibinin cevapları (26 Aralık 2026; açık kararlar 131 ile 135)

1. Dış firmalar yeni sütunu görmez, ekleyen açar. 2. Sütunu yalnız proje yöneticisi ve hesap sahibi ekler ve kaldırır. 3. Yedi tür yeter; hesaplanan sütun ile dosya ve fotoğraf sütunu ileride değerlendirilecek (`docs/bekleme-listesi.md`). 4. Ortak sıra ve tablodan çıkarma yapılır (6b-6). 5. Dolu kaynakçı yerinin adı, kaç kaynağı etkilediği söylenerek değişir.

27 Aralık 2026 (6b-2; kararlar 142 ile 144): 142. Sütun listesinde ok her satırda durur; adı bu parçada değişmeyen sütun açılınca nedeni yazar. 143. Kaldırılmış sütun geri gelince kendi firmanın rolleri, sonradan açılmış olan da, onu görür; dış roller yalnız eskiden de görüyorsa. 144. NDT rules "Note" ve isometric "Area" bu parçada kaldırılamaz, program nedenini yazar.

27 Aralık 2026 (6b-6; kararlar 145 ile 148): 145. Herkes için gizlenen sütunu isteyen kendi ekranında açar. 146. Ortak düzen değişince herkes ona geçer, kişilerin kendi sırası ve gizlemeleri kalkar (öneri, kişinin sırasının kalmasıydı). 147. On taslak resim ve "tablodan çıkar" yerine "herkes için gizle" adı. 148. Sıra: 6b-6, 6b-3, kayıt detayı; 6b-4 ve 6b-5, 2. aşamanın sonuna.

28 Aralık 2026 (6b-3; kararlar 149 ile 152): 149. Seçenek listesi sütununda kişi kendi seçeneklerini de yazar. 150. Firma sütunu taşerona yazmaya açılınca bütün firmaların adını göreceği söylenir, karar yöneticinindir. 151. Birkaç sütunu birden eklemek Excel dosyası yüklemeye kaldı. 152. Yedi taslak resim onaylandı.

30 Aralık 2026 (6b-4; kararlar 177 ve 178): 177. Seçenekleri düzenlemenin dört taslak resmi onaylandı: ad değişir, seçenek eklenir, kapatılır, açılır; kapatılan silinmez; ortak liste kullanıldığı bütün tablolarda değişir. 178. Yeni seçenek sona eklenir, sürükleyip sıralama yoktur.

## Kodlanınca güncellenecekler

Karar 0021 §3 ve özeti, karar 0023 "3c'nin notları" (pencere yenilemede durur), karar 0014 §5, §14 ve özeti (`startingHidden`, yeni işlev), `docs/03`, `docs/04`, `docs/sozluk.md`, `CLAUDE.md` (özet listesine 0031 de). 6b-2'de ayrıca karar 0024 §5 (yeni satırdan ayrılan hücre), `docs/03` (`archived_fields`), `docs/sozluk.md` ("Kaldırılmış sütun"). 6b-6'da ayrıca karar 0021 §2 ile özeti (kişisel düzenin `layout` değeri, "Ortak düzene dön"), `docs/03` (`layout`), `docs/sozluk.md` ("Ortak düzen", "Herkes için gizle"), `.claude/rules/tabloyu-duzenle.md` ve `kayit-tablosu.md`. 6b-4'te ayrıca karar 0019 "Bilinen sınırlar" ve `docs/03` (`settings.` varsayılanı, kapalı seçenek), `docs/sozluk.md` ("Kapalı seçenek"), `.claude/rules/tabloyu-duzenle.md`.
