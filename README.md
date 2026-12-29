<div align="center"> <img src="./build/icon.png" alt="Test App Icon" width="110" /> <h1>Test</h1> <p> PDF formatındaki soru bankalarını ve testleri saniyeler içinde etkileşimli masaüstü testlerine dönüştüren, klasörleme, ipucu, açıklama ve 4 yanlış 1 doğruyu götüren puanlama sistemine sahip modern masaüstü uygulaması. </p> <p> <strong>Türkçe & İngilizce (TR / EN)</strong> • <strong>Karanlık & Aydınlık Mod</strong> • <strong>Çevrimdışı & AI Destekli</strong> • <strong>AI ile geliştirildi</strong> </p> </div>

<div align="center"> <img src="./build/Gemini_Generated_Image.jpeg" />

    ✨ Özellikler

PDF'den Teste Dönüştürme (Çift Modlu):

Yerel (Offline) Mod: PDF içindeki soru numaralarını, şıkları (A–E) ve cevap anahtarını otomatik olarak ayıklar.

Akıllı AI Modu (Opsiyonel): Kendi Google Gemini veya OpenAI API anahtarınızı ekleyerek karmaşık PDF'leri hatasız ayrıştırabilir, otomatik ipucu ve şık açıklamaları üretebilirsiniz.

Önizleme ve Düzenleme: İçe aktarılan her soruyu, şıkkı, doğru cevabı ve açıklamayı kaydetmeden önce veya sonra düzenleyebilirsiniz.

<div align="center"> <img src="./build/shot4.png" />

    Klasörleme ve Test Yönetimi:

Akordeon yapılı sol menü ile klasör oluşturma, yeniden adlandırma, silme ve test arama.

Her test kartında en son alınan puan ve çözüm bilgisi.

<div align="center"> <img src="./build/shot3.png" />

    Çalışma ve Sınav Modu:

Study Mode (Çalışma Modu): Anlık doğru/yanlış geri bildirimi, ipucu ve şık açıklamaları.

Exam Mode (Sınav Modu): Süre takipli, sonuçların en sonda açıklandığı gerçek sınav deneyimi.

İpucu ve Puanlama Sistemi (4 Yanlış 1 Doğruyu Götürür):

Soruları boş bırakabilme (boşlar net düşürmez).

<div align="center"> <img src="./build/shot2.png" />

Net ve 100 üzerinden puan hesabı:

$\text{Net} = \text{Doğru} - \frac{\text{Yanlış}}{4}$

$\text{Puan} = \max\left(0, \frac{\text{Net}}{\text{Toplam Soru}} \times 100\right)$

Klavye Kısayolları:
A–E : Şık seçimi
← / → / Enter : Sorular arası geçiş
H : İpucu kutusunu aç/kapat

    🚀 Kurulum ve Çalıştırma

