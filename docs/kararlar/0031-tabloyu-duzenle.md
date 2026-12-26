# 0031: Tabloyu düzenle (İş 6b)

Durum: **tasarım** (26 Aralık 2026). Proje sahibi taslak resimleri gördü, sorularını cevapladı (sonda). Tarafsız denetimin bulguları işlendi. Kodlayan §1 ile §8'i ve "6b-1'in tarifi" bölümünü okur; sonraki parçaların ayrıntısı §9'dadır.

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

**6b-6: ortak düzen** (134). Herkes için sıra ve tablodan çıkarma; alan türde kalır, yalnız görünümün listesi değişir. Öne alındı: hazır weld log'da kurallara bağlı olmadığı için kaldırılabilecek yedi alanın yalnız üçü (NOI no, NOI date, NOI result) tablonun sütunudur; kullanılmayan ötekileri ekibin önünden ancak bu parça kaldırır.

**6b-3: kim görecek ve üç tür daha.** Etki sayfasında her dış rol için "Görmez", "Görür", "Görür ve yazar"; rolün yapamayacağı seçenek çizilmez. Var olan listeden seçenek, kişi, firma. Tek kaydetmede birkaç sütun (İş 8b ister): aralarında "sağına" sırası istekteki sırayla verilir, aynı sütuna iki niyet reddedilir.

**6b-4: seçenek listeleri.** Yeni liste; madde ekleme, ad, kapatma (`active: false`), açma; silme yok. Kapalı seçenek yeni kayıtta sunulmaz, eskisinde okunur. Liste ortaktır, etki kullanan bütün tabloları sayar. Seçeneğin kimliğini anan yerler (`default`, hazır süzgeç, gösterge koşulu, `only_for`, kural, akış, şablon) alan gibi şemadan sayılır; anılan seçenek kapatılamaz, yeri söylenir. Kural tablosunda seçilmiş listeye madde eklenince, o kuralların yeni maddeyi kapsamadığı yazılır. Üstünde alan grubu kurulu liste (NDT yöntemleri, taraflar) yalnız ad değişikliğine açıktır. `settings.` ile başlayan varsayılanı doğrulayıcı bu parçada reddeder; bugün geçip türü yazılamaz yapar.

**6b-5: kaynakçı yerleri ve alan grubu** (70, 135). Yerin adı ve üst başlığı değişir; yeni yer **hep sona** eklenir (`max` ile `slot_labels` birlikte, en çok 12), tablodaki sırasını `columns` verir. Yalnız son yer ve ancak hiçbir kayıtta (çöptekiler dahil) dolu değilse kalkar. Dolu yerin adı değişirse "312 kayıtta bu yerdeki kaynakçı artık Fill altında görünür" yazar. İçinde hesaplanan ya da kuralın yazdığı alan olmayan gruba (Side 1, Side 2) alan eklenir, bütün öğelerde belirir.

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

## Parçalar

Bu sırayla; her parça ayrı denetlenir ve yayımlanır. Adlar eski kayıtlar bozulmasın diye değişmedi.

| Sıra | Parça | İçinde | Satır (tahmin) | Denetim |
| --- | --- | --- | --- | --- |
| 1 | **6b-1** | Yazılanın korunması (ayrı yayım), sütun ekle, doldur, boşsa geri al; dört tür | 600 + 2.000 | Sıkı |
| 2 | **6b-2** | Ad değiştir, kaldır (arşiv), geri getir | 2.500 | Sıkı |
| 3 | **6b-6** | Ortak sıra ve tablodan çıkarma | 900 | Olağan |
| 4 | **6b-3** | Eklerken dış role açma, üç tür daha, birkaç sütun birden | 1.600 | Sıkı (yetki) |
| 5 | **6b-4** | Seçenek listeleri | 1.400 | Olağan |
| 6 | **6b-5** | Kaynakçı yerleri ve alan grubu | 1.500 | Sıkı (veri) |

