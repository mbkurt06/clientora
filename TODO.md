# Clientora – Yapılacaklar

Firefox öncelikli geliştirme; Chrome desteği korunur. Yeni özelliklerden önce müşteri izolasyonu ve güvenlik testleri. Gerçek müşteri verileri kullanılmadan önce testler tamamlanmalı.

## 1. Öncelikli düzeltmeler

- [x] + düğmesiyle yeni sekmede müşteri konteyneri ve ismi görünür (kullanıcı testi, 01.12.2026).
- [x] Cmd/Ctrl+T ile müşteri konteynerinde sekme açılır (kullanıcı testi, 01.12.2026).
- [ ] Karışık müşteri/normal pencerelerde otomatik konteyner seçimi güvenlik testini tamamla.
- [x] Panelde ileri, geri ve yenileme sırasında açık işlem korunur (kullanıcı testi, 01.12.2026).
- [x] Parola oluştururken girilen bilgiler kaybolmaz (kullanıcı testi, 01.12.2026).
- [ ] Parola doldururken Clientora'nın tekrar onay istemesini düzelt (01.12.2026: sorun devam ediyor); müşteri ve tam HTTPS origin kontrollerini koru.
- [x] Firefox'un daha önce verilen site iznini tekrar istememesi (Gmail üzerinde, müşteri Firefox penceresi kapatılıp açıldıktan sonra kullanıcı testi, 01.12.2026).
- [ ] Firefox bildirim ve hatırlatma testlerini tamamla (01.12.2026: Firefox test bildirimi kabul etti fakat macOS ekranında görünmedi; işletim sistemi izni kontrol edilecek).
- [ ] Bildirimleri etkinleştirme yönlendirmesini ve sistem izinlerini macOS/Windows/Linux üzerinde test et. Kullanıcı macOS yönlendirmesini başarılı buldu; Helper ile doğrudan sistem ayarı açma kodu eklendi (Windows/macOS/GNOME/KDE), yeni paket ve gerçek OS testleri bekleniyor.
- [ ] Paneli gizledikten sonra kolayca yeniden açma yöntemini geliştir (Firefox API sınırları içinde).
- [ ] Firefox'un kendi parola önerileriyle çakışmayı gider (01.12.2026: sorun devam ediyor); profil genelindeki değişiklikler isteğe bağlı olmalı.

## 2. Firefox geliştirmeleri

- [ ] İndirilen dosyaları otomatik olarak ilgili müşteri klasörüne kaydet; konteyneri doğrula.
- [ ] Google Takvim entegrasyonunu çalıştır.
- [ ] Dosya ve klasör işlemlerini tamamla.
- [ ] Müşteri sekmelerini ve oturumlarını yeniden başlatma sonrası kontrol et.
- [ ] Müşteriye özel konteyner renklerini düzenle.

## 3. Helper ve kurulum

- [ ] İlk kurulumda merkezi izin yönetimi oluştur; tarayıcı ve işletim sistemi onaylarını atlama, geniş site erişimi isteğe bağlı olsun.
- [ ] Windows, macOS ve Linux kurulumlarını test et.
- [ ] Kalıcı ve imzalı Firefox eklentisi hazırla.
- [ ] Chrome, Firefox ve Helper için mevcut ortak paketleme akışını güncelle; yeni sürüm paketlerini üret ve doğrula.
- [ ] Güncelleme sırasında müşteri verilerini ve ayarlarını koru.

## 4. Güvenlik ve veri yönetimi

- [ ] Müşteriler arasında parola ve oturum izolasyonunu test et; Firefox konteynerleri tam profil izolasyonu değildir.
- [ ] Şifreli otomatik yedekleme ve geri yüklemeyi test et.
- [ ] Müşteri arşivleme ve konteyner yaşam döngüsünü düzenle.
- [ ] Tarayıcı kapandığında kaçırılan hatırlatmaları kontrol et.
- [ ] Gerçek müşteri verilerine geçmeden önce güvenlik testlerini tamamla.

## 5. Firefox özel dağıtım ve otomatik güncellemeler