Uygulamayı derlemekle uğraşmadan hemen kullanmak için [Releases](https://github.com/Karahan-code/Test/releases/latest) sayfasından **Setup** veya **Portable** sürümünü indirebilirsiniz.

    🛠️ Teknoloji Yığını

Masaüstü Çatısı: Electron

Arayüz: React + Vite + Tailwind CSS

PDF Ayrıştırma: Yerel PDF Parser + Opsiyonel AI Entegrasyonu (Google Gemini / OpenAI)

Veri Saklama: Yerel disk (JSON / SQLite)

    📄 Lisans

Bu proje kişisel kullanım ve geliştirme amacıyla oluşturulmuştur.
<!--
eklenecek v1.3.0
1- Testleri ekledikten sonra testlerin ayarlarında (3 noktalı ayar tuşu) YZ ile ipucu açıklama oluştur seçeneği olacak.
2- Arayüzde klasör içi klasörleme olacak ve home ekranında bu klasörler olacak. Klasörler renklendirilebilecek.
3- Setup dosyasıyla kurulan yeni uygulamada API key boş kalacak benim apı keyleri kullanmasınlar.
4- Testleri aynı windows dosya yöneticisinin görünüm ayarları gibi farklı görünüm ayarları olsun (tepsi card kutucuk gibi.)

eklenecek v1.4.0
1- icon.png ile açılış animasyonu oluşturulacak.
2- testleri etiketleme özelliği olacak. etiketlerin renkleri değiştirilebilecek.
4- klasör içi gruplandırma özelliği eklenecek.

eklenecek v1.5.0
1- fotoğraflarda gözüktüğü gibi 20 den fazla çok sorulu pdfleri eklerken en az 5 soruda hata yapıyor. Testleri ekleme hızı evet çok hızlı ama hata oranını düşürmek eklerken bir yandan baksın. 
2- soru köklerini ayırmakta başarılı ama çoğu zaman "aşağıdakilerden hangisidir?" kalıbını ayrıca ayırıyor o hata düzeltilmeli.
3- AI kullanmadan da testin üç noktalı ayarlarına "ipucu ve açıklama ekle" seçeneği daha eklensin. Metin olarak eklenen yazıdan örneğin :
1. III. Selim dönemi ıslahatlarından olmayan hangisidir?

İpucu: Doğru şıktaki kurum, vakıfları tek merkezden yönetmek üzere III. Selim'den sonraki padişah döneminde bakanlık (nezaret) düzeyinde kurulmuştur.
Genel Açıklama: III. Selim, "Nizam-ı Cedit" programıyla özellikle askeri, teknik ve eğitim alanlarında sistemli yenilikler yapmıştır.
Şıkların Nedeni:
A) Yanlış: Mühendishane matbaası, yeni askeri okulların kitap ihtiyacını karşılamak için III. Selim döneminde açılmıştır.
B) Doğru: Evkaf Vekaleti (Evkaf-ı Hümayun Nezareti), III. Selim döneminde değil, II. Mahmut döneminde (1826) kurulmuştur.
C) Yanlış: Kara mühendisi ve topçu subayı yetiştiren Mühendishane-i Berr-i Hümayun 1795'te III. Selim tarafından açılmıştır.
D) Yanlış: Daha önce açılan deniz mühendishanesi, III. Selim döneminde yeniden düzenlenip geliştirilmiştir.
E) Yanlış: Mevcut teknik askeri ocakların Avrupa usulüne göre ıslahı III. Selim reformlarının temel parçasıdır.

şeklindeki metini verdikten sonra soruların ipucusunu ve şık açıklamalarını otomatik yerleştirsin.
4- Uygulamanın açılışta iconun gözüktüğü bir yükleme ekranı istiyorum.
5- Uygulamada gezinirken basit ses efektleri istiyorum.


eklenecek v1.6.0
1- Otomatik güncelleme eklenecek github üzerinden.
2- "bu soru iptal edilmiştir" yazısı soru kökünde bulununca 1 tane şık eklenecek ve o doğru sayılacak.
3- test 3 nokta ayarlarında testi tekrar tara özelliği eklenecek. Sadece hatalı bulunan sorular değiştirilecek.
4- ipucu şık açılaması eklenen testin isminin yanına ufak bir "İpucu mevcut" tarzında -farklı da olabilir- o tarz bir yazı, etiket istiyorum.
5- Hata defterinde hepsini öğrendim tuşu olacak.
6- İstatistikler sekmesi çalışma olmasa bile grafiler boş olarak gözüksün.
7- Eklenen ipucu metin bloğunu düzenleme seçeneği eklenecek.
8- soru ve şıkları sesli okutma özelliği.

eklenecek v1.7.0
1- Uygulamada gezinirken geri dönme tuşu olacak.
2- Klasör hover animasyonu kutunun renginde olacak.
3- Soldaki dropdown menüsü aniden açılıp kapanmayacak animasyonlu olacak.
4- Soldaki dropdown menüsünde birden fazla klasörlerin içeriği açılabilecek ve açılışı animasyonlu olacak.
5- Soldaki dropdown menüsünde klasörlere özel iconlar seçilebilecek ve iconların rengi değiştirilebilecek.
6-İstatistikler seçeneğini geliştirmek ve grafiğini her açılışta animasyonlu hale getirmek

eklenecek v1.8.0
1- Uygulamada yeni sürüm geline web sitesine yönlendirilecek.
2- Web sitesi 404 hatasında github reposuna yönlendirilecek.
3- İpucu düzenle kısmında ipucuları kaldır seçeneği olacak.
4- Soruları çözerken hangi klasörün hangi testinde olduğumuz yukarıda belitrilecek.
5- Sorudaki altı çizili sözcükler uygulamada altı çizili halde aynen geçecek.
6- Bazı sorularda türkçe karakterler "ı,ş,ğ" gibi harflerin yerine farklı harfleri geliyor bu hata çözülecek.

eklenecek v1.9.0
1-Setup yükleme daha detaylandırılacak. "next next" olayı.
2-Soru çözme sırasında kalem olacak. "kalem, fosforu kalem, silgi vb"
-->