6b-3, 6b-4'ten önce gelir: sütunu taşerona doldurtmak ve kişi ya da firma seçtirmek, yeni liste kurmaktan sık gerekir. 6b-5 sondadır: girilmiş kaynakçılara en yakın iş odur ve ötekiler onu beklemez.

## Bu işte olmayanlar

Sütun türünü değiştirme; zorunluluk ve varsayılan; formül ve toplam; dosya ve fotoğraf; başka tabloya bağ; otomatik numara; yeni tablo ya da bölüm açma; form bölümlerini düzenleme; iki dilde ayrı ad; kendi yazdığı birim; NDT yöntemi ekleme ve kapatma; arşivden kalıcı silme. İstenirse `docs/bekleme-listesi.md` üzerinden gelir.

## Bilinen sınırlar

- 6b-2'ye kadar: boş sütun geri alınırken başkası ona yazıyorsa hücresindeki metin "kaydedilmedi" listesine düşer; sütunu yeni satırda doldurduysa satır kaydolmaz, kişi satırdan vazgeçer.
- Projeden bütünüyle çıkarılan kişide sayfa gider, açık pencere ve yazılan da; hiçbir şey söylenmez. Başka sayfaya geçince ve başka kişi oturum açınca da pencere gider: "Değiştir"de kaydedilmediği yalnız aynı tablo yeniden açılınca söylenir, eklemede ve hücreden açmada söylenmez.
- Oturum başka kişiye geçmiş, ama hem kimliği soran istek hem tablonun okunması ağ hatası veriyorsa okunmuş değerli pencere kalır: başka kişi olduğunu kimse söyleyememiştir. Tablosu kapanmış, kilitli pencere de kimliği soran istek cevap alana kadar durur; içinde yalnız önceki kişinin yazdıkları vardır.
- §7'nin izin listesi yalnız tablo yolunu korur. Rol yolu (`app_definition_activate`, 0020'den beri) iki sürümün rol dışında da aynı olduğunu sormaz: hatalı ya da ele geçmiş bir sunucu, tablo yaması olduğunu söylemeyen bir yamayla yazılmış sütunu düşürebilir ya da projenin dillerini değiştirebilir. Olağan sunucu bunu yapmaz; kapatmak ayrı bir iştir (`docs/bekleme-listesi.md`).
- "Yazıldı mı" sorusu, veri tabanı sunucusunun saati sütun eklendikten sonra bir dakikadan çok geri alınırsa o arada yazılanı görmeyebilir.
- Baştan açılan rolde eklenmiş sütunların kutusu iç rol için de boş başlar; "Roller" açarken bunu sayar.
- Dış kişi alanı görmez ama damga değiştiği için tablosu bir kez yenilenir.
- 6b-2: kişisel düzen kaldırılan sütunun adını sonraki kaydında siler; sütun geri gelince kişinin gizlemesi gelmez. Arşivdeki alana dokunmuş eski bir işlem geri alınırsa o alan atlanır ve söylenir.

## Proje sahibinin cevapları (26 Aralık 2026; açık kararlar 131 ile 135)

1. Dış firmalar yeni sütunu görmez, ekleyen açar. 2. Sütunu yalnız proje yöneticisi ve hesap sahibi ekler ve kaldırır. 3. Yedi tür yeter; hesaplanan sütun ile dosya ve fotoğraf sütunu ileride değerlendirilecek (`docs/bekleme-listesi.md`). 4. Ortak sıra ve tablodan çıkarma yapılır (6b-6). 5. Dolu kaynakçı yerinin adı, kaç kaynağı etkilediği söylenerek değişir.

## Kodlanınca güncellenecekler

Karar 0021 §3 ve özeti, karar 0023 "3c'nin notları" (pencere yenilemede durur), karar 0014 §5, §14 ve özeti (`startingHidden`, yeni işlev), `docs/03`, `docs/04`, `docs/sozluk.md`, `CLAUDE.md` (özet listesine 0031 de).