- [ ] Mozilla AMO geliştirici hesabı ve Unlisted (mağazada görünmeyen) özel dağıtım ile ücretsiz imzalama kur.
- [ ] Mevcut sabit Firefox eklenti ID'sini koru; AMO API anahtarlarını GitHub Actions Secrets içinde sakla.
- [ ] GitHub Actions ile yalnız onaylanmış, test edilmiş yeni sürümleri otomatik imzala; her sürümün numarasını artır ve imzalı XPI üret.
- [ ] İmzalı XPI dosyasını Helper kurulum paketine ekle; yalnız belirlenen kişilere dağıt.
- [ ] HTTPS üzerinden Firefox update_url ve JSON güncelleme manifestini yayınla; imzalama veya doğrulama başarısızsa yeni sürümü yayımlama.
- [ ] Firefox'un güncelleme kontrolünü ve kullanıcı tercihlerine göre otomatik güncellemeyi test et.
- [ ] Clientora ana ekranı ve yan panelde yeni sürüm bildirimi göster; mevcut/yeni sürüm, değişiklik notları, Şimdi güncelle ve Daha sonra seçenekleri (DE/TR/EN).
- [ ] Güncelleme hazır olduğunda Firefox runtime.onUpdateAvailable ile bildir; açık form, parola taslağı veya dosya işlemi varken yeniden yüklemeyi ertele. Güvenli durumda runtime.reload ile uygula.
- [ ] Güncelleme sonrası başarı bildirimi, müşteri verileri/izinler/konteynerler korunumu ve gerektiğinde Helper sürüm uyumluluğunu test et.

## 6. Merkezi bildirimler ve Helper arka plan servisi (Windows öncelikli, macOS ve Linux)

- [x] Chrome ve Firefox ayarlarında otomatik bildirim ana anahtarı ve randevu/görev/diğer hatırlatma türü seçimi (kaynak kodu; gerçek tarayıcı testi bekliyor).
- [ ] Ana anahtar kapalıyken otomatik bildirimin durduğunu; hatırlatmaların listede kaldığını ve manuel testin çalıştığını üç işletim sisteminde doğrula.
- [ ] Helper'a isteğe bağlı başlangıç ve arka plan agent'ı ekle; kapatma ve kaldırma işlemlerini destekle.
- [ ] Clientora ayarlarını ve yalnız gerekli hatırlatma verilerini kullanıcıya özel yerel depoda Helper'a aktar; kasa parolaları ve anahtarları aktarılmasın. Tarayıcı kapalıyken de aynı ayarlar geçerli olsun.
- [ ] Windows native toast, macOS native bildirim ve Linux masaüstü bildirimlerini geliştir; kullanıcı izni ve sistem ayarlarına saygı göster. Bildirim görünürlüğünü gerçek sistemlerde test et.
- [ ] Helper ve tarayıcı arasında tek bildirim sahibi ve kalıcı teslim kaydı ile çift bildirimleri önle; bağlantı kopması ve tekrar başlatma durumlarını test et.
- [ ] Bildirime tıklanınca doğru tarayıcıyı aç ve ilgili müşterinin hatırlatmasına güvenli şekilde git; yanlış konteyner, farklı profil veya keyfi komut çalıştırma olmasın.
- [ ] Ertele/Tamamlandı işlemlerini tarayıcı kapalıyken kaydet ve açıldığında uzlaştır.
- [ ] Tarayıcı kapalıyken bildirim seçeneğini ve yeni sürüm bildirim anahtarını ilgili altyapı çalıştığında merkezi ekrana ekle.
- [ ] Helper sürümü, kurulum paketleri ve pinned native-build commit'ini doğrulanmış build ile güncelle.

## Mevcut durum

Yeni boş sekmeler için konteyner seçimi ve panelden müşteri sekmesi açma, panel gezinme düzeltmesi, izin yönetimi ve Firefox bildirim metinleri kaynak koda işlendi. Kullanıcının ilk geri bildirimi olumlu; kapsamlı gerçek tarayıcı ve kurulum testleri henüz tamamlanmadı. Bu listedeki testler doğrulama sonrasında işaretlenir.
