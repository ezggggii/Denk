// Denk masaüstü arayüzü. İş kuralları burada değil, motorda (src/arayuz/motor.ts). Bu dosya yalnız gösterir.
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** Kuruş (metin) → "1.234,56 ₺". Hesap yapılmaz; motorun verdiği kuruş biçimlenir. */
function tl(kurus) {
  if (kurus === undefined || kurus === null) return '–';
  let k = BigInt(kurus); const eksi = k < 0n; if (eksi) k = -k;
  const lira = (k / 100n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${eksi ? '−' : ''}${lira},${(k % 100n).toString().padStart(2, '0')} ₺`;
}
const tarih = t => (t ? t.slice(0, 10).split('-').reverse().join('.') : '');
/** Ekrana yazılan "1.234,56" → kuruş metni ("123456"). Hesap değil, yalnız okuma; geçersizse null. */
function kurusOku(s) {
  const h = String(s ?? '').trim().replace(/\s|₺/g, '');
  let t;
  // Türkçe biçim: "1.250,50" ya da "1250,50". Nokta yalnız üçlü gruplarda binlik ayırıcıdır.
  if (/^\d{1,3}(\.\d{3})*(,\d{1,2})?$/.test(h) || /^\d+(,\d{1,2})?$/.test(h)) t = h.replace(/\./g, '').replace(',', '.');
  // Virgülsüz, sonda tek nokta ve 1-2 hane ("12.50", "1250.5"): ondalık nokta sayılır; "12.50" 1.250 TL olmasın.
  else if (/^\d+\.\d{1,2}$/.test(h)) t = h;
  else return null;
  const [l, k = ''] = t.split('.');
  return (BigInt(l) * 100n + BigInt((k + '00').slice(0, 2))).toString();
}
let BUGUN = '';

// ── Oturum: Tauri'de pencere motordan port ve belirteci komutla alır; geliştirmede sayfaya gömülüdür. ──
// Web ve mobil (src/web/kapi.ts): aynı arayüz, aynı motor; sayfa kapıdan gelir, oturum kapının çerezindedir.
const WEB = document.querySelector('meta[name="denk-kip"]')?.content === 'web';
async function oturum() {
  if (WEB) return { adres: '', belirtec: '', web: true };
  if (window.__DENK__) return window.__DENK__;
  const invoke = window.__TAURI__?.core?.invoke;
  if (!invoke) throw new Error('Motor bilgisi yok');
  const m = await invoke('motor_bilgisi');
  if (m.hata) throw new Error(m.hata);
  return { adres: `http://127.0.0.1:${m.port}`, belirtec: m.belirtec };
}
let OT, OTURUM = '';
// Motor çöküp kabuk tarafından yeniden başlatıldıysa adresi değişir: oturum yeniden açılır (sayfa yenilenir, giriş istenir).
async function motorYenidenMi() {
  if (window.__DENK__ || !window.__TAURI__?.core?.invoke) return false;
  for (let i = 0; i < 20; i++) {
    let m; try { m = await window.__TAURI__.core.invoke('motor_bilgisi'); } catch { return false; }
    if (m.hata) throw new Error(m.hata);
    if (`http://127.0.0.1:${m.port}` !== OT?.adres || m.belirtec !== OT?.belirtec) {
      $('#sayfa').innerHTML = kart('<h1>Program yeniden başlatıldı</h1><p class="sub">Program motoru beklenmedik biçimde kapandı ve yeniden açıldı. Kaydedilmiş bilgileriniz yerinde; son yaptığınız işlem tamamlanmadıysa tekrar yapın. Lütfen yeniden giriş yapın.</p>');
      setTimeout(() => location.reload(), 2500);
      return true;
    }
    await new Promise(r => setTimeout(r, 500)); // yeniden başlatma sürüyor olabilir
  }
  return false;
}
async function api(yol, govde) {
  OT ??= await oturum();
  const h = OT.web ? { 'x-denk-web': '1' } : { 'x-denk-belirtec': OT.belirtec, ...(OTURUM ? { 'x-denk-oturum': OTURUM } : {}) };
  // Kayıt yazan her isteğe yeni kimlik: çift tıklamada motor işlemi ikinci kez yapmaz.
  if (govde) Object.assign(h, { 'content-type': 'application/json', 'x-denk-istek': crypto.randomUUID().replace(/-/g, '') });
  let r;
  try { r = await fetch(`${OT.adres}/api${yol}`, govde ? { method: 'POST', headers: h, body: JSON.stringify(govde) } : { headers: h }); }
  catch (e) {
    if (await motorYenidenMi()) throw new Error('Program yeniden başlatıldı; tekrar giriş yapın');
    throw new Error(WEB ? 'Sunucuya ulaşılamadı. İnternet bağlantınızı kontrol edin.' : 'Program motoruna ulaşılamadı. Programı kapatıp açın.');
  }
  const v = await r.json();
  if (!r.ok) { const e = new Error(v.hata ?? `Hata ${r.status}`); e.kod = v.kod; throw e; }
  return v;
}
/** Web kapısının kendi uçları (firma kodu); yalnız web ve mobilde. */
async function webIstek(yol, govde) {
  const r = await fetch(`/web${yol}`, govde ? { method: 'POST', headers: { 'x-denk-web': '1', 'content-type': 'application/json' }, body: JSON.stringify(govde) } : { headers: { 'x-denk-web': '1' } });
  const v = await r.json();
  if (!r.ok) { const e = new Error(v.hata ?? `Hata ${r.status}`); e.kod = v.kod; throw e; }
  return v;
}
// Web ve mobil: önce firma kodu (işletme sahibi masaüstünde Ayarlar > Bulut'tan verir), sonra olağan giriş.
async function firmaEkrani() {
  let d;
  try { d = await webIstek('/durum'); }
  catch (e) { $('#sayfa').innerHTML = kart(`<h1>${esc(document.title)}</h1><p class="sub">${esc(e.message)}</p>`); return false; }
  if (d.onizleme || d.firma) { if (d.firma) $('#firma').textContent = d.firma.unvan; return true; }
  tamEkranKapat();
  $('#sayfa').innerHTML = kart(`<h1>Firma kodu</h1>
    <p class="sub">İşletme sahibinin masaüstündeki Denk programında, Ayarlar > Bulut bölümünde görünen firma kodunu girin.</p>
    <form id="girisFormu"><label>Firma kodu<input name="kod" autocomplete="organization" autocapitalize="characters" placeholder="ABCDE-12345" required></label>
    <button class="btn pri" type="submit">Devam</button><div class="err" id="girisHata" hidden></div></form>`);
  await formBekle(async f => { const r = await webIstek('/firma', f); $('#firma').textContent = r.firma.unvan; });
  return true;
}
if (WEB && 'serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});

// ── Giriş ve ilk kurulum (sade; arayüz çalışmasında yeniden tasarlanacak) ──
const kart = ic => `<div class="card" style="max-width:440px;margin:40px auto;padding:20px">${ic}</div>`;
function formBekle(gonder) {
  return new Promise(ok => $('#girisFormu').addEventListener('submit', async e => {
    e.preventDefault();
    try { await gonder(Object.fromEntries(new FormData(e.target))); ok(true); }
    catch (er) { $('#girisHata').hidden = false; $('#girisHata').textContent = er.message; }
  }));
}

// Veritabanı bu bilgisayarın kasasındaki anahtarla açılamadıysa (yeni bilgisayar, kasa silinmiş): kurtarma anahtarı istenir.
async function kilitEkrani() {
  tamEkranKapat();
  $('#sayfa').innerHTML = kart(`<h1>Kayıtlar kilitli</h1>
    <p class="sub">Kayıtlarınız şifreli. Bu bilgisayarda anahtar bulunamadı. Kurulumda yazdığınız 24 karakterlik kurtarma anahtarını girin.</p>
    <form id="girisFormu"><label>Kurtarma anahtarı<input name="kurtarma" autocomplete="off" spellcheck="false" placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX" required></label>
    <button class="btn pri" type="submit">Kilidi aç</button><div class="err" id="girisHata" hidden></div></form>`);
  return formBekle(f => api('/kilit-ac', f));
}

// Kurtarma anahtarı: işletme sahibine bir kez gösterilir, yazdığını onaylayana kadar her girişte sorulur.
async function kurtarmaEkrani() {
  tamEkranKapat();
  let { kod } = await api('/kurtarma-anahtari');
  if (!kod) {
    $('#sayfa').innerHTML = kart(`<h1>Kurtarma anahtarı</h1>
      <p class="sub">Kurtarma anahtarınız henüz onaylanmadı. Yeni bir anahtar üretmek için parolanızı girin. Yenisini onaylayınca eski anahtar bu veritabanını açmaz; eski yedekler yine eski anahtarla açılır.</p>
      <form id="girisFormu"><label>Parolanız<input name="parola" type="password" autocomplete="current-password" required></label>
      <button class="btn pri" type="submit">Yeni anahtar üret</button><div class="err" id="girisHata" hidden></div></form>`);
    await formBekle(async f => { kod = (await api('/kurtarma-anahtari/yenile', f)).kod; });
  }
  $('#sayfa').innerHTML = kart(`<h1>Kurtarma anahtarınız</h1>
    <p class="sub">Kayıtlarınız şifreli. Bilgisayar değişir ya da bozulursa kayıtlarınızı yalnız bu anahtarla açabilirsiniz.
    Kâğıda yazın ve bilgisayardan ayrı, güvenli bir yerde saklayın. Kaybolursa kimse (biz de) kayıtları açamaz.</p>
    <p style="font:600 20px/1.6 ui-monospace,monospace;letter-spacing:1px;text-align:center;user-select:all">${esc(kod)}</p>
    <form id="girisFormu"><label><input type="checkbox" required> Yazdım ve güvenli bir yere koydum</label>
    <button class="btn pri" type="submit">Onayla</button><div class="err" id="girisHata" hidden></div></form>`);
  return formBekle(() => api('/kurtarma-anahtari/onayla', {}));
}

async function girisEkrani() {
  if (WEB && !(await firmaEkrani())) return new Promise(() => {});
  let o = await api('/oturum');
  if (o.kilitli) { await kilitEkrani(); o = await api('/oturum'); }
  if (o.kullanici) { if (o.guvenlik?.kurtarmaOnayBekliyor && o.kullanici.rol === 'sahip') await kurtarmaEkrani(); return true; }
  const kurulum = o.kurulumGerekli;
  const ekran = tamEkran(girisHtml({ kurulum, ofisSecilebilir: o.ofisSecilebilir }), 'gr'); girisOlaylari(ekran);
  return new Promise(ok => $('#girisFormu').addEventListener('submit', async e => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    if (!f.kod) delete f.kod;
    try {
      const r = await api(kurulum ? '/kurulum' : '/giris', f); OTURUM = r.oturum;
      try { localStorage.setItem('denk.sonGiren', JSON.stringify({ ad: f.ad })); } catch { /* saklanamazsa her seferinde sorulur */ }
      tamEkranKapat();
      if (o.guvenlik?.kurtarmaOnayBekliyor && r.kullanici.rol === 'sahip') await kurtarmaEkrani();
      acilisEkrani('Ana sayfa hazırlanıyor…');
      ok(true);
    }
    catch (er) { $('#girisHata').hidden = false; $('#girisHata').textContent = er.message; }
  }));
}

// ── Menü. Görünüme göre değişir (küçük işletme, büyük işletme; mali müşavir ofisi ayrıca "Ofis" başlığı alır).
// Küçük işletmede hiçbir ekran kaldırılmaz: muhasebeci ekranları "Daha fazla" altına iner. Hazır olmayan ekranlar "sırada" yazar. ──
const MENULER = {
  kucuk: [
    ['Genel', [['ana', 'Ana Sayfa'], ['belgeler', 'Belgeler'], ['musavir', 'Mali Müşavirim']]],
    ['Satış ve alış', [['faturalar', 'Faturalar'], ['cariler', 'Müşteriler ve Tedarikçiler']]],
    ['Kasa ve Banka', [['kasa', 'Hesaplarım']]],
    ['Vergi', [['vergi', 'Vergiler ve Son Günler']]],
    ['Daha fazla', [['stok', 'Stok'], ['pazaryeri', 'Pazaryeri'], ['bordro', 'Personel'], ['bakiyeler', 'Hesap Bakiyeleri'], ['hesapPlani', 'Hesap Planı'], ['raporlar', 'Mali Tablolar ve Raporlar']]],
    ['Sistem', [['ayarlar', 'Ayarlar']]],
  ],
  buyuk: [
    ['Genel', [['ana', 'Ana Sayfa'], ['belgeler', 'Belgeler'], ['musavir', 'Mali Müşavirim']]],
    ['Satış ve alış', [['faturalar', 'Faturalar'], ['pazaryeri', 'Pazaryeri'], ['cariler', 'Cari Hesaplar'], ['stok', 'Stok']]],
    ['Finans', [['kasa', 'Kasa & Banka']]],
    ['Muhasebe', [['hesapPlani', 'Hesap Planı'], ['bakiyeler', 'Hesap Bakiyeleri'], ['raporlar', 'Mali Tablolar'], ['vergi', 'Vergi & Beyanname']]],
    ['Personel', [['bordro', 'Personel & Bordro']]],
    ['Sistem', [['ayarlar', 'Ayarlar']]],
  ],
};
// Görünüm şimdilik sabit; ilk kurulum soruları (çalışan, stok, müşavir, ciro) tasarlanınca firma ayarından gelecek.
let GORUNUM = 'kucuk';
let MENU = MENULER[GORUNUM];
let rozet = {}, OFIS = false;
// ── TASARIM ÖRNEKLERİ (geçici, 16-17 Ara gecesi): küçük işletme görünümünde her sayfa için birden çok tasarım. Kullanıcı önizlemede
// sayfa sayfa seçer; seçim gelince seçilmeyen örneklerin kodu silinir ve bu bölüm kalkar. Önizleme çubuğu window.denkOrnek'i kullanır.
const ORNEKLER = {
  ayarlar: [['Solda bölümler', 'Solda bölüm listesi (her birinin ne işe yaradığı yazılı), sağda seçilen bölüm.'], ['Kartlar', 'Önce bütün bölümler kart olarak; birine tıklayınca o bölüm açılır, "← Ayarlar" ile geri dönülür.']],
  stok: [['Ürün kartları', 'Her ürün bir kart; elde ne kadar kaldığı çubukla, azalanlar önde.'], ['Sade liste', 'Ürün, elinizdeki miktar, değeri, satış fiyatı ve durumu; azalanlar en üstte.']],
  pazaryeri: [['Mağazalar', 'Trendyol, Hepsiburada, n11, Amazon kutuları; bağlanınca ne olacağı adım adım.'], ['Adım adım bağlan', 'Trendyol bağlantısı üç adımda, form sayfanın ortasında.']],
  bordro: [['Kişi kartları', 'Her çalışan bir kart: eline geçen ve size maliyeti.'], ['Sade tablo', 'Çalışan, brüt maaş, eline geçen, size maliyeti.']],
  bakiyeler: [['Gruplu', 'Hesaplar sade adlarla gruplanır: elinizdeki varlıklar, borçlar, gelirler, giderler.'], ['Klasik tablo', 'Borç ve alacak sütunlu muhasebe tablosu, grup başlıklarıyla.']],
  raporlar: [['Özet', 'Kâr ya da zarar, 30 gün sonraki paranız, geciken alacaklar ve dikkat edilecekler; tam tablolar altta.'], ['Sekmeli', 'Kâr ve zarar, varlık ve borçlar, alacaklar, nakit, kontroller ayrı sekmelerde.']],
  vergi: [['Ne kadar, ne zaman', 'En üstte bu ay ödenecek toplam vergi ve son gün; KDV nasıl hesaplandı açıkça; yaklaşan son günler.'], ['Takvim', 'Ay takvimi üzerinde son günler ve tutarlar; yanda KDV ve muhtasar.'], ['Zaman çizgisi', 'Son günler sırayla, her birinde ne olduğu ve kaç gün kaldığı.']],
  kasa: [['Hesap kartları', 'Toplam paranız en üstte, her hesap bir kart; altta bekleyen banka hareketleri ve son hareketler.'], ['İki sütun', 'Solda hesaplar ve düğmeler, sağda bekleyen ve son hareketler.'], ['Önce bekleyenler', 'Bankadan gelen ve onay bekleyen hareketler en üstte; hesaplar küçük kutularda.']],
  cariler: [['Sekmeli liste', 'Müşteriler ve tedarikçiler ayrı sekmede; her satırda "size borçlu" ya da "siz borçlusunuz" ve hatırlat düğmesi.'], ['Kartlar', 'Her kişi ya da firma bir kart: bakiye, vadesi geçen, hatırlat ve fatura kes.'], ['Kim borçlu', 'İki sütun: size borçlu olanlar ve sizin borçlu olduklarınız, tutara göre çubuklarla.']],
  faturalar: [['Sade liste', 'Üç özet rakam, altında tarih, kime, tutar ve durum; teknik sütunlar fatura açılınca görünür.'], ['Kartlar', 'Her fatura bir kart: kime, ne kadar, durumu.'], ['Aylara göre', 'Faturalar ay ay gruplanır, her ayın toplamı başlıkta.']],
  musavir: [['Sırayla', 'Önce sizden istenenler (son güne kalan gün sayısıyla), altında yazışma.'], ['İki sütun', 'Solda mali müşaviriniz ve istekleri, sağda sohbet.'], ['Tek sohbet', 'Her şey tek sohbet penceresinde; istekler en üstte sabit.']],
  belgeler: [['Liste', 'Üstte bırakma alanı, altta sekmeli liste; her satırda yapılacak işin düğmesi.'], ['Üç kutu', 'Belgeler durumuna göre üç sütunda: onayınızı bekleyen, sorunlu, kaydedilen.'], ['Yan yana', 'Solda belge listesi, sağda seçilen belgenin kendisi ve onay formu; sırayla tek tek onaylanır.']],
};
const ORNEK = {};
const ornekAnahtar = s => GORUNUM === 'kucuk' ? s : `${GORUNUM}.${s}`;
// Varsayılanı 0 olmayan gruplar (kullanıcıya öneri: döviz üst çubukta).
const ORNEK_VARSAYILAN = { doviz: 2 };
const ornek = s => ORNEK[ornekAnahtar(s)] ?? ORNEK_VARSAYILAN[s] ?? 0;
let SONRA = null; // sayfa çizildikten sonra çalışacak iş (örneğin ilk belgeyi açmak)
// Bir sayfada birden çok seçim grubu olabilir (ör. Faturalar sayfası ve fatura kesme formu).
const EK_ORNEKLER = { ana: [['doviz', 'Döviz köşesi', [['Başlıkta', 'Selamın sağında küçük bir şerit: dolar ve euro, önceki güne göre değişim, kurun tarihi.'], ['Kart', 'Vergi günlerinin üstünde küçük bir kart; alış ve satış ayrı görünür.'], ['Üst çubukta', 'Tarihin yanında; her ekranda görünür, ana sayfaya yer kaplamaz.'], ['Sol menüde', 'Menünün altında liste: dolar ve euro alt alta, değişim ve kurun tarihi; her ekranda görünür.']]]], faturalar: [['faturaFormu', 'Fatura kesme formu', [['Sade form', 'Sayfanın içinde açılır; yalnız gerekli alanlar, tutar yazdıkça toplam görünür; tevkifat ve istisna "Gelişmiş" altında.'], ['Kâğıt fatura gibi', 'Form, basılı bir faturaya benzer: üstte siz ve müşteri, ortada kalemler, sağ altta toplam.']]]] };
window.denkOrnek = {
  durum: () => { const [O, E] = ornekListe(); return { gorunum: GORUNUM, sayfa: aktif, sayfaAdi: sayfaAdi(aktif), gruplar: [...(O[aktif] ? [[aktif, null, O[aktif]]] : []), ...(E[aktif] ?? [])].map(([k, ad, o]) => ({ anahtar: k, ad, ornekler: o, secili: ornek(k) })) }; },
  sec: async (k, i) => { ORNEK[ornekAnahtar(k)] = i; if (k === 'menu') { menuCiz(aktif); window.dispatchEvent(new Event('denk-sayfa')); return; } if (k === 'doviz') { await dovizYerlestir(); window.dispatchEvent(new Event('denk-sayfa')); return; } if (k === aktif) return git(aktif); if (k === 'faturaFormu') { await git('faturalar'); await faturaFormu(); } window.dispatchEvent(new Event('denk-sayfa')); },
  // Önizlemede görünüm değiştirme (programda ilk kurulum sorularından gelecek).
  gorunum: async g => {
    if (g === GORUNUM) return;
    GORUNUM = g; MENU = MENULER[g === 'kucuk' ? 'kucuk' : 'buyuk']; AYAR_KART_ACIK = false;
    window.__ONZ_OFIS?.(g === 'musavir');
    OFIS = g === 'musavir'; seritCiz(null);
    try { kisiCiz((await api('/oturum')).kullanici); } catch { /* menü yine çizilir */ }
    if (g === 'musavir') await ofisListesiAl();
    await git(g === 'musavir' ? 'ofisAna' : 'ana'); zilYenile();
  } };
// Alt başlıklar (kullanıcı 24 Ara): Faturalar'a tıklanınca altında Kestiğim / Gelen; Hesap Planı'nda sınıflar.
const ALT_MENU = {
  faturalar: () => [['satis', 'Kestiğim faturalar', FATURA.tur === 'satis'], ['alis', 'Gelen faturalar', FATURA.tur === 'alis']],
  hesapPlani: () => Object.entries(HESAP_SINIFI).map(([k, ad]) => [k, ad, HESAP_PLANI.sinif === k]),
};
function altMenu(k, aktif) {
  if (k !== aktif || !ALT_MENU[k]) return '';
  return `<div class="nav-alt" role="group">${ALT_MENU[k]().map(([v, ad, secili]) => `<button class="nav alt" data-git="${k}" data-alt="${esc(v)}" ${secili ? 'aria-current="true"' : ''}><span class="ad">${esc(ad)}</span></button>`).join('')}</div>`;
}
function menuCiz(aktif) {
  $('#menu').classList.toggle('simgeli', simgeli());
  $('#menu').innerHTML = mukellefSecici() + menuGruplari().map(([g, ogeler]) => `<div class="grp">${g}</div>` + ogeler.map(([k, ad, sirada]) =>
    `<button class="nav" data-git="${k}" ${sirada ? 'disabled' : ''} ${k === aktif ? 'aria-current="page"' : ''} ${ALT_MENU[k] ? `aria-expanded="${k === aktif}"` : ''}>${simgeli() ? `<span class="simge">${MENU_SIMGE[k] ?? ''}</span>` : ''}<span class="ad">${ad}</span>${sirada ? `<span class="soon">${typeof sirada === 'string' ? sirada : 'sırada'}</span>` : rozet[k] ? `<span class="badge">${rozet[k]}</span>` : ''}</button>${altMenu(k, aktif)}`).join('')).join('')
    + menuDoviz() + `<div class="foot">${WEB ? 'Kayıtlar Türkiye\'deki Denk sunucusunda, şifreli.' : 'Kayıtlar bu bilgisayarda.'}<br>Tutarlar doğrulanmamış kural tablolarına dayanır; mali müşavir incelemesi bekleniyor.</div>`;
}
$('#menu').addEventListener('click', e => {
  const b = e.target.closest('[data-git]'); if (!b || b.disabled) return;
  if (b.dataset.alt !== undefined) {
    if (b.dataset.git === 'faturalar') { FATURA.tur = b.dataset.alt; FATURA.kesim = false; SECENEK = undefined; }
    if (b.dataset.git === 'hesapPlani') { HESAP_PLANI.sinif = b.dataset.alt; if (aktif === 'hesapPlani') { menuCiz(aktif); return hesapPlaniKaydir(); } }
  }
  git(b.dataset.git);
});
// Sayfa içindeki kısayollar (ana sayfa kutuları gibi) da aynı yolla açılır.
// Kutunun içindeki kendi düğmesi (ör. "Borçlulara hatırlat") kutunun ekran geçişini tetiklemez.
$('#sayfa').addEventListener('click', e => { const b = e.target.closest('[data-git]'); if (b && !(e.target.closest('button, a') && e.target.closest('button, a') !== b)) git(b.dataset.git); });
$('#sayfa').addEventListener('keydown', e => { const b = e.target.closest?.('[data-git]'); if (b && e.key === 'Enter') git(b.dataset.git); });

// ── Küçük işletme Belgeler ekranı: büyük yükleme alanı, belge gönderme yolları (WhatsApp, e-posta, telefon), durum süzgeci,
// her belgede yapılacak işin düğmesi. Kurulum formları (IMAP, WhatsApp numaraları) gizli; ilgili karttan açılır. ──
let BELGE_FILTRE = 'bekleyen';
function belgelerKucuk(b, ep, wa, DURUM, KANAL) {
  const bekleyen = b.filter(x => x.durum === 'okundu' || x.durum === 'okunamadi' || x.durum === 'mukerrer');
  const say = { bekleyen: bekleyen.length, kaydedilen: b.filter(x => x.durum === 'onaylandi').length, tumu: b.length };
  const liste = BELGE_FILTRE === 'bekleyen' ? bekleyen : BELGE_FILTRE === 'kaydedilen' ? b.filter(x => x.durum === 'onaylandi') : b;
  const eb = ep?.baglanti;
  const IS = { okundu: 'Kontrol et ve onayla', okunamadi: 'Ne yapmalıyım?', mukerrer: 'İncele', onaylandi: 'Görüntüle' };
  const DOSYA_IKON = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 3h7l4 4v14H7z"/><path d="M14 3v4h4"/></svg>';
  const sekme = (k, ad) => `<button class="filtre ${BELGE_FILTRE === k ? 'secili' : ''}" data-belge-filtre="${k}" aria-pressed="${BELGE_FILTRE === k}">${ad}<span>${say[k]}</span></button>`;
  const kanal = (id, ad, durum, acik, ic) => `<button class="kanal-kart" ${id ? `data-kanal-ac="${id}"` : 'disabled'}>${ic}<div><b>${ad}</b><small class="${acik ? 'ok' : ''}">${durum}</small></div>${id ? '<span class="kanal-ok">Ayarla</span>' : ''}</button>`;
  const satir = x => { const [ad, sinif] = DURUM[x.durum] ?? [esc(x.durum), 'p-ink'];
      return `<div class="belge-satir ${x.durum}"><span class="belge-ikon">${DOSYA_IKON}</span>
        <div class="belge-bilgi"><b>${esc(x.unvan ?? x.dosyaAdi)}</b><small>${x.unvan ? `${esc(x.dosyaAdi)} · ` : ''}${KANAL[x.kanal] ?? esc(x.kanal)} · ${tarih(x.geldi)}</small>${x.hata || x.uyarilar?.[0] ? `<small class="belge-not">${esc(x.hata ?? x.uyarilar[0])}</small>` : ''}</div>
        <div class="belge-tutar num">${x.toplam ? tl(x.toplam) : ''}</div><span class="pill ${sinif}">${ad}</span>
        <button class="btn sm ${x.durum === 'okundu' ? 'pri' : ''}" data-belge="${esc(x.id)}">${IS[x.durum] ?? 'Aç'}</button></div>`; };
  const bas = `<div class="head"><div><h1>Belgeler</h1><div class="sub">Fiş ve faturalarınız. Hiçbiri siz onaylamadan deftere yazılmaz.</div></div></div>
    `, birak = `<label class="belge-birak">
      <svg viewBox="0 0 24 24" width="36" height="36" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 15V4"/><path d="m7.5 8.5 4.5-4.5 4.5 4.5"/><path d="M5 15v4h14v-4"/></svg>
      <b>Fiş ya da faturayı buraya sürükleyin</b><span class="sub">ya da <u>bilgisayardan seçin</u> · fotoğraf, PDF, e-Fatura XML · birden çok dosya olur</span>
      <input type="file" id="belgeDosya" accept="image/*,application/pdf,.xml,.zip" multiple hidden></label>
    `, kanallar = `<div class="kanallar">
      ${kanal(wa ? 'kanalWhatsapp' : '', 'WhatsApp\'tan gönder', wa ? (wa.numaralar.length ? `${wa.numaralar.length} numara tanımlı` : 'Numara tanımlı değil') : 'Bulut açılınca kullanılır', wa?.numaralar.length, '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 12a8 8 0 0 1-11.8 7L4 20l1.1-4A8 8 0 1 1 20 12z"/></svg>')}
      ${kanal(ep ? 'kanalEposta' : '', 'E-postayla gönder', eb ? `Bağlı: ${esc(eb.kullanici)}` : 'Bağlı değil', !!eb, '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg>')}
      ${kanal('', 'Telefondan fotoğraf çek', 'Denk telefon uygulamasıyla', false, '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="7" y="2.5" width="10" height="19" rx="2"/><path d="M11 18.5h2"/></svg>')}
    </div>
    `, ayarlar = `${ep ? `<details class="card kanal-ayar" id="kanalEposta" hidden><summary><b>E-postayla belge alma</b></summary>
      <p class="sub">Bu posta kutusuna gelen e-postaların PDF, fotoğraf ve XML ekleri buraya düşer. Şifre bu bilgisayarın şifre kasasında saklanır. Gmail ve Zoho'da "uygulama şifresi" kullanın.</p>
      <form id="epostaBaglanti" class="grid two">
        <label>IMAP sunucusu<input name="sunucu" value="${esc(eb?.sunucu ?? '')}" placeholder="imap.zoho.eu" required></label>
        <label>Port<input name="port" inputmode="numeric" value="${esc(eb?.port ?? '993')}"></label>
        <label>Kullanıcı adı<input name="kullanici" value="${esc(eb?.kullanici ?? '')}" placeholder="belge@alanadiniz.com" required></label>
        <label>Şifre<input name="sifre" type="password" autocomplete="off" placeholder="${eb ? 'değiştirmek için yazın' : ''}"></label>
        <label style="grid-column:1/-1">Yalnız bu adreslerden kabul et (boşsa herkesten)<input name="izinli" value="${esc(eb?.izinli ?? '')}" placeholder="muhasebe@tedarikci.com, ayse@ornek.com"></label>
        <div><button class="btn pri" type="submit">Kaydet ve dene</button> ${eb?.acik ? '<button type="button" class="btn" data-eposta-cek>Şimdi kontrol et</button>' : ''}</div>
      </form><div id="epostaSonuc"></div></details>` : ''}
    ${wa ? `<details class="card kanal-ayar" id="kanalWhatsapp" hidden><summary><b>WhatsApp'tan belge alma</b></summary>
      <p class="sub">Bu numaralardan Denk'in WhatsApp hattına gönderilen fiş, fatura fotoğrafı ve PDF'ler buraya düşer. Belge sunucumuzda yalnız sizin bilgisayarlarınızın açabileceği şifreli halde, alınana kadar durur.</p>
      <form id="whatsappNumaralar"><label>Telefon numaraları (her satıra bir tane, en çok 20)<textarea name="numaralar" rows="3" placeholder="0532 123 45 67">${esc(wa.numaralar.join('\n'))}</textarea></label>
        <button class="btn pri" type="submit">Kaydet</button></form><div id="whatsappSonuc"></div></details>` : ''}
    `;
  const sira = ornek('belgeler');
  // Örnek B ve C için ince yükleme şeridi ve küçük kanal bağlantıları (büyük alanın yerine).
  const serit = `<label class="belge-birak serit"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 15V4"/><path d="m7.5 8.5 4.5-4.5 4.5 4.5"/><path d="M5 15v4h14v-4"/></svg>
      <span><b>Belge ekle</b> · sürükleyin ya da <u>seçin</u></span><input type="file" id="belgeDosya" accept="image/*,application/pdf,.xml,.zip" multiple hidden></label>`;
  const kanalLink = `<div class="kanal-link"><span class="sub">Başka yollar:</span>
      <button class="link" ${wa ? 'data-kanal-ac="kanalWhatsapp"' : 'disabled'}>WhatsApp${wa ? '' : ' (bulut açılınca)'}</button>
      <button class="link" ${ep ? 'data-kanal-ac="kanalEposta"' : 'disabled'}>E-posta${eb ? ' · bağlı' : ' · bağlı değil'}</button>
      <button class="link" disabled>Telefon uygulaması</button></div>`;
  if (sira === 1) {
    const kart = x => { const [ad, sinif] = DURUM[x.durum] ?? [esc(x.durum), 'p-ink'];
      return `<div class="kutu-kart ${x.durum}"><div class="kutu-ust"><b>${esc(x.unvan ?? x.dosyaAdi)}</b>${x.toplam ? `<span class="num">${tl(x.toplam)}</span>` : ''}</div>
        <small class="sub">${x.unvan ? `${esc(x.dosyaAdi)} · ` : ''}${KANAL[x.kanal] ?? esc(x.kanal)} · ${tarih(x.geldi)}</small>
        ${x.hata || x.uyarilar?.[0] ? `<small class="belge-not">${esc(x.hata ?? x.uyarilar[0])}</small>` : ''}
        <div class="kutu-alt"><span class="pill ${sinif}">${ad}</span><button class="btn sm ${x.durum === 'okundu' ? 'pri' : ''}" data-belge="${esc(x.id)}">${IS[x.durum] ?? 'Aç'}</button></div></div>`; };
    const kolon = (baslik, aciklama, l, sinif, bos) => `<section class="kutu-kolon ${sinif}"><div class="kutu-bas"><b>${baslik}</b><span class="sayi">${l.length}</span></div>
      <small class="sub">${aciklama}</small>${l.length ? l.map(kart).join('') : `<div class="kutu-bos">${bos}</div>`}</section>`;
    return `${bas}<div class="belge-ust">${serit}${kanalLink}</div>${ayarlar}<div id="belgePanel"></div>
      <div class="kutular">
        ${kolon('Onayınızı bekliyor', 'Okundu; kontrol edip onaylayın.', b.filter(x => x.durum === 'okundu'), 'k-bekle', 'Onay bekleyen belge yok.')}
        ${kolon('Sorunlu', 'Okunamadı ya da daha önce gelmiş.', b.filter(x => x.durum === 'okunamadi' || x.durum === 'mukerrer'), 'k-sorun', 'Sorunlu belge yok.')}
        ${kolon('Kaydedildi', 'Deftere yazıldı.', b.filter(x => x.durum === 'onaylandi'), 'k-tamam', 'Bu ay kaydedilen belge yok.')}
      </div>`;
  }
  if (sira === 2) {
    const sirali = [...b.filter(x => x.durum === 'okundu'), ...b.filter(x => x.durum === 'okunamadi' || x.durum === 'mukerrer'), ...b.filter(x => x.durum === 'onaylandi')];
    const ilk = sirali.find(x => x.durum !== 'onaylandi') ?? sirali[0];
    if (ilk) SONRA = async () => { document.querySelector(`.yy-satir[data-belge="${CSS.escape(ilk.id)}"]`)?.classList.add('secili'); try { await belgeGoster(ilk.id); } catch {} };
    return `${bas}<div class="belge-ust">${serit}${kanalLink}</div>${ayarlar}
      <div class="yan-yana"><div class="yy-liste"><div class="yy-bas"><b>${bekleyen.length} belge sizi bekliyor</b></div>
        ${sirali.length ? sirali.map(x => { const [ad, sinif] = DURUM[x.durum] ?? [esc(x.durum), 'p-ink'];
          return `<button class="yy-satir ${x.durum}" data-belge="${esc(x.id)}"><span class="belge-ikon">${DOSYA_IKON}</span><span class="yy-ic"><b>${esc(x.unvan ?? x.dosyaAdi)}</b><small>${KANAL[x.kanal] ?? esc(x.kanal)} · ${tarih(x.geldi)}${x.toplam ? ` · ${tl(x.toplam)}` : ''}</small></span><span class="pill ${sinif}">${ad}</span></button>`; }).join('')
          : '<div class="empty">Belge yok.</div>'}</div>
        <div class="yy-detay"><div id="belgePanel"><div class="empty">Soldan bir belge seçin.</div></div></div></div>`;
  }
  return `${bas}${birak}${kanallar}${ayarlar}<div id="belgePanel"></div>
    <div class="filtreler">${sekme('bekleyen', 'Sizi bekleyen')}${sekme('kaydedilen', 'Kaydedilen')}${sekme('tumu', 'Tümü')}</div>
    <div class="belge-liste">${liste.length ? liste.map(satir).join('')
      
      : `<div class="card empty">${BELGE_FILTRE === 'bekleyen' ? 'Sizi bekleyen belge yok. Hepsi kaydedildi.' : 'Belge yok.'}</div>`}</div>`;
}
// ── Küçük işletme Mali Müşavirim: müşavirin istedikleri önde, yazışma sohbet gibi, muhasebe programına aktarım altta açılır bölümde. ──
const gunKaldi = g => g ? Math.round((Date.parse(g) - Date.parse(BUGUN || new Date().toISOString().slice(0, 10))) / 86_400_000) : null;
const kalanYazi = g => { const k = gunKaldi(g); return k === null ? '' : k < 0 ? `${-k} gün geçti` : k === 0 ? 'bugün son gün' : `${k} gün kaldı`; };
const basHarf = ad => String(ad ?? '?').split(/\s+/).filter(Boolean).slice(0, 2).map(x => x[0].toLocaleUpperCase('tr')).join('');
function musavirKucuk(m, acik, kapali, talepSatiri, aktarim) {
  const sira = ornek('musavir');
  const mmAd = m.mesajlar.find(x => x.rol === 'mali-musavir')?.kim ?? 'Mali müşaviriniz';
  const aktarimBolum = `<details class="card musavir-aktarim"><summary><b>Mali müşaviriniz için: muhasebe programına aktarım</b><small class="sub"> · kayıtları onun programına dosya olarak verir</small></summary>${aktarim.replace('class="card" id="aktarimFormu" style="margin-top:14px"', 'id="aktarimFormu"').replace('<h2>Muhasebe programına aktarım</h2>', '')}</details>`;
  const istekKart = t => { const k = gunKaldi(t.sonTarih);
    return `<div class="istek-kart ${k !== null && k <= 3 ? 'acil' : ''}"><div class="istek-ic"><small class="istek-tur">${TALEP_TUR[t.tur] ?? esc(t.tur)}${t.donem ? ` · ${esc(t.donem)}` : ''}</small><b>${esc(t.baslik)}</b>${t.ayrinti ? `<span>${esc(t.ayrinti)}</span>` : ''}</div>
      <div class="istek-yan">${t.sonTarih ? `<span class="pill ${k !== null && k <= 3 ? 'p-bad' : 'p-warn'}">${kalanYazi(t.sonTarih)}</span><small class="sub">son gün ${tarih(t.sonTarih)}</small>` : ''}
      <div class="istek-dugme">${t.tur === 'eksik-belge' ? '<button class="btn sm pri" data-git="belgeler">Belgeyi yükle</button>' : ''}<button class="btn sm" data-talep="${t.no}">Cevap yaz</button></div></div></div>`; };
  const balon = x => { const o = x.rol === 'mali-musavir';
    return `<div class="balon ${o ? 'onun' : 'benim'}"><div>${esc(x.metin)}</div><small>${o ? esc(x.kim) + ' · ' : ''}${tarih(x.zaman)}${x.okundu || !o ? '' : ' · yeni'}</small></div>`; };
  const yazisma = `<div class="sohbet-akis">${m.mesajlar.length ? m.mesajlar.map(balon).join('') : '<div class="empty">Henüz mesaj yok. İlk mesajı siz yazın.</div>'}</div>
    <form id="mesajFormu" class="sohbet-yaz"><input name="metin" placeholder="Mali müşavirinize yazın" required><button class="btn pri">Gönder</button></form><div class="err" id="mesajHata" hidden></div>`;
  const kisiKart = `<div class="card musavir-kisi"><span class="kisi-yuvarlak">${basHarf(mmAd)}</span><div><b>${esc(mmAd)}</b><small class="sub">Mali müşaviriniz · beyannamelerinizi o verir</small></div></div>`;
  const kapaliBolum = kapali.length ? `<details style="margin-top:10px"><summary class="sub">Biten istekler (${kapali.length})</summary><div class="list">${kapali.map(talepSatiri).join('')}</div></details>` : '';
  const bas = `<div class="head"><div><h1>Mali Müşavirim</h1><div class="sub">Mali müşaviriniz ne istedi, ne yazdı; hepsi tarihiyle burada saklanır.</div></div></div><div id="musavirPanel"></div>`;
  if (sira === 1) return `${bas}<div class="musavir-iki"><div class="musavir-sol">${kisiKart}
      <h2 class="bolum">Sizden istenenler${acik.length ? ` <span class="sayi-rozet">${acik.length}</span>` : ''}</h2>
      ${acik.length ? acik.map(istekKart).join('') : '<div class="card empty">Şu an sizden istenen bir şey yok.</div>'}${kapaliBolum}</div>
      <div class="card musavir-sohbet"><h2>Yazışma</h2>${yazisma}</div></div>${aktarimBolum}`;
  if (sira === 2) return `${bas}<div class="card musavir-tek">
      <div class="tek-ust"><span class="kisi-yuvarlak">${basHarf(mmAd)}</span><div><b>${esc(mmAd)}</b><small class="sub">Mali müşaviriniz</small></div></div>
      ${acik.length ? `<div class="sabit-istek"><b>Sizden istenen ${acik.length} şey var</b>${acik.map(t => `<div class="sabit-satir"><span>${esc(t.baslik)}${t.sonTarih ? ` · <b class="${gunKaldi(t.sonTarih) <= 3 ? 'down' : ''}">${kalanYazi(t.sonTarih)}</b>` : ''}</span><span>${t.tur === 'eksik-belge' ? '<button class="btn sm pri" data-git="belgeler">Yükle</button> ' : ''}<button class="btn sm" data-talep="${t.no}">Cevap yaz</button></span></div>`).join('')}</div>` : ''}
      ${yazisma}</div>${kapaliBolum}${aktarimBolum}`;
  return `${bas}${acik.length ? `<h2 class="bolum">Sizden istenenler <span class="sayi-rozet">${acik.length}</span></h2>${acik.map(istekKart).join('')}` : '<div class="card empty" style="margin-bottom:14px">Şu an sizden istenen bir şey yok.</div>'}${kapaliBolum}
    <h2 class="bolum" style="margin-top:22px">Yazışma</h2><div class="card">${yazisma}</div>${aktarimBolum}`;
}

// ── Küçük işletme Faturalar: satış/alış seçimi, üç özet rakam, sade liste; örnek B kartlar, örnek C aylara göre. ──
function faturalarKucuk(l, tur) {
  const sira = ornek('faturalar');
  const BELGE = { 'e-fatura': 'e-Fatura', 'e-arsiv': 'e-Arşiv' };
  const acik = l.filter(f => !f.iptal);
  const ay = (BUGUN || '').slice(0, 7);
  const buAy = acik.filter(f => f.tarih.startsWith(ay)), gecen = acik.filter(f => f.vadeTarihi && f.vadeTarihi < BUGUN);
  const top = a => a.reduce((t, f) => t + BigInt(f.odenecek), 0n);
  const durum = f => (f.iptal ? '<span class="pill p-bad">İptal</span>' : f.vadeTarihi && f.vadeTarihi < BUGUN ? `<span class="pill p-warn">Vadesi geçti</span>` : f.vadeTarihi ? `<span class="pill p-ink">Vade ${tarih(f.vadeTarihi)}</span>` : '<span class="pill p-ok">Kesildi</span>') + gonderimRozeti(f);
  const satis = tur === 'satis', kim = satis ? 'Müşteri' : 'Satıcı';
  const sekme = ''; // Kestiğim / Gelen seçimi sol menüde Faturalar'ın alt başlığı (kullanıcı 24 Ara)
  const bas = `<div class="head"><div><h1>${satis ? 'Kestiğim faturalar' : 'Gelen faturalar'}</h1><div class="sub">${satis ? 'Müşterilerinize kestiğiniz faturalar' : 'Size gelen alış faturaları'}</div></div>
    ${faturaYeniDugme(satis, 'btn pri buyuk-dugme')}</div>`;
  const ozet = `<div class="ozet-serit">
    <div><small>${AY_ADI[Number(ay.slice(5)) - 1] ?? 'Bu ay'} ayında</small><b class="num">${tl(top(buAy))}</b><span class="sub">${buAy.length} fatura</span></div>
    <div><small>Bu yıl toplam</small><b class="num">${tl(top(acik))}</b><span class="sub">${acik.length} fatura</span></div>
    <div class="${gecen.length ? 'uyari' : ''}"><small>Vadesi geçen</small><b class="num">${tl(top(gecen))}</b><span class="sub">${gecen.length ? `${gecen.length} fatura${satis ? ' · tahsil edilmedi' : ' · ödenmedi'}` : 'yok'}</span></div></div>`;
  const panel = '';
  const bos = `<div class="card empty">${satis ? 'Henüz fatura kesmediniz. Sağ üstteki düğmeyle ilk faturanızı kesin.' : 'Gelen fatura yok. e-Faturalar her gece kendiliğinden gelir.'}</div>`;
  if (sira === 1) return `${bas}${sekme}${ozet}${panel}${l.length ? `<div class="fatura-kartlar">${l.map(f => `<button class="fatura-kart ${f.iptal ? 'iptal' : ''}" data-fatura="${esc(f.anahtar)}">
      <div class="fk-ust"><b>${esc(f.cariUnvan)}</b>${durum(f)}</div><div class="fk-tutar num">${tl(f.odenecek)}</div>
      <div class="fk-alt"><span>${tarih(f.tarih)}</span><span>${BELGE[f.belgeTuru] ?? 'Alış faturası'}</span></div></button>`).join('')}</div>` : bos}`;
  if (sira === 2) {
    const gruplar = {}; for (const f of l) (gruplar[f.tarih.slice(0, 7)] ??= []).push(f);
    return `${bas}${sekme}${panel}${Object.keys(gruplar).length ? Object.entries(gruplar).map(([a, fl]) => `<div class="ay-grup"><div class="ay-bas"><b>${AY_ADI[Number(a.slice(5)) - 1]} ${a.slice(0, 4)}</b><span class="sub">${fl.length} fatura</span><b class="num">${tl(top(fl.filter(f => !f.iptal)))}</b></div>
      ${fl.map(f => `<div class="ay-satir tikla" data-fatura="${esc(f.anahtar)}" tabindex="0"><span class="num gun">${f.tarih.slice(8)}</span><span class="ad"><b>${esc(f.cariUnvan)}</b><small>${BELGE[f.belgeTuru] ?? 'Alış faturası'} · ${esc(f.no)}</small></span>${durum(f)}<b class="num tutar">${tl(f.odenecek)}</b></div>`).join('')}</div>`).join('') : bos}`;
  }
  return `${bas}${sekme}${ozet}${panel}${l.length ? `<div class="card tbl-wrap"><table class="sade"><thead><tr><th>Tarih</th><th>${kim}</th><th class="r">Tutar</th><th>Durum</th></tr></thead><tbody>
    ${l.map(f => `<tr class="tikla" data-fatura="${esc(f.anahtar)}" tabindex="0"><td class="num">${tarih(f.tarih)}</td><td><b>${esc(f.cariUnvan)}</b><small class="sub" style="display:block">${BELGE[f.belgeTuru] ?? 'Alış faturası'} · ${esc(f.no)}</small></td><td class="r num"><b>${tl(f.odenecek)}</b><small class="sub" style="display:block">KDV ${tl(f.kdv)}</small></td><td>${durum(f)}</td></tr>`).join('')}
    </tbody></table></div>` : bos}`;
}

// ── Küçük işletme Müşteriler ve Tedarikçiler: muhasebe dili yok; "size borçlu", "siz borçlusunuz". Örnek A sekmeli liste, B kartlar, C kim borçlu. ──
let CARI_SEKME = 'musteri';
function carilerKucuk(c) {
  const sira = ornek('cariler');
  const musteri = c.filter(x => x.tur !== 'tedarikci'), tedarikci = c.filter(x => x.tur !== 'musteri');
  const net = x => BigInt(x.alacak) - BigInt(x.borc);
  const top = l => l.reduce((t, x) => t + net(x), 0n);
  const alacakTop = c.filter(x => net(x) > 0n).reduce((t, x) => t + net(x), 0n), borcTop = -c.filter(x => net(x) < 0n).reduce((t, x) => t + net(x), 0n);
  const bakiye = x => { const n = net(x); return n > 0n ? `<b class="num">${tl(n)}</b><small>size borçlu</small>` : n < 0n ? `<b class="num">${tl(-n)}</b><small>siz borçlusunuz</small>` : '<b class="num">0,00 ₺</b><small>hesap kapalı</small>'; };
  const etiket = x => `${x.eFatura ? 'e-Fatura' : 'e-Arşiv'}${x.tur === 'musteri-tedarikci' ? ' · hem müşteri hem tedarikçi' : ''}`;
  const hatirlat = x => BigInt(x.vadesiGecen) > 0n ? `<button class="btn sm" data-hatirlat-cari="${esc(x.kod)}">Hatırlat</button>` : '';
  const bas = `<div class="head"><div><h1>Müşteriler ve Tedarikçiler</h1><div class="sub">Kime ne kadar alacağınız ve borcunuz var</div></div><button class="btn pri buyuk-dugme" data-cari-yeni>+ Yeni kişi ya da firma</button></div><div id="cariPanel"></div>`;
  const ozet = `<div class="ozet-serit iki"><div><small>Size borçlu olanlar</small><b class="num">${tl(alacakTop)}</b><span class="sub">${c.filter(x => net(x) > 0n).length} kişi ya da firma${c.some(x => BigInt(x.vadesiGecen)) ? ` · <span class="down">${tl(c.reduce((t, x) => t + BigInt(x.vadesiGecen), 0n))} vadesi geçti</span>` : ''}</span></div>
    <div><small>Sizin borcunuz</small><b class="num">${tl(borcTop)}</b><span class="sub">${c.filter(x => net(x) < 0n).length} tedarikçiye</span></div></div>`;
  if (sira === 1) return `${bas}${ozet}<div class="cari-kartlar">${c.map(x => `<div class="cari-kart tikla" data-cari="${esc(x.kod)}" tabindex="0">
      <div class="ck-ust"><span class="kisi-yuvarlak">${basHarf(x.unvan)}</span><div><b>${esc(x.unvan)}</b><small class="sub">${x.tur === 'tedarikci' ? 'Tedarikçi' : x.tur === 'musteri' ? 'Müşteri' : 'Müşteri ve tedarikçi'} · ${etiket(x).split(' · ')[0]}</small></div></div>
      <div class="ck-bakiye ${net(x) > 0n ? 'alacak' : net(x) < 0n ? 'borc' : ''}">${bakiye(x)}</div>
      ${BigInt(x.vadesiGecen) ? `<div class="ck-uyari">Vadesi geçen ${tl(x.vadesiGecen)}</div>` : ''}
      <div class="ck-alt">${hatirlat(x)}${x.tur !== 'tedarikci' ? '<button class="btn sm" data-git="faturalar">Fatura kes</button>' : ''}</div></div>`).join('')}</div>`;
  if (sira === 2) {
    const alacakli = c.filter(x => net(x) > 0n).sort((a, b) => (net(b) > net(a) ? 1 : -1)), borclu = c.filter(x => net(x) < 0n).sort((a, b) => (net(a) > net(b) ? 1 : -1)), kapali = c.filter(x => net(x) === 0n);
    const enBuyuk = l => l.reduce((m, x) => { const n = net(x) < 0n ? -net(x) : net(x); return n > m ? n : m; }, 1n);
    const cubuk = (x, m) => { const n = net(x) < 0n ? -net(x) : net(x); return `<div class="borc-satir tikla" data-cari="${esc(x.kod)}" tabindex="0"><div class="bs-ust"><b>${esc(x.unvan)}</b><b class="num">${tl(n)}</b></div>
      <div class="bs-cubuk"><span style="width:${Number(n * 100n / m)}%"></span></div><div class="bs-alt"><small class="sub">${BigInt(x.vadesiGecen) ? `<span class="down">${tl(x.vadesiGecen)} vadesi geçti</span>` : 'vadesi gelmedi'}</small>${hatirlat(x)}</div></div>`; };
    return `${bas}<div class="kim-borclu"><section class="card"><h2>Size borçlu olanlar <span class="num sag">${tl(alacakTop)}</span></h2>${alacakli.length ? alacakli.map(x => cubuk(x, enBuyuk(alacakli))).join('') : '<div class="empty">Kimse size borçlu değil.</div>'}</section>
      <section class="card borc"><h2>Sizin borçlu olduklarınız <span class="num sag">${tl(borcTop)}</span></h2>${borclu.length ? borclu.map(x => cubuk(x, enBuyuk(borclu))).join('') : '<div class="empty">Kimseye borcunuz yok.</div>'}</section></div>
      ${kapali.length ? `<h2 class="bolum" style="margin-top:18px">Hesabı kapalı olanlar</h2><div class="card list">${kapali.map(x => `<div class="row tikla" data-cari="${esc(x.kod)}" tabindex="0"><div>${esc(x.unvan)}</div><span class="sub">0,00 ₺</span></div>`).join('')}</div>` : ''}`;
  }
  const l = CARI_SEKME === 'musteri' ? musteri : tedarikci;
  return `${bas}${ozet}<div class="segment">${[['musteri', 'Müşteriler', musteri.length], ['tedarikci', 'Tedarikçiler', tedarikci.length]].map(([k, ad, n]) => `<button class="${CARI_SEKME === k ? 'secili' : ''}" data-cari-sekme="${k}">${ad} <span class="sub">${n}</span></button>`).join('')}</div>
    <div class="card cari-liste">${l.length ? l.map(x => `<div class="cari-satir tikla" data-cari="${esc(x.kod)}" tabindex="0"><span class="kisi-yuvarlak">${basHarf(x.unvan)}</span>
      <div class="cs-ad"><b>${esc(x.unvan)}</b><small class="sub">${etiket(x)}</small></div>
      ${BigInt(x.vadesiGecen) ? `<span class="pill p-bad">Vadesi geçen ${tl(x.vadesiGecen)}</span>` : ''}
      <div class="cs-bakiye ${net(x) > 0n ? 'alacak' : net(x) < 0n ? 'borc' : ''}">${bakiye(x)}</div><div class="cs-dugme">${hatirlat(x)}</div></div>`).join('') : `<div class="empty">${CARI_SEKME === 'musteri' ? 'Müşteri yok.' : 'Tedarikçi yok.'}</div>`}</div>`;
}
// Tek kişiye hatırlatma: hazır WhatsApp ve e-posta bağlantısı; program kendisi göndermez.
$('#sayfa').addEventListener('click', async e => {
  const s = e.target.closest('[data-cari-sekme]'); if (s) { CARI_SEKME = s.dataset.cariSekme; await git('cariler'); return; }
  const b = e.target.closest('[data-hatirlat-cari]'); if (!b) return;
  e.stopPropagation();
  const kod = b.dataset.hatirlatCari;
  try {
    const [c, h] = await Promise.all([api(`/cari?kod=${encodeURIComponent(kod)}`), api(`/tahsilat/hatirlatma?cari=${encodeURIComponent(kod)}`).catch(() => ({}))]);
    $('#cariPanel').innerHTML = `<div class="card hatirlat-panel" style="margin-bottom:14px"><h2>${esc(c.unvan)}: ödeme hatırlatması <button class="x" data-cari-kapat aria-label="Kapat">×</button></h2>
      <p class="sub">Mesaj hazır gelir, kendiniz gönderirsiniz. Program sizin adınıza mesaj göndermez.</p>
      ${h.metin ? `<div class="hazir-metin">${esc(h.metin)}</div>` : ''}
      <div style="display:flex;gap:8px;margin-top:10px">${h.whatsapp ? `<a class="btn sm pri" href="${esc(h.whatsapp)}" target="_blank" rel="noopener">WhatsApp'ta aç</a>` : ''}${h.eposta ? `<a class="btn sm" href="${esc(h.eposta)}">E-postada aç</a>` : ''}${!h.whatsapp && !h.eposta ? '<span class="sub">Bu kişinin telefonu ya da e-postası kayıtlı değil. Kartını açıp ekleyin.</span>' : ''}</div></div>`;
  } catch (er) { $('#cariPanel').innerHTML = `<div class="err">${esc(er.message)}</div>`; }
}, true);

// ── Küçük işletme Hesaplarım: toplam para önde; bankadan gelen ve onay bekleyen hareketler her örnekte görünür (gizlenmez). ──
function kasaKucuk(h, d) {
  const sira = ornek('kasa');
  const toplam = h.filter(x => x.paraBirimi === 'TRY').reduce((t, x) => t + BigInt(x.bakiye), 0n);
  const bekleyen = d.flatMap((r, i) => r.bekleyen.map(x => ({ ...x, hesapAdi: h[i].ad, karsi: r.karsiHesaplar })));
  const hareket = d.flatMap((r, i) => r.ekstre.satirlar.filter(x => !x.iptal).map(x => ({ ...x, hesapAdi: h[i].ad }))).sort((a, b) => b.tarih.localeCompare(a.tarih));
  const ibanKisa = i => i ? `${i.slice(0, 4)} •••• ${i.slice(-4)}` : '';
  const IKON = { banka: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 10h18L12 4z"/><path d="M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 20h18"/></svg>', kasa: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="7" width="18" height="12" rx="2"/><path d="M3 11h18M7 15h3"/></svg>' };
  const dugmeler = `<div class="kasa-dugmeler"><button class="btn" data-kasa-hizli="giris">+ Para girişi</button><button class="btn" data-kasa-hizli="cikis">− Para çıkışı</button><button class="btn" data-kasa="virman">Hesaplar arası aktarım</button><button class="btn" data-kasa="yeni">Yeni hesap</button></div>`;
  const bas = `<div class="head"><div><h1>Hesaplarım</h1><div class="sub">Kasanız ve banka hesaplarınız</div></div></div>`;
  const toplamKart = `<div class="toplam-para"><small>Toplam paranız</small><b class="num">${tl(toplam)}</b><span class="sub">${h.length} hesapta${h.some(x => x.paraBirimi !== 'TRY') ? ' · döviz hesapları hariç' : ''}</span></div>`;
  const bekleyenKutu = bekleyen.length ? `<div class="bekleyen-kutu"><h2>Bankadan gelen ${bekleyen.length} hareket sizi bekliyor</h2><p class="sub">Program her hareket için ne olduğunu tahmin etti. Doğruysa onaylayın; değilse listeden değiştirin.</p>
    ${bekleyen.map(x => { const o = x.oneriler[0]; return `<div class="bekleyen-satir"><div class="bk-ic"><b>${esc(x.aciklama)}</b><small class="sub">${tarih(x.tarih)} · ${esc(x.hesapAdi)}${o ? ` · <span class="oneri">Tahmin: ${esc(o.gerekce)} (%${o.guven})</span>` : ' · tahmin yok, siz seçin'}</small></div>
      <b class="num ${BigInt(x.tutar) < 0n ? 'down' : 'up'}">${BigInt(x.tutar) < 0n ? '' : '+'}${tl(x.tutar)}</b>
      <select data-hareket-hesap="${esc(x.id)}">${o ? '' : '<option value="">Ne olduğunu seçin</option>'}${x.karsi.map(k => `<option value="${esc(k.kod)}" ${k.kod === o?.hesap ? 'selected' : ''}>${esc(k.ad)}</option>`).join('')}</select>
      <button class="btn sm pri" data-hareket-onayla="${esc(x.id)}">Onayla</button><button class="btn sm" data-hareket-yoksay="${esc(x.id)}">Yok say</button></div>`; }).join('')}</div>` : '';
  const hareketListe = n => `<div class="card hareketler"><h2>Son hareketler</h2>${hareket.length ? hareket.slice(0, n).map(x => { const giris = BigInt(x.borc) > 0n;
    return `<div class="hareket-satir"><span class="hr-ok ${giris ? 'giris' : 'cikis'}">${giris ? '↓' : '↑'}</span><div class="hr-ic"><b>${esc(x.aciklama)}</b><small class="sub">${tarih(x.tarih)} · ${esc(x.hesapAdi)}</small></div><b class="num ${giris ? 'up' : ''}">${giris ? '+' : '−'}${tl(giris ? x.borc : x.alacak)}</b></div>`; }).join('') : '<div class="empty">Bu ay hareket yok.</div>'}</div>`;
  const panel = '<div id="kasaPanel"></div>';
  if (sira === 1) return `${bas}${panel}<div class="kasa-iki"><div>${toplamKart}<div class="card list hesap-liste">${h.map(x => `<div class="row tikla" data-kasa-hesap="${esc(x.kod)}" tabindex="0"><div class="hl-ad"><span class="hl-ikon">${IKON[x.tur]}</span><div>${esc(x.ad)}<small>${x.tur === 'kasa' ? 'Kasa (nakit)' : ibanKisa(x.iban) || 'Banka'}</small></div></div><b class="num">${tl(x.bakiye)}</b></div>`).join('')}</div>${dugmeler}</div>
    <div>${bekleyenKutu}${hareketListe(8)}</div></div>`;
  if (sira === 2) return `${bas}${panel}${bekleyenKutu || '<div class="tamam-kutu">Bankadan gelen bütün hareketler işlendi.</div>'}
    <div class="kasa-satirlar">${toplamKart}${h.map(x => `<div class="kasa-mini tikla" data-kasa-hesap="${esc(x.kod)}" tabindex="0"><span class="hl-ikon">${IKON[x.tur]}</span><div><small class="sub">${esc(x.ad)}</small><b class="num">${tl(x.bakiye)}</b></div></div>`).join('')}</div>${dugmeler}${hareketListe(5)}`;
  return `${bas}${panel}${toplamKart}<div class="hesap-kartlar">${h.map(x => `<div class="hesap-kart ${x.tur} tikla" data-kasa-hesap="${esc(x.kod)}" tabindex="0">
      <div class="hk-ust"><span>${IKON[x.tur]} ${esc(x.ad)}</span>${x.bekleyen ? `<span class="hk-rozet">${x.bekleyen} hareket bekliyor</span>` : ''}</div>
      <b class="num">${tl(x.bakiye)}</b><small>${x.tur === 'kasa' ? 'Nakit kasa' : esc(ibanKisa(x.iban))}${x.paraBirimi !== 'TRY' ? ` · ${esc(x.paraBirimi)}` : ''}</small></div>`).join('')}
    <button class="hesap-kart ekle" data-kasa="yeni">+ Hesap ekle</button></div>${dugmeler}${bekleyenKutu}${hareketListe(6)}`;
}
// Hızlı para girişi/çıkışı: önce tek hesap varsa onu, yoksa ilk hesabı açar ve formdaki yönü seçer.
$('#sayfa').addEventListener('click', async e => {
  const b = e.target.closest('[data-kasa-hizli]'); if (!b) return;
  const h = await api('/kasa-banka'); const ilk = h.find(x => x.tur === 'kasa') ?? h[0]; if (!ilk) return;
  KASA.bas = ''; KASA.bit = ''; await kasaGoster(ilk.kod);
  const s = document.querySelector('#kasaHareketFormu [name=yon]'); if (s) s.value = b.dataset.kasaHizli;
  $('#kasaPanel').scrollIntoView({ block: 'start' });
});

// ── Küçük işletme Vergiler ve Son Günler: "ne kadar, ne zaman, kim verir" önde. Hesap ayrıntıları ve beyanname dosyaları
// gizlenmez; altta "Ayrıntılar" bölümünde açılır (mali müşavir için). ──
function vergiKucuk(v, ayrinti) {
  const sira = ornek('vergi'), k = v.kdv, mu = v.muhtasar;
  const ayAd = d => `${AY_ADI[Number(d.slice(5, 7)) - 1]}${d.length > 7 ? '' : ` ${d.slice(0, 4)}`}`;
  const kdvOd = BigInt(k.odenecek), muOd = BigInt(mu.toplam);
  const tutarBul = t => t.donem === v.donem ? (/KDV/.test(t.ad) ? kdvOd : /Muhtasar/.test(t.ad) ? muOd : null) : null;
  const gelecek = v.takvim.filter(t => t.sonGun >= v.bugun).sort((a, b) => a.sonGun.localeCompare(b.sonGun));
  const SADE = { 'KDV beyannamesi ve ödemesi': 'KDV', 'Muhtasar ve prim hizmet beyannamesi': 'Muhtasar ve SGK primi', 'e-Defter berat yükleme': 'e-Defter yükleme' };
  const sadeAd = t => SADE[t.ad] ?? t.ad;
  const NE = { KDV: 'Satışlarda topladığınız KDV ile alışlarda ödediğiniz KDV arasındaki fark.', 'Muhtasar ve SGK primi': 'Kira, serbest meslek ve maaş ödemelerinden kestiğiniz vergi ve çalışanların SGK primi.', 'e-Defter yükleme': 'Defterin GİB\'e yüklenmesi; ödeme yok, mali müşaviriniz yapar.' };
  const aylar = Array.from({ length: 14 }, (_, i) => { const d = new Date(Date.UTC(+v.bugun.slice(0, 4), +v.bugun.slice(5, 7) - 1 - 12 + i, 1)); return d.toISOString().slice(0, 7); });
  const donemSec = `<label class="yan">Ay <select id="vergiDonem">${aylar.map(a => `<option value="${a}" ${a === v.donem ? 'selected' : ''}>${ayAd(a)}</option>`).join('')}</select></label>`;
  const bas = `<div class="head"><div><h1>Vergiler ve Son Günler</h1><div class="sub">Ne kadar, ne zaman ödenecek. Beyannameyi mali müşaviriniz verir.</div></div>${donemSec}</div>
    ${k.uyarilar.length ? `<div class="err" style="margin-bottom:12px">${k.uyarilar.map(esc).join('<br>')}</div>` : ''}${mu.eksikKimlik ? `<div class="err" style="margin-bottom:12px">${mu.eksikKimlik} kişinin T.C. kimlik numarası eksik; muhtasar verilemez.</div>` : ''}`;
  const ayr = `<details class="card vergi-ayrinti"><summary><b>Ayrıntılar ve beyanname dosyaları</b><small class="sub"> · oran oran KDV, muhtasar, geçici vergi, yılın bütün son günleri (mali müşaviriniz için)</small></summary>${ayrinti}</details>`;
  const kalanP = g => { const n = gunKaldi(g); return `<span class="pill ${n <= 3 ? 'p-bad' : n <= 10 ? 'p-warn' : 'p-ink'}">${kalanYazi(g)}</span>`; };
  const kdvKart = `<div class="vergi-kart"><div class="vk-ust"><b>KDV · ${ayAd(v.donem)}</b>${gelecek.find(t => t.donem === v.donem && /KDV/.test(t.ad)) ? kalanP(gelecek.find(t => t.donem === v.donem && /KDV/.test(t.ad)).sonGun) : ''}</div>
    <div class="vk-tutar num">${kdvOd ? tl(kdvOd) : '0,00 ₺'}</div>
    <div class="vk-hesap"><span>Satışlarda topladığınız</span><span class="num">${tl(k.hesaplananToplam)}</span><span>Alışlarda ödediğiniz</span><span class="num">− ${tl(k.indirilecekToplam)}</span>${BigInt(k.oncekiDevreden) ? `<span>Geçen aydan devreden</span><span class="num">− ${tl(k.oncekiDevreden)}</span>` : ''}<span><b>${kdvOd ? 'Ödenecek' : 'Sonraki aya devreden'}</b></span><span class="num"><b>${tl(kdvOd || k.sonrakiDevreden)}</b></span></div></div>`;
  const muKart = `<div class="vergi-kart"><div class="vk-ust"><b>Muhtasar ve SGK · ${ayAd(v.donem)}</b>${gelecek.find(t => t.donem === v.donem && /Muhtasar/.test(t.ad)) ? kalanP(gelecek.find(t => t.donem === v.donem && /Muhtasar/.test(t.ad)).sonGun) : ''}</div>
    <div class="vk-tutar num">${tl(muOd)}</div><div class="sub">${mu.kayitSayisi ? `${mu.kayitSayisi} ödemeden kesilen vergi (kira, serbest meslek, maaş)` : 'Bu ay vergi kesilen ödeme yok'}</div></div>`;
  if (sira === 1) {
    const ilk = gelecek.find(t => t.donem === v.donem)?.sonGun ?? gelecek[0]?.sonGun ?? v.bugun; const y = +ilk.slice(0, 4), a = +ilk.slice(5, 7);
    const gunSay = new Date(Date.UTC(y, a, 0)).getUTCDate(), bosluk = (new Date(Date.UTC(y, a - 1, 1)).getUTCDay() + 6) % 7;
    const o = `${ilk.slice(0, 7)}-`;
    const hucreler = [...Array(bosluk).fill('<div class="tk-gun bos"></div>'), ...Array.from({ length: gunSay }, (_, i) => { const g = `${o}${String(i + 1).padStart(2, '0')}`; const l = v.takvim.filter(t => t.sonGun === g);
      return `<div class="tk-gun ${l.length ? 'var' : ''} ${g === v.bugun ? 'bugun' : ''} ${g < v.bugun ? 'gecmis' : ''}"><span>${i + 1}</span>${l.map(t => `<small>${esc(sadeAd(t))}${tutarBul(t) ? `<b class="num">${tl(tutarBul(t))}</b>` : ''}</small>`).join('')}</div>`; })];
    const acil = gelecek.filter(t => gunKaldi(t.sonGun) <= 3);
    return `${bas}${acil.map(t => `<div class="acil-serit"><b>${esc(sadeAd(t))} · ${ayAd(t.donem)}</b> son günü ${tarih(t.sonGun)}: ${kalanYazi(t.sonGun)}.</div>`).join('')}<div class="takvim-duzen"><div class="card"><h2>${AY_ADI[a - 1]} ${y}</h2><div class="takvim">${['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'].map(x => `<div class="tk-bas">${x}</div>`).join('')}${hucreler.join('')}</div></div>
      <div>${kdvKart}${muKart}</div></div>${ayr}`;
  }
  if (sira === 2) return `${bas}<div class="vergi-iki-kart">${kdvKart}${muKart}</div><h2 class="bolum" style="margin-top:18px">Önümüzdeki son günler</h2>
    <div class="zaman-cizgisi">${gelecek.slice(0, 8).map(t => `<div class="zc-oge ${gunKaldi(t.sonGun) <= 10 ? 'yakin' : ''}"><div class="zc-tarih"><b>${t.sonGun.slice(8)}</b><small>${AY_ADI[+t.sonGun.slice(5, 7) - 1].slice(0, 3)}</small></div><span class="zc-nokta"></span>
      <div class="zc-ic"><b>${esc(sadeAd(t))} <span class="sub">· ${ayAd(t.donem)} dönemi</span></b><small class="sub">${esc(NE[sadeAd(t)] ?? t.ad)}${t.uzatildi ? ' · süre uzatıldı' : t.sonGun !== t.asilSonGun ? ' · tatil nedeniyle kaydı' : ''}</small></div>
      <div class="zc-sag">${tutarBul(t) !== null ? `<b class="num">${tl(tutarBul(t))}</b>` : ''}${kalanP(t.sonGun)}</div></div>`).join('')}</div>${ayr}`;
  const toplam = gelecek.filter(t => t.donem === v.donem).reduce((s, t) => s + (tutarBul(t) ?? 0n), 0n);
  const sonGun = gelecek.find(t => t.donem === v.donem)?.sonGun;
  return `${bas}<div class="vergi-buyuk"><small>${ayAd(v.donem)} için ödenecek vergi</small><b class="num">${tl(toplam)}</b>${sonGun ? `<span>Son gün <b>${tarih(sonGun)}</b> · ${kalanYazi(sonGun)}</span>` : ''}</div>
    <div class="vergi-iki-kart">${kdvKart}${muKart}</div>
    <h2 class="bolum" style="margin-top:18px">Yaklaşan son günler</h2><div class="card list">${gelecek.slice(0, 6).map(t => `<div class="row"><div>${esc(sadeAd(t))} <span class="sub">· ${ayAd(t.donem)}</span><small>${esc(NE[sadeAd(t)] ?? '')}</small></div><span class="vs-sag">${tutarBul(t) !== null ? `<b class="num">${tl(tutarBul(t))}</b>` : ''}<span class="num">${tarih(t.sonGun)}</span>${kalanP(t.sonGun)}</span></div>`).join('')}</div>${ayr}`;
}

// ── Küçük işletme "Daha fazla" sayfaları (Stok, Pazaryeri, Personel, Hesap Bakiyeleri, Raporlar): ikişer örnek. Muhasebe ayrıntıları
// silinmez; her sayfada altta açılan bölümde durur. ──
const ayAdiKisa = d => `${AY_ADI[Number(d.slice(5, 7)) - 1]} ${d.slice(0, 4)}`;
const ayListesi = (bugun, geri = 12, ileri = 1) => Array.from({ length: geri + ileri + 1 }, (_, i) => new Date(Date.UTC(+bugun.slice(0, 4), +bugun.slice(5, 7) - 1 - geri + i, 1)).toISOString().slice(0, 7));
const ayrintiBolum = (baslik, aciklama, ic) => `<details class="card sayfa-ayrinti"><summary><b>${baslik}</b><small class="sub"> · ${aciklama}</small></summary><div style="margin-top:12px">${ic}</div></details>`;

function stokKucuk(l, birimAdi) {
  const sira = ornek('stok');
  const kritik = l.stoklar.filter(s => s.kritik), toplam = l.stoklar.reduce((a, s) => a + BigInt(s.tutar), 0n);
  const bas = `<div class="head"><div><h1>Stok</h1><div class="sub">Elinizdeki mallar; satış ve alış faturalarıyla kendiliğinden artar, azalır</div></div><button class="btn pri buyuk-dugme" data-stok-yeni>+ Yeni ürün</button></div><div id="stokPanel"></div>
    <div class="ozet-serit iki"><div><small>Elinizdeki malın değeri</small><b class="num">${tl(toplam)}</b><span class="sub">${l.stoklar.length} ürün · alış fiyatıyla</span></div>
    <div class="${kritik.length ? 'uyari' : ''}"><small>Azalan ürün</small><b>${kritik.length}</b><span class="sub">${kritik.length ? 'sipariş verme zamanı' : 'hepsi yeterli'}</span></div></div>`;
  const sirali = [...kritik, ...l.stoklar.filter(s => !s.kritik)];
  if (!l.stoklar.length) return `${bas}<div class="card empty">Henüz ürün yok. Mal alıp satıyorsanız ürünlerinizi ekleyin; hizmet veriyorsanız bu sayfaya gerek yok.</div>`;
  if (sira === 1) return `${bas}<div class="card tbl-wrap"><table class="sade"><thead><tr><th>Ürün</th><th class="r">Elinizde</th><th class="r">Değeri</th><th class="r">Satış fiyatı</th><th>Durum</th></tr></thead><tbody>
    ${sirali.map(s => `<tr class="tikla ${s.kritik ? 'kritik-satir' : ''}" data-stok="${esc(s.kod)}" tabindex="0"><td><b>${esc(s.ad)}</b><small class="sub" style="display:block">KDV %${esc(s.kdvOrani)}${s.takip ? ` · ${s.takip === 'seri' ? 'seri no' : 'lot'} takibi` : ''}</small></td><td class="r num">${esc(s.miktar)} ${esc(birimAdi(s.birim))}</td><td class="r num">${tl(s.tutar)}</td><td class="r num">${s.satisFiyati ? tl(s.satisFiyati) : '–'}</td><td>${s.kritik ? `<span class="pill p-warn">Azaldı · en az ${esc(s.kritikSeviye)}</span>` : '<span class="pill p-ok">Yeterli</span>'}</td></tr>`).join('')}
    </tbody></table></div>`;
  return `${bas}<div class="stok-kartlar">${sirali.map(s => { const m = Number(s.miktar), k = Number(s.kritikSeviye) || 0, oran = k ? Math.min(100, Math.round(m / (k * 3) * 100)) : 100;
    return `<div class="stok-kart tikla ${s.kritik ? 'kritik' : ''}" data-stok="${esc(s.kod)}" tabindex="0"><div class="sk-ust"><b>${esc(s.ad)}</b>${s.kritik ? '<span class="pill p-warn">Sipariş zamanı</span>' : ''}</div>
      <div class="sk-miktar"><b class="num">${esc(s.miktar)}</b> ${esc(birimAdi(s.birim))}</div><div class="bs-cubuk"><span style="width:${oran}%;background:${s.kritik ? 'var(--warn)' : 'var(--ok)'}"></span></div>
      <div class="sk-alt"><span>${k ? `En az ${esc(s.kritikSeviye)} olmalı` : 'Alt sınır yok'}</span><span class="num">${s.satisFiyati ? `Satış ${tl(s.satisFiyati)}` : ''}</span></div></div>`; }).join('')}</div>`;
}

function pazaryeriKucuk(p, baglantiFormu, siparisler) {
  const sira = ornek('pazaryeri'), b = p.baglanti;
  const bas = `<div class="head"><div><h1>Pazaryeri</h1><div class="sub">Pazaryerindeki siparişleriniz faturaya, stoğa ve banka kaydına kendiliğinden çevrilir</div></div>${b?.acik ? '<button class="btn" data-py="hakedis">Ödemeleri çek</button>' : ''}${pyAciklar(p).length ? '<button class="btn pri" data-py="cek">↻ Siparişleri çek</button>' : ''}</div><div id="pyPanel">${PY.not ? `<p class="sub" style="margin-bottom:10px">${esc(PY.not)}</p>` : ''}</div>`;
  const otomatik = b?.acik ? `<div class="card" style="margin-bottom:14px"><label><input type="checkbox" data-py-otomatik ${p.ayar.otomatikFatura ? 'checked' : ''}> Hazırlanmaya başlanan siparişin faturasını kendiliğinden kes</label><p class="sub">Kapalıyken her fatura sizin onayınızla kesilir. Yalnız işletme sahibi açabilir.</p></div>` : '';
  if (pyAciklar(p).length) return `${bas}${pyMagazalar(p, baglantiFormu)}${otomatik}${siparisler}`;
  const akis = `<div class="py-akis">${['Sipariş gelir', 'Fatura kesilir', 'Stoktan düşer', 'Ödeme bankaya eşlenir'].map((x, i) => `<div><span>${i + 1}</span>${x}</div>`).join('<i>→</i>')}</div>`;
  if (sira === 1) return `${bas}<div class="card py-adim"><h2>Trendyol'u 3 adımda bağlayın</h2>
    <ol><li><b>Trendyol satıcı panelini açın.</b> Hesap Bilgilerim &gt; Entegrasyon Bilgileri sayfasına gidin (yalnız ana yönetici görür).</li>
    <li><b>Satıcı ID, API anahtarı ve gizli anahtarı kopyalayın.</b></li><li><b>Aşağıya yapıştırıp "Kaydet ve dene"ye basın.</b> Önce test ortamında deneyin.</li></ol>${baglantiFormu}</div>
    <h2 class="bolum" style="margin-top:18px">Bağlanınca ne olur?</h2>${akis}<h2 class="bolum" style="margin-top:18px">Diğer pazaryerleri</h2>${pyMagazalar(p, '<p class="sub">Trendyol için yukarıdaki formu kullanın.</p>')}`;
  return `${bas}${pyMagazalar(p, baglantiFormu)}
    <h2 class="bolum" style="margin-top:18px">Bağlanınca ne olur?</h2>${akis}`;
}

function personelKucuk(b, ayrinti) {
  const sira = ornek('bordro');
  const top = f => b.satirlar.reduce((a, r) => a + BigInt(r[f]), 0n);
  const aktif = b.personel.filter(p => !p.cikis);
  const satir = kod => b.satirlar.find(r => r.personel === kod);
  const aylar = ayListesi(BUGUN || new Date().toISOString().slice(0, 10));
  const bas = `<div class="head"><div><h1>Personel</h1><div class="sub">Çalışanlarınız ve maaşları. Bordroyu mali müşaviriniz kesinleştirir.</div></div><label class="yan">Ay <select id="bordroDonem">${aylar.map(a => `<option value="${a}" ${a === b.donem ? 'selected' : ''}>${ayAdiKisa(a)}</option>`).join('')}</select></label><button class="btn pri buyuk-dugme" data-personel-yeni>+ Çalışan ekle</button></div><div id="bordroPanel"></div>
    ${b.tesvikUyarilari?.length ? `<div class="err" style="margin-bottom:12px">${b.tesvikUyarilari.map(esc).join('<br>')}</div>` : ''}
    ${b.kumulatifEksik ? '<div class="bilgi-serit">Yılın önceki aylarının bordrosu kesinleşmemiş; gelir vergisi bu ay ilk ay gibi hesaplandı. Mali müşaviriniz önceki ayları kesinleştirince düzelir.</div>' : ''}`;
  const ozet = `<div class="ozet-serit"><div><small>${ayAdiKisa(b.donem)} · çalışanların eline geçen</small><b class="num">${tl(top('net'))}</b><span class="sub">${aktif.length} çalışan</span></div>
    <div><small>Devlete ödenecek (SGK + vergi)</small><b class="num">${tl(top('isverenMaliyeti') - top('net'))}</b><span class="sub">muhtasar ile ayın 26'sında</span></div>
    <div><small>Size toplam maliyeti</small><b class="num">${tl(top('isverenMaliyeti'))}</b><span class="sub">${b.kayitli ? 'bordro kesinleşti' : 'tahmini · bordro kesinleşmedi'}</span></div></div>`;
  const ayr = ayrintiBolum('Bordro ayrıntıları', 'kesintiler, SGK bildirgeleri, netten brüt hesabı (mali müşaviriniz için)', ayrinti);
  if (!b.personel.length) return `${bas}<div class="card empty">Henüz çalışan yok. "Çalışan ekle" ile başlayın; maaş, SGK ve vergi kendiliğinden hesaplanır.</div>${ayr}`;
  if (sira === 1) return `${bas}${ozet}<div class="card tbl-wrap"><table class="sade"><thead><tr><th>Çalışan</th><th class="r">Brüt maaş</th><th class="r">Eline geçen</th><th class="r">Size maliyeti</th><th></th></tr></thead><tbody>
    ${b.personel.map(p => { const r = satir(p.kod); return `<tr><td><b>${esc(p.ad)}</b><small class="sub" style="display:block">${tarih(p.giris)}'den beri${p.cikis ? ` · çıktı ${tarih(p.cikis)}` : ''}</small></td><td class="r num">${tl(p.brut)}</td><td class="r num"><b>${r ? tl(r.net) : '–'}</b></td><td class="r num">${r ? tl(r.isverenMaliyeti) : '–'}</td><td class="r"><button class="btn sm" data-sgk-bilgi="${esc(p.kod)}">Bilgiler</button></td></tr>`; }).join('')}
    </tbody></table></div>${ayr}`;
  return `${bas}${ozet}<div class="cari-kartlar">${b.personel.map(p => { const r = satir(p.kod); return `<div class="cari-kart ${p.cikis ? 'cikti' : ''}"><div class="ck-ust"><span class="kisi-yuvarlak">${basHarf(p.ad)}</span><div><b>${esc(p.ad)}</b><small class="sub">${p.cikis ? `Çıktı ${tarih(p.cikis)}` : `${tarih(p.giris)}'den beri`}</small></div></div>
      <div class="pk-rakam"><span>Eline geçen</span><b class="num">${r ? tl(r.net) : '–'}</b><span>Size maliyeti</span><b class="num">${r ? tl(r.isverenMaliyeti) : '–'}</b></div>
      ${p.meslekKodu ? '' : '<div class="ck-uyari">Meslek kodu eksik (SGK için gerekli)</div>'}
      <div class="ck-alt"><button class="btn sm" data-sgk-bilgi="${esc(p.kod)}">Bilgiler</button><button class="btn sm" data-personel-ayrinti="${esc(p.kod)}">İzin ve avans</button>${p.cikis ? `<button class="btn sm" data-tazminat="${esc(p.kod)}">Kıdem / ihbar</button>` : `<button class="btn sm" data-sgk-cikis="${esc(p.kod)}">İşten çıkış</button>`}</div></div>`; }).join('')}</div>${ayr}`;
}

const HESAP_SINIF = { 1: ['Elinizdeki varlıklar', 'Kasa, banka, alacaklar, stok: bir yıl içinde paraya dönenler'], 2: ['Uzun süreli varlıklar', 'Demirbaş, taşıt, makine'], 3: ['Kısa vadeli borçlar', 'Tedarikçilere, devlete, bankaya bir yıl içinde ödenecekler'], 4: ['Uzun vadeli borçlar', 'Bir yıldan uzun krediler'], 5: ['Sermaye', 'İşletmeye koyduğunuz para ve geçmiş yılların kârı'], 6: ['Gelirler ve satışlar', 'Bu dönem satışları ve diğer gelirler'], 7: ['Giderler', 'Kira, fatura, maaş gibi giderler'], 8: ['Diğer', ''], 9: ['Nazım hesaplar', 'Bilgi amaçlı kayıtlar'] };
function bakiyelerKucuk(m) {
  const sira = ornek('bakiyeler');
  const gruplar = {}; for (const s of m.satirlar) (gruplar[s.hesap[0]] ??= []).push(s);
  const net = s => BigInt(s.borcBakiye) - BigInt(s.alacakBakiye);
  const bas = `<div class="head"><div><h1>Hesap Bakiyeleri</h1><div class="sub">${tarih(m.bas)} – ${tarih(m.bit)} · defterdeki her hesabın durumu · ${m.dengede ? '<span class="pill p-ok">Borç ve alacak denk</span>' : '<span class="pill p-bad">Denge bozuk: mali müşavirinize haber verin</span>'}</div></div>
    <label class="yan"><input type="checkbox" id="bakiyeDetay" ${BAKIYE.detay ? 'checked' : ''}> Alt hesaplar</label></div><div id="bakiyePanel"></div>`;
  if (sira === 1) return `${bas}<div class="card tbl-wrap"><table><thead><tr><th>Hesap</th><th>Adı</th><th class="r">Borç</th><th class="r">Alacak</th><th class="r">Borç bakiye</th><th class="r">Alacak bakiye</th></tr></thead><tbody>
    ${Object.entries(gruplar).map(([g, l]) => `<tr class="grup-satir"><td colspan="6"><b>${g} · ${HESAP_SINIF[g]?.[0] ?? ''}</b> <span class="sub">${HESAP_SINIF[g]?.[1] ?? ''}</span></td></tr>${l.map(s => `<tr class="tikla" data-bakiye-hesap="${esc(s.hesap)}" tabindex="0"><td class="num">${esc(s.hesap)}</td><td>${esc(s.ad)}</td><td class="r num">${tl(s.borc)}</td><td class="r num">${tl(s.alacak)}</td><td class="r num">${tl(s.borcBakiye)}</td><td class="r num">${tl(s.alacakBakiye)}</td></tr>`).join('')}`).join('')}
    <tr class="tot"><td>Toplam</td><td></td><td class="r num">${tl(m.toplam.borc)}</td><td class="r num">${tl(m.toplam.alacak)}</td><td class="r num">${tl(m.toplam.borcBakiye)}</td><td class="r num">${tl(m.toplam.alacakBakiye)}</td></tr></tbody></table></div>`;
  return `${bas}<div class="bakiye-gruplar">${Object.entries(gruplar).map(([g, l]) => { const t = l.reduce((a, s) => a + net(s), 0n), mutlak = t < 0n ? -t : t;
    return `<div class="card bakiye-grup"><div class="bg-bas"><div><b>${HESAP_SINIF[g]?.[0] ?? g}</b><small class="sub">${HESAP_SINIF[g]?.[1] ?? ''}</small></div><b class="num">${tl(mutlak)}</b></div>
      ${l.map(s => { const n = net(s), a = n < 0n ? -n : n; return `<div class="bg-satir tikla" data-bakiye-hesap="${esc(s.hesap)}" tabindex="0"><span class="num sub">${esc(s.hesap)}</span><span>${esc(s.ad)}</span><span class="num">${tl(a)}</span></div>`; }).join('')}</div>`; }).join('')}</div>
    <p class="sub" style="margin-top:8px">Satıra tıklayınca o hesabın hareketleri açılır. Borç ve alacak sütunlu tablo için B örneğine bakın.</p>`;
}

function raporlarKucuk(r, ayrinti) {
  const sira = ornek('raporlar'), g = r.gelirTablosu, n = r.nakit;
  const kar = BigInt(g.donemKari), gider = BigInt(g.satislarinMaliyeti) + BigInt(g.faaliyetGiderleri) + BigInt(g.digerGiderler) + BigInt(g.finansmanGiderleri) + BigInt(g.olaganDisiGider), gelir = BigInt(g.netSatislar) + BigInt(g.digerGelirler) + BigInt(g.olaganDisiGelir);
  const yil = r.bit.slice(0, 4);
  const ARALIK = { yil: ['Bu yıl', `${yil}-01-01`, r.bit], gecen: ['Geçen yıl', `${+yil - 1}-01-01`, `${+yil - 1}-12-31`] };
  const bas = `<div class="head"><div><h1>Mali Tablolar ve Raporlar</h1><div class="sub">${tarih(r.bas)} – ${tarih(r.bit)} · defterden anında hesaplanır</div></div>
    <label class="yan">Dönem <select id="raporAralik">${Object.entries(ARALIK).map(([k, [ad, b]]) => `<option value="${k}" ${b === r.bas ? 'selected' : ''}>${ad}</option>`).join('')}</select></label></div>`;
  const yTop = f => r.yaslandirma.reduce((a, y) => a + BigInt(y[f]), 0n);
  const kovalar = [['Vadesi gelmedi', 'vadesiGelmemis', 'var(--ok)'], ['1-30 gün gecikti', 'g1_30', '#e2b04f'], ['31-60 gün', 'g31_60', '#d98a2b'], ['61-90 gün', 'g61_90', '#c75b2a'], ['90 günden fazla', 'g90', 'var(--bad)']];
  const at = yTop('toplam') || 1n;
  const yasCubuk = `<div class="yas-cubuk">${kovalar.map(([, f, renk]) => `<span style="width:${Number(yTop(f) * 1000n / at) / 10}%;background:${renk}"></span>`).join('')}</div><div class="yas-etiket">${kovalar.map(([ad, f, renk]) => `<span><i style="background:${renk}"></i>${ad}<b class="num">${tl(yTop(f))}</b></span>`).join('')}</div>`;
  const SEV = { kritik: ['Acil', 'p-bad'], uyari: ['Dikkat', 'p-warn'], bilgi: ['Bilgi', 'p-ink'] };
  const kontroller = `<div class="list">${r.denetim.length ? r.denetim.map(x => `<div class="row"><div>${esc(x.baslik)}<small>${esc(x.ayrinti)}</small></div><span class="pill ${(SEV[x.seviye] ?? SEV.bilgi)[1]}">${(SEV[x.seviye] ?? SEV.bilgi)[0]}</span></div>`).join('') : '<div class="empty">Sorun görünmüyor.</div>'}</div>`;
  const karKart = `<div class="rapor-kart ${kar < 0n ? 'zarar' : 'kar'}"><small>${tarih(r.bas)} – ${tarih(r.bit)} ${kar < 0n ? 'zarar' : 'kâr'}</small><b class="num">${tl(kar < 0n ? -kar : kar)}</b><span>Gelir <b class="num">${tl(gelir)}</b> − gider <b class="num">${tl(gider)}</b></span><span class="sub">Vergi öncesi. Amortisman ve dönem sonu kayıtları mali müşaviriniz yapınca kesinleşir.</span></div>`;
  const nakitKart = `<div class="rapor-kart"><small>30 gün sonra tahmini paranız</small><b class="num">${tl(n.son?.bakiye ?? n.bugunkuNakit)}</b><span>Bugün ${tl(n.bugunkuNakit)} · beklenen tahsilat ${tl(n.beklenenGiris.reduce((a, x) => a + BigInt(x.tutar), 0n))} · beklenen ödeme ${tl(n.beklenenCikis.reduce((a, x) => a + BigInt(x.tutar), 0n))}</span><span class="sub">Vadesi geçmiş alacakların ödeneceği varsayılmaz.</span></div>`;
  const ayr = ayrintiBolum('Tam mali tablolar', 'gelir tablosu, bilanço, alacak yaşlandırma, masraf merkezleri', ayrinti);
  if (sira === 1) {
    const S = RAPOR_SEKME;
    const sekme = `<div class="segment">${[['kar', 'Kâr ve zarar'], ['varlik', 'Varlık ve borçlar'], ['alacak', 'Alacaklar'], ['nakit', 'Nakit'], ['kontrol', 'Kontroller']].map(([k, ad]) => `<button class="${S === k ? 'secili' : ''}" data-rapor-sekme="${k}">${ad}${k === 'kontrol' && r.denetim.some(x => x.seviye !== 'bilgi') ? ` <span class="sayi-rozet">${r.denetim.filter(x => x.seviye !== 'bilgi').length}</span>` : ''}</button>`).join('')}</div>`;
    const satir = (ad, v, kalin) => `<div class="row"><div>${kalin ? `<b>${ad}</b>` : ad}</div><span class="num ${BigInt(v) < 0n ? 'down' : ''}">${kalin ? `<b>${tl(v)}</b>` : tl(v)}</span></div>`;
    const ic = S === 'kar' ? `${karKart}<div class="card list">${satir('Satışlar', g.netSatislar)}${satir('Satılan malın maliyeti', -BigInt(g.satislarinMaliyeti))}${satir('İşletme giderleri (kira, fatura, maaş…)', -BigInt(g.faaliyetGiderleri))}${satir('Diğer gelir ve giderler', BigInt(g.digerGelirler) - BigInt(g.digerGiderler) - BigInt(g.finansmanGiderleri) + BigInt(g.olaganDisiGelir) - BigInt(g.olaganDisiGider))}${satir(kar < 0n ? 'Zarar' : 'Kâr', g.donemKari, true)}</div>`
      : S === 'varlik' ? `<div class="kim-borclu"><div class="card"><h2>Neyiniz var <span class="num sag">${tl(r.bilanco.aktifToplam)}</span></h2><div class="list">${r.bilanco.aktif.map(x => satir(esc(x.ad), x.tutar)).join('')}</div></div><div class="card"><h2>Kime borçlusunuz ve sermaye <span class="num sag">${tl(r.bilanco.pasifToplam)}</span></h2><div class="list">${r.bilanco.pasif.map(x => satir(esc(x.ad), x.tutar)).join('')}</div></div></div>`
      : S === 'alacak' ? `<div class="card"><h2>Size borçlu olanlar ne kadar gecikti</h2>${yasCubuk}<div class="list" style="margin-top:12px">${r.yaslandirma.map(y => satir(esc(y.unvan), y.toplam)).join('')}</div></div>`
      : S === 'nakit' ? nakitKart : `<div class="card"><h2>Vergi incelemesinde bakılan noktalar</h2>${kontroller}</div>`;
    return `${bas}${sekme}${ic}${ayr}`;
  }
  return `${bas}<div class="vergi-iki-kart">${karKart}${nakitKart}</div>
    <div class="card" style="margin-top:14px"><h2>Size borçlu olanlar ne kadar gecikti <span class="num sag">${tl(yTop('toplam'))}</span></h2>${yasCubuk}</div>
    <div class="card" style="margin-top:14px"><h2>Dikkat edilecekler</h2>${kontroller}</div>${ayr}`;
}
let RAPOR_SEKME = 'kar';
$('#sayfa').addEventListener('click', e => { const b = e.target.closest('[data-rapor-sekme]'); if (b) { RAPOR_SEKME = b.dataset.raporSekme; git('raporlar'); } });
$('#sayfa').addEventListener('change', e => { if (e.target.id !== 'raporAralik') return; const y = (BUGUN || new Date().toISOString()).slice(0, 4);
  if (e.target.value === 'gecen') { RAPOR.bas = `${+y - 1}-01-01`; RAPOR.bit = `${+y - 1}-12-31`; } else { RAPOR.bas = `${y}-01-01`; RAPOR.bit = (BUGUN || new Date().toISOString()).slice(0, 10); } git('raporlar'); });

// ── Küçük işletme fatura formu: gerekli alanlar önde, tutar yazdıkça toplam görünür; tevkifat, istisna, teslim günü ve not "Gelişmiş" altında
// (gizli değil, bir tıkla açılır). Örnek B kâğıt fatura görünümünde. Alanların adları büyük işletme formuyla aynı; kaydetme aynı yoldan. ──
// Hesap seçimi: üstte sık kullanılanlar, altında tam hesap planı sınıflara göre (1 Dönen Varlıklar … 7 Maliyet Hesapları).
const HESAP_SINIFI = { 1: '1 Dönen Varlıklar', 2: '2 Duran Varlıklar', 3: '3 Kısa Vadeli Yabancı Kaynaklar', 4: '4 Uzun Vadeli Yabancı Kaynaklar', 5: '5 Öz Kaynaklar', 6: '6 Gelir Tablosu Hesapları', 7: '7 Maliyet Hesapları' };
function hesapSecenekleri(sik, secili, kodlu = true) {
  const op = h => `<option value="${esc(h.kod)}" ${h.kod === secili ? 'selected' : ''}>${kodlu ? `${esc(h.kod)} ` : ''}${esc(h.ad)}</option>`;
  const sikKod = new Set(sik.map(h => h.kod));
  const tum = (SECENEK?.tumHesaplar ?? []).filter(h => !sikKod.has(h.kod));
  if (!tum.length) return sik.map(op).join('');
  const siniflar = Object.entries(HESAP_SINIFI).map(([n, ad]) => [ad, tum.filter(h => h.kod[0] === n)]).filter(([, l]) => l.length);
  return `<optgroup label="Sık kullanılanlar">${sik.map(op).join('')}</optgroup>` + siniflar.map(([ad, l]) => `<optgroup label="${esc(ad)}">${l.map(h => `<option value="${esc(h.kod)}" ${h.kod === secili ? 'selected' : ''}>${esc(h.kod)} ${esc(h.ad)}</option>`).join('')}</optgroup>`).join('');
}
function kalemSatiriKucuk(on = {}) {
  const s = SECENEK, alis = FATURA.tur === 'alis';
  const vt = !alis ? (FATURA.cariler ?? []).find(c => c.kod === $('#faturaFormu')?.cariKodu?.value)?.tevkifatIsTuru ?? '' : '';
  return `<tr class="kalem"><td><input name="aciklama" required value="${esc(on.aciklama ?? '')}" placeholder="${alis ? 'Ne aldınız? Örn. Un 25 kg' : 'Ne sattınız? Örn. Doğum günü pastası'}">${on.stokKodu ? `<input type="hidden" name="stokKodu" value="${esc(on.stokKodu)}">` : ''}</td>
    <td><input name="miktar" value="${esc(on.miktar ?? '1')}" inputmode="decimal" size="4" required></td>
    <td><select name="birim">${s.birimler.map(b => `<option value="${b.kod}" ${b.kod === (on.birim ?? 'C62') ? 'selected' : ''}>${esc(b.ad)}</option>`).join('')}</select></td>
    <td><input name="birimFiyat" inputmode="decimal" placeholder="0,00" size="9" required value="${on.birimFiyat ? esc(tl(on.birimFiyat).replace(/\s?₺/, '')) : ''}"></td>
    <td><select name="kdvOrani">${s.kdvOranlari.map(o => `<option value="${o}" ${Number(on.kdvOrani ?? s.kdvOranlari[0]) === o ? 'selected' : ''}>%${o}</option>`).join('')}</select></td>
    <td class="gel"><select name="tevkifatIsTuru"><option value="">Yok</option>${s.tevkifat.map(t => `<option value="${t.kod}" ${t.kod === vt ? 'selected' : ''}>${esc(TEVKIFAT_ADI[t.kod] ?? t.kod)} (${t.oran}/10)</option>`).join('')}</select></td>
    ${alis ? `<td><select name="hesap">${hesapSecenekleri(s.alisHesaplari, undefined, false)}</select></td>` : ''}
    <td class="gel"><input name="istisnaKodu" size="4" placeholder="KDV 0 ise" title="KDV %0 ise GİB istisna kodu (örn. 301 ihracat)"></td>
    <td class="r num kalem-tutar">0,00 ₺</td><td><button type="button" class="x" data-kalem-sil aria-label="Kalemi sil">×</button></td></tr>`;
}
function faturaFormuKucuk(cariler, satis) {
  const kagit = ornek('faturaFormu') === 1;
  const f = FIRMA_BILGI;
  const basliklar = `<tr><th>${satis ? 'Mal ya da hizmet' : 'Ne aldınız'}</th><th>Miktar</th><th>Birim</th><th>Birim fiyat <small>(KDV hariç)</small></th><th>KDV</th><th class="gel">Tevkifat</th>${satis ? '' : '<th>Gider türü</th>'}<th class="gel">İstisna kodu</th><th class="r">Tutar</th><th></th></tr>`;
  const toplam = `<div class="fatura-toplam" id="faturaToplam"><div><span>Ara toplam</span><b class="num" data-t="matrah">0,00 ₺</b></div><div><span>KDV</span><b class="num" data-t="kdv">0,00 ₺</b></div><div class="genel"><span>Genel toplam</span><b class="num" data-t="toplam">0,00 ₺</b></div></div>`;
  const cari = `<select name="cariKodu" required><option value="">${satis ? 'Müşteri seçin' : 'Satıcı seçin'}</option>${cariler.map(c => `<option value="${esc(c.kod)}">${esc(c.unvan)}</option>`).join('')}</select><small class="sub" id="cariNot"></small>`;
  const gelismis = `<details class="gelismis"><summary>Gelişmiş: tevkifat, KDV istisnası${satis ? ', teslim günü, faturada not' : ''}</summary><div class="grid two" style="margin-top:8px">
      ${satis ? `<label>Teslim ya da hizmet günü<input name="teslimTarihi" type="date" value="${esc(BUGUN)}"></label><label>Faturada görünecek not<input name="not" placeholder="Örn. IBAN, sipariş no"></label>` : ''}</div>
      <p class="sub">Tevkifat ve istisna sütunları tabloda açıldı. Bilmiyorsanız boş bırakın; mali müşaviriniz kontrol eder.</p></details>`;
  const dugmeler = `<div class="form-dugme"><button class="btn pri buyuk-dugme" type="submit">${satis ? 'Faturayı kes' : 'Kaydet'}</button><button type="button" class="btn" data-fatura-kapat>Vazgeç</button><span class="sub">${satis ? 'Kesmeden önce kontrol edilir. Kesilen fatura kendiliğinden gönderilmez; kontrol edip "Gönder" dersiniz.' : ''}</span></div><div class="err" id="faturaHata" hidden></div>`;
  if (kagit) return `<form class="card kagit-fatura" id="faturaFormu"><div class="lf-bas"><span class="sp"></span><button type="button" class="btn sm" data-fatura-ayrintili>Ayrıntılı</button></div><div class="kf-ust"><div><span class="kf-et">${satis ? 'Faturayı kesen' : 'Faturayı kesen (satıcı)'}</span>${satis ? `<b>${esc(f?.unvan ?? '')}</b><small class="sub">VKN ${esc(f?.vergiNo ?? '')} · ${esc(f?.vergiDairesi ?? '')}</small>` : cari}</div>
      <div class="kf-orta"><b>${satis ? 'FATURA' : 'ALIŞ FATURASI'}</b><small class="sub">${satis ? 'Kesilen fatura kendiliğinden gönderilmez' : ''}</small></div>
      <div><span class="kf-et">${satis ? 'Müşteri' : 'Alıcı'}</span>${satis ? cari : `<b>${esc(f?.unvan ?? '')}</b>`}</div></div>
    <div class="kf-tarih">${faturaNoAlani(satis)}<label>Tarih<input name="tarih" type="date" value="${esc(BUGUN)}" required></label><label>Son ödeme günü<input name="vadeTarihi" type="date"></label></div>
    <div class="tbl-wrap"><table class="kalem-tablo gel-kapali"><thead>${basliklar}</thead><tbody id="kalemler">${kalemSatiriKucuk()}</tbody></table></div>
    <div class="kf-alt"><div><button type="button" class="btn sm" data-kalem-ekle>+ Satır ekle</button>${gelismis}</div>${toplam}</div>${dugmeler}</form>`;
  return `<form class="card sade-form" id="faturaFormu"><div class="lf-bas"><h2>${satis ? 'Yeni fatura' : 'Gelen faturayı gir'}</h2><span class="sp"></span><button type="button" class="btn sm" data-fatura-ayrintili title="Belge no, sipariş, depo, iskonto, döviz gibi bütün alanlar">Ayrıntılı</button></div>
    <div class="grid three"><label>${satis ? 'Kime' : 'Kimden'}${cari}</label>${faturaNoAlani(satis)}<label>Tarih<input name="tarih" type="date" value="${esc(BUGUN)}" required></label><label>Son ödeme günü <small class="sub">(isteğe bağlı)</small><input name="vadeTarihi" type="date"></label></div>
    <div class="tbl-wrap"><table class="kalem-tablo gel-kapali"><thead>${basliklar}</thead><tbody id="kalemler">${kalemSatiriKucuk()}</tbody></table></div>
    <div class="kf-alt"><div><button type="button" class="btn sm" data-kalem-ekle>+ Satır ekle</button>${gelismis}</div>${toplam}</div>${dugmeler}</form>`;
}
let FIRMA_BILGI = null;
// Tutar yazdıkça satır tutarı ve genel toplam (yalnız gösterim; asıl hesap kaydederken motorda yapılır).
function faturaToplamGuncelle() {
  const f = $('#faturaFormu'); if (!f || !$('#faturaToplam')) return;
  const yuzde = v => Math.min(100, Math.max(0, Number(String(v ?? '').replace(',', '.')) || 0));
  const genel = yuzde(f.genelIskonto?.value);
  let brut = 0n, isk = 0n, m = 0n, k = 0n;
  for (const tr of f.querySelectorAll('tr.kalem')) {
    if (tr.querySelector('[name=tur]')?.value === 'aciklama') { tr.querySelector('.kalem-tutar').textContent = '–'; continue; }
    const fiyat = BigInt(kurusOku(tr.querySelector('[name=birimFiyat]').value) ?? 0);
    const miktar = Number(String(tr.querySelector('[name=miktar]').value).replace(',', '.')) || 0;
    const b = BigInt(Math.round(Number(fiyat) * miktar));
    const oran = 1 - (1 - yuzde(tr.querySelector('[name=iskonto]')?.value) / 100) * (1 - genel / 100);
    const i = BigInt(Math.round(Number(b) * oran)), satir = b - i, kdv = satir * BigInt(tr.querySelector('[name=kdvOrani]').value) / 100n;
    tr.querySelector('.kalem-tutar').textContent = tl(satir + kdv); brut += b; isk += i; m += satir; k += kdv;
  }
  const t = $('#faturaToplam'), y = (a, v) => { const e = t.querySelector(`[data-t=${a}]`); if (e) e.textContent = tl(v); };
  y('brut', brut); y('iskonto', isk); y('matrah', m); y('kdv', k); y('toplam', m + k);
  const dv = f.paraBirimi && f.paraBirimi.value !== 'TRY';
  if (dv) { const kur = Number(String(f.kur.value).replace(',', '.')) || 0; y('tl', BigInt(Math.round(Number(m + k) * kur))); for (const a of ['brut', 'iskonto', 'matrah', 'kdv', 'toplam']) { const e = t.querySelector(`[data-t=${a}]`); if (e) e.textContent = e.textContent.replace('₺', f.paraBirimi.value); } }
}
$('#sayfa').addEventListener('input', e => { if (e.target.closest('#faturaFormu')) faturaToplamGuncelle(); });
$('#sayfa').addEventListener('change', e => {
  if (e.target.closest('#faturaFormu')) faturaToplamGuncelle();
});
$('#sayfa').addEventListener('toggle', e => { if (e.target.matches?.('details.gelismis')) e.target.closest('form').querySelector('.kalem-tablo')?.classList.toggle('gel-kapali', !e.target.open); }, true);


// ── Küçük işletme Ana Sayfası: "bugün ne yapmam lazım". Sıra: hızlı işlemler (hap düğmeler), yapılacaklar (kartlar), dört rakam, bu ayın kazancı,
// vergi günleri. Uyarılar yalnız "Bugün yapılacaklar"da görünür (iki yerde tekrar yok). Hiçbir uyarı gizlenmez: ilk 3'ten
// fazlası "hepsini göster" ile açılır. Tutarlar motordan; ekran hesap yapmaz, yalnız ayın gelir-gider farkını gösterir. ──
/** Kutucuğun altındaki "geçen aya göre" satırı. iyi: 'yukari' (artış iyi), 'asagi' (azalış iyi), 'notr' (renksiz). */
function gecenAyFarki(simdi, once, iyi = 'notr', ne = 'geçen ay sonuna göre') {
  if (once === undefined || once === null) return '';
  const a = BigInt(simdi ?? 0), b = BigInt(once);
  if (b === 0n) return a === 0n ? '' : `<div class="fark-satir">Geçen ay ${tl(0)}</div>`;
  const binde = ((a - b) * 1000n) / (b < 0n ? -b : b); // binde, yuvarlamasız
  const yuzde = (Number(binde < 0n ? -binde : binde) / 10).toFixed(1).replace('.', ',').replace(/,0$/, '');
  const yon = binde > 0n ? 'up' : binde < 0n ? 'down' : '';
  const renk = !yon || iyi === 'notr' ? '' : (iyi === 'yukari') === (yon === 'up') ? 'iyi' : 'kotu';
  return `<div class="fark-satir ${renk}" title="${esc(tarih(String(OZET_GECEN_TARIH ?? '')))} itibarıyla ${tl(b)}">${yon === 'up' ? '▲' : yon === 'down' ? '▼' : '•'} %${yuzde} <span>${ne}</span></div>`;
}
let OZET_GECEN_TARIH = '';
const AY_ADI = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
const YAPILACAK_DUGME = { belge: 'Belgeye git', vergi: 'Vergiye git', musavir: 'Yanıtla', stok: 'Stoğa bak', kasa: 'Hesaba git', banka: 'Hesaba git', cari: 'Kişiye git', fatura: 'Faturaya git', bordro: 'Personele git', pazaryeri: 'Pazaryerine git' };
const HIZLI = [
  ['faturalar', 'Fatura kes', '<path d="M7 3h7l4 4v14H7z"/><path d="M14 3v4h4"/><path d="M10 12h5M10 16h5"/>'],
  ['belgeler', 'Fiş / fatura yükle', '<path d="M12 15V4"/><path d="m7.5 8.5 4.5-4.5 4.5 4.5"/><path d="M5 15v4h14v-4"/>'],
  ['kasa', 'Tahsilat al', '<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M12 9v6M9.5 12.5 12 15l2.5-2.5"/>'],
  ['kasa', 'Ödeme yap', '<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M12 15V9M9.5 11.5 12 9l2.5 2.5"/>'],
  ['belgeler', 'Gün sonu kasa (Z raporu)', '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/>'],
];
function anaKucuk(o) {
  const ONEM = { kritik: 0, uyari: 1 };
  const isler = [...o.uyarilar].sort((a, b) => (ONEM[a.onem] ?? 2) - (ONEM[b.onem] ?? 2));
  const buAy = o.bugun.slice(0, 7);
  const aylar = o.gelirGider.filter(x => x.ay <= buAy).slice(-3);
  const simdiki = aylar.find(x => x.ay === buAy);
  const fark = BigInt(simdiki?.fark ?? 0);
  const enBuyuk = aylar.reduce((m, x) => { const a = BigInt(x.gelir), b = BigInt(x.gider); return a > m ? a : b > m ? b : m; }, 1n);
  const yuzde = v => Number((BigInt(v) * 100n) / enBuyuk);
  const ayAdi = a => AY_ADI[Number(a.slice(5)) - 1];
  const saat = new Date().getHours();
  const selam = saat >= 5 && saat < 12 ? 'Günaydın' : saat >= 12 && saat < 18 ? 'İyi günler' : 'İyi akşamlar';
  const [y, a, g] = o.bugun.split('-');
  const ikon = ic => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ic}</svg>`;
  const hizli = `<div class="hizli cip">${HIZLI.map(([k, ad, ic], i) => `<button class="hizli-dugme ${i === 0 ? 'birinci' : ''}" data-git="${k}">${ikon(ic)}<span>${ad}</span></button>`).join('')}</div>`;
  const isKart = (u, gizli) => { const k = String(u.hizmet ?? '').split('.')[0];
    return `<div class="is-kart ${u.onem === 'kritik' ? 'acil' : ''}" ${gizli ? 'data-fazla hidden' : ''}><div class="is-ust"><span class="pill ${u.onem === 'kritik' ? 'p-bad' : u.onem === 'uyari' ? 'p-warn' : 'p-ink'}">${u.onem === 'kritik' ? 'Acil' : u.onem === 'uyari' ? 'Uyarı' : 'Bilgi'}</span></div>
      <b>${esc(u.baslik)}</b><small>${esc(u.metin)}</small><button class="btn sm" data-git="${UYARI_EKRAN[k] ?? 'ana'}">${YAPILACAK_DUGME[k] ?? 'Aç'} →</button></div>`; };
  const yapKart = `<h2 class="bolum">Bugün yapılacaklar ${isler.length ? `<span class="sub">${isler.length} iş</span>` : ''}</h2>
    ${isler.length ? `<div class="is-kartlar">${isler.map((u, i) => isKart(u, i >= 3)).join('')}</div>${isler.length > 3 ? `<button class="btn sm bagla" data-fazla-ac>Hepsini göster (${isler.length - 3} iş daha)</button>` : ''}` : '<div class="card empty">Bugün yapılacak iş yok. Her şey yolunda.</div>'}`;
  const rakamlar = `<div class="grid kpis">
      <div class="card kpi tikla" data-git="kasa" tabindex="0"><div class="l">Kasada ve bankada</div><div class="v">${tl(o.nakitToplam)}</div>${gecenAyFarki(o.nakitToplam, o.gecenAy?.nakitToplam, 'yukari')}<div class="d">${o.nakit.map(h => `${esc(h.ad)}: ${tl(h.bakiye)}`).join(' · ')}</div></div>
      <div class="card kpi tikla" data-git="cariler" tabindex="0"><div class="l">Alacağım</div><div class="v">${tl(o.alacak)}</div>${gecenAyFarki(o.alacak, o.gecenAy?.alacak, 'notr')}<div class="d ${BigInt(o.vadesiGecen) ? 'down' : ''}">${BigInt(o.vadesiGecen) ? `Vadesi geçen ${tl(o.vadesiGecen)}` : 'Vadesi geçen yok'}</div>${BigInt(o.vadesiGecen) ? '<button class="btn sm hatirlat" data-hatirlat>Borçlulara hatırlat</button>' : ''}</div>
      <div class="card kpi tikla" data-git="cariler" tabindex="0"><div class="l">Borcum</div><div class="v">${tl(o.borc)}</div>${gecenAyFarki(o.borc, o.gecenAy?.borc, 'asagi')}<div class="d">Tedarikçilere</div></div>
      <div class="card kpi tikla" data-git="vergi" tabindex="0"><div class="l">Bu ay ödenecek KDV</div><div class="v">${o.kdv ? tl(o.kdv.odenecek) : '–'}</div>${o.kdv ? gecenAyFarki(o.kdv.odenecek, o.gecenAy?.kdv, 'notr', 'geçen ayın KDV\'sine göre') : ''}<div class="d">${o.kdv ? `${ayAdi(o.kdv.donem)} dönemi, taslak` : 'Hesaplanmadı'}</div></div>
    </div>`;
  const panel = `<div class="card hatirlat-panel" id="hatirlatPanel" hidden></div>`;
  const alt = `<div class="grid two">
      <div class="card kazanc"><h2>Bu ay ne kazandım</h2>
        <div class="kazanc-cumle">${ayAdi(buAy)} ayında tahmini ${fark < 0n ? 'zararınız' : 'kazancınız'} <b class="${fark < 0n ? 'eksi' : ''}">${tl((fark < 0n ? -fark : fark).toString())}</b></div>
        <div class="sub">Gelir ${tl(simdiki?.gelir ?? '0')} · Gider ${tl(simdiki?.gider ?? '0')}. Kesin rakam mali müşaviriniz ayı kapatınca belli olur.</div>
        ${aylar.length ? `<div class="bars kucuk" role="img" aria-label="Son 3 ayın gelir ve gideri">${aylar.map(x => `<div class="bar"><div class="pair"><div class="g" style="height:${yuzde(x.gelir)}%" title="Gelir ${tl(x.gelir)}"></div><div class="x" style="height:${yuzde(x.gider)}%" title="Gider ${tl(x.gider)}"></div></div><span>${ayAdi(x.ay)}</span></div>`).join('')}</div>
        <div class="legend"><span><i style="background:var(--ink)"></i>Gelir</span><span><i style="background:var(--line)"></i>Gider</span></div>` : ''}
      </div>
      <div class="card"><h2>Yaklaşan vergi günleri <button class="btn sm" data-git="vergi" style="float:right">Takvimin tamamı</button></h2><div class="list">
        ${o.takvim.length ? o.takvim.map(t => `<div class="row"><div>${esc(t.ad)}<small>${esc(t.donem)} · ${esc(t.mevzuat)}</small></div><span class="pill ${t.sonGun <= o.bugun ? 'p-bad' : 'p-ink'}">${tarih(t.sonGun)}</span></div>`).join('') : '<div class="empty">30 gün içinde yok.</div>'}
      </div></div>
    </div>`;
  const bas = `<div class="head"><div><h1 class="selam">${selam}</h1><div class="sub">${Number(g)} ${AY_ADI[Number(a) - 1]} ${y} · ${esc(o.firma?.unvan ?? '')}</div></div></div>`;
  return `${bas}${hizli}${yapKart}${rakamlar}${panel}${alt}`;
}
// Vadesi geçen alacak hatırlatması: program göndermez, her borçlu için hazır WhatsApp ve e-posta bağlantısı açar; kişi kendisi gönderir.
$('#sayfa').addEventListener('click', async e => {
  const b = e.target.closest('[data-hatirlat]'); if (!b) return;
  e.stopPropagation();
  const yer = $('#hatirlatPanel'); if (!yer) return;
  if (!yer.hidden) { yer.hidden = true; return; }
  yer.hidden = false; yer.innerHTML = '<div class="empty">Hazırlanıyor…</div>';
  try {
    const borclular = (await api('/cariler')).filter(c => BigInt(c.vadesiGecen ?? 0) > 0n);
    const satirlar = await Promise.all(borclular.map(async c => { let h = {}; try { h = await api(`/tahsilat/hatirlatma?cari=${encodeURIComponent(c.kod)}`); } catch { /* bağlantı yoksa yalnız ad gösterilir */ }
      return `<div class="row"><div>${esc(c.unvan)}<small>Vadesi geçen ${tl(c.vadesiGecen)}</small></div>
        ${h.whatsapp ? `<a class="btn sm" href="${esc(h.whatsapp)}" target="_blank" rel="noopener">WhatsApp</a>` : ''}${h.eposta ? `<a class="btn sm" href="${esc(h.eposta)}">E-posta</a>` : ''}${!h.whatsapp && !h.eposta ? '<span class="sub">Telefon ya da e-posta kayıtlı değil</span>' : ''}</div>`; }));
    yer.innerHTML = `<h2>Borçlulara hatırlat <button class="x" data-hatirlat aria-label="Kapat">×</button></h2><p class="sub">Mesaj hazır gelir, kendiniz gönderirsiniz. Program sizin adınıza mesaj göndermez.</p><div class="list">${satirlar.join('') || '<div class="empty">Vadesi geçen alacak yok.</div>'}</div>`;
  } catch (er) { yer.innerHTML = `<div class="err">${esc(er.message)}</div>`; }
});
$('#sayfa').addEventListener('click', e => { const b = e.target.closest('[data-fazla-ac]'); if (!b) return; for (const x of document.querySelectorAll('[data-fazla]')) x.hidden = false; b.remove(); });

// Ana sayfa döviz köşesi: TCMB gösterge kuru (günde bir, 15:30). Anlık piyasa kuru değildir; ekranda bülten tarihi yazar.
const kurYaz = v => { const [t, k = ''] = String(v).split('.'); return `${Number(t).toLocaleString('tr-TR')},${k.padEnd(4, '0').slice(0, 4)}`; };
const DOVIZ_IMI = { USD: ['$', 'Dolar'], EUR: ['€', 'Euro'] };
let KUR = null;
// Sol menüde liste (örnek D): menü her çizildiğinde saklı kurla yeniden yazılır.
function menuDoviz() {
  if (ornek('doviz') !== 3 || !KUR) return '';
  const satir = r => { const n = Number(r.yuzde ?? 0); return `<div class="dv-menu-satir" title="${DOVIZ_IMI[r.kod]?.[1] ?? r.ad}"><span><b>${DOVIZ_IMI[r.kod]?.[0] ?? r.kod}</b>${kurYaz(r.satis)}</span>${r.yuzde ? `<small>${n > 0 ? '▲' : n < 0 ? '▼' : '•'} %${Math.abs(n).toFixed(2).replace('.', ',')}</small>` : ''}</div>`; };
  return `<div class="dv-menu" title="TCMB döviz satış kuru, günde bir yayımlanır (15:30). Anlık piyasa kuru değildir."><div class="grp">Döviz</div>${KUR.kurlar.map(satir).join('')}<div class="dv-menu-tarih">TCMB · ${tarih(KUR.tarih)}</div></div>`;
}
async function dovizYerlestir() {
  document.querySelectorAll('[data-doviz]').forEach(x => x.remove());
  const sec = ornek('doviz');
  try { KUR = (await api('/kurlar')).kur; } catch { KUR = null; }
  menuCiz(aktif);
  if (sec === 3) return;
  const k = KUR;
  const degisim = r => { if (!r.yuzde) return ''; const n = Number(r.yuzde); const yon = n > 0 ? '▲' : n < 0 ? '▼' : '•';
    return `<span class="dv-fark" title="Önceki bültene göre ${r.fark.startsWith('-') ? '' : '+'}${kurYaz(r.fark.replace('-', ''))} TL">${yon} %${Math.abs(n).toFixed(2).replace('.', ',')}</span>`; };
  const tarihi = k ? `TCMB · ${tarih(k.tarih)}` : '';
  const yok = '<span class="sub">Kur alınamadı; internete bağlanınca gelir.</span>';
  const kalem = r => `<span class="dv-kalem"><b>${DOVIZ_IMI[r.kod]?.[0] ?? r.kod}</b> ${kurYaz(r.satis)} ${degisim(r)}</span>`;
  if (sec === 2) {
    const yer = document.createElement('span'); yer.className = 'dv-ust'; yer.dataset.doviz = '';
    yer.title = 'TCMB döviz satış kuru, günde bir yayımlanır (15:30). Anlık piyasa kuru değildir.';
    yer.innerHTML = k ? `${k.kurlar.map(kalem).join('')}<span class="dv-tarih">TCMB ${tarih(k.tarih)}</span>` : '';
    $('#tarih').before(yer); return;
  }
  if (sec === 1) {
    const kart = document.createElement('div'); kart.className = 'card dv-kart'; kart.dataset.doviz = '';
    kart.innerHTML = `<h2>Döviz kurları <span class="sub">${tarihi}</span></h2>${k ? `<div class="list">${k.kurlar.map(r => `<div class="row"><div><b>${DOVIZ_IMI[r.kod]?.[1] ?? r.ad}</b><small>Alış ${kurYaz(r.alis ?? '0')} · Satış ${kurYaz(r.satis)}</small></div>${degisim(r)}</div>`).join('')}</div><small class="sub">Günde bir yayımlanır; anlık piyasa kuru değildir.</small>` : yok}`;
    const hedef = [...document.querySelectorAll('#sayfa .card')].find(c => /vergi günleri/i.test(c.querySelector('h2')?.textContent ?? ''));
    if (hedef) { hedef.before(kart); hedef.parentElement.classList.add('dv-sutun'); } else $('#sayfa .head')?.after(kart);
    return;
  }
  const serit = document.createElement('div'); serit.className = 'dv-serit'; serit.dataset.doviz = '';
  serit.title = 'TCMB döviz satış kuru, günde bir yayımlanır (15:30). Anlık piyasa kuru değildir.';
  serit.innerHTML = k ? `${k.kurlar.map(kalem).join('')}<span class="dv-tarih">${tarihi}</span>` : yok;
  const bas = $('#sayfa .head'); const dugme = bas?.querySelector('#asistanAc');
  if (dugme) dugme.before(serit); else bas?.append(serit);
}

// ── Sayfalar ──
const SAYFALAR = {
  async ana() {
    const o = await api('/ana-sayfa');
    $('#firma').textContent = o.firma?.unvan ?? 'Firma tanımlı değil';
    BUGUN = o.bugun; OFIS = !!o.ofis; $('#tarih').textContent = tarih(o.bugun); OZET_GECEN_TARIH = o.gecenAy?.tarih ?? '';
    seritCiz(o.mukellef);
    rozet.belgeler = o.bekleyenBelge || '';
    rozet.musavir = o.acikTalep || '';
    const ay = o.gelirGider.filter(x => BigInt(x.gelir) || BigInt(x.gider));
    const enBuyuk = ay.reduce((m, x) => { const a = BigInt(x.gelir), b = BigInt(x.gider); return a > m ? a : b > m ? b : m; }, 1n);
    const yuzde = v => Number((BigInt(v) * 100n) / enBuyuk);
    const AYLAR = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];
    SONRA = dovizYerlestir;
    if (GORUNUM === 'kucuk') return anaKucuk(o);
    if (ornek('ana')) return anaBuyuk(ornek('ana'), o, ay, yuzde, AYLAR);
    return `<div class="head"><div><h1>Ana Sayfa</h1><div class="sub">${esc(o.firma?.unvan ?? '')}</div></div></div>
    <div class="grid kpis">
      <div class="card kpi tikla" data-git="kasa" tabindex="0"><div class="l">Kasa ve banka</div><div class="v">${tl(o.nakitToplam)}</div>${gecenAyFarki(o.nakitToplam, o.gecenAy?.nakitToplam, 'yukari')}<div class="d">${o.nakit.map(h => `${esc(h.ad)}: ${tl(h.bakiye)}`).join(' · ')}</div></div>
      <div class="card kpi tikla" data-git="cariler" tabindex="0"><div class="l">Müşterilerden alacak</div><div class="v">${tl(o.alacak)}</div>${gecenAyFarki(o.alacak, o.gecenAy?.alacak, 'notr')}<div class="d ${BigInt(o.vadesiGecen) ? 'down' : ''}">Vadesi geçen ${tl(o.vadesiGecen)}</div></div>
      <div class="card kpi tikla" data-git="cariler" tabindex="0"><div class="l">Tedarikçilere borç</div><div class="v">${tl(o.borc)}</div>${gecenAyFarki(o.borc, o.gecenAy?.borc, 'asagi')}</div>
      <div class="card kpi tikla" data-git="vergi" tabindex="0"><div class="l">${o.kdv ? `${esc(o.kdv.donem)} KDV (taslak)` : 'KDV'}</div><div class="v">${o.kdv ? tl(o.kdv.odenecek) : '–'}</div><div class="d">${o.kdv && BigInt(o.kdv.devreden) ? `Sonraki aya devreden ${tl(o.kdv.devreden)}` : 'Ödenecek tutar'}</div></div>
    </div>
    <div class="grid two">
      <div class="card"><h2>Aylık gelir ve gider</h2>
        ${ay.length ? `<div class="bars" role="img" aria-label="Aylık gelir ve gider">${ay.map(x => `<div class="bar"><div class="pair"><div class="g" style="height:${yuzde(x.gelir)}%" title="Gelir ${tl(x.gelir)}"></div><div class="x" style="height:${yuzde(x.gider)}%" title="Gider ${tl(x.gider)}"></div></div><span>${AYLAR[Number(x.ay.slice(5)) - 1]}</span></div>`).join('')}</div>
        <div class="legend"><span><i style="background:var(--ink)"></i>Gelir</span><span><i style="background:var(--line)"></i>Gider</span></div>` : '<div class="empty">Bu yıl kayıt yok.</div>'}
      </div>
      <div class="card"><h2>Yaklaşan vergi günleri <button class="btn sm" data-git="vergi" style="float:right">Takvimin tamamı</button></h2><div class="list">
        ${o.takvim.length ? o.takvim.map(t => `<div class="row"><div>${esc(t.ad)}<small>${esc(t.donem)} · ${esc(t.mevzuat)}</small></div><span class="pill p-ink">${tarih(t.sonGun)}</span></div>`).join('') : '<div class="empty">30 gün içinde yok.</div>'}
      </div></div>
    </div>
    <div class="card" style="margin-top:14px"><h2>Uyarılar</h2><div class="list">
      ${o.uyarilar.length ? o.uyarilar.map(u => `<div class="row"><div>${esc(u.baslik)}<small>${esc(u.metin)}</small></div><span class="pill ${u.onem === 'kritik' ? 'p-bad' : u.onem === 'uyari' ? 'p-warn' : 'p-ink'}">${u.onem === 'kritik' ? 'Acil' : u.onem === 'uyari' ? 'Uyarı' : 'Bilgi'}</span></div>`).join('') : '<div class="empty">Uyarı yok.</div>'}
    </div></div>`;
  },

  // Faturalar: satış ve alış listesi, ayrıntı ve iptal, yeni fatura. Tutar ve vergi hesabı motorda; ekran yalnız gösterir.
  async faturalar() {
    const tur = FATURA.tur;
    const l = await api(`/faturalar?tur=${tur}`);
    FATURA.liste = l;
    const html = GORUNUM === 'kucuk' ? faturalarKucuk(l, tur) : ornek('faturalar') ? faturalarBuyuk(ornek('faturalar'), l, tur) : faturalarKlasik(l, tur);
    const onceki = SONRA; SONRA = async () => { faturaKabuk(); await onceki?.(); };
    return html;
  },

  // Stok: kartlar, eldeki miktar ve maliyet, kritik seviye; hareketler ve yeni kart.
  async stok() {
    const l = await api('/stoklar');
    SECENEK ??= await api('/fatura-secenekleri');
    const birimAdi = k => SECENEK.birimler.find(b => b.kod === k)?.ad ?? k;
    const kritik = l.stoklar.filter(s => s.kritik).length;
    const toplam = l.stoklar.reduce((a, s) => a + BigInt(s.tutar), 0n);
    if (GORUNUM === 'kucuk') return stokKucuk(l, birimAdi);
    if (ornek('stok')) return stokBuyuk(l, birimAdi);
    return `<div class="head"><div><h1>Stok</h1><div class="sub">${l.stoklar.length} kart · eldeki mal ${tl(toplam)} · ${l.envanterYontemi === 'surekli' ? 'sürekli envanter' : 'aralıklı envanter'}${kritik ? ` · <span class="down">${kritik} ürün kritik seviyede</span>` : ''}</div></div>
      <div class="sp"></div><button class="btn ai" data-stok-yeni>Yeni stok kartı</button></div>
    <div id="stokPanel"></div>
    <div class="card tbl-wrap"><table><thead><tr><th>Kod</th><th>Ad</th><th>Birim</th><th class="r">Eldeki</th><th class="r">Ort. maliyet</th><th class="r">Tutar</th><th class="r">Satış fiyatı</th><th>Durum</th></tr></thead><tbody>
    ${l.stoklar.length ? l.stoklar.map(s => `<tr class="tikla" data-stok="${esc(s.kod)}" tabindex="0"><td class="num">${esc(s.kod)}</td><td>${esc(s.ad)}${s.takip ? ` <small>${s.takip === 'seri' ? 'seri no' : 'lot'}</small>` : ''}</td><td>${esc(birimAdi(s.birim))}</td><td class="r num">${esc(s.miktar)}</td><td class="r num">${tl(s.ortalamaMaliyet)}</td><td class="r num">${tl(s.tutar)}</td><td class="r num">${s.satisFiyati ? tl(s.satisFiyati) : '–'}</td><td>${s.kritik ? `<span class="pill p-warn" title="Kritik seviye ${esc(s.kritikSeviye)}">Kritik</span>` : '<span class="pill p-ok">Yeterli</span>'}</td></tr>`).join('') : '<tr><td colspan="8" class="empty">Stok kartı yok.</td></tr>'}
    </tbody></table></div>`;
  },

  // Vergi & Beyanname: seçilen ayın KDV ve muhtasar taslağı, geçici vergi, yılın vergi takvimi. Beyanı mali müşavir verir.
  async vergi() {
    VERGI.donem ||= (BUGUN || new Date().toISOString()).slice(0, 7);
    const v = await api(`/vergi?donem=${VERGI.donem}`);
    const k = v.kdv;
    const ODEME = { 'kira-isyeri': 'İşyeri kirası', 'serbest-meslek': 'Serbest meslek', ucret: 'Ücret', 'yillara-yaygin-insaat': 'Yıllara yaygın inşaat', 'zirai-urun': 'Zirai ürün', 'esnaf-muafiyeti': 'Esnaf muafiyeti' };
    const oranTablo = (l, bos) => l.length ? `<table><thead><tr><th>Oran</th><th class="r">Matrah</th><th class="r">KDV</th></tr></thead><tbody>${l.map(x => `<tr><td>%${esc(x.oran)}</td><td class="r num">${tl(x.matrah)}</td><td class="r num">${tl(x.kdv)}</td></tr>`).join('')}</tbody></table>` : `<div class="empty">${bos}</div>`;
    const g = v.gecici;
    const tam = `<div class="head"><div><h1>Vergi & Beyanname</h1><div class="sub">Taslaklar defterden hesaplanır; beyannameyi mali müşaviriniz kontrol edip verir.</div></div>
      <div class="sp"></div><label class="yan">Dönem ${aySecici('vergiDonem', v.donem)}</label></div>
    <div class="grid kpis">
      <div class="card kpi"><div class="l">Hesaplanan KDV</div><div class="v">${tl(k.hesaplananToplam)}</div></div>
      <div class="card kpi"><div class="l">İndirilecek KDV</div><div class="v">${tl(k.indirilecekToplam)}</div><div class="d">Önceki aydan devreden ${tl(k.oncekiDevreden)}</div></div>
      <div class="card kpi"><div class="l">${BigInt(k.odenecek) ? 'Ödenecek KDV' : 'Sonraki aya devreden'}</div><div class="v">${tl(BigInt(k.odenecek) ? k.odenecek : k.sonrakiDevreden)}</div>${BigInt(k.ikiNoluKdv) ? `<div class="d">2 No.lu KDV ${tl(k.ikiNoluKdv)}</div>` : ''}</div>
      <div class="card kpi"><div class="l">Muhtasar (stopaj + damga)</div><div class="v">${tl(v.muhtasar.toplam)}</div><div class="d">${v.muhtasar.kayitSayisi} ödeme${v.muhtasar.eksikKimlik ? ` · <span class="down">${v.muhtasar.eksikKimlik} kişinin kimlik no eksik</span>` : ''}</div></div>
    </div>
    ${k.uyarilar.length ? `<div class="err" style="margin:10px 0">${k.uyarilar.map(esc).join('<br>')}</div>` : ''}
    <div class="grid two">
      <div class="card tbl-wrap"><h2>Satışlarda hesaplanan KDV</h2>${oranTablo(k.hesaplanan, 'Bu ay satış yok.')}
        ${k.tevkifatli.length ? `<h2 style="margin-top:12px">Kısmi tevkifatlı satışlar</h2><table><thead><tr><th>İş türü</th><th class="r">Matrah</th><th class="r">KDV</th><th class="r">Alıcının kestiği</th></tr></thead><tbody>${k.tevkifatli.map(t => `<tr><td>${esc(TEVKIFAT_ADI[t.isTuru] ?? t.isTuru)} (${t.pay}/10)</td><td class="r num">${tl(t.matrah)}</td><td class="r num">${tl(t.kdv)}</td><td class="r num">${tl(t.tevkifat)}</td></tr>`).join('')}</tbody></table>` : ''}</div>
      <div class="card tbl-wrap"><h2>Alışlarda indirilecek KDV</h2>${oranTablo(k.indirilecek, 'Bu ay alış yok.')}</div>
    </div>
    <div class="grid two" style="margin-top:14px">
      <div class="card tbl-wrap"><h2>Muhtasar</h2>${v.muhtasar.gruplar.length ? `<table><thead><tr><th>Ödeme</th><th class="r">Adet</th><th class="r">Brüt</th><th class="r">Stopaj</th><th class="r">Damga</th></tr></thead><tbody>${v.muhtasar.gruplar.map(x => `<tr><td>${esc(ODEME[x.tur] ?? x.tur)}</td><td class="r num">${x.adet}</td><td class="r num">${tl(x.brut)}</td><td class="r num">${tl(x.stopaj)}</td><td class="r num">${tl(x.damga)}</td></tr>`).join('')}</tbody></table>` : '<div class="empty">Bu ay stopajlı ödeme yok.</div>'}</div>
      <div class="card">${g ? (g.hata ? `<h2>Geçici vergi</h2><div class="empty">${esc(g.hata)}</div>` : `<h2>Geçici vergi (${esc(g.donem)})</h2><div class="list">
        <div class="row"><div>Dönem kârı</div><span class="num">${tl(g.donemKari)}</span></div>
        <div class="row"><div>Kanunen kabul edilmeyen gider</div><span class="num">${tl(g.kkeg)}</span></div>
        <div class="row"><div>Matrah · oran %${esc(g.oran)}</div><span class="num">${tl(g.matrah)}</span></div>
        <div class="row"><div>Hesaplanan</div><span class="num">${tl(g.hesaplanan)}</span></div>
        <div class="row"><div>Önceki çeyreklerde ödenen ve peşin vergi</div><span class="num">${tl(BigInt(g.oncekiGeciciVergi) + BigInt(g.pesinOdenenVergi))}</span></div>
        <div class="row"><div><b>Ödenecek</b></div><span class="num"><b>${tl(g.odenecek)}</b></span></div></div>
        ${g.notlar.length ? `<p class="sub">${g.notlar.map(esc).join('<br>')}</p>` : ''}`) : '<h2>Geçici vergi</h2><div class="empty">Geçici vergi mart, haziran ve eylül sonu dönemleri için hesaplanır.</div>'}</div>
    </div>
    <div class="card" style="margin-top:14px"><h2>e-Beyanname dosyası (KDV1)</h2>
      <p class="sub">Bu ayın KDV beyannamesini GİB'in e-Beyanname sistemine yüklenecek dosya olarak hazırlar. Dosyayı mali müşaviriniz yükler, kontrol eder ve onaylar. İstanbul'da KDV yeni e-Beyan sisteminde verildiği için bu dosya orada kullanılmaz.</p>
      <form id="ebyForm" class="row" style="gap:8px;align-items:end"><label>Kredi kartıyla tahsil edilen satışlar (TL) <input name="krediKarti" placeholder="0,00" inputmode="decimal"></label><button class="btn pri">Dosyayı hazırla</button></form>
      <div id="ebySonuc"></div></div>
    <div class="card" style="margin-top:14px"><h2>e-Beyanname dosyası (muhtasar ve prim hizmet)</h2>
      <p class="sub">Bu ayın muhtasar ve prim hizmet beyannamesini hazırlar: ücretlerin vergi kesintisi ve SGK bildirimi kesinleşmiş bordrodan, kira ve serbest meslek gibi stopajlı ödemeler kayıtlardan gelir. Firma kartında SGK işyeri sicil numarası olmalı. Dosyayı mali müşaviriniz yükler ve onaylar; son gün izleyen ayın 26'sı.</p>
      <form id="ebyMuhsgkForm" class="row" style="gap:8px;align-items:end"><button class="btn pri">Dosyayı hazırla</button></form>
      <div id="ebyMuhsgkSonuc"></div></div>
    <div class="card" style="margin-top:14px"><h2>e-Beyanname dosyası (geçici vergi)</h2>
      <p class="sub">Yılbaşından dönem sonuna kadar olan kârla geçici vergi beyannamesini, ayrıntılı bilanço ve gelir tablosu ekleriyle hazırlar. Şimdilik bilanço esasında defter tutan firmalar için. Dosyayı mali müşaviriniz yükler ve onaylar.</p>
      <form id="ebyGeciciForm" class="row" style="gap:8px;align-items:end"><label>Yıl <input name="yil" inputmode="numeric" value="${esc(v.donem.slice(0, 4))}" style="width:6em"></label><label>Dönem <select name="ceyrek"><option value="1">1. dönem (Ocak-Mart)</option><option value="2">2. dönem (Nisan-Haziran)</option><option value="3">3. dönem (Temmuz-Eylül)</option></select></label><button class="btn pri">Dosyayı hazırla</button></form>
      <div id="ebyGeciciSonuc"></div></div>
    <div class="card" style="margin-top:14px"><h2>${v.donem.slice(0, 4)} vergi takvimi</h2><div class="list">
      ${v.takvim.sort((a, b) => a.sonGun.localeCompare(b.sonGun)).map(t => `<div class="row" style="${t.sonGun < v.bugun ? 'opacity:.5' : ''}"><div>${esc(t.ad)}<small>${esc(t.donem)} · ${esc(t.mevzuat)}${t.uzatildi ? ` · süre uzatıldı (${esc(t.uzatildi)})` : t.sonGun !== t.asilSonGun ? ' · tatil nedeniyle kaydı' : ''}</small></div><span class="pill ${t.sonGun < v.bugun ? 'p-ink' : t.sonGun.slice(0, 7) === v.bugun.slice(0, 7) ? 'p-warn' : 'p-ink'}">${tarih(t.sonGun)}</span></div>`).join('')}
    </div></div>`;
    if (GORUNUM === 'kucuk') return vergiKucuk(v, tam.slice(tam.indexOf('<div class="grid two">')));
    if (ornek('vergi')) return vergiBuyuk(ornek('vergi'), v, tam);
    return tam;
  },

  // Personel & Bordro: personel listesi, seçilen ayın bordrosu (kayıtlı ya da önizleme), netten brüt hesabı.
  async bordro() {
    BORDRO.donem ||= (BUGUN || new Date().toISOString()).slice(0, 7);
    const b = await api(`/bordro?donem=${BORDRO.donem}${Object.keys(BORDRO.ekler ?? {}).length ? `&ekler=${encodeURIComponent(JSON.stringify(BORDRO.ekler))}` : ''}`);
    BORDRO.son = b;
    const top = f => b.satirlar.reduce((a, r) => a + BigInt(r[f]), 0n);
    const aktif = b.personel.filter(p => !p.cikis);
    const tam = `<div class="head"><div><h1>Personel & Bordro</h1><div class="sub">${aktif.length} çalışan · oranlar 2026 asgari ücret ve SGK tablolarından; bordroyu mali müşaviriniz kesinleştirir</div></div>
      <div class="sp"></div><label class="yan">Dönem ${aySecici('bordroDonem', b.donem)}</label> <button class="btn" data-tesvik>Teşvik önerisi</button> <button class="btn ai" data-personel-yeni>Personel ekle</button></div>
    <div id="bordroPanel"></div>
    ${b.tesvikUyarilari?.length ? `<div class="err" style="margin-bottom:14px">${b.tesvikUyarilari.map(esc).join('<br>')}</div>` : ''}
    ${b.kumulatifEksik ? '<div class="err" style="margin-bottom:14px">Yılın önceki ayları için kaydedilmiş bordro yok; gelir vergisi bu ay ilk ay gibi hesaplandı. Önceki ayları sırayla kesinleştirin ya da eski bordro pusulasındaki kümülatif matrahı her çalışanın Bilgiler &gt; Devreden kümülatif matrah alanına girin.</div>' : ''}
    ${b.mesaiUyarilari?.length ? `<div class="err" style="margin-bottom:14px">${b.mesaiUyarilari.map(esc).join('<br>')}</div>` : ''}
    ${b.kayitli ? '' : puantajKarti(b)}
    <div class="grid kpis">
      <div class="card kpi"><div class="l">Brüt ücretler</div><div class="v">${tl(top('brut'))}</div></div>
      <div class="card kpi"><div class="l">Ödenecek net</div><div class="v">${tl(top('net'))}</div></div>
      <div class="card kpi"><div class="l">Gelir ve damga vergisi</div><div class="v">${tl(top('gv') + top('damga'))}</div><div class="d">Muhtasara geçer</div></div>
      <div class="card kpi"><div class="l">İşveren maliyeti</div><div class="v">${tl(top('isverenMaliyeti'))}</div><div class="d">Hazine indirimi düşülmüş</div></div>
    </div>
    <div class="card tbl-wrap" style="margin-top:14px"><h2>${esc(b.donem)} bordrosu ${b.kayitli ? `<span class="pill p-ok">Kesinleşti · yevmiye ${esc(b.yevmiyeNo)}</span>` : '<span class="pill p-warn">Önizleme</span>'}</h2>
      ${b.satirlar.length ? `<table><thead><tr><th>Personel</th><th class="r">Brüt</th><th class="r">SGK + işsizlik (işçi)</th><th class="r">Gelir vergisi</th><th class="r">Damga</th><th class="r">Net</th><th class="r">Kesinti</th><th class="r">Ödenecek</th><th class="r">İşveren maliyeti</th></tr></thead><tbody>
      ${b.satirlar.map(r => `<tr title="${esc(r.notlar.join(' · '))}"><td>${esc(r.ad)}</td><td class="r num">${tl(r.brut)}</td><td class="r num">${tl(BigInt(r.sgkIsci) + BigInt(r.issizlikIsci))}</td><td class="r num">${tl(r.gv)}${BigInt(r.asgariGvIstisnasi) ? ` <small>istisna ${tl(r.asgariGvIstisnasi)}</small>` : ''}</td><td class="r num">${tl(r.damga)}</td><td class="r num"><b>${tl(r.net)}</b></td><td class="r num" title="${esc(kesintiAciklama(r))}">${kesintiToplam(r) ? tl(kesintiToplam(r)) : '–'}</td><td class="r num"><b>${tl(r.odenecek ?? r.net)}</b></td><td class="r num">${tl(r.isverenMaliyeti)}</td></tr>`).join('')}
      </tbody></table>${b.kayitli ? bordroCiktilari(b) : '<button class="btn pri" data-bordro-kaydet style="margin-top:10px">Bordroyu kesinleştir (mali müşavir)</button>'}` : '<div class="empty">Bu ayda çalışan personel yok.</div>'}
    </div>
    <div class="personel-blok" style="margin-top:14px">
      <div class="card tbl-wrap"><h2>Personel</h2>${b.personel.length ? `<table><thead><tr><th>Kod</th><th>Ad soyad</th><th>T.C. kimlik</th><th>Giriş</th><th class="r">Brüt</th><th>SGK</th></tr></thead><tbody>${b.personel.map(p => `<tr><td class="num">${esc(p.kod)}</td><td>${esc(p.ad)}${p.imalat ? ' <small>imalat</small>' : ''}${p.cikis ? ` <span class="pill p-ink">Çıktı ${tarih(p.cikis)}</span>` : ''}${p.meslekKodu ? '' : ' <span class="pill p-warn">meslek kodu yok</span>'}</td><td class="num">${esc(p.tckn)}</td><td class="num">${tarih(p.giris)}</td><td class="r num">${tl(p.brut)}</td>
        <td><div class="islem-dugmeler"><button class="btn sm" data-sgk-bilgi="${esc(p.kod)}">Bilgiler</button><button class="btn sm" data-personel-ayrinti="${esc(p.kod)}">İzin ve avans</button><button class="btn sm" data-sgk-bildirge="giris" data-kod="${esc(p.kod)}">Giriş bildirgesi</button>${p.cikis ? `<button class="btn sm" data-sgk-bildirge="cikis" data-kod="${esc(p.kod)}">Çıkış bildirgesi</button><button class="btn sm" data-tazminat="${esc(p.kod)}">Kıdem / ihbar</button>` : `<button class="btn sm" data-sgk-cikis="${esc(p.kod)}">Çıkış yap</button>`}</div></td></tr>`).join('')}</tbody></table>
        ${b.sgkSicilVar ? '' : '<p class="sub">SGK bildirgeleri ve muhtasar için Ayarlar &gt; Firma bilgilerinde SGK işyeri sicil numarasını (26 hane) girin.</p>'}` : '<div class="empty">Personel yok.</div>'}</div>
      <form class="card" id="nettenBruteFormu"><h2>Netten brüt</h2><p class="sub">Elde edilmesi istenen net ücretten brütü bulur (yılın ilk ayı, eksik gün yok varsayımıyla).</p>
        <label>Net ücret<input name="net" inputmode="decimal" placeholder="0,00" required></label> <button class="btn sm">Hesapla</button><div id="nettenBruteSonuc" class="sub"></div></form>
    </div>`;
    if (GORUNUM === 'kucuk') return personelKucuk(b, tam.slice(tam.indexOf('<div class="card tbl-wrap" style="margin-top:14px">')));
    if (ornek('bordro')) return bordroBuyuk(b, tam);
    return tam;
  },

  // Mali tablolar ve raporlar: gelir tablosu, bilanço, alacak yaşlandırma, nakit tahmini, masraf merkezleri, dijital denetim.
  async raporlar() {
    RAPOR.bas ||= `${(BUGUN || new Date().toISOString()).slice(0, 4)}-01-01`; RAPOR.bit ||= (BUGUN || new Date().toISOString()).slice(0, 10);
    const r = await api(`/raporlar?bas=${RAPOR.bas}&bit=${RAPOR.bit}`);
    const g = r.gelirTablosu, b = r.bilanco;
    const satir = (ad, v, kalin) => `<div class="row"><div>${kalin ? `<b>${ad}</b>` : ad}</div><span class="num ${BigInt(v) < 0n ? 'down' : ''}">${kalin ? `<b>${tl(v)}</b>` : tl(v)}</span></div>`;
    const SEV = { kritik: ['Acil', 'p-bad'], uyari: ['Uyarı', 'p-warn'], bilgi: ['Bilgi', 'p-ink'] };
    const yTop = f => r.yaslandirma.reduce((a, y) => a + BigInt(y[f]), 0n);
    const tam = `<div class="head"><div><h1>Mali Tablolar</h1><div class="sub">Defterden anında üretilir. Bilanço ${tarih(r.bit)} itibarıyla, gelir tablosu ${tarih(r.bas)} – ${tarih(r.bit)}.</div></div>
      <div class="sp"></div><label class="yan">Başlangıç <input type="date" id="raporBas" value="${esc(r.bas)}"></label> <label class="yan">Bitiş <input type="date" id="raporBit" value="${esc(r.bit)}"></label></div>
    <div class="grid two">
      <div class="card"><h2>Gelir tablosu</h2><div class="list">
        ${satir('Brüt satışlar', g.brutSatislar)}${satir('Satış indirimleri (−)', -BigInt(g.indirimler))}${satir('Net satışlar', g.netSatislar, true)}
        ${satir('Satışların maliyeti (−)', -BigInt(g.satislarinMaliyeti))}${satir('Brüt satış kârı', g.brutKar, true)}
        ${satir('Faaliyet giderleri (−)', -BigInt(g.faaliyetGiderleri))}${satir('Faaliyet kârı', g.faaliyetKari, true)}
        ${satir('Diğer gelirler', g.digerGelirler)}${satir('Diğer giderler (−)', -BigInt(g.digerGiderler))}${satir('Finansman giderleri (−)', -BigInt(g.finansmanGiderleri))}
        ${satir('Olağan kâr', g.olaganKar, true)}${satir('Olağan dışı gelir', g.olaganDisiGelir)}${satir('Olağan dışı gider (−)', -BigInt(g.olaganDisiGider))}
        ${satir('Dönem kârı (vergi öncesi)', g.donemKari, true)}</div></div>
      <div class="card"><h2>Bilanço ${b.dengede ? '<span class="pill p-ok">Aktif = Pasif</span>' : '<span class="pill p-bad">Denge bozuk</span>'}</h2>
        <div class="sub">Aktif (varlıklar)</div><div class="list">${b.aktif.map(x => satir(`${esc(x.kod)} ${esc(x.ad)}`, x.tutar)).join('')}${satir('Aktif toplamı', b.aktifToplam, true)}</div>
        <div class="sub" style="margin-top:12px">Pasif (kaynaklar)</div><div class="list">${b.pasif.map(x => satir(`${esc(x.kod)} ${esc(x.ad)}`, x.tutar)).join('')}${satir('Pasif toplamı', b.pasifToplam, true)}</div></div>
    </div>
    <div class="grid two" style="margin-top:14px">
      <div class="card tbl-wrap"><h2>Alacak yaşlandırma</h2>${r.yaslandirma.length ? `<table><thead><tr><th>Müşteri</th><th class="r">Vadesi gelmemiş</th><th class="r">1-30</th><th class="r">31-60</th><th class="r">61-90</th><th class="r">90+</th><th class="r">Toplam</th></tr></thead><tbody>
        ${r.yaslandirma.map(y => `<tr><td>${esc(y.unvan)}</td><td class="r num">${tl(y.vadesiGelmemis)}</td><td class="r num">${tl(y.g1_30)}</td><td class="r num">${tl(y.g31_60)}</td><td class="r num">${tl(y.g61_90)}</td><td class="r num ${BigInt(y.g90) ? 'down' : ''}">${tl(y.g90)}</td><td class="r num">${tl(y.toplam)}</td></tr>`).join('')}
        </tbody><tfoot><tr><td>Toplam</td>${['vadesiGelmemis', 'g1_30', 'g31_60', 'g61_90', 'g90', 'toplam'].map(f => `<td class="r num">${tl(yTop(f))}</td>`).join('')}</tr></tfoot></table>` : '<div class="empty">Açık alacak yok.</div>'}</div>
      <div class="card"><h2>Önümüzdeki 30 gün nakit</h2><div class="list">
        ${satir('Bugünkü kasa ve banka', r.nakit.bugunkuNakit, true)}
        ${satir(`Beklenen tahsilat (${r.nakit.beklenenGiris.length})`, r.nakit.beklenenGiris.reduce((a, x) => a + BigInt(x.tutar), 0n))}
        ${satir(`Beklenen ödeme (${r.nakit.beklenenCikis.length})`, -r.nakit.beklenenCikis.reduce((a, x) => a + BigInt(x.tutar), 0n))}
        ${r.nakit.enDusuk ? satir(`En düşük bakiye (${tarih(r.nakit.enDusuk.tarih)})`, r.nakit.enDusuk.bakiye) : ''}
        ${r.nakit.son ? satir(`30 gün sonra (${tarih(r.nakit.son.tarih)})`, r.nakit.son.bakiye, true) : ''}</div>
        <p class="sub">Açık fatura vadeleri ile çek ve senet vadelerinden hesaplanır; vadesi geçmiş alacakların ödeneceği varsayılmaz.</p></div>
    </div>
    ${r.merkezler.some(m => !m.merkez.startsWith('(')) ? `<div class="card tbl-wrap" style="margin-top:14px"><h2>Masraf merkezleri</h2><table><thead><tr><th>Merkez</th><th class="r">Gelir</th><th class="r">Gider</th><th class="r">Sonuç</th></tr></thead><tbody>${r.merkezler.map(m => `<tr><td>${esc(m.merkez)} ${esc(m.ad)}</td><td class="r num">${tl(m.gelir)}</td><td class="r num">${tl(m.gider)}</td><td class="r num ${BigInt(m.sonuc) < 0n ? 'down' : ''}">${tl(m.sonuc)}</td></tr>`).join('')}</tbody></table></div>` : ''}
    <div class="card" style="margin-top:14px"><h2>Dijital denetim</h2><p class="sub">Vergi incelemesinde ilk bakılan noktaların kendi kayıtlarınızda kontrolü.</p><div class="list">
      ${r.denetim.length ? r.denetim.map(x => `<div class="row"><div>${esc(x.baslik)}<small>${esc(x.ayrinti)}</small></div><span class="pill ${(SEV[x.seviye] ?? SEV.bilgi)[1]}">${(SEV[x.seviye] ?? SEV.bilgi)[0]}</span></div>`).join('') : '<div class="empty">Bulgu yok.</div>'}
    </div></div>`;
    if (GORUNUM === 'kucuk') return raporlarKucuk(r, tam.slice(tam.indexOf('<div class="grid two">')));
    if (ornek('raporlar')) return raporlarBuyuk(ornek('raporlar'), r, tam);
    return tam;
  },

  // Mali müşavir ofisi: mükellef × ay dönem kontrol tablosu, bekleyen işler, mükellef ve çalışan yönetimi.
  async mukellefler() {
    OFIS_DURUM.yil ||= Number((BUGUN || new Date().toISOString()).slice(0, 4));
    const o = await api(`/ofis?yil=${OFIS_DURUM.yil}`);
    if (!o.kullanilabilir) return '<div class="empty">Ofis kipi kapalı.</div>';
    OFIS_LISTE = o.mukellefler ?? [];
    if (GORUNUM === 'musavir' && ornek('mukellefler')) return mukelleflerOrnek(ornek('mukellefler'), o);
    const mm = o.rol === 'mali-musavir', t = o.toplam;
    const AY = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];
    const hucre = a => `<td class="c" title="${esc(a.donem)}: ${a.fisSayisi} fiş${a.kilitli ? ', kapandı' : ''}${a.kdvMahsup ? ', KDV mahsubu yapıldı' : ''}${BigInt(a.odenecekKdv) ? `, ödenecek KDV ${tl(a.odenecekKdv)}` : ''}"><span class="ay ay-${a.durum}">${a.durum === 'kapandi' ? '✓' : a.durum === 'devam' ? a.fisSayisi : '·'}</span></td>`;
    const calAd = id => esc(o.calisanlar?.find(c => c.id === id)?.ad ?? id);
    return `<div class="head"><div><h1>Mükellefler</h1><div class="sub">Her mükellefin defteri ayrı dosyada durur; bu tablo onları açıp okur, birleştirmez</div></div>
      <div class="sp"></div><label class="yan">Yıl <input type="number" id="ofisYil" value="${o.yil}" min="2000" max="2100" style="width:90px"></label>
      ${mm ? `<button class="btn" data-ofis="calisan">Çalışan ekle</button> <button class="btn" data-ofis="ice-al">Excel'den al</button> <button class="btn" data-ofis="mukellef">Mükellef ekle</button>${o.davet ? ' <button class="btn ai" data-ofis="davet">Davetle bağla</button>' : ''}` : ''}</div>
    <div id="ofisPanel"></div>
    <div class="grid kpis">
      <div class="card kpi"><div class="l">Mükellef</div><div class="v">${t.mukellef}</div>${t.hatali ? `<div class="d down">${t.hatali} dosya açılamadı</div>` : ''}</div>
      <div class="card kpi"><div class="l">Onay bekleyen belge</div><div class="v">${t.onayBekleyen}</div>${t.okunamayan ? `<div class="d">${t.okunamayan} belge okunamadı</div>` : ''}</div>
      <div class="card kpi"><div class="l">Açık talep</div><div class="v">${t.acikTalep}</div><div class="d">Mükelleften yanıt beklenen</div></div>
      <div class="card kpi"><div class="l">Kritik bulgu</div><div class="v ${t.kritikBulgu ? 'down' : ''}">${t.kritikBulgu}</div><div class="d">Dijital denetimden</div></div>
    </div>
    <div class="card tbl-wrap" style="margin-top:14px"><h2>${o.yil} dönem kontrolü</h2>
      <p class="sub">✓ ay kapandı (kilitli) · sayı: o ayın fiş sayısı, kapanmadı · nokta: kayıt yok. Ayrıntı için hücrenin üzerine gelin.</p>
      ${o.mukellefler.length ? `<table class="donem"><thead><tr><th>Mükellef</th>${AY.map(a => `<th class="c">${a}</th>`).join('')}<th class="r">Belge</th><th class="r">Talep</th><th class="r">Kritik</th>${o.defterler ? '<th>Defter</th>' : ''}<th></th>${mm ? '<th>Sorumlu</th><th></th>' : ''}</tr></thead><tbody>
      ${o.mukellefler.map(r => `<tr><td>${esc(r.unvan)}<small class="sub" style="display:block">${esc(r.vkn)}</small></td>
        ${r.hata ? `<td colspan="15" class="down">${esc(r.hata)}</td>` : `${r.aylar.map(hucre).join('')}<td class="r num">${r.onayBekleyen || ''}${r.okunamayan ? ` <small class="down">+${r.okunamayan}</small>` : ''}</td><td class="r num">${r.acikTalep || ''}</td><td class="r num ${r.kritikBulgu ? 'down' : ''}">${r.kritikBulgu || ''}</td>`}
        ${o.defterler ? `<td>${defterDurumu(o.defterler[r.vkn])}</td>` : ''}<td>${r.hata ? '' : `<button class="btn sm ${o.aktif === r.vkn ? 'pri' : ''}" data-ofis="gec" data-vkn="${esc(r.vkn)}">${o.aktif === r.vkn ? 'Açık' : 'Defteri aç'}</button>`}${o.defterler?.[r.vkn]?.dosya ? ` <button class="btn sm" data-ofis="esitle" data-vkn="${esc(r.vkn)}">Eşitle</button>` : ''}</td>
        ${mm ? `<td>${(o.atamalar[r.vkn] ?? []).map(calAd).join(', ') || '<small class="sub">yalnız siz</small>'}</td><td><button class="btn sm" data-ofis="ata" data-vkn="${esc(r.vkn)}">Ata</button> <button class="btn sm" data-ofis="pasifle" data-vkn="${esc(r.vkn)}" data-unvan="${esc(r.unvan)}">Bırak</button></td>` : ''}</tr>`).join('')}
      </tbody></table>` : '<div class="empty">Mükellef yok.</div>'}
    </div>
    ${mm && o.calisanlar?.length ? `<div class="card" style="margin-top:14px"><h2>Ofis çalışanları</h2><div class="list">${o.calisanlar.map(c => `<div class="row"><div>${esc(c.ad)}<small>${esc(c.id)} · ${ROL_ADI[c.rol] ?? esc(c.rol)}</small></div></div>`).join('')}</div><p class="sub">Çalışan yalnız kendisine atanan mükellefleri görür.</p></div>` : ''}`;
  },

  // Mali Müşavirim: müşavirin açtığı talepler (eksik belge, bilgi, onay, ödeme), mesajlar ve muhasebe programına aktarım.
  async musavir() {
    const m = await api('/musavir');
    for (const h of m.hedefler ?? []) if (h.ad) PROGRAM_ADI[h.hedef] = h.ad;
    if (m.okunmamis) { try { await api('/mesaj/okundu', {}); } catch { /* okundu işareti bir sonraki açılışta yeniden denenir */ } }
    MUSAVIR.rol = m.rol; rozet.musavir = m.talepler.filter(t => t.durum === 'acik').length || '';
    const mm = m.rol === 'mali-musavir';
    AKTARIM.bas ||= `${(BUGUN || new Date().toISOString()).slice(0, 7)}-01`; AKTARIM.bit ||= (BUGUN || new Date().toISOString()).slice(0, 10);
    const acik = m.talepler.filter(t => t.durum !== 'kapandi'), kapali = m.talepler.filter(t => t.durum === 'kapandi');
    const talepSatiri = t => `<div class="row tikla" data-talep="${t.no}" tabindex="0"><div>${esc(t.baslik)}<small>${TALEP_TUR[t.tur] ?? esc(t.tur)}${t.donem ? ` · ${esc(t.donem)}` : ''} · ${kimAdi(t.acan)} · ${tarih(t.acilis)}${t.sonTarih ? ` · son gün ${tarih(t.sonTarih)}` : ''}</small></div><span class="pill ${TALEP_DURUM[t.durum][1]}">${TALEP_DURUM[t.durum][0]}</span></div>`;
    const aktarim = `<form class="card" id="aktarimFormu" style="margin-top:14px"><h2>Muhasebe programına aktarım</h2>
      <p class="sub">Mali müşaviriniz kendi programını kullanmaya devam eder; Denk fişleri o programın içe aktarma dosyasına çevirir. Aktarıldı diye işaretlenen fiş bir daha gelmez. Sütun düzenleri programların şablonlarıyla henüz doğrulanmadı; ilk seferde birkaç fişle deneyin.</p>
      <div class="grid two">
        <label>Program<select name="hedef">${[...new Set(m.hedefler.map(h => h.grup ?? ''))].map(g => `<optgroup label="${esc(g)}">${m.hedefler.filter(h => (h.grup ?? '') === g).map(h => `<option value="${h.hedef}" ${h.hedef === AKTARIM.hedef ? 'selected' : ''}>${esc(h.ad ?? PROGRAM_ADI[h.hedef] ?? h.hedef)}${h.aktarilan ? ` (${h.aktarilan} fiş aktarıldı)` : ''}</option>`).join('')}</optgroup>`).join('')}</select></label>
        <label><span><input type="checkbox" name="gunluk" ${AKTARIM.gunluk ? 'checked' : ''}> Aynı günün satış faturalarını tek fişte topla</span></label>
        <label>Başlangıç<input type="date" name="bas" value="${esc(AKTARIM.bas)}" required></label><label>Bitiş<input type="date" name="bit" value="${esc(AKTARIM.bit)}" required></label>
      </div>
      <button class="btn pri">Dosyayı hazırla</button><div id="aktarimSonuc" style="margin-top:10px"></div><div class="err" id="aktarimHata" hidden></div></form>`;
    if (GORUNUM === 'kucuk') return musavirKucuk(m, acik, kapali, talepSatiri, aktarim);
    if (ornek('musavir')) return musavirBuyuk(m, mm, talepSatiri, aktarim);
    return `<div class="head"><div><h1>Mali Müşavirim</h1><div class="sub">Mali müşavirinizle yazışmalar, istenen belgeler ve muhasebe programına aktarım tek yerde; her adım tarih ve kişi adıyla saklanır</div></div>
      <div class="sp"></div>${mm ? '<button class="btn ai" data-talep-yeni>Yeni talep</button>' : ''}</div>
    <div id="musavirPanel"></div>
    <div class="grid two">
      <div class="card"><h2>Açık talepler</h2><div class="list">${acik.length ? acik.map(talepSatiri).join('') : '<div class="empty">Bekleyen talep yok.</div>'}</div>
        ${kapali.length ? `<details style="margin-top:10px"><summary class="sub">Kapanan talepler (${kapali.length})</summary><div class="list">${kapali.map(talepSatiri).join('')}</div></details>` : ''}</div>
      <div class="card"><h2>Mesajlar</h2><div class="list sohbet">${m.mesajlar.length ? m.mesajlar.map(x => `<div class="row"><div>${esc(x.metin)}<small>${esc(x.kim)}${(ROL_ADI[x.rol] ?? x.rol) === x.kim ? '' : ` · ${ROL_ADI[x.rol] ?? esc(x.rol)}`} · ${tarih(x.zaman)}</small></div>${x.okundu ? '' : '<span class="pill p-warn">Yeni</span>'}</div>`).join('') : '<div class="empty">Henüz mesaj yok.</div>'}</div>
        <form id="mesajFormu" class="row" style="margin-top:10px;gap:8px"><input name="metin" placeholder="Mali müşavirinize yazın" required style="flex:1"><button class="btn sm pri">Gönder</button></form><div class="err" id="mesajHata" hidden></div></div>
    </div>
    ${aktarim}`;
  },

  async cariler() {
    const c = await api('/cariler');
    CARI_LISTE = c;
    { const onceki = SONRA; SONRA = async () => { cariAramaYerlestir(); await onceki?.(); }; }
    if (GORUNUM === 'kucuk') return carilerKucuk(c);
    if (ornek('cariler')) return carilerBuyuk(ornek('cariler'), c);
    const TUR = { musteri: 'Müşteri', tedarikci: 'Tedarikçi', 'musteri-tedarikci': 'Müşteri ve tedarikçi' };
    return `<div class="head"><div><h1>Cari Hesaplar</h1><div class="sub">${c.length} kayıt</div></div><div class="sp"></div><button class="btn ai" data-cari-yeni>Yeni cari</button></div>
    <div id="cariPanel"></div>
    <div class="card tbl-wrap"><table><thead><tr><th>Kod</th><th>Unvan</th><th>Tür</th><th>Vergi no</th><th>Fatura</th><th class="r">Alacak</th><th class="r">Borç</th><th class="r">Vadesi geçen</th></tr></thead><tbody>
    ${c.map(x => `<tr class="tikla" data-cari="${esc(x.kod)}" tabindex="0"><td class="num">${esc(x.kod)}</td><td>${esc(x.unvan)}</td><td>${TUR[x.tur] ?? esc(x.tur)}</td><td class="num">${x.kisiselVeri ? '<span title="Kişisel veri: T.C. kimlik no gizli">•••</span>' : esc(x.vergiNo ?? '')}</td><td>${x.eFatura ? '<span class="pill p-ok">e-Fatura</span>' : '<span class="pill p-ink">e-Arşiv</span>'}</td><td class="r num">${tl(x.alacak)}</td><td class="r num">${tl(x.borc)}</td><td class="r num ${BigInt(x.vadesiGecen) ? 'down' : ''}">${tl(x.vadesiGecen)}</td></tr>`).join('')}
    </tbody></table></div>`;
  },

  async belgeler() {
    const [b, ep, wa] = await Promise.all([api('/belgeler'), api('/belge/eposta').catch(() => null), api('/bulut/whatsapp').catch(() => null)]);
    const eb = ep?.baglanti;
    const DURUM = { okundu: ['Onay bekliyor', 'p-warn'], okunamadi: ['Okunamadı', 'p-bad'], mukerrer: ['Mükerrer', 'p-bad'], onaylandi: ['Kaydedildi', 'p-ok'] };
    const KANAL = { yukleme: 'Yükleme', eposta: 'E-posta', whatsapp: 'WhatsApp', klasor: 'Klasör', qr: 'QR', 'e-fatura': 'e-Fatura', mobil: 'Mobil', api: 'API' };
    if (GORUNUM === 'kucuk') return belgelerKucuk(b, ep, wa, DURUM, KANAL);
    if (ornek('belgeler')) return belgelerBuyuk(b, DURUM, KANAL);
    return `<div class="head"><div><h1>Belgeler</h1><div class="sub">Gelen fiş ve faturalar. Hiçbiri onayınız olmadan deftere yazılmaz. Okuma bu bilgisayarda yapılır, belge internete gönderilmez.</div></div>
      <div class="sp"></div><label class="btn ai" style="cursor:pointer">Belge yükle<input type="file" id="belgeDosya" accept="image/*,application/pdf,.xml,.zip" multiple hidden></label></div>
    <div id="belgePanel"></div>
    ${ep ? `<details class="card" style="margin-bottom:14px" ${eb ? '' : 'open'}><summary><b>Belge e-postası</b>${eb ? ` · ${esc(eb.kullanici)}${eb.sonDeneme ? ` · ${esc(eb.sonDeneme.mesaj ?? '')}` : ''}` : ' · bağlı değil'}</summary>
      <p class="sub">Bu posta kutusuna gelen e-postaların PDF, fotoğraf ve XML ekleri buraya düşer; onaylamadan deftere yazılmaz. Şifre bu bilgisayarın şifre kasasında saklanır. Gmail ve Zoho'da "uygulama şifresi" kullanın.</p>
      <form id="epostaBaglanti" class="grid two">
        <label>IMAP sunucusu<input name="sunucu" value="${esc(eb?.sunucu ?? '')}" placeholder="imap.zoho.eu" required></label>
        <label>Port<input name="port" inputmode="numeric" value="${esc(eb?.port ?? '993')}"></label>
        <label>Kullanıcı adı<input name="kullanici" value="${esc(eb?.kullanici ?? '')}" placeholder="belge@alanadiniz.com" required></label>
        <label>Şifre<input name="sifre" type="password" autocomplete="off" placeholder="${eb ? 'değiştirmek için yazın' : ''}"></label>
        <label style="grid-column:1/-1">Yalnız bu adreslerden kabul et (boşsa herkesten)<input name="izinli" value="${esc(eb?.izinli ?? '')}" placeholder="muhasebe@tedarikci.com, ayse@ornek.com"></label>
        <div><button class="btn pri" type="submit">Kaydet ve dene</button> ${eb?.acik ? '<button type="button" class="btn" data-eposta-cek>Şimdi kontrol et</button>' : ''}</div>
      </form><div id="epostaSonuc"></div></details>` : ''}
    ${wa ? `<details class="card" style="margin-bottom:14px" ${wa.numaralar.length ? '' : 'open'}><summary><b>WhatsApp'tan belge</b> · ${wa.numaralar.length ? `${wa.numaralar.length} numara` : 'numara yok'}</summary>
      <p class="sub">Bu numaralardan Denk'in WhatsApp hattına gönderilen fiş, fatura fotoğrafı ve PDF'ler buraya düşer. Belge WhatsApp (Meta) üzerinden gelir; sunucumuzda yalnız sizin bilgisayarlarınızın açabileceği şifreli halde, alınana kadar durur. Numaralar sunucuda açık yazılmaz.</p>
      <form id="whatsappNumaralar"><label>Telefon numaraları (her satıra bir tane, en çok 20)<textarea name="numaralar" rows="3" placeholder="0532 123 45 67">${esc(wa.numaralar.join('\n'))}</textarea></label>
        <button class="btn pri" type="submit">Kaydet</button></form><div id="whatsappSonuc"></div></details>` : ''}
    <div class="card tbl-wrap"><table><thead><tr><th>Geldi</th><th>Kanal</th><th>Dosya</th><th>Satıcı</th><th class="r">Tutar</th><th>Durum</th><th>Not</th></tr></thead><tbody>
    ${b.length ? b.map(x => `<tr class="tikla" data-belge="${esc(x.id)}" tabindex="0"><td class="num">${tarih(x.geldi)}</td><td>${KANAL[x.kanal] ?? esc(x.kanal)}</td><td>${esc(x.dosyaAdi)}</td><td>${esc(x.unvan ?? '–')}</td><td class="r num">${x.toplam ? tl(x.toplam) : '–'}</td><td><span class="pill ${(DURUM[x.durum] ?? ['', 'p-ink'])[1]}">${(DURUM[x.durum] ?? [esc(x.durum)])[0]}</span></td><td class="sub">${esc(x.hata ?? x.uyarilar?.[0] ?? '')}</td></tr>`).join('') : '<tr><td colspan="7" class="empty">Belge yok.</td></tr>'}
    </tbody></table></div>`;
  },

  async pazaryeri() {
    let p = await api('/pazaryeri');
    // Kullanıcı kararı (24 Ara): 15 dakikalık kendiliğinden çekim yok; sayfa her açıldığında bağlı pazaryerlerinden siparişler çekilir.
    if (!PY.cekiliyor && Date.now() - PY.son > 30_000 && pyAciklar(p).length) {
      PY.cekiliyor = true; PY.son = Date.now();
      PY.not = await pyHepsiniCek(p).finally(() => { PY.cekiliyor = false; });
      p = await api('/pazaryeri');
    }
    const DURUM = { bekliyor: ['Fatura bekliyor', 'p-warn'], faturalandi: ['Faturalandı', 'p-ok'], iptal: ['İptal', 'p-ink'], dikkat: ['Dikkat', 'p-bad'] };
    const b = p.baglanti;
    const baglantiFormu = `<form id="tyBaglanti" class="grid two">
      <label>Satıcı ID<input name="saticiId" inputmode="numeric" value="${esc(b?.saticiId ?? '')}" required></label>
      <label>Ortam<select name="ortam"><option value="test" ${b?.ortam !== 'canli' ? 'selected' : ''}>Test</option><option value="canli" ${b?.ortam === 'canli' ? 'selected' : ''}>Canlı</option></select></label>
      <label>API anahtarı<input name="apiAnahtari" autocomplete="off" placeholder="${b ? 'değiştirmek için yazın' : ''}"></label>
      <label>API gizli anahtarı<input name="apiSirri" type="password" autocomplete="off"></label>
      <div><button class="btn pri" type="submit">Kaydet ve dene</button></div></form>
      <p class="sub">Trendyol satıcı panelinde Hesap Bilgilerim &gt; Entegrasyon Bilgileri'nde (yalnız ana yönetici görür). Anahtarlar bu bilgisayarın şifre kasasında saklanır.</p>`;
    const tam = `<div class="head"><div><h1>Pazaryeri</h1><div class="sub">Trendyol siparişleri faturaya, stoğa ve hakediş kaydına çevrilir.${b?.sonDeneme ? ` Son deneme: ${esc(b.sonDeneme.mesaj ?? '')}` : ''}</div></div>
      <div class="sp"></div>${b?.acik ? '<button class="btn" data-py="hakedis">Hakedişi çek</button> ' : ''}${pyAciklar(p).length ? '<button class="btn ai" data-py="cek" title="Bağlı bütün pazaryerlerinden son siparişleri çeker">↻ Siparişleri çek</button>' : ''}</div>
    <div id="pyPanel">${PY.not ? `<p class="sub" style="margin-bottom:10px">${esc(PY.not)}</p>` : ''}</div>
    ${pyMagazalar(p, baglantiFormu)}
    ${b?.acik ? `<div class="card" style="margin-bottom:14px"><label><input type="checkbox" data-py-otomatik ${p.ayar.otomatikFatura ? 'checked' : ''}> Hazırlanmaya başlanan siparişin faturasını kendiliğinden kes</label><p class="sub">Kapalıyken her fatura sizin onayınızla kesilir. Yalnız işletme sahibi açabilir.</p></div>` : ''}
    <div class="card tbl-wrap"><table><thead><tr><th>Tarih</th><th>Pazaryeri</th><th>Sipariş</th><th>Alıcı</th><th class="r">Tutar</th><th>Pazaryeri durumu</th><th>Durum</th><th></th></tr></thead><tbody>
    ${p.paketler.length ? p.paketler.map(x => `<tr><td class="num">${tarih(x.tarih)}</td><td>${pyRozet(x.pazaryeri)}</td><td class="num">${esc(x.siparisNo)}</td><td>${esc(x.alici)}</td><td class="r num">${tl(x.tutar)}</td><td>${esc(x.trendyolDurumu)}</td>
      <td><span class="pill ${(DURUM[x.durum] ?? ['', 'p-ink'])[1]}">${(DURUM[x.durum] ?? [esc(x.durum)])[0]}</span>${x.faturaNo ? ` <small class="num">${esc(x.faturaNo)}</small>` : ''}${x.dikkat ? `<small class="down" style="display:block">${esc(x.dikkat)}</small>` : ''}</td>
      <td>${x.durum === 'bekliyor' ? `<button class="btn sm pri" data-py-faturalandir="${esc(x.paketId)}" title="Fatura kesme ekranını sipariş bilgileriyle açar; kontrol edip siz kesersiniz">Faturalandır</button>` : x.durum === 'dikkat' ? `<button class="btn sm" data-py-kapat="${esc(x.paketId)}">Yapıldı</button>` : ''}</td></tr>`).join('') : '<tr><td colspan="8" class="empty">Sipariş yok.</td></tr>'}
    </tbody></table></div>
    ${p.odemeler.length ? `<div class="card tbl-wrap" style="margin-top:14px"><h2>Trendyol ödemeleri</h2><table><thead><tr><th>Ödeme günü</th><th>No</th><th class="r">Satış</th><th class="r">Komisyon</th><th class="r">Kesinti</th><th class="r">Net</th><th></th></tr></thead><tbody>
      ${p.odemeler.map(o => `<tr><td class="num">${o.odemeGunu ? tarih(o.odemeGunu) : '–'}</td><td class="num">${esc(o.odemeNo)}</td><td class="r num">${tl(o.brut)}</td><td class="r num">${tl(o.komisyon)}</td><td class="r num">${tl(o.kesinti)}</td><td class="r num"><b>${tl(o.net)}</b></td><td>${o.islendi ? `<small class="sub">#${esc(o.islendi)}</small>` : `<button class="btn sm" data-py-odeme="${esc(o.odemeNo)}" data-net="${esc(o.net)}" data-gun="${esc(o.odemeGunu ?? '')}">Bankaya geldi</button>`}</td></tr>`).join('')}
      </tbody></table></div>` : ''}`;
    if (GORUNUM === 'kucuk') return pazaryeriKucuk(p, baglantiFormu, tam.slice(tam.indexOf('<div class="card tbl-wrap">')));
    return tam;
  },

  async kasa() {
    const h = await api('/kasa-banka');
    if (GORUNUM === 'kucuk') { const bas = `${(BUGUN || new Date().toISOString()).slice(0, 7)}-01`, bit = (BUGUN || new Date().toISOString()).slice(0, 10);
      return kasaKucuk(h, await Promise.all(h.map(x => api(`/kasa-banka/hesap?kod=${encodeURIComponent(x.kod)}&bas=${bas}&bit=${bit}`)))); }
    if (ornek('kasa')) return kasaBuyuk(ornek('kasa'), h);
    const bekleyen = h.reduce((a, x) => a + x.bekleyen, 0);
    return `<div class="head"><div><h1>Kasa & Banka</h1><div class="sub">${h.length} hesap${bekleyen ? ` · ${bekleyen} banka hareketi onay bekliyor` : ''}</div></div>
      <div class="sp"></div><button class="btn" data-kasa="virman">Virman</button> <button class="btn ai" data-kasa="yeni">Yeni hesap</button></div>
    <div id="kasaPanel"></div>
    <div class="card tbl-wrap"><table><thead><tr><th>Kod</th><th>Hesap</th><th>Tür</th><th>Muhasebe hesabı</th><th>Bekleyen</th><th class="r">Bakiye</th></tr></thead><tbody>
    ${h.map(x => `<tr class="tikla" data-kasa-hesap="${esc(x.kod)}" tabindex="0"><td class="num">${esc(x.kod)}</td><td>${esc(x.ad)}${x.banka ? `<small class="sub" style="display:block">${esc(x.banka)}</small>` : ''}</td><td>${x.tur === 'kasa' ? 'Kasa' : 'Banka'}${x.paraBirimi !== 'TRY' ? ` · ${esc(x.paraBirimi)}` : ''}</td><td class="num">${esc(x.hesap)}</td><td>${x.bekleyen ? `<span class="pill p-warn">${x.bekleyen} hareket</span>` : ''}</td><td class="r num">${tl(x.bakiye)}</td></tr>`).join('')}
    </tbody></table></div>
    <p class="sub" style="margin-top:8px">Hesaba tıklayınca hareketleri, tahsilat ve ödeme girişi, banka ekstresi yükleme açılır.</p>`;
  },

  async bakiyeler() {
    BAKIYE.bas ||= `${(BUGUN || new Date().toISOString()).slice(0, 4)}-01-01`; BAKIYE.bit ||= (BUGUN || new Date().toISOString()).slice(0, 10);
    const m = await api(`/hesap-bakiyeleri?bas=${BAKIYE.bas}&bit=${BAKIYE.bit}${BAKIYE.detay ? '&detay=1' : ''}`);
    if (GORUNUM === 'kucuk') return bakiyelerKucuk(m);
    if (ornek('bakiyeler')) return bakiyelerBuyuk(m);
    return `<div class="head"><div><h1>Hesap Bakiyeleri</h1><div class="sub">${tarih(m.bas)} – ${tarih(m.bit)} · ${m.dengede ? '<span class="pill p-ok">Dengede</span>' : '<span class="pill p-bad">Denge bozuk</span>'}</div></div>
      <div class="sp"></div><label class="yan"><input type="checkbox" id="bakiyeDetay" ${BAKIYE.detay ? 'checked' : ''}> Alt hesaplar</label>
      <label class="yan">Başlangıç <input type="date" id="bakiyeBas" value="${esc(m.bas)}"></label><label class="yan">Bitiş <input type="date" id="bakiyeBit" value="${esc(m.bit)}"></label></div>
    <div id="bakiyePanel"></div>
    <div class="card tbl-wrap"><table><thead><tr><th>Hesap</th><th>Adı</th><th class="r">Borç</th><th class="r">Alacak</th><th class="r">Borç bakiye</th><th class="r">Alacak bakiye</th></tr></thead><tbody>
    ${m.satirlar.map(s => `<tr class="tikla" data-bakiye-hesap="${esc(s.hesap)}" tabindex="0"><td class="num">${esc(s.hesap)}</td><td>${esc(s.ad)}</td><td class="r num">${tl(s.borc)}</td><td class="r num">${tl(s.alacak)}</td><td class="r num">${tl(s.borcBakiye)}</td><td class="r num">${tl(s.alacakBakiye)}</td></tr>`).join('')}
    <tr class="tot"><td>Toplam</td><td></td><td class="r num">${tl(m.toplam.borc)}</td><td class="r num">${tl(m.toplam.alacak)}</td><td class="r num">${tl(m.toplam.borcBakiye)}</td><td class="r num">${tl(m.toplam.alacakBakiye)}</td></tr>
    </tbody></table></div>
    <p class="sub" style="margin-top:8px">Hesaba tıklayınca o hesabın hareketleri (muavin) açılır.</p>`;
  },


  // Ayarlar: şimdilik yalnız "Bulut ve cihazlar" (diğer ayarlar arayüz çalışmasında).
  async ayarlar() { return ayarSayfasi(); },

  // Ayarlar > Bulut ve cihazlar (ayarSayfasi içinden çağrılır)
  async _bulut() {
    const b = await api('/bulut');
    const DURUM = { hazir: ['Eşitlendi', 'p-ok'], 'baglanti-yok': ['Bağlantı yok', 'p-warn'], 'anahtar-bekleniyor': ['İşletme sahibinin onayı bekleniyor', 'p-warn'], cakisma: ['Eşitleme durdu', 'p-bad'], kapali: ['Kapalı', 'p-ink'] };
    const adresAlani = b.varsayilanAdres ? '' : '<label>Bulut adresi<input name="adres" placeholder="https://..." required></label>';
    const cihazAlani = '<label>Bu bilgisayarın adı<input name="cihazAdi" placeholder="Örn. Dükkândaki bilgisayar" required></label>';
    const bas = '';
    if (!b.kullanilabilir) return `${bas}<div class="card"><div class="empty">Bu kurulumda bulut kullanılamıyor.</div></div>`;
    if (!b.bagli) return `${bas}
      <div class="card"><h2>Bulut kapalı</h2><p class="sub">Kayıtlarınız yalnız bu bilgisayarda. Bulutu açarsanız mali müşaviriniz ve diğer bilgisayarlarınız aynı kayıtları görür; bilgisayar kaybolursa veriler geri gelir. Veriler bilgisayardan çıkmadan şifrelenir, sunucu Türkiye'dedir ve içeriği göremez.</p>${b.mesaj ? `<div class="err">${esc(b.mesaj)}</div>` : ''}</div>
      <div class="grid two">
        <form class="card" data-bulut="ac"><h2>Bu firma için bulutu aç</h2>${adresAlani}${cihazAlani}<button>Bulutu aç</button></form>
        <form class="card" data-bulut="katil"><h2>Davet koduyla katıl</h2><p class="sub">Mali müşavir ya da işletmenin ikinci bilgisayarı için. Bu bilgisayarda henüz kayıt olmamalı.</p>${adresAlani}<label>Davet kodu<input name="kod" autocomplete="off" required></label>${cihazAlani}<button>Katıl</button></form>
      </div>
      <form class="card" data-bulut="kurtar" style="margin-top:14px"><h2>Kaybolan bilgisayarın verisini geri getir</h2><p class="sub">Geri getirince eski bilgisayarın bulut erişimi kapanır ve yeni şifreleme anahtarına geçilir. Onayladığınız müşavir ve cihazlar çalışmaya devam eder; listede "onay bekliyor" görünen olursa parmak izini yeniden onaylayın.</p>${adresAlani}<label>Vergi numarası<input name="vkn" inputmode="numeric" required></label><label>Kurtarma anahtarı<input name="kurtarma" autocomplete="off" spellcheck="false" placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX" required></label>${cihazAlani}<button>Geri getir</button></form>
      <div class="err" id="bulutHata" hidden></div>`;
    const [ad, sinif] = DURUM[b.durum] ?? [esc(b.durum), 'p-ink'];
    const sahip = b.rol === 'sahip';
    let cihazlar = [];
    try { cihazlar = await api('/bulut/cihazlar'); } catch { /* bağlantı yok */ }
    const ROL = { sahip: 'İşletme sahibi', musavir: 'Mali müşavir', cihaz: 'İşletme bilgisayarı' };
    return `${bas}
      <div class="card"><h2>Bulut açık <span class="pill ${sinif}">${ad}</span></h2>
        <div class="list">
          <div class="row"><div>Gönderilmeyi bekleyen değişiklik<small>${b.sonEsitleme ? `Son eşitleme ${zamanYaz(b.sonEsitleme)}` : 'Henüz eşitlenmedi'}</small></div><span class="pill p-ink">${b.bekleyen}</span></div>
          <div class="row"><div>Bu bilgisayarın parmak izi<small>İşletme sahibi erişim verirken bunu sizinle karşılaştırır</small></div><span class="num">${esc(b.parmakIzi ?? '')}</span></div>
        </div>
        ${b.mesaj ? `<div class="err">${esc(b.mesaj)}</div>` : ''}
        <button data-bulut-islem="esitle">Şimdi eşitle</button>
      </div>
      ${sahip ? `<div class="card" style="margin-top:14px"><h2>Cihazlar</h2><div class="list">
        ${cihazlar.map(c => `<div class="row"><div>${esc(c.ad)}<small>${ROL[c.rol] ?? esc(c.rol)} · ${esc(c.parmakIzi)}${c.iptal ? ' · erişimi kaldırıldı' : ''}</small></div>
          ${c.iptal ? '<span class="pill p-ink">Kaldırıldı</span>' : c.onayli ? (c.rol === 'sahip' && c.parmakIzi === b.parmakIzi ? '<span class="pill p-ok">Bu bilgisayar</span>' : `<button data-bulut-islem="kaldir" data-cihaz="${esc(c.id)}">Erişimi kaldır</button>`)
            : `<form data-bulut="anahtar-ver" data-cihaz="${esc(c.id)}"><input name="parmakIzi" placeholder="Cihazın ekranındaki parmak izi" required><button>Onayla</button></form>`}</div>`).join('')}
      </div>
      <p class="sub">Yeni cihazın ekranındaki parmak izini telefonda ya da yüz yüze okuyup buraya yazın. Uymazsa erişim verilmez.</p>
      <button data-bulut-islem="davet" data-rol="musavir">Mali müşaviri davet et</button> <button data-bulut-islem="davet" data-rol="cihaz">Başka bilgisayar ekle</button>
      <div id="davetKodu"></div></div>` : ''}
      <div class="err" id="bulutHata" hidden></div>`;
  },
};

// Bulut ekranındaki formlar ve düğmeler
const bulutHata = e => { const h = $('#bulutHata'); if (h) { h.hidden = false; h.textContent = e.message; } };
$('#sayfa').addEventListener('submit', async e => {
  const f = e.target.closest('[data-bulut]'); if (!f) return;
  e.preventDefault();
  const v = Object.fromEntries(new FormData(f));
  if (f.dataset.cihaz) v.cihazId = f.dataset.cihaz;
  f.querySelector('button').disabled = true;
  try { await api(`/bulut/${f.dataset.bulut}`, v); git('ayarlar'); }
  catch (er) { bulutHata(er); f.querySelector('button').disabled = false; }
});
$('#sayfa').addEventListener('click', async e => {
  const d = e.target.closest('[data-bulut-islem]'); if (!d) return;
  d.disabled = true;
  try {
    if (d.dataset.bulutIslem === 'esitle') await api('/bulut/esitle', {});
    if (d.dataset.bulutIslem === 'kaldir') await api('/bulut/cihaz-kaldir', { cihazId: d.dataset.cihaz });
    if (d.dataset.bulutIslem === 'davet') {
      const r = await api('/bulut/davet', { rol: d.dataset.rol });
      $('#davetKodu').innerHTML = `<div class="row"><div>Davet kodu<small>${tarih(r.bitis)} tarihine kadar, bir kez kullanılır. Telefonla iletin.</small></div><span class="num">${esc(r.kod)}</span></div>`;
      d.disabled = false; return;
    }
    git('ayarlar');
  } catch (er) { bulutHata(er); d.disabled = false; }
});

// ── Fatura ekranı: sekme, ayrıntı, iptal ve yeni fatura formu ──

// ── Hesap Planı (kullanıcı 24 Ara): sol menüde kendi başlığı, altında sınıflar (1 Dönen Varlıklar ... 7 Maliyet). Bütün ana
// hesaplar grup başlıklarıyla; altlarında alt hesaplar (elle açılan gruplar, cariler, kasa/banka). Kullanılan hesaplar ve
// bakiyeleri görünür; "Yalnız kullanılanlar" süzgeci; her ana hesaptan alt hesap eklenir. ──
const HESAP_PLANI = { sinif: '1', ara: '', kullanilan: false };

const GRUP_ADI = { 10: 'Hazır Değerler', 11: 'Menkul Kıymetler', 12: 'Ticari Alacaklar', 13: 'Diğer Alacaklar', 15: 'Stoklar', 17: 'Yıllara Yaygın İnşaat ve Onarım Maliyetleri', 18: 'Gelecek Aylara Ait Giderler ve Gelir Tahakkukları', 19: 'Diğer Dönen Varlıklar',
  22: 'Ticari Alacaklar', 23: 'Diğer Alacaklar', 24: 'Mali Duran Varlıklar', 25: 'Maddi Duran Varlıklar', 26: 'Maddi Olmayan Duran Varlıklar', 27: 'Özel Tükenmeye Tabi Varlıklar', 28: 'Gelecek Yıllara Ait Giderler ve Gelir Tahakkukları', 29: 'Diğer Duran Varlıklar',
  30: 'Mali Borçlar', 32: 'Ticari Borçlar', 33: 'Diğer Borçlar', 34: 'Alınan Avanslar', 35: 'Yıllara Yaygın İnşaat ve Onarım Hakedişleri', 36: 'Ödenecek Vergi ve Diğer Yükümlülükler', 37: 'Borç ve Gider Karşılıkları', 38: 'Gelecek Aylara Ait Gelirler ve Gider Tahakkukları', 39: 'Diğer Kısa Vadeli Yabancı Kaynaklar',
  40: 'Mali Borçlar', 42: 'Ticari Borçlar', 43: 'Diğer Borçlar', 44: 'Alınan Avanslar', 47: 'Borç ve Gider Karşılıkları', 48: 'Gelecek Yıllara Ait Gelirler ve Gider Tahakkukları', 49: 'Diğer Uzun Vadeli Yabancı Kaynaklar',
  50: 'Ödenmiş Sermaye', 52: 'Sermaye Yedekleri', 54: 'Kâr Yedekleri', 57: 'Geçmiş Yıllar Kârları', 58: 'Geçmiş Yıllar Zararları', 59: 'Dönem Net Kârı (Zararı)',
  60: 'Brüt Satışlar', 61: 'Satış İndirimleri', 62: 'Satışların Maliyeti', 63: 'Faaliyet Giderleri', 64: 'Diğer Faaliyetlerden Olağan Gelir ve Kârlar', 65: 'Diğer Faaliyetlerden Olağan Gider ve Zararlar', 66: 'Finansman Giderleri', 67: 'Olağandışı Gelir ve Kârlar', 68: 'Olağandışı Gider ve Zararlar', 69: 'Dönem Net Kârı veya Zararı',
  70: 'Maliyet Muhasebesi Bağlantı Hesapları', 71: 'Direkt İlk Madde ve Malzeme Giderleri', 72: 'Direkt İşçilik Giderleri', 73: 'Genel Üretim Giderleri', 74: 'Hizmet Üretim Maliyeti', 75: 'Araştırma ve Geliştirme Giderleri', 76: 'Pazarlama, Satış ve Dağıtım Giderleri', 77: 'Genel Yönetim Giderleri', 78: 'Finansman Giderleri', 79: 'Gider Çeşitleri' };
SAYFALAR.hesapPlani = async function () {
  const { hesaplar } = await api('/hesap-plani');
  HESAP_PLANI.liste = hesaplar;
  const sinif = HESAP_PLANI.sinif, ara = kucukHarf(HESAP_PLANI.ara).trim();
  const tut = h => !ara || h.kod.startsWith(ara) || kucukHarf(h.ad).includes(ara) || h.alt.some(a => a.kod.startsWith(ara) || kucukHarf(a.ad).includes(ara));
  const l = hesaplar.filter(h => h.sinif === sinif && h.tur !== 'nazim' && (!HESAP_PLANI.kullanilan || h.kullanildi) && tut(h));
  const gruplar = {}; for (const h of l) (gruplar[h.grup] ??= []).push(h);
  const kullanilanSay = hesaplar.filter(h => h.kullanildi).length;
  SONRA = hesapPlaniKaydir;
  const bakiyeYaz = (b, n) => { const x = BigInt(b); return x === 0n ? '<span class="sub">–</span>' : `${tl(x < 0n ? -x : x)} <small class="sub">${(x > 0n) === (n === 'borc') ? '' : x > 0n ? 'B' : 'A'}</small>`; };
  return `<div class="head"><div><h1>Hesap Planı</h1><div class="sub">Tekdüzen hesap planı · ${hesaplar.length} ana hesap · ${kullanilanSay} tanesi defterde kullanılıyor</div></div><div class="sp"></div>
      <button class="btn ai" data-alt-hesap-ac="${sinif === '1' ? '153' : sinif === '6' ? '600' : sinif === '7' ? '770' : ''}">+ Alt hesap ekle</button></div>
    <div class="arama-cubugu card"><div class="ac-satir"><label class="ac-ara"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4-4"/></svg>
      <input type="search" id="hpAra" value="${esc(HESAP_PLANI.ara)}" placeholder="Hesap kodu ya da adı (örn. 770 ya da kira)"></label>
      <label class="yan"><input type="checkbox" id="hpKullanilan" ${HESAP_PLANI.kullanilan ? 'checked' : ''}> Yalnız kullanılanlar</label><span class="sp"></span>
      <div class="segment">${Object.entries(HESAP_SINIFI).map(([k]) => `<button class="${k === sinif ? 'secili' : ''}" data-hp-sinif="${k}" title="${esc(HESAP_SINIFI[k])}">${k}</button>`).join('')}</div></div></div>
    <div class="card tbl-wrap hesap-plani"><h2>${esc(HESAP_SINIFI[sinif])}</h2>
      <table><thead><tr><th style="width:110px">Kod</th><th>Hesap adı</th><th class="r">Bakiye</th><th style="width:120px"></th></tr></thead><tbody>
      ${Object.entries(gruplar).map(([g, hl]) => `<tr class="hp-grup" id="hp-${g}"><td class="num"><b>${g}</b></td><td colspan="3"><b>${esc(GRUP_ADI[g] ?? '')}</b></td></tr>
        ${hl.map(h => `<tr class="${h.kullanildi ? '' : 'hp-bos'}"><td class="num">${h.kod}</td><td>${esc(h.ad)}</td><td class="r num">${bakiyeYaz(h.bakiye, h.normal)}</td><td class="r"><button class="link" data-alt-hesap-ac="${h.kod}">+ alt hesap</button></td></tr>
          ${h.alt.map(a => `<tr class="hp-alt ${a.pasif ? 'hp-pasif' : ''}"><td class="num">${esc(a.kod)}</td><td>${esc(a.ad || '(adsız, defterde kullanılmış)')} <small class="sub">${{ elle: '', cari: 'cari', 'kasa-banka': 'kasa/banka', defter: '' }[a.kaynak]}${a.pasif ? ' · pasif' : ''}</small></td><td class="r num">${bakiyeYaz(a.bakiye, h.normal)}</td><td></td></tr>`).join('')}`).join('')}`).join('') || '<tr><td colspan="4" class="empty">Bu sınıfta aramaya uyan hesap yok.</td></tr>'}
      </tbody></table></div>`;
};
function hesapPlaniKaydir() {
  for (const b of document.querySelectorAll('[data-hp-sinif]')) b.classList.toggle('secili', b.dataset.hpSinif === HESAP_PLANI.sinif);
  if (aktif === 'hesapPlani' && !$('.hesap-plani h2')?.textContent.startsWith(HESAP_SINIFI[HESAP_PLANI.sinif]?.slice(0, 3) ?? '')) git('hesapPlani');
}
$('#sayfa').addEventListener('click', e => { const b = e.target.closest('[data-hp-sinif]'); if (b) { HESAP_PLANI.sinif = b.dataset.hpSinif; git('hesapPlani'); } });
$('#sayfa').addEventListener('change', e => { if (e.target.id === 'hpKullanilan') { HESAP_PLANI.kullanilan = e.target.checked; git('hesapPlani'); } });
let HP_SAYAC; $('#sayfa').addEventListener('input', e => { if (e.target.id === 'hpAra') { HESAP_PLANI.ara = e.target.value; clearTimeout(HP_SAYAC); HP_SAYAC = setTimeout(async () => { await git('hesapPlani'); const i = $('#hpAra'); i?.focus(); i?.setSelectionRange(i.value.length, i.value.length); }, 250); } });

const FATURA = { tur: 'satis' };
const VERGI = { donem: '' };
const BORDRO = { donem: '', ekler: {} };
const RAPOR = { bas: '', bit: '' };
$('#sayfa').addEventListener('change', e => { if ((e.target.id === 'raporBas' || e.target.id === 'raporBit') && e.target.value) { RAPOR[e.target.id === 'raporBas' ? 'bas' : 'bit'] = e.target.value; git('raporlar'); } });
$('#sayfa').addEventListener('change', e => { if (e.target.id === 'vergiDonem' && e.target.value) { VERGI.donem = e.target.value; git('vergi'); } });
let SECENEK;
const TEVKIFAT_ADI = { yapim: 'Yapım işleri', 'etut-plan': 'Etüt, proje, danışmanlık', 'makine-bakim': 'Makine bakım ve onarım', yemek: 'Yemek servisi', organizasyon: 'Organizasyon', isgucu: 'İşgücü temini', 'ozel-guvenlik': 'Özel güvenlik', 'yapi-denetim': 'Yapı denetimi', 'fason-tekstil': 'Fason tekstil ve ayakkabı', 'turistik-magaza': 'Turistik mağaza müşteri bulma', 'spor-kulubu': 'Spor kulübü yayın ve reklam', temizlik: 'Temizlik', 'cevre-bahce': 'Çevre ve bahçe bakım', 'yuk-tasimaciligi': 'Yük taşımacılığı', 'servis-tasimaciligi': 'Servis taşımacılığı', 'baski-basim': 'Baskı ve basım', 'diger-hizmet': 'Diğer hizmetler (kamu, banka alıcı)', 'ticari-reklam': 'Ticari reklam', 'hurda-kulce': 'Hurda metalden külçe (teslim)', 'metal-kulce': 'Bakır, çinko, demir-çelik, alüminyum, kurşun külçe (teslim)', 'metal-urun': 'Bakır, çinko, alüminyum ürünleri (teslim)', 'hurda-istisnadan-vazgecen': 'İstisnadan vazgeçenin hurda ve atık teslimi', 'hurda-hammadde': 'Hurda ve atıktan elde edilen hammadde (teslim)', 'pamuk-deri': 'Pamuk, tiftik, yün, yapağı, ham post ve deri (teslim)', 'agac-orman': 'Ağaç ve orman ürünleri (teslim)', 'diger-teslim': 'Diğer teslimler (kamu, banka alıcı)', 'demir-celik': 'Demir-çelik ürünleri (teslim)' };
const faturaHata = (m) => { const h = $('#faturaHata'); if (h) { h.hidden = !m; h.textContent = m ?? ''; } };

// ── Fatura formu. Büyük işletme ve mali müşavirde Logo düzeni (kullanıcı 24 Ara: Logo Go 3 satış/satın alma faturasına benzesin,
// görünüm Denk'in): başlıkta numara, tarih, saat, belge no, özel kod, cari, vade, satış elemanı, şube, ambar, para birimi;
// Fatura / Detaylar / Detaylar II sekmeleri; satırlarda tür, kod, açıklama 1-2, miktar, birim, fiyat, iskonto, KDV, tevkifat,
// depo, tutar; altta brüt, iskonto, matrah, KDV, tevkifat, net. Küçük işletmede sade form kalır, "Ayrıntılı" aynı formu açar.
// Kolaylıklar: stok kodu ya da barkod yazınca satır dolar; cari seçince vade, tevkifat, para birimi gelir; "Son faturasını
// kopyala"; Enter sonraki hücreye geçer, son hücrede yeni satır açar; her alanın ipucu ve örnek değeri. ──
const SATIR_TURU = [['malzeme', 'Malzeme'], ['hizmet', 'Hizmet'], ['masraf', 'Masraf'], ['aciklama', 'Açıklama satırı']];
function faturaKalemSatiri(on = {}) { return GORUNUM === 'kucuk' && !FATURA.ayrintili ? kalemSatiriKucuk(on) : kalemSatiriLogo(on); }
function kalemSatiriLogo(on = {}) {
  const s = SECENEK, alis = FATURA.tur === 'alis';
  const vt = !alis ? (FATURA.cariler ?? []).find(c => c.kod === $('#faturaFormu')?.cariKodu?.value)?.tevkifatIsTuru ?? '' : '';
  const sec = (ad, l, v) => `<select name="${ad}">${l.map(([k, a]) => `<option value="${k}" ${String(v ?? '') === String(k) ? 'selected' : ''}>${esc(a)}</option>`).join('')}</select>`;
  return `<tr class="kalem">
    <td>${sec('tur', SATIR_TURU, on.tur ?? (on.stokKodu ? 'malzeme' : 'hizmet'))}</td>
    <td><input name="stokKodu" list="stokListe" size="9" value="${esc(on.stokKodu ?? '')}" placeholder="Kod / barkod" title="Stok kodu ya da barkod; yazınca ad, birim, fiyat ve KDV karttan gelir"></td>
    <td><input name="aciklama" required value="${esc(on.aciklama ?? '')}" placeholder="Örn. Filtre kahve 250 g"></td>
    <td class="gel2"><input name="aciklama2" size="10" value="${esc(on.aciklama2 ?? '')}" placeholder="Renk, beden, not"></td>
    <td><input name="miktar" value="${esc(on.miktar ?? '1')}" inputmode="decimal" size="5" required class="num"></td>
    <td><select name="birim">${s.birimler.map(b => `<option value="${b.kod}" ${b.kod === (on.birim ?? 'C62') ? 'selected' : ''}>${esc(b.ad)}</option>`).join('')}</select></td>
    <td><input name="birimFiyat" inputmode="decimal" placeholder="0,00" size="9" required class="num" value="${on.birimFiyat ? esc(tl(on.birimFiyat).replace(/\s?₺/, '')) : ''}"></td>
    <td><input name="iskonto" inputmode="decimal" size="3" class="num" value="${esc(on.iskonto ?? '')}" placeholder="%" title="Satır iskontosu, yüzde (örn. 10 ya da 2,5)"></td>
    <td><select name="kdvOrani">${s.kdvOranlari.map(o => `<option value="${o}" ${Number(on.kdvOrani ?? s.kdvOranlari[0]) === o ? 'selected' : ''}>%${o}</option>`).join('')}</select></td>
    <td class="gel"><select name="tevkifatIsTuru"><option value="">Yok</option>${s.tevkifat.map(t => `<option value="${t.kod}" ${t.kod === (on.tevkifatIsTuru ?? vt) ? 'selected' : ''}>${esc(TEVKIFAT_ADI[t.kod] ?? t.kod)} (${t.oran}/10)</option>`).join('')}</select></td>
    ${alis ? `<td><select name="hesap">${hesapSecenekleri(s.alisHesaplari, on.hesap)}</select></td>` : ''}
    <td class="gel">${(FATURA.depolar ?? []).length > 1 ? `<select name="depoKodu"><option value="">Merkez</option>${FATURA.depolar.map(d => `<option value="${esc(d.kod)}">${esc(d.ad)}</option>`).join('')}</select>` : '<span class="sub">Merkez</span>'}</td>
    <td class="gel"><input name="istisnaKodu" size="4" value="${esc(on.istisnaKodu ?? '')}" placeholder="KDV 0" title="KDV %0 ise GİB istisna kodu (örn. 301 ihracat, 350 diğer)"></td>
    <td class="r num kalem-tutar">0,00 ₺</td><td><button type="button" class="x" data-kalem-sil aria-label="Satırı sil">×</button></td></tr>`;
}
async function faturaFormVerisi() {
  SECENEK ??= await api('/fatura-secenekleri');
  const satis = FATURA.tur === 'satis';
  FATURA.cariler = (await api('/cariler')).filter(c => satis ? c.tur !== 'tedarikci' : c.tur !== 'musteri');
  try { FATURA.stoklar = (await api('/stoklar')).stoklar; } catch { FATURA.stoklar = []; }
  try { FATURA.depolar = (await api('/depolar')).depolar ?? []; } catch { FATURA.depolar = []; }
  FIRMA_BILGI ??= (await api('/firma')).firma;
}
function stokDatalist() {
  return `<datalist id="stokListe">${(FATURA.stoklar ?? []).map(k => `<option value="${esc(k.kod)}">${esc(k.ad)}${k.barkod ? ` · ${esc(k.barkod)}` : ''}</option>`).join('')}</datalist>
    <datalist id="cariListe">${(FATURA.cariler ?? []).map(c => `<option value="${esc(c.unvan)}">${esc(c.kod)}${c.vergiNo ? ` · ${esc(c.vergiNo)}` : ''}</option>`).join('')}</datalist>`;
}
async function faturaFormu(on) {
  await faturaFormVerisi();
  const satis = FATURA.tur === 'satis', kucuk = GORUNUM === 'kucuk';
  if (on) FATURA.on = on; else FATURA.on = null;
  $('#faturaKes').innerHTML = (kucuk && !FATURA.ayrintili ? faturaFormuKucuk(FATURA.cariler, satis) : faturaFormuLogo(satis)) + stokDatalist();
  const kalemler = FATURA.on?.kalemler;
  if (kalemler?.length) { $('#kalemler').innerHTML = kalemler.map(k => faturaKalemSatiri(k)).join(''); for (const tr of $('#kalemler').querySelectorAll('tr.kalem')) { const kod = tr.querySelector('[name=stokKodu]')?.value; if (kod) lotDugmesi(tr, (FATURA.stoklar ?? []).find(s => s.kod === kod)); } }
  if (FATURA.on?.cariKodu) cariSec(FATURA.on.cariKodu);
  if (FATURA.on?.not && $('#faturaFormu').not) $('#faturaFormu').not.value = FATURA.on.not;
  if (FATURA.siparis && satis) {
    const sp = FATURA.siparis;
    $('#faturaKes').insertAdjacentHTML('afterbegin', `<div class="card siparis-bandi"><b>${esc(sp.pazaryeri)} siparişi ${esc(sp.siparisNo)}</b> · ${tl(sp.tutar)} · Alıcı: ${esc(sp.alici.ad)}${sp.alici.vkn ? ` (VKN ${esc(sp.alici.vkn)})` : ''}
      <p class="sub">Satırlar siparişten geldi; kontrol edin, gerekirse düzeltin, sonra "Kes"e basın. Alıcı carisi kesimde kendiliğinden bulunur ya da açılır; alacak ${esc(sp.pazaryeri)} carisine geçer.</p>
      ${sp.uyarilar?.length ? `<ul class="uyari-liste">${sp.uyarilar.map(u => `<li>${esc(u)}</li>`).join('')}</ul>` : ''}</div>`);
    const c = $('#faturaFormu'); if (c?.cariAra) { c.cariAra.value = sp.alici.ad; c.cariAra.disabled = true; } if (c?.cariKodu?.tagName === 'SELECT') c.cariKodu.disabled = true;
  }
  faturaToplamGuncelle(); faturaNoGuncelle();
}
function cariSec(kod) {
  const f = $('#faturaFormu'), c = (FATURA.cariler ?? []).find(x => x.kod === kod); if (!f || !c) return;
  if (f.cariKodu.tagName === 'SELECT') f.cariKodu.value = kod; else { f.cariKodu.value = kod; if (f.cariAra) f.cariAra.value = c.unvan; }
  cariBilgisiGoster(c);
}
function cariBilgisiGoster(c) {
  const n = $('#cariNot'); if (!n) return;
  if (!c) { n.textContent = ''; return; }
  const b = BigInt(c.alacak ?? 0) - BigInt(c.borc ?? 0);
  n.innerHTML = `${esc(c.kod)}${c.vergiNo ? ` · VKN ${esc(c.vergiNo)}` : ''} · bakiye ${tl(b < 0n ? -b : b)} ${b > 0n ? '(size borçlu)' : b < 0n ? '(siz borçlusunuz)' : ''}${FATURA.tur === 'satis' ? `<br>${c.eFatura ? 'e-Fatura kullanıyor: fatura GİB üzerinden ona gider.' : 'e-Fatura kullanmıyor: e-Arşiv fatura kesilir.'}` : ''}${c.tevkifatIsTuru ? '<br>Varsayılan tevkifat satırlara geldi.' : ''}`;
}
function faturaFormuLogo(satis) {
  const f = FIRMA_BILGI ?? {}, saat = new Date().toTimeString().slice(0, 5);
  const ip = (t) => `<span class="ipucu-i" tabindex="0" title="${esc(t)}" aria-label="${esc(t)}">?</span>`;
  const vadeDugme = [0, 15, 30, 60, 90].map(g => `<button type="button" class="cip" data-vade-gun="${g}">${g ? `${g} gün` : 'Peşin'}</button>`).join('');
  return `<form class="card logo-form" id="faturaFormu" autocomplete="off">
    <div class="lf-bas"><h2>${satis ? 'Satış faturası' : 'Satın alma faturası'}</h2><span class="sub">${satis ? `${esc(f.unvan ?? '')} adına kesilir` : 'Tedarikçinin faturasını aynen girin'}</span><span class="sp"></span>
      ${GORUNUM === 'kucuk' ? '<button type="button" class="btn sm" data-fatura-ayrintili>Sade forma dön</button>' : ''}<button type="button" class="btn sm" data-son-kopyala title="Seçili carinin son faturasındaki satırları getirir">Son faturasını kopyala</button></div>
    <div class="lf-sekmeler" role="tablist"><button type="button" role="tab" class="secili" data-lf-sekme="fatura" aria-selected="true">Fatura</button><button type="button" role="tab" data-lf-sekme="detay" aria-selected="false">Detaylar</button><button type="button" role="tab" data-lf-sekme="detay2" aria-selected="false">Detaylar II</button></div>
    <div class="lf-panel" data-lf-panel="fatura">
      <div class="lf-baslik">
        <fieldset><legend>Belge</legend>
          ${faturaNoAlani(satis)}
          <div class="ikili-alan"><label><span class="et">Tarih ${ip('Faturanın düzenlendiği gün. İleri tarih verilemez.')}</span><input name="tarih" type="date" value="${esc(BUGUN)}" required></label><label>Saat<input name="ek_saat" type="time" value="${saat}"></label></div>
          <div class="ikili-alan"><label><span class="et">Belge no ${ip('Kendi iç belge numaranız; faturada görünmez, aramada bulunur.')}</span><input name="ek_belgeNo" placeholder="Örn. SF-1024"></label><label><span class="et">Özel kod ${ip('Raporlarda gruplamak için serbest kod (bölge, kampanya).')}</span><input name="ek_ozelKod" placeholder="Örn. İZMİR"></label></div>
        </fieldset>
        <fieldset><legend>${satis ? 'Müşteri' : 'Satıcı'}</legend>
          <label><span class="et">Cari hesap ${ip('Unvan, kod ya da vergi no yazın; listeden seçin.')}</span><input name="cariAra" list="cariListe" required placeholder="${satis ? 'Müşteri adı, kodu ya da vergi no' : 'Satıcı adı, kodu ya da vergi no'}"><input type="hidden" name="cariKodu"></label>
          <small class="sub" id="cariNot"></small>
          <label><span class="et">Vade ${ip('Son ödeme günü. Hızlı seçim düğmeleri fatura tarihine gün ekler.')}</span><input name="vadeTarihi" type="date"></label><div class="cipler">${vadeDugme}</div>
          ${satis ? '<label><span class="et">Teslim / hizmet günü ' + ip('Mal teslimi ya da hizmetin yapıldığı gün; 7 gün kuralı buna göre denetlenir.') + `</span><input name="teslimTarihi" type="date" value="${esc(BUGUN)}"></label>` : ''}
        </fieldset>
        <fieldset><legend>İşlem</legend>
          <div class="ikili-alan"><label>Satış elemanı<input name="ek_satisElemani" list="elemanListe" placeholder="Seçin ya da yazın"></label><label>İşyeri / şube<input name="ek_isyeri" value="Merkez"></label></div>
          <div class="ikili-alan"><label><span class="et">Ambar ${ip('Malın çıktığı ya da girdiği depo. Satırda ayrı depo da seçilebilir.')}</span><select name="ek_ambar"><option value="">Merkez</option>${(FATURA.depolar ?? []).map(d => `<option value="${esc(d.kod)}">${esc(d.ad)}</option>`).join('')}</select></label>
            <label>Ticari işlem grubu<input name="ek_ticariIslemGrubu" placeholder="Örn. Toptan"></label></div>
          <div class="ikili-alan"><label>Para birimi<select name="paraBirimi"><option value="TRY">TL</option><option value="USD">Dolar (USD)</option><option value="EUR">Euro (EUR)</option><option value="GBP">Sterlin (GBP)</option></select></label>
            <label class="kur-alani" hidden>Kur ${ip('TCMB döviz satış kuru; fatura tarihinin bir önceki iş günü bülteni. Değiştirilebilir.')}</span><input name="kur" inputmode="decimal" placeholder="42,4280"></label></div>
        </fieldset>
      </div>
    </div>
    <div class="lf-panel" data-lf-panel="detay" hidden><div class="grid three">
      <label>Sipariş no<input name="ek_siparisNo"></label><label>Sipariş tarihi<input name="ek_siparisTarihi" type="date"></label><label>Ödeme şekli<select name="ek_odemeSekli"><option value="">Seçin</option><option>Nakit</option><option>Havale / EFT</option><option>Kredi kartı</option><option>Çek</option><option>Senet</option><option>Açık hesap</option></select></label>
      <label>İrsaliye no<input name="ek_irsaliyeNo"></label><label>İrsaliye tarihi<input name="ek_irsaliyeTarihi" type="date"></label><label>Taşıyıcı / kargo<input name="ek_tasiyici" placeholder="Örn. Yurtiçi Kargo"></label>
      <label class="span2">Sevk adresi<input name="ek_sevkAdresi" placeholder="Boşsa carinin adresi"></label><label>Genel iskonto %<input name="genelIskonto" inputmode="decimal" placeholder="0" title="Bütün satırlara uygulanır; satır iskontosuyla birlikte hesaplanır"></label>
      <label class="span3">Faturada görünecek not<input name="not" placeholder="Örn. IBAN TR.. · teslimat saat 10:00"></label></div></div>
    <div class="lf-panel" data-lf-panel="detay2" hidden><div class="grid three">
      <label><span class="et">Yetki kodu ${ip('Bu faturayı kimlerin görebileceğini sınırlamak için.')}</span><input name="ek_yetkiKodu"></label><label>Proje kodu<input name="ek_projeKodu"></label>
      <label>Belge türü<input disabled value="${satis ? 'Cariye göre e-Fatura ya da e-Arşiv' : 'Alış faturası'}"></label></div>
      <p class="sub">Tevkifat, depo ve istisna sütunları tabloda açıldı. Bilmiyorsanız boş bırakın; mali müşaviriniz kontrol eder.</p></div>
    <div class="tbl-wrap"><table class="kalem-tablo logo-tablo gel-kapali"><thead><tr><th>Tür</th><th>Kod</th><th>Açıklama</th><th class="gel2">Açıklama 2</th><th>Miktar</th><th>Birim</th><th>Birim fiyat</th><th>İsk. %</th><th>KDV</th><th class="gel">Tevkifat</th>${satis ? '' : '<th>Hesap</th>'}<th class="gel">Depo</th><th class="gel">İstisna</th><th class="r">Tutar</th><th></th></tr></thead><tbody id="kalemler">${kalemSatiriLogo()}</tbody></table></div>
    <div class="kf-alt"><div><button type="button" class="btn sm" data-kalem-ekle>+ Satır ekle</button> <span class="sub">Kod alanına barkod okutabilirsiniz. Enter sonraki hücreye geçer.</span></div>
      <div class="fatura-toplam" id="faturaToplam"><div><span>Toplam</span><b class="num" data-t="brut">0,00 ₺</b></div><div><span>İskonto</span><b class="num" data-t="iskonto">0,00 ₺</b></div><div><span>Ara toplam (matrah)</span><b class="num" data-t="matrah">0,00 ₺</b></div><div><span>KDV</span><b class="num" data-t="kdv">0,00 ₺</b></div><div class="genel"><span>Genel toplam</span><b class="num" data-t="toplam">0,00 ₺</b></div><div class="doviz-karsilik" hidden><span>TL karşılığı</span><b class="num" data-t="tl">0,00 ₺</b></div></div></div>
    <div class="form-dugme"><button class="btn pri" type="submit">${satis ? 'Faturayı kes' : 'Kaydet'}</button><button type="button" class="btn" data-fatura-kapat>Vazgeç</button><span class="sub">${satis ? 'Kesilen fatura kendiliğinden gönderilmez; kontrol edip "Gönder" dersiniz.' : ''}</span></div>
    <div class="err" id="faturaHata" hidden></div><datalist id="elemanListe"></datalist></form>`;
}
// Form içi kolaylıklar
$('#sayfa').addEventListener('click', async e => {
  const t = e.target.closest('[data-lf-sekme]');
  if (t) { const f = t.closest('form'); f.querySelectorAll('[data-lf-sekme]').forEach(b => { b.classList.toggle('secili', b === t); b.setAttribute('aria-selected', b === t); }); f.querySelectorAll('[data-lf-panel]').forEach(p => { p.hidden = p.dataset.lfPanel !== t.dataset.lfSekme; }); f.querySelector('.kalem-tablo').classList.toggle('gel-kapali', t.dataset.lfSekme !== 'detay2'); return; }
  const v = e.target.closest('[data-vade-gun]');
  if (v) { const f = v.closest('form'), d = new Date(`${f.tarih.value || BUGUN}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + Number(v.dataset.vadeGun)); f.vadeTarihi.value = Number(v.dataset.vadeGun) ? d.toISOString().slice(0, 10) : ''; return; }
  if (e.target.closest('[data-fatura-ayrintili]')) { FATURA.ayrintili = !FATURA.ayrintili; return faturaFormu(FATURA.on); }
  if (e.target.closest('[data-son-kopyala]')) {
    const f = $('#faturaFormu'), kod = f.cariKodu.value;
    if (!kod) return faturaHata('Önce cariyi seçin');
    const son = (await api(`/faturalar?tur=${FATURA.tur}`)).find(x => x.cariKodu === kod && !x.iptal);
    if (!son) return faturaHata('Bu carinin önceki faturası yok');
    const d = await api(`/fatura?anahtar=${encodeURIComponent(son.anahtar)}`);
    $('#kalemler').innerHTML = d.kalemler.map(k => faturaKalemSatiri({ ...k, kdvOrani: Number(k.kdvOrani), iskonto: k.iskonto ?? '' })).join('');
    faturaHata(null); faturaToplamGuncelle(); return;
  }
});
$('#sayfa').addEventListener('change', e => {
  const f = e.target.closest('#faturaFormu'); if (!f) return;
  if (e.target.name === 'cariAra') {
    const m = kucukHarf(e.target.value).trim(), c = (FATURA.cariler ?? []).find(x => kucukHarf(x.unvan) === m || kucukHarf(x.kod) === m || x.vergiNo === e.target.value.trim());
    f.cariKodu.value = c?.kod ?? ''; cariBilgisiGoster(c); faturaNoGuncelle();
    if (c?.tevkifatIsTuru) f.querySelectorAll('[name=tevkifatIsTuru]').forEach(s => { if (!s.value) s.value = c.tevkifatIsTuru; });
  }
  if (e.target.name === 'cariKodu' && e.target.tagName === 'SELECT') cariBilgisiGoster((FATURA.cariler ?? []).find(x => x.kod === e.target.value));
  if (e.target.name === 'paraBirimi') { const dv = e.target.value !== 'TRY'; f.querySelector('.kur-alani').hidden = !dv; f.kur.required = dv; f.querySelector('.doviz-karsilik').hidden = !dv; kurOner(f); }
  if (e.target.name === 'stokKodu') stokSatiriDoldur(e.target.closest('tr'), e.target.value);
  if (e.target.name === 'tur') { const tr = e.target.closest('tr'); const ac = e.target.value === 'aciklama'; tr.classList.toggle('aciklama-satiri', ac); tr.querySelectorAll('[name=birimFiyat],[name=miktar]').forEach(x => { x.required = !ac; }); }
});
async function kurOner(f) {
  if (f.paraBirimi.value === 'TRY' || f.kur.value) return;
  try { const k = await api('/kurlar'); const x = (k.kurlar ?? k.liste ?? []).find(y => y.kod === f.paraBirimi.value); if (x) f.kur.value = String(x.satis ?? x.alis ?? '').replace('.', ','); } catch { /* kur elle yazılır */ }
}
/** Kod ya da barkod yazılınca satır stok kartından dolar (ad, birim, satış fiyatı, KDV). */
function stokSatiriDoldur(tr, deger) {
  const v = String(deger ?? '').trim(); if (!v || !tr) return false;
  const k = (FATURA.stoklar ?? []).find(s => s.kod === v || s.barkod === v || (s.barkodlar ?? []).includes(v) || kucukHarf(s.ad) === kucukHarf(v));
  if (!k) return false;
  const set = (ad, x) => { const el = tr.querySelector(`[name=${ad}]`); if (el && x !== undefined && x !== null && x !== '') el.value = x; };
  set('stokKodu', k.kod); set('aciklama', k.ad); set('birim', k.birim); set('tur', 'malzeme');
  set('kdvOrani', String(k.kdvOrani));
  if (FATURA.tur === 'satis' && k.satisFiyati) set('birimFiyat', tl(k.satisFiyati).replace(/\s?₺/, ''));
  if (FATURA.tur === 'alis' && k.stokHesabi) set('hesap', k.stokHesabi);
  lotDugmesi(tr, k);
  faturaToplamGuncelle(); return true;
}
// ── Lot / seri (kullanıcı 24 Ara): alışta lot no + SKT ya da seri numaraları girilir; satışta eldekilerden FEFO önerilir ──
function lotDugmesi(tr, k) {
  tr.querySelector('.lot-dugme')?.remove();
  if (!k?.takip) { delete tr.dataset.takip; delete tr.dataset.lotlar; return; }
  tr.dataset.takip = k.takip; tr.dataset.lotStok = k.kod;
  const hucre = tr.querySelector('[name=aciklama]')?.parentElement; if (!hucre) return;
  const l = tr.dataset.lotlar ? JSON.parse(tr.dataset.lotlar) : [];
  hucre.insertAdjacentHTML('beforeend', `<button type="button" class="lot-dugme ${l.length ? 'tamam' : FATURA.tur === 'alis' ? 'eksik' : ''}" data-lot-ac title="${k.takip === 'seri' ? 'Seri numaraları' : 'Lot ve son kullanma tarihi'}">${k.takip === 'seri' ? 'Seri no' : 'Lot'}${l.length ? ` · ${l.length} ✓` : FATURA.tur === 'alis' ? ' gir' : ' (FEFO)'}</button>`);
}
$('#sayfa').addEventListener('click', async e => {
  const b = e.target.closest('[data-lot-ac]'); if (!b) return;
  const tr = b.closest('tr'), takip = tr.dataset.takip, seri = takip === 'seri', alis = FATURA.tur === 'alis';
  const miktar = Number(String(tr.querySelector('[name=miktar]')?.value ?? '1').replace(',', '.')) || 1;
  const mevcut = tr.dataset.lotlar ? JSON.parse(tr.dataset.lotlar) : [];
  const ad = tr.querySelector('[name=aciklama]')?.value ?? '';
  let govde;
  if (alis && seri) govde = `<label>Seri numaraları (her satıra bir numara; ${miktar} adet)<textarea name="seriler" rows="${Math.min(10, Math.max(3, miktar))}">${esc(mevcut.map(x => x.no).join('\n'))}</textarea></label><p class="sub">Barkod okuyucuyla arka arkaya okutabilirsiniz.</p>`;
  else if (alis) govde = `<table class="sade lot-tablo"><thead><tr><th>Lot no</th><th>Son kullanma</th><th class="r">Miktar</th></tr></thead><tbody>${(mevcut.length ? mevcut : [{ no: '', miktar: String(miktar) }]).map(x => `<tr><td><input name="no" value="${esc(x.no)}" placeholder="L2026-11"></td><td><input name="skt" type="date" value="${esc(x.skt ?? '')}"></td><td class="r"><input name="miktar" value="${esc(x.miktar)}" size="5" inputmode="decimal"></td></tr>`).join('')}</tbody></table><button type="button" class="btn sm" data-lot-satir>+ Lot ekle</button>`;
  else {
    let eldeki = [];
    try { eldeki = await api(`/stok/lotlar?kod=${encodeURIComponent(tr.dataset.lotStok)}${tr.querySelector('[name=depoKodu]')?.value ? `&depo=${encodeURIComponent(tr.querySelector('[name=depoKodu]').value)}` : ''}`); } catch (er) { return bilgiSatir(er.message); }
    if (!eldeki.length) return bilgiSatir('Bu üründen elde lot/seri yok');
    // FEFO önerisi: son kullanma tarihi en yakın olandan başlayarak satır miktarını karşıla
    let kalan = miktar; const oneri = {};
    for (const x of eldeki) { if (kalan <= 0) break; const al = Math.min(kalan, Number(x.miktar)); oneri[x.no] = al; kalan -= al; }
    const sec = Object.fromEntries((mevcut.length ? mevcut : Object.entries(oneri).map(([no, m]) => ({ no, miktar: String(m) }))).map(x => [x.no, x.miktar]));
    govde = seri ? `<p class="sub">${miktar} numara seçin.</p><div class="seri-liste">${eldeki.map(x => `<label><input type="checkbox" name="seri" value="${esc(x.no)}" ${sec[x.no] ? 'checked' : ''}> ${esc(x.no)}</label>`).join('')}</div>`
      : `<table class="sade lot-tablo"><thead><tr><th>Lot</th><th>Son kullanma</th><th class="r">Eldeki</th><th class="r">Bu satışta</th></tr></thead><tbody>${eldeki.map((x, i) => `<tr><td>${esc(x.no)}${i === 0 ? ' <small class="pill p-warn">önce bitecek</small>' : ''}</td><td class="num">${x.skt ? tarih(x.skt) : '–'}</td><td class="r num">${esc(x.miktar)}</td><td class="r"><input name="miktar" data-no="${esc(x.no)}" value="${esc(sec[x.no] ?? '')}" size="5" inputmode="decimal"></td></tr>`).join('')}</tbody></table><p class="sub">Öneri: son kullanma tarihi en yakın lottan başlanır (FEFO). İsterseniz değiştirin.</p>`;
  }
  pencereAc(`<form id="lotFormu"><h2>${esc(ad)} · ${seri ? 'seri numaraları' : 'lot'}</h2>${govde}<div class="err" id="lotHata" hidden></div><button class="btn pri">Tamam</button> <button type="button" class="btn" data-pencere-kapat>Vazgeç</button></form>`);
  FATURA.lotSatiri = tr;
});
document.addEventListener('click', e => { if (e.target.closest('[data-lot-satir]')) { const tb = document.querySelector('#lotFormu tbody'); tb.insertAdjacentHTML('beforeend', tb.lastElementChild.outerHTML); tb.lastElementChild.querySelectorAll('input').forEach(i => { i.value = ''; }); } });
document.addEventListener('submit', e => {
  if (e.target.id !== 'lotFormu') return;
  e.preventDefault();
  const f = e.target, tr = FATURA.lotSatiri, seri = tr.dataset.takip === 'seri', alis = FATURA.tur === 'alis';
  const miktar = Number(String(tr.querySelector('[name=miktar]')?.value ?? '1').replace(',', '.')) || 1;
  const hata = m => { const h = f.querySelector('#lotHata'); h.hidden = false; h.textContent = m; };
  let l = [];
  if (seri) {
    const nolar = alis ? f.seriler.value.split(/[\s,;]+/).map(x => x.trim()).filter(Boolean) : [...f.querySelectorAll('[name=seri]:checked')].map(x => x.value);
    if (new Set(nolar).size !== nolar.length) return hata('Aynı seri numarası iki kez yazılmış');
    if (nolar.length !== miktar) return hata(`${miktar} adet için ${miktar} seri numarası gerekli (${nolar.length} girildi)`);
    l = nolar.map(no => ({ no, miktar: '1' }));
  } else if (alis) {
    l = [...f.querySelectorAll('tbody tr')].map(r => ({ no: r.querySelector('[name=no]').value.trim(), skt: r.querySelector('[name=skt]').value, miktar: r.querySelector('[name=miktar]').value.replace(',', '.').trim() })).filter(x => x.no);
    if (!l.length) return hata('En az bir lot numarası girin');
    l = l.map(x => x.skt ? x : { no: x.no, miktar: x.miktar });
  } else l = [...f.querySelectorAll('[name=miktar]')].filter(i => i.value.trim() && Number(i.value.replace(',', '.')) > 0).map(i => ({ no: i.dataset.no, miktar: i.value.replace(',', '.').trim() }));
  const top = l.reduce((t, x) => t + Number(x.miktar), 0);
  if (Math.abs(top - miktar) > 1e-9) return hata(`Lot miktarlarının toplamı (${top}) satır miktarına (${miktar}) eşit olmalı`);
  tr.dataset.lotlar = JSON.stringify(l);
  lotDugmesi(tr, { takip: tr.dataset.takip, kod: tr.dataset.lotStok });
  pencereKapat();
});
// Enter sonraki hücreye geçer; son satırın son hücresinde yeni satır açar (Logo'daki gibi klavyeyle hızlı giriş).
$('#sayfa').addEventListener('keydown', e => {
  if (e.key !== 'Enter' || !e.target.closest?.('#kalemler') || e.target.tagName === 'BUTTON') return;
  e.preventDefault();
  if (e.target.name === 'stokKodu') stokSatiriDoldur(e.target.closest('tr'), e.target.value);
  const alanlar = [...$('#kalemler').querySelectorAll('input:not([type=hidden]), select')].filter(x => x.offsetParent);
  const i = alanlar.indexOf(e.target);
  if (i === alanlar.length - 1) { $('#kalemler').insertAdjacentHTML('beforeend', faturaKalemSatiri()); faturaToplamGuncelle(); $('#kalemler tr:last-child input, #kalemler tr:last-child select')?.focus(); }
  else alanlar[i + 1]?.focus();
});

// ── Faturalar kabuğu (kullanıcı 24 Ara): Kestiğim / Gelen sol menüde Faturalar'ın alt başlığı. "Yeni fatura kes" listeyi ve
// özet kutularını gizler, yalnız temiz kesme ekranı kalır; aynı düğme listeye geri getirir. Listede tıklanan fatura listenin
// altında sekme olarak açılır (birden çok fatura yan yana sekmede). Arama alan seçmeli; süzülen liste dışa aktarılır. ──
function faturaYeniDugme(satis, sinif) {
  return `<button class="${sinif}" data-fatura-yeni aria-pressed="${FATURA.kesim ? 'true' : 'false'}">${FATURA.kesim ? '← Faturalara dön' : satis ? '+ Yeni fatura kes' : '+ Alış faturası gir'}</button>`;
}
const GONDERIM = { taslak: ['Gönderilmedi', 'p-warn'], hazir: ['Gönderilmedi', 'p-warn'], gonderiliyor: ['Gönderiliyor', 'p-ink'], belirsiz: ['Durumu belirsiz', 'p-warn'],
  gonderildi: ['Gönderildi', 'p-ok'], teslim: ['Teslim edildi', 'p-ok'], kabul: ['Kabul edildi', 'p-ok'], red: ['Reddedildi', 'p-bad'], hata: ['Gönderilemedi', 'p-bad'], iptal: ['İptal', 'p-bad'] };
function gonderimRozeti(f) { if (!f.gonderim || f.iptal) return ''; const [ad, c] = GONDERIM[f.gonderim] ?? [f.gonderim, 'p-ink']; return ` <span class="pill ${c}" title="e-Fatura / e-Arşiv gönderimi">${ad}</span>`; }
function faturaKabuk() {
  const s = $('#sayfa'), head = s.querySelector('.head'); if (!head) return;
  const bolmeli = !!s.querySelector('.bl-detay');
  const liste = document.createElement('div'); liste.id = 'faturaListe';
  [...s.children].filter(c => c !== head).forEach(c => liste.append(c));
  const kes = document.createElement('div'); kes.id = 'faturaKes';
  head.after(kes); kes.after(liste);
  liste.insertAdjacentHTML('afterbegin', aramaCubugu('fatura'));
  if (!bolmeli) { liste.insertAdjacentHTML('afterend', '<div id="faturaSekmeler" class="f-sekmeler-kutu"></div>'); sekmeleriCiz(); }
  aramaUygula('fatura');
  if (FATURA.kesim) faturaKesimAc().catch(er => { $('#faturaKes').innerHTML = `<div class="err">${esc(er.message)}</div>`; });
}
async function faturaKesimAc(on) {
  FATURA.kesim = true;
  $('#faturaListe').hidden = true; if ($('#faturaSekmeler')) $('#faturaSekmeler').hidden = true;
  const d = $('[data-fatura-yeni]'); if (d) { d.textContent = '← Faturalara dön'; d.setAttribute('aria-pressed', 'true'); }
  await faturaFormu(on);
  $('#faturaKes').scrollIntoView({ block: 'start' });
}
function faturaKesimKapat() {
  FATURA.kesim = false; FATURA.siparis = null; $('#faturaKes').innerHTML = '';
  $('#faturaListe').hidden = false; if ($('#faturaSekmeler')) $('#faturaSekmeler').hidden = false;
  const d = $('[data-fatura-yeni]'); if (d) { d.textContent = FATURA.tur === 'satis' ? '+ Yeni fatura kes' : '+ Alış faturası gir'; d.setAttribute('aria-pressed', 'false'); }
}
FATURA.sekmeler = []; FATURA.aktifSekme = null;
function sekmeleriCiz() {
  const k = $('#faturaSekmeler'); if (!k) return;
  if (!FATURA.sekmeler.length) { k.innerHTML = ''; return; }
  k.innerHTML = `<div class="f-sekmeler" role="tablist" aria-label="Açık faturalar">${FATURA.sekmeler.map(t => `<div class="f-sekme ${t.anahtar === FATURA.aktifSekme ? 'secili' : ''}" role="tab" aria-selected="${t.anahtar === FATURA.aktifSekme}" tabindex="0" data-sekme="${esc(t.anahtar)}"><span>${esc(t.baslik)}</span><button type="button" class="x" data-sekme-kapat="${esc(t.anahtar)}" aria-label="Sekmeyi kapat">×</button></div>`).join('')}
    ${FATURA.sekmeler.length > 1 ? '<button type="button" class="btn sm" data-sekme-hepsi>Hepsini kapat</button>' : ''}</div><div id="faturaPanel" role="tabpanel"></div>`;
}
function faturaAyrintiHtml(f) {
  const birimAdi = k => SECENEK.birimler.find(b => b.kod === k)?.ad ?? k;
  const dv = f.paraBirimi !== 'TRY', satis = f.tur === 'satis';
  const gidebilir = satis && !f.iptal && ['taslak', 'hazir', 'hata', 'belirsiz'].includes(f.gonderim);
  const gonderim = satis && !f.iptal ? `<div class="gonderim-kutu ${gidebilir ? 'bekliyor' : ''}"><div><b>${f.belgeTuru === 'e-fatura' ? 'e-Fatura' : 'e-Arşiv'}</b> ${gonderimRozeti(f)}
      <small class="sub">${gidebilir ? 'Fatura kesildi ama alıcıya ve GİB\'e gitmedi. Kontrol edin, doğruysa gönderin.' : f.gonderimGecmisi?.length ? `Son işlem ${esc(new Date(f.gonderimGecmisi.at(-1).zaman).toLocaleString('tr-TR'))}` : ''}</small></div>
      ${gidebilir ? `<button type="button" class="btn pri" data-ebelge-gonder="${esc(f.no)}">${f.gonderim === 'hata' || f.gonderim === 'belirsiz' ? 'Yeniden gönder' : 'Gönder'}</button>` : ''}</div>` : '';
  return `<div class="card fatura-ayrinti"><div class="fa-ust"><div><small class="sub">${satis ? 'Satış faturası' : 'Alış faturası'}</small><h2>${esc(f.cariUnvan)} ${f.iptal ? '<span class="pill p-bad">İptal</span>' : ''}</h2></div>
      <div class="fa-no"><small class="sub">Fatura numarası</small><b class="num">${esc(f.no)}</b></div></div>
    <div class="sub">Tarih ${tarih(f.tarih)}${f.teslimTarihi ? ` · teslim ${tarih(f.teslimTarihi)}` : ''}${f.vadeTarihi ? ` · vade ${tarih(f.vadeTarihi)}` : ''} · yevmiye ${f.yevmiyeNo}${dv ? ` · ${esc(f.paraBirimi)}, kur ${esc(f.kur?.kur)}` : ''}${f.not ? ` · ${esc(f.not)}` : ''}</div>
    ${gonderim}<div class="err" id="faturaUyari" hidden></div>
    <div class="tbl-wrap"><table><thead><tr><th>Açıklama</th><th class="r">Miktar</th><th>Birim</th><th class="r">Matrah</th><th class="r">KDV</th><th class="r">Tevkifat</th></tr></thead><tbody>
    ${f.kalemler.map((k, i) => `<tr data-kalem-menu="${i}" title="Sağ tıklayın: stok kartı ya da hesap ekle"><td>${esc(k.aciklama)}${k.stokKodu ? ` <small class="sub">${esc(k.stokKodu)}</small>` : ''}</td><td class="r num">${esc(k.miktar)}</td><td>${esc(birimAdi(k.birim))}</td><td class="r num">${tl(k.matrahTL)}</td><td class="r num">${tl(k.kdvTL)} <small>%${esc(k.kdvOrani)}</small></td><td class="r num">${BigInt(k.tevkifatTL) ? tl(k.tevkifatTL) : '–'}</td></tr>`).join('')}
    </tbody><tfoot><tr><td colspan="3">Ödenecek</td><td class="r num">${tl(f.toplam.matrahTL)}</td><td class="r num">${tl(f.toplam.kdvTL)}</td><td class="r num">${tl(f.toplam.odenecekTL)}</td></tr></tfoot></table></div>
    <p class="sub ipucu">İpucu: bir satıra sağ tıklayıp ürünü stok kartı olarak ya da hesap planına ekleyebilirsiniz.</p>
    <div class="fa-alt"><span class="sp"></span>${disaAktarDugmesi('tekFatura')}</div>
    ${f.iptal ? `<p class="sub">İptal ${tarih(f.iptal.tarih)}: ${esc(f.iptal.gerekce)}</p>` : `<details class="gelismis"><summary>Faturayı iptal et</summary><form id="iptalFormu" data-anahtar="${esc(f.anahtar)}" class="row"><input name="gerekce" placeholder="İptal gerekçesi" required> <input name="tarih" type="date" value="${esc(BUGUN)}" required> <button class="btn sm">İptal et</button></form>
      <p class="sub">İptal kaydı ters fişle yapılır; asıl kayıt silinmez. ${f.gonderim && !['taslak', 'hazir'].includes(f.gonderim) ? 'Fatura gönderildi: karşı tarafın da reddetmesi ya da iade faturası gerekir.' : 'Fatura henüz gönderilmedi.'}</p></details>`}
    <div class="err" id="faturaHata" hidden></div></div>`;
}
async function faturaGoster(anahtar, uyarilar) {
  const f = await api(`/fatura?anahtar=${encodeURIComponent(anahtar)}`);
  SECENEK ??= await api('/fatura-secenekleri');
  FATURA.goster = f;
  if (!$('.bl-detay')) {
    if (!FATURA.sekmeler.some(t => t.anahtar === anahtar)) FATURA.sekmeler.push({ anahtar, baslik: `${f.no} · ${f.cariUnvan}` });
    FATURA.aktifSekme = anahtar; sekmeleriCiz();
  }
  const p = $('#faturaPanel'); if (!p) return;
  p.innerHTML = faturaAyrintiHtml(f);
  if (uyarilar?.length) { const u = p.querySelector('#faturaUyari'); u.hidden = false; u.innerHTML = uyarilar.map(esc).join('<br>'); }
  if (!$('.bl-detay')) $('#faturaSekmeler').scrollIntoView({ block: 'nearest' });
}
function sekmeKapat(anahtar) {
  const i = FATURA.sekmeler.findIndex(t => t.anahtar === anahtar); if (i < 0) return;
  FATURA.sekmeler.splice(i, 1);
  if (FATURA.aktifSekme === anahtar) { const s = FATURA.sekmeler[Math.min(i, FATURA.sekmeler.length - 1)]; FATURA.aktifSekme = s?.anahtar ?? null; sekmeleriCiz(); if (s) faturaGoster(s.anahtar); }
  else { sekmeleriCiz(); if (FATURA.aktifSekme) faturaGoster(FATURA.aktifSekme); }
}

// ── Arama ve süzgeç (kullanıcı 24 Ara): aranacak alan seçilir (her yerde, unvan, fatura no, tutar...), ayrıntılı süzgeçte tarih ve
// tutar aralığı, durum, belge türü. Süzgeç ekranda ne gösteriyorsa dışa aktarma o satırları verir. ──
const ARA = { fatura: { metin: '', alan: 'hepsi', min: '', max: '', bas: '', bit: '', durum: '', belge: '' }, cari: { metin: '', alan: 'hepsi', min: '', max: '', durum: '', tur: '' } };
const ARA_ALANLARI = { fatura: [['hepsi', 'Her yerde'], ['unvan', 'Firma adı (unvan)'], ['no', 'Fatura numarası'], ['tutar', 'Tutar'], ['aciklama', 'Cari kodu / vergi no']],
  cari: [['hepsi', 'Her yerde'], ['unvan', 'Unvan'], ['kod', 'Cari kodu'], ['vergiNo', 'Vergi / T.C. no'], ['tutar', 'Bakiye']] };
function aramaCubugu(ne) {
  const a = ARA[ne], f = ne === 'fatura';
  const ip = f ? 'Firma adı, fatura no ya da tutar yazın' : 'Unvan, kod ya da vergi no yazın';
  return `<div class="arama-cubugu card" data-arama="${ne}">
    <div class="ac-satir"><label class="ac-ara"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4-4"/></svg>
      <input type="search" data-ara-metin value="${esc(a.metin)}" placeholder="${ip}" aria-label="Ara"></label>
      <select data-ara-alan aria-label="Nerede aransın">${ARA_ALANLARI[ne].map(([k, ad]) => `<option value="${k}" ${a.alan === k ? 'selected' : ''}>${ad}</option>`).join('')}</select>
      <button type="button" class="btn sm" data-ara-ayrinti aria-expanded="${a.acik ? 'true' : 'false'}">Süzgeç${['min', 'max', 'bas', 'bit', 'durum', 'belge', 'tur'].some(k => a[k]) ? ' •' : ''}</button>
      <span class="sp"></span><span class="sub" data-ara-sonuc></span>${disaAktarDugmesi(ne)}</div>
    <div class="ac-ayrinti" ${a.acik ? '' : 'hidden'}>
      ${f ? `<label>Tarih<span class="ikili"><input type="date" data-ara="bas" value="${esc(a.bas)}" aria-label="Başlangıç"><input type="date" data-ara="bit" value="${esc(a.bit)}" aria-label="Bitiş"></span></label>` : ''}
      <label>${f ? 'Tutar (KDV dahil)' : 'Bakiye'}<span class="ikili"><input data-ara="min" inputmode="decimal" placeholder="en az" value="${esc(a.min)}"><input data-ara="max" inputmode="decimal" placeholder="en çok" value="${esc(a.max)}"></span></label>
      <label>Durum<select data-ara="durum">${(f ? [['', 'Hepsi'], ['vadesi-gecen', 'Vadesi geçen'], ['vadeli', 'Vadesi gelmemiş'], ['iptal', 'İptal edilen'], ...(FATURA.tur === 'satis' ? [['gonderilmedi', 'Gönderilmeyen'], ['gonderildi', 'Gönderilen']] : [])]
        : [['', 'Hepsi'], ['alacak', 'Bize borçlu olanlar'], ['borc', 'Bizim borçlu olduklarımız'], ['vadesi-gecen', 'Vadesi geçen var']]).map(([k, ad]) => `<option value="${k}" ${a.durum === k ? 'selected' : ''}>${ad}</option>`).join('')}</select></label>
      ${f ? `<label>Belge<select data-ara="belge">${[['', 'Hepsi'], ['e-fatura', 'e-Fatura'], ['e-arsiv', 'e-Arşiv']].map(([k, ad]) => `<option value="${k}" ${a.belge === k ? 'selected' : ''}>${ad}</option>`).join('')}</select></label>`
        : `<label>Tür<select data-ara="tur">${[['', 'Hepsi'], ['musteri', 'Müşteri'], ['tedarikci', 'Tedarikçi'], ['musteri-tedarikci', 'İkisi de']].map(([k, ad]) => `<option value="${k}" ${a.tur === k ? 'selected' : ''}>${ad}</option>`).join('')}</select></label>`}
      <button type="button" class="btn sm" data-ara-temizle>Temizle</button></div></div>`;
}
const kucukHarf = x => String(x ?? '').toLocaleLowerCase('tr');
const tutarMetni = k => tl(k).replace(/[^\d,]/g, ''); // "1.250,00 ₺" → "1250,00"
function aramaEslesir(ne, x) {
  const a = ARA[ne], m = kucukHarf(a.metin).trim();
  const tutar = BigInt(ne === 'fatura' ? x.odenecek : (x.net ?? 0));
  const mutlak = tutar < 0n ? -tutar : tutar;
  if (m) {
    const sayi = kurusOku(a.metin);
    const alanlar = ne === 'fatura' ? { unvan: [x.cariUnvan], no: [x.no], tutar: [], aciklama: [x.cariKodu, x.cariVergiNo] } : { unvan: [x.unvan], kod: [x.kod], vergiNo: [x.vergiNo], tutar: [] };
    const tutarTut = () => sayi !== null && sayi !== undefined ? [x.odenecek, x.matrah, x.kdv, x.net, x.alacak, x.borc].filter(v => v !== undefined).some(v => { const b = BigInt(v); return (b < 0n ? -b : b) === BigInt(sayi); }) || tutarMetni(mutlak).startsWith(m.replace(/\./g, '')) : false;
    const metinTut = l => l.some(v => kucukHarf(v).includes(m));
    const tut = a.alan === 'hepsi' ? metinTut(Object.values(alanlar).flat()) || tutarTut() : a.alan === 'tutar' ? tutarTut() : metinTut(alanlar[a.alan] ?? []);
    if (!tut) return false;
  }
  const min = kurusOku(a.min), max = kurusOku(a.max);
  if (a.min && min !== null && min !== undefined && mutlak < BigInt(min)) return false;
  if (a.max && max !== null && max !== undefined && mutlak > BigInt(max)) return false;
  if (ne === 'fatura') {
    if (a.bas && x.tarih < a.bas) return false; if (a.bit && x.tarih > a.bit) return false;
    if (a.belge && x.belgeTuru !== a.belge) return false;
    const gecti = !x.iptal && x.vadeTarihi && x.vadeTarihi < BUGUN;
    if (a.durum === 'vadesi-gecen' && !gecti) return false;
    if (a.durum === 'vadeli' && !(x.vadeTarihi && x.vadeTarihi >= BUGUN && !x.iptal)) return false;
    if (a.durum === 'iptal' && !x.iptal) return false;
    if (a.durum === 'gonderilmedi' && !(['taslak', 'hazir', 'hata'].includes(x.gonderim) && !x.iptal)) return false;
    if (a.durum === 'gonderildi' && !(x.gonderim && !['taslak', 'hazir', 'hata'].includes(x.gonderim))) return false;
  } else {
    const net = BigInt(x.net ?? 0);
    if (a.tur && x.tur !== a.tur) return false;
    if (a.durum === 'alacak' && net <= 0n) return false;
    if (a.durum === 'borc' && net >= 0n) return false;
    if (a.durum === 'vadesi-gecen' && !BigInt(x.vadesiGecen ?? 0)) return false;
  }
  return true;
}
let CARI_LISTE = null;
/** Cariler ekranına arama çubuğu: başlığın altına yerleşir; her görünümde (liste, kart, bölmeli) aynı. */
function cariAramaYerlestir() {
  const h = $('#sayfa .head'); if (!h || $('#sayfa .arama-cubugu')) return;
  h.insertAdjacentHTML('afterend', aramaCubugu('cari'));
  aramaUygula('cari');
}
function aramaSonuclari(ne) { return (ne === 'fatura' ? FATURA.liste : CARI_LISTE ?? []).filter(x => aramaEslesir(ne, x)); }
function aramaUygula(ne) {
  const kok = ne === 'fatura' ? $('#faturaListe') : $('#sayfa'); if (!kok) return;
  const l = aramaSonuclari(ne), tutan = new Set(l.map(x => ne === 'fatura' ? x.anahtar : x.kod));
  const nitelik = ne === 'fatura' ? 'data-fatura' : 'data-cari';
  for (const el of kok.querySelectorAll(`[${nitelik}]`)) {
    if (el.closest('.arama-cubugu')) continue;
    if (el.classList.contains('fa-ad')) continue;
    const satir = el.closest('tr, .fatura-kart, .ay-satir, .bl-satir, .cari-kart, .cari-satir, .borc-satir, .row, .bk-kart') ?? el;
    satir.hidden = !tutan.has(el.getAttribute(nitelik));
  }
  for (const g of kok.querySelectorAll('.ay-grup')) g.hidden = ![...g.querySelectorAll('.ay-satir')].some(x => !x.hidden);
  const tum = (ne === 'fatura' ? FATURA.liste : CARI_LISTE ?? []).length, top = l.reduce((t, x) => t + BigInt(ne === 'fatura' ? x.odenecek : 0), 0n);
  const sonuc = kok.querySelector('[data-ara-sonuc]');
  if (sonuc) sonuc.textContent = l.length === tum ? `${tum} kayıt` : `${l.length} / ${tum} kayıt${ne === 'fatura' ? ` · toplam ${tl(top)}` : ''}`;
}
$('#sayfa').addEventListener('input', e => {
  const c = e.target.closest('.arama-cubugu'); if (!c) return;
  const ne = c.dataset.arama, a = ARA[ne];
  if (e.target.matches('[data-ara-metin]')) a.metin = e.target.value;
  else if (e.target.matches('[data-ara-alan]')) a.alan = e.target.value;
  else if (e.target.dataset.ara) a[e.target.dataset.ara] = e.target.value;
  aramaUygula(ne);
});
$('#sayfa').addEventListener('click', e => {
  const c = e.target.closest('.arama-cubugu'); if (!c) return;
  const ne = c.dataset.arama, a = ARA[ne];
  if (e.target.closest('[data-ara-ayrinti]')) { a.acik = !a.acik; c.querySelector('.ac-ayrinti').hidden = !a.acik; e.target.closest('[data-ara-ayrinti]').setAttribute('aria-expanded', a.acik); }
  if (e.target.closest('[data-ara-temizle]')) { Object.assign(a, { metin: '', alan: 'hepsi', min: '', max: '', bas: '', bit: '', durum: '', belge: '', tur: '' }); c.outerHTML = aramaCubugu(ne); aramaUygula(ne); }
});

// ── Dışa aktarma (kullanıcı 24 Ara): Excel, CSV, PDF (yazdır → PDF olarak kaydet), Word, XML, yazdır. Süzgeçten geçen satırlar. ──
const DISA_BICIMLER = [['xlsx', 'Excel (.xlsx)'], ['csv', 'CSV (Excel, Numbers)'], ['pdf', 'PDF'], ['doc', 'Word (.doc)'], ['xml', 'XML'], ['yazdir', 'Yazdır']];
function disaAktarDugmesi(ne) {
  return `<details class="disa-aktar"><summary class="btn sm">Dışa aktar ▾</summary><div class="da-menu" role="menu">${DISA_BICIMLER.map(([k, ad]) => `<button type="button" role="menuitem" data-disa="${ne}" data-bicim="${k}">${ad}</button>`).join('')}
    ${ne === 'fatura' && FATURA.tur === 'satis' ? '<small class="sub">Faturaların kendisi (UBL-XML ve PDF) e-Fatura bağlantısından sonra toplu indirilir.</small>' : ''}</div></details>`;
}
function disaVeri(ne) {
  const para = k => Number(BigInt(k ?? 0)) / 100;
  if (ne === 'fatura') {
    const satis = FATURA.tur === 'satis';
    return { baslik: satis ? 'Kestiğim faturalar' : 'Gelen faturalar', dosya: satis ? 'satis-faturalari' : 'alis-faturalari',
      sutunlar: ['Tarih', 'Fatura no', 'Belge', satis ? 'Müşteri' : 'Satıcı', 'Cari kodu', 'Matrah', 'KDV', 'Tevkifat', 'Toplam', 'Vade', 'Durum', ...(satis ? ['Gönderim'] : [])],
      para: [5, 6, 7, 8],
      satirlar: aramaSonuclari('fatura').map(f => [tarih(f.tarih), f.no, f.belgeTuru === 'e-fatura' ? 'e-Fatura' : f.belgeTuru === 'e-arsiv' ? 'e-Arşiv' : 'Alış', f.cariUnvan, f.cariKodu, para(f.matrah), para(f.kdv), para(f.tevkifat), para(f.odenecek), f.vadeTarihi ? tarih(f.vadeTarihi) : '', f.iptal ? 'İptal' : f.vadeTarihi && f.vadeTarihi < BUGUN ? 'Vadesi geçti' : 'Açık', ...(satis ? [GONDERIM[f.gonderim]?.[0] ?? ''] : [])]) };
  }
  if (ne === 'tekFatura') {
    const f = FATURA.goster;
    return { baslik: `Fatura ${f.no} · ${f.cariUnvan} · ${tarih(f.tarih)}`, dosya: `fatura-${f.no}`, sutunlar: ['Açıklama', 'Miktar', 'Birim', 'Matrah', 'KDV oranı', 'KDV', 'Tevkifat'], para: [3, 5, 6],
      satirlar: [...f.kalemler.map(k => [k.aciklama, k.miktar, SECENEK.birimler.find(b => b.kod === k.birim)?.ad ?? k.birim, para(k.matrahTL), `%${k.kdvOrani}`, para(k.kdvTL), para(k.tevkifatTL)]), ['Toplam', '', '', para(f.toplam.matrahTL), '', para(f.toplam.kdvTL), para(f.toplam.tevkifatTL)], ['Ödenecek', '', '', para(f.toplam.odenecekTL), '', '', '']] };
  }
  return { baslik: 'Cari hesaplar', dosya: 'cariler', sutunlar: ['Kod', 'Unvan', 'Tür', 'Vergi / T.C. no', 'Alacak', 'Borç', 'Net bakiye', 'Vadesi geçen'], para: [4, 5, 6, 7],
    satirlar: aramaSonuclari('cari').map(c => [c.kod, c.unvan, CARI_TUR[c.tur] ?? c.tur, c.vergiNo ?? '', para(c.alacak), para(c.borc), para(c.net), para(c.vadesiGecen)]) };
}
const xmlKac = v => String(v ?? '').replace(/[<>&"']/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[c]);
const trSayi = v => typeof v === 'number' ? v.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : String(v ?? '');
function dosyaIndir(ad, icerik, tur) {
  const url = URL.createObjectURL(new Blob([icerik], { type: tur }));
  const a = document.createElement('a'); a.href = url; a.download = ad; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
function tabloHtml(v, yazdir) {
  return `<h1 style="font:600 16px sans-serif;margin:0 0 4px">${xmlKac(v.baslik)}</h1><p style="font:12px sans-serif;color:#555;margin:0 0 10px">${xmlKac(FIRMA_BILGI?.unvan ?? $('#firma')?.textContent ?? '')} · ${xmlKac(tarih(BUGUN))} · ${v.satirlar.length} satır</p>
  <table style="border-collapse:collapse;font:12px sans-serif;width:100%"${yazdir ? '' : ' border="1"'}><thead><tr>${v.sutunlar.map(s => `<th style="text-align:left;border-bottom:1px solid #999;padding:4px 6px">${xmlKac(s)}</th>`).join('')}</tr></thead>
  <tbody>${v.satirlar.map(r => `<tr>${r.map((h, i) => `<td style="padding:3px 6px;border-bottom:1px solid #ddd;${v.para.includes(i) ? 'text-align:right' : ''}">${xmlKac(v.para.includes(i) ? trSayi(h) : h)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
}
function disaAktar(ne, bicim) {
  const v = disaVeri(ne), ad = `${v.dosya}-${BUGUN}`;
  if (bicim === 'csv') return dosyaIndir(`${ad}.csv`, '\ufeff' + [v.sutunlar, ...v.satirlar].map(r => r.map(h => { const x = typeof h === 'number' ? trSayi(h).replace(/\./g, '') : String(h ?? ''); return /[;"\n]/.test(x) ? `"${x.replace(/"/g, '""')}"` : x; }).join(';')).join('\r\n'), 'text/csv;charset=utf-8');
  if (bicim === 'xlsx') return dosyaIndir(`${ad}.xlsx`, xlsxYaz(v), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  if (bicim === 'xml') {
    const et = s => s.toLocaleLowerCase('tr').replace(/ı/g, 'i').replace(/ğ/g, 'g').replace(/ü/g, 'u').replace(/ş/g, 's').replace(/ö/g, 'o').replace(/ç/g, 'c').replace(/[^a-z0-9]+(.)?/g, (_, c) => c ? c.toUpperCase() : '');
    return dosyaIndir(`${ad}.xml`, `<?xml version="1.0" encoding="UTF-8"?>\n<Liste ad="${xmlKac(v.baslik)}" tarih="${xmlKac(BUGUN)}">\n${v.satirlar.map(r => `  <Kayit>${r.map((h, i) => `<${et(v.sutunlar[i])}>${xmlKac(typeof h === 'number' ? h.toFixed(2) : h)}</${et(v.sutunlar[i])}>`).join('')}</Kayit>`).join('\n')}\n</Liste>\n`, 'application/xml');
  }
  if (bicim === 'doc') return dosyaIndir(`${ad}.doc`, `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word"><head><meta charset="utf-8"><title>${xmlKac(v.baslik)}</title></head><body>${tabloHtml(v)}</body></html>`, 'application/msword');
  // PDF ve yazdır: düzenli bir sayfa yazdırma penceresine gönderilir; macOS ve Windows yazdırma penceresinde "PDF olarak kaydet" vardır.
  const ifr = document.createElement('iframe'); ifr.style.cssText = 'position:fixed;width:0;height:0;border:0;right:0;bottom:0'; document.body.append(ifr);
  ifr.contentDocument.write(`<!doctype html><html><head><meta charset="utf-8"><title>${xmlKac(ad)}</title><style>@page{size:A4 ${v.sutunlar.length > 8 ? 'landscape' : 'portrait'};margin:14mm}</style></head><body>${tabloHtml(v, true)}</body></html>`);
  ifr.contentDocument.close();
  setTimeout(() => { try { ifr.contentWindow.focus(); ifr.contentWindow.print(); } catch { /* yazdırma kapalı */ } setTimeout(() => ifr.remove(), 60_000); }, 50);
}
$('#sayfa').addEventListener('click', e => {
  const d = e.target.closest('[data-disa]'); if (!d) return;
  d.closest('details').open = false;
  try { disaAktar(d.dataset.disa, d.dataset.bicim); } catch (er) { alertSatir(`Dışa aktarılamadı: ${er.message}`); }
});
// Basit .xlsx yazıcı: tek sayfa, metin satır içi, tutarlar sayı. ZIP sıkıştırmasız (stored) yazılır; Excel ve Numbers açar.
const CRC_TABLO = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(b) { let c = 0xffffffff; for (const x of b) c = CRC_TABLO[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function zipYazIstemci(dosyalar) {
  const enc = new TextEncoder(), parcalar = [], merkez = []; let ofset = 0;
  const u16 = n => [n & 255, (n >>> 8) & 255], u32 = n => [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255];
  for (const [ad, metin] of dosyalar) {
    const veri = enc.encode(metin), adB = enc.encode(ad), crc = crc32(veri);
    const bas = [...u32(0x04034b50), ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21), ...u32(crc), ...u32(veri.length), ...u32(veri.length), ...u16(adB.length), ...u16(0)];
    parcalar.push(new Uint8Array(bas), adB, veri);
    merkez.push(new Uint8Array([...u32(0x02014b50), ...u16(20), ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21), ...u32(crc), ...u32(veri.length), ...u32(veri.length), ...u16(adB.length), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(ofset)]), adB);
    ofset += bas.length + adB.length + veri.length;
  }
  const mBoy = merkez.reduce((t, p) => t + p.length, 0);
  return new Blob([...parcalar, ...merkez, new Uint8Array([...u32(0x06054b50), ...u16(0), ...u16(0), ...u16(dosyalar.length), ...u16(dosyalar.length), ...u32(mBoy), ...u32(ofset), ...u16(0)])]);
}
function xlsxYaz(v) {
  const sut = i => { let s = ''; i++; while (i) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };
  const hucre = (h, r, c, stil) => typeof h === 'number' ? `<c r="${sut(c)}${r}" s="1"><v>${h}</v></c>` : `<c r="${sut(c)}${r}" t="inlineStr"${stil ? ` s="${stil}"` : ''}><is><t>${xmlKac(h)}</t></is></c>`;
  const satirlar = [v.sutunlar, ...v.satirlar].map((r, i) => `<row r="${i + 1}">${r.map((h, c) => hucre(h, i + 1, c, i === 0 ? 2 : 0)).join('')}</row>`).join('');
  return zipYazIstemci([
    ['[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>'],
    ['_rels/.rels', '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
    ['xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${xmlKac(v.baslik.slice(0, 31).replace(/[\\/?*[\]:]/g, ' '))}" sheetId="1" r:id="rId1"/></sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>'],
    ['xl/styles.xml', '<?xml version="1.0" encoding="UTF-8"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="#,##0.00"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="3"><xf/><xf numFmtId="164" applyNumberFormat="1"/><xf fontId="1" applyFont="1"/></cellXfs></styleSheet>'],
    ['xl/worksheets/sheet1.xml', `<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" state="frozen"/></sheetView></sheetViews><sheetData>${satirlar}</sheetData></worksheet>`],
  ]);
}

// Faturalar ekranı olayları
$('#sayfa').addEventListener('click', async e => {
  const t = e.target.closest('[data-fatura-tur]'); if (t) { FATURA.tur = t.dataset.faturaTur; SECENEK = undefined; FATURA.kesim = false; return git('faturalar'); }
  if (e.target.closest('[data-fatura-yeni]')) { if (FATURA.kesim) return faturaKesimKapat(); try { await faturaKesimAc(); } catch (er) { $('#faturaKes').innerHTML = `<div class="err">${esc(er.message)}</div>`; } return; }
  if (e.target.closest('[data-fatura-kapat]')) { if ($('#faturaKes')?.contains(e.target)) faturaKesimKapat(); else if (FATURA.aktifSekme) sekmeKapat(FATURA.aktifSekme); else $('#faturaPanel').innerHTML = ''; return; }
  if (e.target.closest('[data-kalem-ekle]')) { $('#kalemler').insertAdjacentHTML('beforeend', faturaKalemSatiri()); faturaToplamGuncelle(); return; }
  const sil = e.target.closest('[data-kalem-sil]'); if (sil) { if ($('#kalemler').children.length > 1) sil.closest('tr').remove(); faturaToplamGuncelle(); return; }
  const sk = e.target.closest('[data-sekme-kapat]'); if (sk) { e.stopPropagation(); return sekmeKapat(sk.dataset.sekmeKapat); }
  if (e.target.closest('[data-sekme-hepsi]')) { FATURA.sekmeler = []; FATURA.aktifSekme = null; return sekmeleriCiz(); }
  const sg = e.target.closest('[data-sekme]'); if (sg) { FATURA.aktifSekme = sg.dataset.sekme; sekmeleriCiz(); return faturaGoster(sg.dataset.sekme); }
  const gn = e.target.closest('[data-ebelge-gonder]');
  if (gn) {
    gn.disabled = true; gn.textContent = 'Gönderiliyor…';
    try { const r = await api('/ebelge/gonder', { no: gn.dataset.ebelgeGonder }); const a = FATURA.aktifSekme ?? gn.dataset.ebelgeGonder; await git('faturalar'); await faturaGoster(a, r.durum === 'hata' || r.durum === 'belirsiz' ? [r.gecmis?.at(-1)?.aciklama ?? 'Gönderilemedi'] : []); }
    catch (er) { faturaHata(er.message); gn.disabled = false; gn.textContent = 'Gönder'; }
    return;
  }
  const r = e.target.closest('[data-fatura]');
  if (r && !r.closest('.arama-cubugu')) {
    $('.bl-satir.secili')?.classList.remove('secili'); r.closest('.bl-satir')?.classList.add('secili');
    try { await faturaGoster(r.dataset.fatura); } catch (er) { if ($('#faturaPanel')) $('#faturaPanel').innerHTML = `<div class="err">${esc(er.message)}</div>`; }
  }
});
$('#sayfa').addEventListener('keydown', e => { const r = e.target.closest?.('[data-fatura], [data-sekme]'); if (r && e.key === 'Enter' && !e.target.matches('input, select, button')) r.click(); });
$('#sayfa').addEventListener('submit', async e => {
  if (e.target.id === 'faturaFormu') {
    e.preventDefault();
    const f = e.target, v = Object.fromEntries(new FormData(f));
    const kalemler = [];
    for (const [i, tr] of [...f.querySelectorAll('tr.kalem')].entries()) {
      const k = Object.fromEntries([...tr.querySelectorAll('input,select')].filter(x => x.name).map(x => [x.name, x.value.trim()]));
      if (k.tur === 'aciklama') continue; // açıklama satırı faturada yazı olarak görünür, tutarı yok
      const birimFiyat = kurusOku(k.birimFiyat);
      if (!birimFiyat) return faturaHata(`${i + 1}. satırın birim fiyatı okunamadı (örnek: 1.250,00)`);
      kalemler.push({ aciklama: [k.aciklama, k.aciklama2].filter(Boolean).join(' · '), miktar: k.miktar.replace(',', '.'), birim: k.birim, birimFiyat, kdvOrani: Number(k.kdvOrani),
        // Satışta "Yok" da gönderilir: carinin varsayılan tevkifatı ekranda kaldırıldıysa motor yeniden eklemesin.
        ...(k.tevkifatIsTuru || FATURA.tur === 'satis' ? { tevkifatIsTuru: k.tevkifatIsTuru ?? '' } : {}), ...(k.istisnaKodu ? { istisnaKodu: k.istisnaKodu } : {}), ...(k.hesap ? { hesap: k.hesap } : {}),
        ...(iskontoBirlesik(k.iskonto, v.genelIskonto) ? { iskonto: iskontoBirlesik(k.iskonto, v.genelIskonto) } : {}), ...(k.stokKodu ? { stokKodu: k.stokKodu } : {}), ...(k.depoKodu || v.ek_ambar ? { depoKodu: k.depoKodu || v.ek_ambar } : {}),
        ...(tr.dataset.lotlar ? { lotlar: JSON.parse(tr.dataset.lotlar) } : {}) });
    }
    if (!kalemler.length) return faturaHata('En az bir tutarlı satır girin');
    const lotsuz = [...f.querySelectorAll('tr.kalem')].findIndex(tr => FATURA.tur === 'alis' && tr.dataset.takip && !tr.dataset.lotlar);
    if (lotsuz >= 0) return faturaHata(`${lotsuz + 1}. satırdaki ürün ${f.querySelectorAll('tr.kalem')[lotsuz].dataset.takip === 'seri' ? 'seri numaralı' : 'lot takipli'}: "Lot gir" düğmesiyle numaraları yazın`);
    const g = { cariKodu: v.cariKodu, tarih: v.tarih, kalemler };
    for (const a of ['no', 'teslimTarihi', 'vadeTarihi', 'not']) if (v[a]) g[a] = v[a];
    if (!g.cariKodu && !FATURA.siparis) return faturaHata(FATURA.tur === 'satis' ? 'Müşteriyi listeden seçin' : 'Satıcıyı listeden seçin');
    const ek = Object.fromEntries(Object.entries(v).filter(([a, x]) => a.startsWith('ek_') && String(x).trim()).map(([a, x]) => [a.slice(3), String(x).trim()]));
    const aciklamaSatirlari = [...f.querySelectorAll('tr.kalem')].filter(tr => tr.querySelector('[name=tur]')?.value === 'aciklama').map(tr => tr.querySelector('[name=aciklama]').value.trim()).filter(Boolean);
    if (aciklamaSatirlari.length) g.not = [g.not, ...aciklamaSatirlari].filter(Boolean).join(' · ');
    if (Object.keys(ek).length) g.ekBilgi = ek;
    if (v.paraBirimi && v.paraBirimi !== 'TRY') { g.paraBirimi = v.paraBirimi; g.kur = String(v.kur).replace(',', '.').trim(); }
    const d = f.querySelector('[type=submit]'); d.disabled = true; faturaHata(null);
    try {
      const sp = FATURA.tur === 'satis' ? FATURA.siparis : null;
      const r = sp ? await api('/pazaryeri/faturala', { paketId: sp.paketId, kalemler: g.kalemler, ...(g.no ? { no: g.no } : {}), ...(g.not ? { not: g.not } : {}), ...(g.ekBilgi ? { ekBilgi: g.ekBilgi } : {}) })
        : await api(`/fatura/${FATURA.tur}`, g);
      FATURA.kesim = false; FATURA.siparis = null;
      await git('faturalar');
      await faturaGoster(sp ? r.faturaNo : r.anahtar ?? r.fatura.no, r.uyarilar);
    } catch (er) { faturaHata(er.message); d.disabled = false; }
  }
  if (e.target.id === 'iptalFormu') {
    e.preventDefault();
    const f = e.target, v = Object.fromEntries(new FormData(f));
    const d = f.querySelector('button'); d.disabled = true;
    try { await api('/fatura/iptal', { no: f.dataset.anahtar, tarih: v.tarih, gerekce: v.gerekce }); await git('faturalar'); await faturaGoster(f.dataset.anahtar); }
    catch (er) { faturaHata(er.message); d.disabled = false; }
  }
});

/** Satır iskontosu ile genel iskontoyu birleştirir: %10 ve %5 → %14,5 (motor tek oran alır, en çok 2 hane). */
function iskontoBirlesik(satir, genel) {
  const y = x => Math.min(100, Math.max(0, Number(String(x ?? '').replace(',', '.')) || 0));
  const o = (1 - (1 - y(satir) / 100) * (1 - y(genel) / 100)) * 100;
  return o > 0 ? String(Math.round(o * 100) / 100) : '';
}
// Fatura numarası alanı: sıradaki numara kendiliğinden gelir; kişi değiştirirse program yazdıkça denetler (biçim, tekrar, sıra).
let NO_SAYAC;
async function faturaNoGuncelle(yeniden) {
  const f = $('#faturaFormu'); const no = f?.querySelector('[name=no][data-satis-no]'); if (!no || FATURA.tur !== 'satis') return;
  const elle = no.dataset.elle === '1' && !yeniden;
  const q = new URLSearchParams({ tarih: f.tarih.value || BUGUN, ...(f.cariKodu.value ? { cari: f.cariKodu.value } : {}), ...(elle && no.value ? { no: no.value } : {}) });
  let r; try { r = await api(`/fatura/no?${q}`); } catch { return; }
  if (!elle) { no.value = r.no; no.dataset.elle = '0'; }
  const n = $('#noNot');
  if (n) { n.className = `sub no-not ${r.hata ? 'down' : r.uyarilar.length ? 'uyari' : ''}`; n.innerHTML = r.hata ? esc(r.hata) : r.uyarilar.length ? r.uyarilar.map(esc).join('<br>') : elle ? 'Numara uygun.' : `${r.belgeTuru === 'e-fatura' ? 'e-Fatura' : 'e-Arşiv'} serisinden sıradaki numara. İsterseniz değiştirin.`; }
  const geri = $('[data-no-otomatik]'); if (geri) geri.hidden = !elle;
}
$('#sayfa').addEventListener('input', e => { if (e.target.matches('[data-satis-no]')) { e.target.dataset.elle = '1'; clearTimeout(NO_SAYAC); NO_SAYAC = setTimeout(() => faturaNoGuncelle(), 250); } });
$('#sayfa').addEventListener('change', e => { if (e.target.closest('#faturaFormu') && (e.target.name === 'cariKodu' || e.target.name === 'tarih')) faturaNoGuncelle(); });
$('#sayfa').addEventListener('click', e => { if (e.target.closest('[data-no-otomatik]')) { const n = $('[data-satis-no]'); n.dataset.elle = '0'; faturaNoGuncelle(true); } });
function faturaNoAlani(satis) {
  if (!satis) return '<label>Fatura no <small class="sub">(satıcının faturasındaki)</small><input name="no" required placeholder="Örn. ABC2026000000123" autocomplete="off"></label>';
  return `<label class="no-alani">Fatura numarası<span class="no-satir"><input name="no" data-satis-no data-elle="0" class="num" maxlength="16" autocomplete="off" spellcheck="false" aria-describedby="noNot"><button type="button" class="link" data-no-otomatik hidden>Otomatik numaraya dön</button></span><small class="sub no-not" id="noNot">Numara geliyor…</small></label>`;
}

// ── Stok kartı (kullanıcı 24 Ara): ön muhasebe (kod, ad, birim, fiyat, takip) ve genel muhasebe (stok, satış, maliyet hesabı)
// ayrı bölümlerde. Kod kendiliğinden verilir ama değiştirilebilir; barkod ayrı alan, birden çok barkod olabilir, barkodu
// olmayana iç barkod üretilir. "Faturadaki adlar": tedarikçinin faturada yazdığı ad bu karta eşleşir. Muhasebe kodu elle
// yazılmaz, plandan seçilir; alt hesap ürün başına değil grup başına (153.01 İçecekler). ──
const STOK_HESAP = { stok: ['150', '151', '152', '153', '157'], satis: ['600', '601', '602'], maliyet: ['620', '621', '622', '623'] };
function hesapSecici(ad, tur, secili) {
  const l = (SECENEK?.tumHesaplar ?? []).filter(h => STOK_HESAP[tur].includes(h.kod.slice(0, 3)));
  return `<select name="${ad}">${l.map(h => `<option value="${esc(h.kod)}" ${h.kod === secili ? 'selected' : ''}>${h.kod.includes('.') ? '\u00a0\u00a0' : ''}${esc(h.kod)} ${esc(h.ad)}</option>`).join('')}</select>`;
}
async function stokFormu(on = {}, mevcut = null, hedef = '#stokPanel') {
  SECENEK = await api('/fatura-secenekleri');
  const k = mevcut ?? {}, v = (a, d = '') => esc(k[a] ?? on[a] ?? d);
  const fiyat = x => x ? esc(tl(x).replace(/\s?₺/, '')) : '';
  const adlar = k.faturaAdlari ?? on.faturaAdlari ?? [];
  const cariAdi = kod => (FATURA.cariler ?? []).find(c => c.kod === kod)?.unvan ?? kod ?? 'Her satıcı';
  const hedefEl = $(hedef); if (!hedefEl) return;
  hedefEl.innerHTML = `<form class="card stok-form" id="stokFormu" data-kod="${esc(k.kod ?? '')}"><div class="lf-bas"><h2>${mevcut ? `${esc(k.kod)} · ${esc(k.ad)}` : 'Yeni stok kartı'}</h2><span class="sp"></span>${on.kaynak ? `<span class="sub">${esc(on.kaynak)}</span>` : ''}</div>
    <fieldset><legend>Ön muhasebe: ürünün kendisi</legend><div class="grid three">
      <label>Stok kodu <small class="sub">(boşsa verilir)</small><input name="kod" value="${v('kod')}" ${mevcut ? 'readonly' : ''} placeholder="Örn. S00012 ya da KOLA330"></label>
      <label class="span2">Stok adı<input name="ad" required value="${v('ad')}" placeholder="Örn. Kola 330 ml kutu"></label>
      <label>Birim<select name="birim">${SECENEK.birimler.map(b => `<option value="${b.kod}" ${b.kod === (k.birim ?? on.birim) ? 'selected' : ''}>${esc(b.ad)}</option>`).join('')}</select></label>
      <label>KDV oranı<select name="kdvOrani">${SECENEK.kdvOranlari.filter(o => o).map(o => `<option value="${o}" ${o === Number(k.kdvOrani ?? on.kdvOrani ?? 20) ? 'selected' : ''}>%${o}</option>`).join('')}</select></label>
      <label>Takip<select name="takip"><option value="">Yok</option><option value="lot" ${(k.takip ?? on.takip) === 'lot' ? 'selected' : ''}>Lot / son kullanma tarihi</option><option value="seri" ${(k.takip ?? on.takip) === 'seri' ? 'selected' : ''}>Seri numarası (her adet)</option></select></label>
      <label>Satış fiyatı <small class="sub">(KDV hariç)</small><input name="satisFiyati" inputmode="decimal" placeholder="0,00" value="${fiyat(k.satisFiyati ?? on.satisFiyati)}"></label>
      <label>Alış fiyatı <small class="sub">(son)</small><input name="alisFiyati" inputmode="decimal" placeholder="0,00" value="${fiyat(k.alisFiyati ?? on.alisFiyati)}"></label>
      <label>Kritik seviye<input name="kritikSeviye" inputmode="decimal" placeholder="Bu miktara inince uyarı" value="${v('kritikSeviye')}"></label>
    </div><p class="sub takip-not">${(k.takip ?? on.takip) === 'seri' ? 'Seri numaralı üründe alışta her adetin numarası girilir; satışta hangi numaranın satıldığı seçilir.' : (k.takip ?? on.takip) === 'lot' ? 'Lotlu üründe alış faturası onaylanırken lot ve son kullanma tarihi girilir; satışta önce bitecek lot önerilir.' : 'Seri ya da lot takibi gerekmiyorsa "Yok" kalsın.'}</p></fieldset>
    <fieldset><legend>Barkodlar</legend><div class="grid three">
      <label>Ana barkod<span class="no-satir"><input name="barkod" value="${v('barkod')}" inputmode="numeric" placeholder="Okutun ya da yazın"><button type="button" class="link" data-ic-barkod>Barkodu yok, üret</button></span></label>
      <label class="span2">Ek barkodlar <small class="sub">(koli, başka tedarikçi; virgülle ayırın)</small><input name="barkodlar" value="${esc((k.barkodlar ?? on.barkodlar ?? []).join(', '))}" placeholder="Örn. 8690000000001, 8690000000018"></label></div>
      <p class="sub">Barkod okuyucu klavye gibi yazar: bu alana tıklayıp ürünü okutmanız yeter. 8 ve 13 haneli barkodların son hanesi denetlenir.</p></fieldset>
    <fieldset><legend>Faturadaki adlar</legend><p class="sub">Tedarikçi faturada bu ürünü başka adla yazıyorsa ekleyin; o faturalar okunurken bu karta eşleşir.</p>
      <div id="faturaAdlari">${adlar.map(a => `<div class="fa-ad" data-cari="${esc(a.cariKodu ?? '')}"><input name="faAd" value="${esc(a.ad)}"><span class="sub">${esc(cariAdi(a.cariKodu))}</span><button type="button" class="x" data-fa-sil aria-label="Kaldır">×</button></div>`).join('')}</div>
      <button type="button" class="btn sm" data-fa-ekle>+ Faturadaki ad ekle</button></fieldset>
    <fieldset><legend>Genel muhasebe: hangi hesaplara yazılır</legend><div class="grid three">
      <label>Stok hesabı<span class="no-satir">${hesapSecici('stokHesabi', 'stok', k.stokHesabi ?? on.stokHesabi ?? '153')}</span></label>
      <label>Satış hesabı${hesapSecici('satisHesabi', 'satis', k.satisHesabi ?? on.satisHesabi ?? '600')}</label>
      <label>Satılan malın maliyeti${hesapSecici('maliyetHesabi', 'maliyet', k.maliyetHesabi ?? on.maliyetHesabi ?? '621')}</label></div>
      <p class="sub">Alt hesap ürün başına değil grup başınadır (153.01 İçecekler gibi). <button type="button" class="link" data-alt-hesap-ac="153">Hesap planına grup ekle</button></p></fieldset>
    <div class="form-dugme"><button class="btn pri" type="submit">${mevcut ? 'Kaydet' : 'Kartı aç'}</button><button type="button" class="btn" data-stok-kapat>Vazgeç</button></div>
    <div class="err" id="stokHata" hidden></div></form>`;
}
async function stokGoster(kod) {
  const [l, h] = await Promise.all([api('/stoklar'), api(`/stok/hareketler?kod=${encodeURIComponent(kod)}`)]);
  const s = l.stoklar.find(x => x.kod === kod);
  const lotlar = {};
  for (const x of [...h].reverse()) for (const lt of x.lotlar ?? []) { const m = Number(String(lt.miktar).replace(',', '.')) * (x.tur === 'giris' ? 1 : -1); lotlar[lt.no] = { skt: lt.skt ?? lotlar[lt.no]?.skt, miktar: (lotlar[lt.no]?.miktar ?? 0) + m }; }
  const eldekiLot = Object.entries(lotlar).filter(([, x]) => x.miktar > 0).sort((a, b) => (a[1].skt ?? '9').localeCompare(b[1].skt ?? '9'));
  $('#stokPanel').innerHTML = `<div class="card" style="margin-bottom:14px"><div class="lf-bas"><h2>${esc(s.kod)} · ${esc(s.ad)}</h2><span class="sp"></span><button type="button" class="btn sm" data-stok-duzenle="${esc(s.kod)}">Kartı düzenle</button></div>
    <div class="sub">Eldeki ${esc(s.miktar)} · ${tl(s.tutar)}${s.depolar.length > 1 ? ` · ${s.depolar.map(d => `${esc(d.depoKodu)}: ${esc(d.miktar)}`).join(', ')}` : ''}${s.barkod ? ` · barkod ${esc(s.barkod)}` : ''}${s.barkodlar?.length ? ` +${s.barkodlar.length}` : ''} · stok ${esc(s.stokHesabi)} · satış ${esc(s.satisHesabi)} · maliyet ${esc(s.maliyetHesabi)} · KDV %${esc(s.kdvOrani)}</div>
    ${s.faturaAdlari?.length ? `<p class="sub">Faturadaki adları: ${s.faturaAdlari.map(a => esc(a.ad)).join(' · ')}</p>` : ''}
    ${s.takip ? `<h3>${s.takip === 'seri' ? 'Eldeki seri numaraları' : 'Eldeki lotlar'} <small class="sub">${s.takip === 'lot' ? '(önce bitecek olan üstte; satışta bu sırayla önerilir)' : ''}</small></h3>
      ${eldekiLot.length ? `<div class="tbl-wrap"><table><thead><tr><th>${s.takip === 'seri' ? 'Seri no' : 'Lot no'}</th>${s.takip === 'lot' ? '<th>Son kullanma</th>' : ''}<th class="r">Miktar</th></tr></thead><tbody>${eldekiLot.map(([no, x]) => `<tr><td class="num">${esc(no)}</td>${s.takip === 'lot' ? `<td class="num">${x.skt ? `${tarih(x.skt)}${gunKaldi(x.skt) <= 30 ? ` <span class="pill ${gunKaldi(x.skt) < 0 ? 'p-bad' : 'p-warn'}">${gunKaldi(x.skt) < 0 ? 'geçti' : `${gunKaldi(x.skt)} gün`}</span>` : ''}` : '–'}</td>` : ''}<td class="r num">${x.miktar.toLocaleString('tr-TR')}</td></tr>`).join('')}</tbody></table></div>` : '<p class="sub">Eldeki lot ya da seri yok.</p>'}` : ''}
    <h3>Hareketler</h3><div class="tbl-wrap"><table><thead><tr><th>Tarih</th><th>Hareket</th><th class="r">Miktar</th><th class="r">Tutar</th><th>Belge</th><th>Depo</th><th>Açıklama</th></tr></thead><tbody>
    ${h.length ? h.map(x => `<tr><td class="num">${tarih(x.tarih)}</td><td>${x.tur === 'giris' ? '<span class="pill p-ok">Giriş</span>' : '<span class="pill p-ink">Çıkış</span>'}</td><td class="r num">${esc(x.miktar)}</td><td class="r num">${tl(x.tutar)}</td><td class="num">${esc(x.belge)}</td><td>${esc(x.depoKodu ?? 'MERKEZ')}</td><td>${esc(x.aciklama)}${x.lotlar ? ` <small>${x.lotlar.map(lt => `${esc(lt.no)}${lt.skt ? ` (SKT ${tarih(lt.skt)})` : ''}`).join(', ')}</small>` : ''}</td></tr>`).join('') : '<tr><td colspan="7" class="empty">Hareket yok.</td></tr>'}
    </tbody></table></div><button type="button" class="btn sm" data-stok-kapat>Kapat</button></div>`;
}
$('#sayfa').addEventListener('click', async e => {
  if (e.target.closest('[data-stok-yeni]')) { try { await stokFormu(); } catch (er) { $('#stokPanel').innerHTML = `<div class="err">${esc(er.message)}</div>`; } return; }
  if (e.target.closest('[data-stok-kapat]')) { const p = e.target.closest('#stokPanel, #pencereIc'); if (p?.id === 'pencereIc') pencereKapat(); else if (p) p.innerHTML = ''; return; }
  const dz = e.target.closest('[data-stok-duzenle]'); if (dz) { const k = (await api('/stoklar')).stoklar.find(x => x.kod === dz.dataset.stokDuzenle); return stokFormu({}, k); }
  if (e.target.closest('[data-ic-barkod]')) { try { const r = await api('/stok/ic-barkod', {}); $('#stokFormu').barkod.value = r.barkod; } catch (er) { stokHata(er.message); } return; }
  if (e.target.closest('[data-fa-ekle]')) { $('#faturaAdlari').insertAdjacentHTML('beforeend', '<div class="fa-ad" data-cari=""><input name="faAd" placeholder="Faturada yazan ad"><span class="sub">Her satıcı</span><button type="button" class="x" data-fa-sil aria-label="Kaldır">×</button></div>'); return; }
  if (e.target.closest('[data-fa-sil]')) { e.target.closest('.fa-ad').remove(); return; }
  const ah = e.target.closest('[data-alt-hesap-ac]'); if (ah) { const f = ah.closest('form'); return altHesapPenceresi({ ust: f?.stokHesabi?.value?.slice(0, 3) ?? ah.dataset.altHesapAc }); }
  const r = e.target.closest('[data-stok]'); if (r) { try { await stokGoster(r.dataset.stok); } catch (er) { $('#stokPanel').innerHTML = `<div class="err">${esc(er.message)}</div>`; } }
});
$('#sayfa').addEventListener('keydown', e => { const r = e.target.closest?.('[data-stok]'); if (r && e.key === 'Enter') r.click(); });
const stokHata = m => { const h = $('#stokHata'); if (h) { h.hidden = !m; h.textContent = m ?? ''; } };
document.addEventListener('submit', async e => {
  if (e.target.id !== 'stokFormu') return;
  e.preventDefault();
  const f = e.target, v = Object.fromEntries([...new FormData(f)].filter(([k]) => k !== 'faAd').map(([k, x]) => [k, String(x).trim()]).filter(([, x]) => x !== ''));
  for (const a of ['satisFiyati', 'alisFiyati']) if (v[a]) { const k = kurusOku(v[a]); if (!k) return stokHata(`${a === 'satisFiyati' ? 'Satış' : 'Alış'} fiyatı okunamadı (örnek: 125,50)`); v[a] = k; }
  if (v.kritikSeviye) v.kritikSeviye = v.kritikSeviye.replace(',', '.');
  v.kdvOrani = Number(v.kdvOrani);
  v.barkodlar = (v.barkodlar ?? '').split(/[,;\s]+/).map(x => x.trim()).filter(Boolean);
  v.faturaAdlari = [...f.querySelectorAll('.fa-ad')].map(d => ({ ad: d.querySelector('input').value.trim(), ...(d.dataset.cari ? { cariKodu: d.dataset.cari } : {}) })).filter(a => a.ad);
  const guncelle = !!f.dataset.kod;
  if (guncelle) { v.kod = f.dataset.kod; if (!('takip' in v)) v.takip = ''; if (!('barkod' in v)) v.barkod = ''; }
  const d = f.querySelector('[type=submit]'); d.disabled = true;
  try {
    const k = await api(guncelle ? '/stok/guncelle' : '/stok', v);
    if (f.closest('#pencereIc')) { pencereKapat(); FATURA.stoklar = (await api('/stoklar')).stoklar; const tr = PENCERE.satir; if (tr && tr.closest('#kalemler')) { const kod = tr.querySelector('[name=stokKodu]'); if (kod) { kod.value = k.kod; stokSatiriDoldur(tr, k.kod); } } bilgiSatir(`${k.kod} ${k.ad} stok kartı ${guncelle ? 'güncellendi' : 'açıldı'}.`); return; }
    await git('stok'); await stokGoster(k.kod);
  } catch (er) { stokHata(er.message); d.disabled = false; }
});

// ── Pencere (tek seferlik form kutusu): faturadan stok kartı ya da hesap ekleme gibi, bulunduğu ekrandan çıkmadan yapılan işler. ──
const PENCERE = { satir: null };
function pencereAc(html, etiket) {
  pencereKapat();
  const d = document.createElement('div'); d.className = 'pencere-zemin'; d.id = 'pencere';
  d.innerHTML = `<div class="pencere" role="dialog" aria-modal="true" aria-label="${esc(etiket)}"><button type="button" class="x pencere-x" data-pencere-kapat aria-label="Kapat">×</button><div id="pencereIc">${html}</div></div>`;
  document.body.append(d);
  d.addEventListener('click', e => { if (e.target === d || e.target.closest('[data-pencere-kapat]')) pencereKapat(); });
  setTimeout(() => d.querySelector('input:not([readonly]), select')?.focus(), 30);
  return d;
}
function pencereKapat() { $('#pencere')?.remove(); }
document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('#pencere')) pencereKapat(); });
function bilgiSatir(m) { const b = document.createElement('div'); b.className = 'bilgi-tost'; b.textContent = m; document.body.append(b); setTimeout(() => b.remove(), 4000); }

async function altHesapPenceresi(on = {}) {
  SECENEK ??= await api('/fatura-secenekleri');
  const ustler = (SECENEK.tumHesaplar ?? []).filter(h => !h.kod.includes('.'));
  pencereAc(`<form id="altHesapFormu" class="stok-form"><h2>Hesap planına alt hesap ekle</h2>
    <p class="sub">Genel muhasebe içindir; stok kartından ayrıdır. Ürün başına değil grup başına açın (153.01 İçecekler gibi).</p>
    <div class="grid two"><label>Üst hesap<select name="ust">${ustler.map(h => `<option value="${h.kod}" ${h.kod === (on.ust ?? '153') ? 'selected' : ''}>${h.kod} ${esc(h.ad)}</option>`).join('')}</select></label>
      <label>Alt hesap kodu <small class="sub">(boşsa sıradaki)</small><input name="kod" placeholder="Örn. 153.01"></label>
      <label class="span2">Adı<input name="ad" required value="${esc(on.ad ?? '')}" placeholder="Örn. İçecekler"></label>
      <label class="span2">Açıklama <small class="sub">(isteğe bağlı)</small><input name="aciklama" value="${esc(on.aciklama ?? '')}"></label></div>
    <div class="form-dugme"><button class="btn pri" type="submit">Ekle</button><button type="button" class="btn" data-pencere-kapat>Vazgeç</button></div><div class="err" id="altHata" hidden></div></form>`, 'Alt hesap ekle');
}
document.addEventListener('submit', async e => {
  if (e.target.id !== 'altHesapFormu') return;
  e.preventDefault();
  const v = Object.fromEntries([...new FormData(e.target)].map(([k, x]) => [k, String(x).trim()]).filter(([, x]) => x));
  try {
    const h = await api('/hesap-plani/alt', v); pencereKapat(); SECENEK = await api('/fatura-secenekleri');
    bilgiSatir(`${h.kod} ${h.ad} hesap planına eklendi.`);
    for (const s of document.querySelectorAll('select[name=stokHesabi], select[name=satisHesabi], select[name=maliyetHesabi]')) { const t = Object.entries(STOK_HESAP).find(([, l]) => l.includes(h.ust))?.[0]; if (t && s.name.startsWith(t)) { s.outerHTML = hesapSecici(s.name, t, h.kod); } }
    if (aktif === 'hesapPlani') git('hesapPlani');
  } catch (er) { const x = $('#altHata'); x.hidden = false; x.textContent = er.message; }
});

// ── Faturada sağ tık (kullanıcı 24 Ara): satırdaki ürün adı "Stok kartı olarak ekle" ile normal stok kartına, "Hesap planına
// ekle" ile (ayrı iş) alt hesap olarak eklenir. Var olan karta "faturadaki ad" olarak da bağlanabilir. ──
function kalemBilgisi(tr) {
  if (tr.closest('#kalemler')) {
    const g = a => tr.querySelector(`[name=${a}]`)?.value?.trim() ?? '';
    return { aciklama: g('aciklama'), birim: g('birim') || 'C62', kdvOrani: Number(g('kdvOrani') || 20), birimFiyat: kurusOku(g('birimFiyat')), hesap: g('hesap'), stokKodu: g('stokKodu'), cariKodu: $('#faturaFormu')?.cariKodu?.value, tur: FATURA.tur };
  }
  const f = FATURA.goster, k = f?.kalemler?.[Number(tr.dataset.kalemMenu)]; if (!k) return null;
  return { aciklama: k.aciklama, birim: k.birim, kdvOrani: Number(k.kdvOrani), birimFiyat: k.birimFiyat, hesap: k.hesap, stokKodu: k.stokKodu, cariKodu: f.cariKodu, tur: f.tur };
}
document.addEventListener('contextmenu', e => {
  const tr = e.target.closest?.('#faturaPanel tr[data-kalem-menu], #kalemler tr.kalem'); if (!tr) return;
  const k = kalemBilgisi(tr); if (!k || !k.aciklama) return;
  e.preventDefault(); sagMenuKapat();
  PENCERE.satir = tr; PENCERE.kalem = k;
  const m = document.createElement('div'); m.className = 'sag-menu'; m.id = 'sagMenu'; m.setAttribute('role', 'menu');
  m.innerHTML = `<div class="sm-baslik">${esc(k.aciklama.slice(0, 40))}</div>
    ${k.stokKodu ? `<button role="menuitem" data-sag="stok-ac">Stok kartını aç (${esc(k.stokKodu)})</button>` : '<button role="menuitem" data-sag="stok-ekle">Stok kartı olarak ekle</button>'}
    ${k.stokKodu ? '' : '<button role="menuitem" data-sag="stok-bagla">Var olan stok kartına bağla</button>'}
    <button role="menuitem" data-sag="hesap-ekle">Hesap planına ekle (alt hesap)</button>
    ${tr.closest('#kalemler') ? '<button role="menuitem" data-sag="kopyala">Satırı çoğalt</button>' : ''}`;
  document.body.append(m);
  const r = m.getBoundingClientRect();
  m.style.left = `${Math.min(e.clientX, innerWidth - r.width - 8)}px`; m.style.top = `${Math.min(e.clientY, innerHeight - r.height - 8)}px`;
  m.querySelector('button')?.focus();
});
function sagMenuKapat() { $('#sagMenu')?.remove(); }
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-sag]'); if (!e.target.closest('#sagMenu')) { sagMenuKapat(); return; }
  if (!b) return; sagMenuKapat();
  const k = PENCERE.kalem, tr = PENCERE.satir;
  if (b.dataset.sag === 'kopyala') { tr.insertAdjacentHTML('afterend', tr.outerHTML); faturaToplamGuncelle(); return; }
  if (b.dataset.sag === 'hesap-ekle') return altHesapPenceresi({ ust: (k.hesap || (k.tur === 'satis' ? '600' : '153')).slice(0, 3), ad: k.aciklama });
  if (b.dataset.sag === 'stok-ac') { const s = (await api('/stoklar')).stoklar.find(x => x.kod === k.stokKodu); pencereAc('<div id="stokPencere"></div>', 'Stok kartı'); return stokFormu({}, s, '#stokPencere'); }
  if (b.dataset.sag === 'stok-ekle') {
    pencereAc('<div id="stokPencere"></div>', 'Stok kartı ekle');
    const stokH = k.tur === 'alis' && k.hesap && /^15[0-37]/.test(k.hesap) ? k.hesap : '153';
    return stokFormu({ ad: k.aciklama, birim: k.birim, kdvOrani: k.kdvOrani, stokHesabi: stokH, ...(k.tur === 'satis' ? { satisFiyati: k.birimFiyat } : { alisFiyati: k.birimFiyat }),
      faturaAdlari: k.tur === 'alis' ? [{ ad: k.aciklama, ...(k.cariKodu ? { cariKodu: k.cariKodu } : {}) }] : [], kaynak: 'Faturadaki satırdan dolduruldu; kontrol edin.' }, null, '#stokPencere');
  }
  if (b.dataset.sag === 'stok-bagla') {
    const l = (await api('/stoklar')).stoklar;
    pencereAc(`<form id="stokBaglaFormu" class="stok-form"><h2>Var olan stok kartına bağla</h2><p class="sub">"${esc(k.aciklama)}" bundan sonra bu kartın faturadaki adı olarak tanınır.</p>
      <label>Stok kartı<input name="kart" list="stokListe2" required placeholder="Kod ya da ad yazın"></label><datalist id="stokListe2">${l.map(s => `<option value="${esc(s.kod)}">${esc(s.ad)}</option>`).join('')}</datalist>
      <div class="form-dugme"><button class="btn pri" type="submit">Bağla</button><button type="button" class="btn" data-pencere-kapat>Vazgeç</button></div><div class="err" id="baglaHata" hidden></div></form>`, 'Stok kartına bağla');
  }
});
document.addEventListener('submit', async e => {
  if (e.target.id !== 'stokBaglaFormu') return;
  e.preventDefault();
  const k = PENCERE.kalem, kart = e.target.kart.value.trim();
  try {
    const s = await api('/stok/fatura-adi', { kod: kart, ad: k.aciklama, ...(k.cariKodu && k.tur === 'alis' ? { cariKodu: k.cariKodu } : {}) });
    pencereKapat(); bilgiSatir(`"${k.aciklama}" ${s.kod} ${s.ad} kartına bağlandı.`);
    const tr = PENCERE.satir; if (tr?.closest('#kalemler')) { FATURA.stoklar = (await api('/stoklar')).stoklar; const i = tr.querySelector('[name=stokKodu]'); if (i) { i.value = s.kod; stokSatiriDoldur(tr, s.kod); } }
  } catch (er) { const x = $('#baglaHata'); x.hidden = false; x.textContent = er.message; }
});

// ── Barkod okuyucu (kullanıcı 24 Ara): okuyucu klavye gibi hızlı yazıp Enter'a basar. Bir alan seçili değilken okutulan barkod
// her ekranda yakalanır: fatura kesiliyorsa satır eklenir, değilse ürünün stok kartı açılır; bilinmeyen barkod için kart açma önerilir. ──
const BARKOD = { tampon: '', son: 0 };
document.addEventListener('keydown', async e => {
  const yazi = e.target.closest?.('input, textarea, select, [contenteditable]');
  if (yazi && !(e.target.name === 'stokKodu' && e.target.closest('#kalemler'))) return;
  if (yazi) return; // fatura satırındaki kod alanı kendi Enter işleyicisiyle doldurur
  const t = Date.now();
  if (t - BARKOD.son > 60) BARKOD.tampon = '';
  BARKOD.son = t;
  if (e.key === 'Enter') {
    const b = BARKOD.tampon; BARKOD.tampon = '';
    if (b.length < 6) return;
    e.preventDefault();
    let k; try { k = (await api(`/stok/barkod?b=${encodeURIComponent(b)}`)).kart; } catch { return; }
    if ($('#faturaFormu') && $('#kalemler')) {
      if (!k) return faturaHata(`${b} barkodlu ürün yok. Satıra sağ tıklayıp stok kartı olarak ekleyebilirsiniz.`);
      FATURA.stoklar ??= (await api('/stoklar')).stoklar;
      let tr = [...$('#kalemler').querySelectorAll('tr.kalem')].find(x => x.querySelector('[name=stokKodu]')?.value === k.kod);
      if (tr) { const m = tr.querySelector('[name=miktar]'); m.value = String((Number(String(m.value).replace(',', '.')) || 0) + 1).replace('.', ','); faturaToplamGuncelle(); return; }
      tr = [...$('#kalemler').querySelectorAll('tr.kalem')].find(x => !x.querySelector('[name=aciklama]').value);
      if (!tr) { $('#kalemler').insertAdjacentHTML('beforeend', faturaKalemSatiri()); tr = $('#kalemler').lastElementChild; }
      const kod = tr.querySelector('[name=stokKodu]');
      if (kod) { kod.value = k.kod; stokSatiriDoldur(tr, k.kod); } else { tr.querySelector('[name=aciklama]').value = k.ad; tr.insertAdjacentHTML('beforeend', `<input type="hidden" name="stokKodu" value="${esc(k.kod)}">`); }
      return;
    }
    if (k) { await git('stok'); return stokGoster(k.kod); }
    bilgiSatir(`${b} barkodlu ürün yok.`);
    await git('stok'); return stokFormu({ barkod: b });
  }
  if (e.key.length === 1 && /[0-9A-Za-z\-]/.test(e.key)) BARKOD.tampon += e.key;
});

// ── Belge onayı ve yükleme ──
const BELGE_TURU = { 'alis-faturasi': 'Alış faturası', 'perakende-fis': 'Perakende fiş (gider)', 'z-raporu': 'Z raporu (satış)', dekont: 'Banka dekontu', diger: 'Diğer' };
async function belgeGoster(id) {
  const b = await api(`/belge?id=${encodeURIComponent(id)}`);
  const odeme = b.odemeHesaplari ?? [];
  const karsiSecili = b.oneri?.karsiHesap;
  const ODEME = { nakit: 'Nakit', kart: 'Kartla' };
  SECENEK ??= await api('/fatura-secenekleri');
  const o = b.okunan;
  const zKart = o?.tur === 'z-raporu' && BigInt(o.zOdeme?.kart ?? 0) > 0n;
  const onaylanir = b.durum === 'okundu' && o && ['alis-faturasi', 'perakende-fis', 'z-raporu'].includes(o.tur);
  const hesaplar = SECENEK.alisHesaplari.some(h => h.kod === b.oneri?.giderHesabi) || !b.oneri ? SECENEK.alisHesaplari : [{ kod: b.oneri.giderHesabi, ad: SECENEK.tumHesaplar?.find(h => h.kod === b.oneri.giderHesabi)?.ad ?? 'önerilen' }, ...SECENEK.alisHesaplari];
  $('#belgePanel').innerHTML = `<div class="card" style="margin-bottom:14px"><h2>${esc(b.dosyaAdi)}</h2>
    ${o ? `<div class="list">
      <div class="row"><div>Belge türü</div><span>${esc(BELGE_TURU[o.tur] ?? o.tur)}</span></div>
      <div class="row"><div>Satıcı</div><span>${esc(o.unvan ?? '–')}${o.vkn ? ` <small class="num">${esc(o.vkn)}</small>` : ''}</span></div>
      <div class="row"><div>Belge no ve tarih</div><span class="num">${esc(o.no ?? '–')} · ${o.tarih ? tarih(o.tarih) : 'tarih okunmadı'}</span></div>
      ${o.kdvGruplari.map(x => `<div class="row"><div>KDV %${esc(x.oran)}</div><span class="num">${tl(x.matrah)} + ${tl(x.kdv)}</span></div>`).join('')}
      ${o.tevkifat && BigInt(o.tevkifat) ? `<div class="row"><div>Tevkifat</div><span class="num">${tl(o.tevkifat)}</span></div>` : ''}
      <div class="row"><div><b>Toplam</b></div><span class="num"><b>${tl(o.toplam)}</b></span></div>
      ${o.zOdeme ? `<div class="row"><div>Nakit / kart</div><span class="num">${tl(o.zOdeme.nakit ?? 0)} / ${tl(o.zOdeme.kart ?? 0)}</span></div>` : ''}
      ${o.odeme ? `<div class="row"><div>Ödeme</div><span>${esc(ODEME[o.odeme] ?? o.odeme)}</span></div>` : ''}
      <div class="row"><div>Okuma güveni</div><span class="pill ${o.guven >= 90 ? 'p-ok' : o.guven >= 80 ? 'p-ink' : 'p-warn'}">%${esc(o.guven)}</span></div>
    </div>` : `<p class="sub" style="margin:0 0 10px">${esc(b.hata ?? 'Belge okunamadı.')}</p>
      <div class="ne-yap"><b>Ne yapabilirsiniz?</b><ol>
        <li>Belgeyi düz bir yüzeyde, gölgesiz ve yakından yeniden çekip gönderin.</li>
        <li>Belge bir e-Fatura ya da e-Arşiv ise satıcıdan XML dosyasını isteyin; XML her zaman doğru okunur.</li>
        <li>Olmazsa mali müşavirinize iletin; elle kaydeder.</li></ol>
        <label class="btn sm pri" style="cursor:pointer">Yeniden yükle<input type="file" id="belgeDosya" multiple hidden accept="image/*,application/pdf,.xml,.zip"></label></div>`}
    ${b.uyarilar.length ? `<div class="err" style="margin-top:8px">${b.uyarilar.map(esc).join('<br>')}</div>` : ''}
    ${b.durum === 'mukerrer' ? `<div class="err" style="margin-top:8px">Bu belge daha önce gelmiş (${esc(b.mukerrerOlan ?? '')}); ikinci kez kaydedilmez.</div>` : ''}
    ${b.durum === 'onaylandi' ? `<p class="sub">Kaydedildi: yevmiye ${esc(b.yevmiyeNo)}, onaylayan ${esc(b.onaylayan)}.</p>` : ''}
    ${onaylanir ? `<form id="belgeOnayFormu" data-id="${esc(b.id)}" class="grid two" style="margin-top:10px">
      ${o.tur === 'z-raporu' ? '' : `<label>Gider ya da stok hesabı<select name="giderHesabi">${hesapSecenekleri(hesaplar, b.oneri?.giderHesabi)}</select>${b.oneri ? `<small class="sub">Öneri: ${esc(b.oneri.neden)}</small>` : ''}</label>`}
      ${o.tur === 'alis-faturasi' ? '' : `<label>${o.tur === 'z-raporu' ? 'Tahsil edilen hesap' : 'Ödendiği hesap'}<select name="karsiHesap" ${zKart ? '' : 'required'}>${zKart ? '<option value="" selected>Nakit kasaya, kartlı satış POS\'a</option>' : karsiSecili || o.tur === 'z-raporu' || o.odeme !== 'kart' ? '' : '<option value="">Seçin (kartla ödenmiş)</option>'}${odeme.map(h => `<option value="${esc(h.hesap)}" ${h.hesap === karsiSecili ? 'selected' : ''}>${esc(h.ad)} (${esc(h.hesap)})</option>`).join('')}</select></label>`}
      ${zKart && b.poslar?.length > 1 ? `<label>Kartlı satışın POS'u<select name="posKodu">${b.poslar.map(p => `<option value="${esc(p.kod)}">${esc(p.ad)} (${esc(p.hesap)})</option>`).join('')}</select></label>` : ''}
      ${b.merkezler?.length ? `<label>Masraf merkezi<select name="merkez"><option value="">Yok</option>${b.merkezler.map(m => `<option value="${esc(m.kod)}" ${m.kod === b.oneri?.merkez ? 'selected' : ''}>${esc(m.kod)} ${esc(m.ad)}</option>`).join('')}</select></label>` : ''}
      <div><button class="btn pri" type="submit">Onayla ve deftere yaz</button></div></form>` : ''}
    <button type="button" class="btn sm" data-belge-kapat style="margin-top:8px">Kapat</button><div class="err" id="belgeHata" hidden></div></div>`;
}
const dosyaBase64 = f => new Promise((ok, red) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] ?? ''); r.onerror = () => red(r.error); r.readAsDataURL(f); });
$('#sayfa').addEventListener('change', e => { if (e.target.id === 'belgeDosya' && e.target.files.length) belgeleriYukle([...e.target.files]); });
// Sürükle bırak: belge alanına bırakılan dosyalar da aynı yoldan okunur.
$('#sayfa').addEventListener('dragover', e => { const z = e.target.closest('.belge-birak'); if (!z) return; e.preventDefault(); z.classList.add('uzerinde'); });
$('#sayfa').addEventListener('dragleave', e => { e.target.closest('.belge-birak')?.classList.remove('uzerinde'); });
$('#sayfa').addEventListener('drop', e => { const z = e.target.closest('.belge-birak'); if (!z) return; e.preventDefault(); z.classList.remove('uzerinde'); if (e.dataTransfer.files.length) belgeleriYukle([...e.dataTransfer.files]); });
async function belgeleriYukle(dosyalar) {
  $('#belgePanel').innerHTML = `<div class="card" style="margin-bottom:14px"><div class="empty">${dosyalar.length} belge okunuyor…</div></div>`;
  const hatalar = [];
  for (const f of dosyalar) {
    try { await api('/belge/yukle', { dosyaAdi: f.name, veri: await dosyaBase64(f) }); }
    catch (er) { hatalar.push(`${f.name}: ${er.message}`); }
  }
  await git('belgeler');
  if (hatalar.length) $('#belgePanel').innerHTML = `<div class="err" style="margin-bottom:14px">${hatalar.map(esc).join('<br>')}</div>`;
}
$('#sayfa').addEventListener('click', async e => {
  if (e.target.closest('[data-eposta-cek]')) {
    const d = e.target.closest('[data-eposta-cek]'); d.disabled = true;
    try {
      const r = await api('/belge/eposta/cek', {});
      await git('belgeler');
      $('#epostaSonuc').innerHTML = `<p class="sub">${r.eposta} e-posta, ${r.belge} belge alındı.${r.atlanan.length ? ` Alınmayanlar: ${r.atlanan.map(esc).join(' · ')}` : ''}${r.hatalar.length ? ` <span class="down">${r.hatalar.map(esc).join(' · ')}</span>` : ''}</p>`;
    } catch (er) { $('#epostaSonuc').innerHTML = `<div class="err">${esc(er.message)}</div>`; d.disabled = false; }
    return;
  }
  if (e.target.closest('[data-belge-kapat]')) { $('#belgePanel').innerHTML = ''; return; }
  const fl = e.target.closest('[data-belge-filtre]'); if (fl) { BELGE_FILTRE = fl.dataset.belgeFiltre; await git('belgeler'); return; }
  const kn = e.target.closest('[data-kanal-ac]'); if (kn) { const d = document.getElementById(kn.dataset.kanalAc); if (d) { d.hidden = !d.hidden; d.open = true; } return; }
  const r = e.target.closest('[data-belge]'); if (r) { document.querySelectorAll('.yy-satir').forEach(x => x.classList.toggle('secili', x === r)); try { await belgeGoster(r.dataset.belge); } catch (er) { $('#belgePanel').innerHTML = `<div class="err">${esc(er.message)}</div>`; } }
});
$('#sayfa').addEventListener('keydown', e => { const r = e.target.closest?.('[data-belge]'); if (r && e.key === 'Enter') r.click(); });
$('#sayfa').addEventListener('submit', async e => {
  if (e.target.id !== 'belgeOnayFormu') return;
  e.preventDefault();
  const f = e.target, girdi = Object.fromEntries(new FormData(f));
  if (girdi.karsiHesap === '') delete girdi.karsiHesap; // Z raporunda nakit/kart ayrımı motorda yapılır
  const d = f.querySelector('button'); d.disabled = true;
  try {
    const r = await api('/belge/onayla', { id: f.dataset.id, girdi });
    await git('belgeler'); await belgeGoster(f.dataset.id);
    if (r.uyarilar?.length) $('#belgePanel .card').insertAdjacentHTML('afterbegin', `<div class="err" style="margin-bottom:8px">${r.uyarilar.map(esc).join('<br>')}</div>`);
  } catch (er) { const h = $('#belgeHata'); h.hidden = false; h.textContent = er.message; d.disabled = false; }
});

// Satış faturasında müşteri seçilince carinin varsayılan tevkifatı kalemlere gelir (kalemde değiştirilebilir).
$('#sayfa').addEventListener('change', e => {
  if (e.target.name !== 'cariKodu' || e.target.form?.id !== 'faturaFormu' || FATURA.tur !== 'satis') return;
  const vt = (FATURA.cariler ?? []).find(c => c.kod === e.target.value)?.tevkifatIsTuru ?? '';
  for (const s of e.target.form.querySelectorAll('select[name=tevkifatIsTuru]')) s.value = vt;
  if (vt) faturaHata(null);
});

// ── Pazaryeri ──
const pyHata = m => { $('#pyPanel').innerHTML = `<div class="err" style="margin-bottom:14px">${esc(m)}</div>`; };
$('#sayfa').addEventListener('submit', async e => {
  if (e.target.id !== 'tyBaglanti') return;
  e.preventDefault();
  const v = Object.fromEntries(new FormData(e.target));
  try { const r = await api('/pazaryeri/trendyol/baglanti', v); await git('pazaryeri'); if (!r.basarili) pyHata(r.mesaj); else $('#pyPanel').innerHTML = `<p class="sub">${esc(r.mesaj)}</p>`; }
  catch (er) { pyHata(er.message); }
});
$('#sayfa').addEventListener('change', async e => {
  if (!e.target.matches?.('[data-py-otomatik]')) return;
  try { await api('/pazaryeri/ayar', { otomatikFatura: e.target.checked }); } catch (er) { e.target.checked = !e.target.checked; pyHata(er.message); }
});
$('#sayfa').addEventListener('click', async e => {
  const d = e.target.closest('[data-py], [data-py-faturala], [data-py-kapat], [data-py-odeme]');
  if (!d) return;
  d.disabled = true;
  try {
    let not = '';
    if (d.dataset.py === 'cek') { const r = await api('/pazaryeri/cek', {}); not = `${r.yeni} yeni, ${r.guncellenen} güncellenen sipariş${r.dikkat ? `, ${r.dikkat} dikkat` : ''}${r.otomatik?.kesilen?.length ? `, ${r.otomatik.kesilen.length} fatura kesildi` : ''}`; }
    else if (d.dataset.py === 'hakedis') { const r = await api('/pazaryeri/hakedis-cek', {}); not = `${r.yeni} yeni ekstre hareketi`; }
    else if (d.dataset.pyFaturala) { const r = await api('/pazaryeri/faturala', { paketId: d.dataset.pyFaturala }); not = `${r.faturaNo} kesildi${r.uyarilar.length ? ': ' + r.uyarilar.join(' · ') : ''}`; }
    else if (d.dataset.pyKapat) { await api('/pazaryeri/dikkat-kapat', { paketId: d.dataset.pyKapat, not: 'Fatura iptali ya da iade kaydı yapıldı olarak işaretlendi' }); }
    else if (d.dataset.pyOdeme) {
      // Banka hesabı seçimi panelde; seçilince aynı düğme yeniden gönderir.
      const hesaplar = (await api('/kasa-banka')).filter(h => h.tur === 'banka' && h.paraBirimi === 'TRY');
      const secili = $('#pyBanka')?.value;
      const h = hesaplar.length === 1 ? hesaplar[0] : hesaplar.find(x => x.hesap === secili);
      if (!h) {
        d.disabled = false;
        $('#pyPanel').innerHTML = hesaplar.length ? `<div class="card" style="margin-bottom:14px"><label>Ödemenin geldiği banka hesabı<select id="pyBanka">${hesaplar.map(x => `<option value="${esc(x.hesap)}">${esc(x.ad)} (${esc(x.hesap)})</option>`).join('')}</select></label><p class="sub">Seçip "Bankaya geldi" düğmesine yeniden basın.</p></div>` : '<div class="err">Önce Kasa & Banka\'da bir TL banka hesabı açın.</div>';
        return;
      }
      const r = await api('/pazaryeri/odeme', { odemeNo: d.dataset.pyOdeme, bankaHesabi: h.hesap, tarih: d.dataset.gun || BUGUN, bankayaGelen: d.dataset.net });
      not = `Ödeme yevmiye ${r.yevmiyeNo} ile kaydedildi`;
    }
    await git('pazaryeri');
    if (not) $('#pyPanel').innerHTML = `<p class="sub" style="margin-bottom:10px">${esc(not)}</p>`;
  } catch (er) { d.disabled = false; pyHata(er.message); }
});

// ── Pazaryeri: 4 mağaza, sayfa açılınca çekim, "Faturalandır" ──
const PY = { son: 0, cekiliyor: false, not: '' };
const PY_ADI = { trendyol: ['Trendyol', '#f27a1a'], hepsiburada: ['Hepsiburada', '#ff6000'], n11: ['n11', '#5d3ebc'], amazon: ['Amazon', '#232f3e'] };
const PY_ALANLAR = {
  hepsiburada: [['saticiId', 'Satıcı (merchant) ID', 'text'], ['entegratorAdi', 'Entegratör kullanıcı adı', 'text'], ['servisAnahtari', 'Servis anahtarı', 'password']],
  n11: [['appKey', 'Uygulama anahtarı (appKey)', 'text'], ['appSecret', 'Uygulama gizli anahtarı (appSecret)', 'password']],
  amazon: [['istemciKimligi', 'LWA istemci kimliği', 'text'], ['istemciSirri', 'LWA istemci sırrı', 'password'], ['yenilemeBelirteci', 'Yenileme belirteci (refresh token)', 'password']],
};
const PY_NEREDE = {
  hepsiburada: 'Hepsiburada Satıcı Merkezi > Entegrasyonlar > Entegratör bilgileri.',
  n11: 'n11 Mağaza Yönetimi > Hesabım > API hesapları.',
  amazon: 'Amazon Seller Central > Uygulamalar ve hizmetler > Uygulama geliştir (SP-API).',
};
function pyAciklar(p) {
  return [...(p.baglanti?.acik ? ['trendyol'] : []), ...Object.entries(p.digerBaglantilar ?? {}).filter(([, d]) => d?.acik).map(([k]) => k)];
}
async function pyHepsiniCek(p) {
  const parca = [];
  for (const pz of pyAciklar(p)) {
    try {
      const r = await api(pz === 'trendyol' ? '/pazaryeri/cek' : `/pazaryeri/${pz}/cek`, {});
      parca.push(`${PY_ADI[pz][0]}: ${r.yeni} yeni${r.guncellenen ? `, ${r.guncellenen} güncellenen` : ''}${r.dikkat ? `, ${r.dikkat} dikkat` : ''}`);
    } catch (er) { parca.push(`${PY_ADI[pz][0]}: çekilemedi (${er.message})`); }
  }
  return parca.length ? `Siparişler çekildi (${new Date().toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })}). ${parca.join(' · ')}` : '';
}
function pyRozet(pz) { const [ad, renk] = PY_ADI[pz] ?? [pz, '#888']; return `<span class="py-rozet"><i style="background:${renk}"></i>${esc(ad)}</span>`; }
function pyMagazalar(p, tyFormu) {
  const kart = pz => {
    const [ad, renk] = PY_ADI[pz];
    const d = pz === 'trendyol' ? p.baglanti : p.digerBaglantilar?.[pz];
    const durum = d?.acik ? `Bağlı${d.ortam === 'canli' ? '' : ' (test)'}${d.sonDeneme ? ` · ${esc(d.sonDeneme.mesaj ?? '')}` : ''}` : 'Bağlı değil';
    const sayi = p.paketler.filter(x => x.pazaryeri === pz && x.durum === 'bekliyor').length;
    return `<div class="magaza ${d?.acik ? 'bagli' : ''}"><span class="mg-logo" style="background:${renk}">${ad[0].toUpperCase()}</span><div><b>${ad}</b><small class="sub">${durum}${sayi ? ` · <b>${sayi} fatura bekliyor</b>` : ''}</small></div>
      <button class="btn sm ${d?.acik ? '' : 'pri'}" data-kanal-ac="py-${pz}">${d?.acik ? 'Ayarlar' : 'Bağlan'}</button></div>`;
  };
  const form = pz => pz === 'trendyol' ? tyFormu : `<form class="grid two" data-py-baglanti="${pz}">
      ${PY_ALANLAR[pz].map(([a, et, t]) => `<label>${et}<input name="${a}" type="${t}" autocomplete="off" ${t === 'password' && p.digerBaglantilar?.[pz] ? 'placeholder="değiştirmek için yazın"' : ''}></label>`).join('')}
      <label>Ortam<select name="ortam"><option value="test">Test</option><option value="canli" ${p.digerBaglantilar?.[pz]?.ortam === 'canli' ? 'selected' : ''}>Canlı</option></select></label>
      <div><button class="btn pri" type="submit">Kaydet ve dene</button>${p.digerBaglantilar?.[pz]?.acik ? ` <button class="btn" type="button" data-py-kapat-baglanti="${pz}">Bağlantıyı kapat</button>` : ''}</div></form>
      <p class="sub">${PY_NEREDE[pz]} Anahtarlar bu bilgisayarın şifre kasasında saklanır.</p>`;
  return `<div class="magazalar">${Object.keys(PY_ADI).map(kart).join('')}</div>
    ${Object.keys(PY_ADI).map(pz => `<details class="card kanal-ayar" id="py-${pz}" hidden><summary><b>${PY_ADI[pz][0]} bağlantısı</b></summary>${form(pz)}</details>`).join('')}`;
}
$('#sayfa').addEventListener('submit', async e => {
  const pz = e.target.dataset?.pyBaglanti; if (!pz) return;
  e.preventDefault();
  const d = e.target.querySelector('[type=submit]'); d.disabled = true;
  try { const r = await api(`/pazaryeri/${pz}/baglanti`, Object.fromEntries(new FormData(e.target))); PY.not = `${PY_ADI[pz][0]}: ${r.mesaj ?? (r.basarili ? 'bağlandı' : 'bağlanamadı')}`; PY.son = 0; await git('pazaryeri'); }
  catch (er) { d.disabled = false; pyHata(er.message); }
});
$('#sayfa').addEventListener('click', async e => {
  const k = e.target.closest('[data-py-kapat-baglanti]');
  if (k) { try { await api(`/pazaryeri/${k.dataset.pyKapatBaglanti}/baglanti`, { kapat: true }); await git('pazaryeri'); } catch (er) { pyHata(er.message); } return; }
  const f = e.target.closest('[data-py-faturalandir]'); if (!f) return;
  f.disabled = true;
  try {
    const t = await api(`/pazaryeri/taslak?paket=${encodeURIComponent(f.dataset.pyFaturalandir)}`);
    FATURA.tur = 'satis'; FATURA.kesim = false;
    FATURA.siparis = { paketId: t.paketId, pazaryeri: t.pazaryeri, siparisNo: t.siparisNo, alici: t.alici, uyarilar: t.uyarilar, tutar: t.tutar };
    await git('faturalar');
    await faturaKesimAc({ kalemler: t.kalemler, not: t.not });
  } catch (er) { f.disabled = false; pyHata(er.message); }
});

// ── Personel & Bordro ──
// ── Bordro: ay seçici, puantaj, personel alanları, çıktılar (kullanıcı 24 Ara "eksikleri bul") ──
// Ay seçici: <input type="month"> Safari/WebKit'te (macOS masaüstü kabuğu) düz metin kutusu olarak görünüyor; liste her yerde aynı.
function aySecici(id, deger) {
  const aylar = ayListesi(BUGUN || new Date().toISOString().slice(0, 10), 24, 1);
  if (deger && !aylar.includes(deger)) aylar.unshift(deger);
  return `<select id="${id}" class="ay-secici">${aylar.slice().reverse().map(a => `<option value="${a}" ${a === deger ? 'selected' : ''}>${ayYaz(a)}</option>`).join('')}</select>`;
}
const EKSIK_GUN_NEDENI = [['', '—'], ['1', '01 İstirahat (rapor)'], ['3', '03 Disiplin cezası'], ['4', '04 Gözaltı'], ['5', '05 Tutukluluk'], ['6', '06 Kısmi istihdam'], ['7', '07 Puantaj kayıtları'], ['8', '08 Grev'], ['9', '09 Lokavt'],
  ['10', '10 Genel hayatı etkileyen olaylar'], ['11', '11 Doğal afet'], ['12', '12 Birden fazla neden'], ['13', '13 Diğer'], ['15', '15 Devamsızlık'], ['16', '16 Fesih tarihinde çalışmamış'], ['18', '18 Kısa çalışma ödeneği'], ['19', '19 Ücretsiz doğum izni'], ['20', '20 Ücretsiz yol izni'], ['21', '21 Diğer ücretsiz izin']];
function puantajKarti(b) {
  const aktif = b.satirlar; if (!aktif.length) return '';
  const e = BORDRO.ekler ?? {};
  const g = (kod, ad, ph = '', w = 7) => `<input name="${ad}" data-pj="${esc(kod)}" value="${esc(e[kod]?.[ad] ?? '')}" placeholder="${ph}" size="${w}" inputmode="decimal">`;
  return `<details class="card puantaj" ${Object.keys(e).length ? 'open' : ''} style="margin-bottom:14px"><summary><b>Bu ayın puantajı</b> <span class="sub">çalışılan gün, eksik gün nedeni, prim, fazla mesai, nakit yemek, avans kesintisi</span></summary>
    <div class="tbl-wrap"><table class="puantaj-tablo"><thead><tr><th>Personel</th><th class="r" title="30 üzerinden; boşsa giriş/çıkış ve kayıtlı izinlerden">Gün</th><th>Eksik gün nedeni</th><th class="r">Prim / ikramiye</th><th class="r" title="%50 zamlı, haftalık 45 saati aşan">Fazla mesai (saat)</th><th class="r" title="%25 zamlı fazla süre">Fazla süre (saat)</th><th class="r" title="Genel tatilde çalışılan gün; her gün için bir günlük ilave ücret">Genel tatil (gün)</th><th class="r">Nakit yemek</th><th class="r" title="Boşsa açık avansın tamamı düşülür; 0 yazarsanız bu ay düşülmez">Avans kesintisi</th></tr></thead><tbody>
    ${aktif.map(r => `<tr><td>${esc(r.ad)}${r.eksikGunNedeni ? ` <small class="sub">(${esc(r.gun)} gün)</small>` : ''}</td><td class="r">${g(r.personel, 'gun', String(r.gun ?? 30), 3)}</td>
      <td><select name="eksikGunNedeni" data-pj="${esc(r.personel)}">${EKSIK_GUN_NEDENI.map(([k, a]) => `<option value="${k}" ${(e[r.personel]?.eksikGunNedeni ?? r.eksikGunNedeni ?? '') === k ? 'selected' : ''}>${esc(a)}</option>`).join('')}</select></td>
      <td class="r">${g(r.personel, 'ek', '0,00', 9)}</td><td class="r">${g(r.personel, 'fazlaMesaiSaat', '0', 4)}</td><td class="r">${g(r.personel, 'fazlaSureSaat', '0', 4)}</td><td class="r">${g(r.personel, 'genelTatilGunu', '0', 3)}</td><td class="r">${g(r.personel, 'yemekNakit', '0,00', 8)}</td><td class="r">${g(r.personel, 'avansKesintisi', 'hepsi', 8)}</td></tr>`).join('')}
    </tbody></table></div><button class="btn sm pri" data-puantaj-hesapla>Yeniden hesapla</button> <button class="btn sm" data-puantaj-sifirla>Temizle</button>
    <span class="sub">Kayıtlı izinler ve rapor günleri gün sütunu boşsa kendiliğinden düşülür. Kesinleştirirken bu değerler kullanılır.</span></details>`;
}
const kesintiToplam = r => ['bes', 'icra', 'avans'].reduce((t, k) => t + BigInt(r[k] ?? 0), 0n);
const kesintiAciklama = r => [['bes', 'BES'], ['icra', 'İcra'], ['avans', 'Avans']].filter(([k]) => r[k] && BigInt(r[k])).map(([k, a]) => `${a} ${tl(r[k])}`).join(' · ');
function personelAlanlari(p, guncelle = false) {
  return `${guncelle ? '' : ''}<label>Doğum tarihi<input name="dogumTarihi" type="date" value="${esc(p.dogumTarihi ?? '')}"></label>
    <label>Cinsiyet<select name="cinsiyet"><option value="">Belirtilmedi</option><option value="K"${p.cinsiyet === 'K' ? ' selected' : ''}>Kadın</option><option value="E"${p.cinsiyet === 'E' ? ' selected' : ''}>Erkek</option></select></label>
    <label>Uyruk<input name="uyruk" value="${esc(p.uyruk ?? '')}" placeholder="T.C. (yabancıysa ülke)"></label><label>Telefon<input name="telefon" value="${esc(p.telefon ?? '')}" inputmode="tel" placeholder="05xx xxx xx xx"></label>
    <label class="tam">Adres<input name="adres" value="${esc(p.adres ?? '')}"></label><label>IBAN (maaş ödemesi)<input name="iban" value="${esc(p.iban ?? '')}" placeholder="TR00 0000 0000 0000 0000 0000 00" maxlength="34"></label>`;
}
function personelIsAlanlari(p) {
  return `<label>Görevi<input name="gorevAdi" value="${esc(p.gorevAdi ?? '')}" placeholder="Örn. Barista"></label><label>Departman<input name="departman" value="${esc(p.departman ?? '')}" placeholder="Örn. Mutfak"></label>
    <label>Sözleşme türü<select name="sozlesme">${[['belirsiz', 'Belirsiz süreli (tam zamanlı)'], ['belirli', 'Belirli süreli'], ['kismi', 'Kısmi süreli (yarı zamanlı)']].map(([k, a]) => `<option value="${k}" ${(p.sozlesme ?? 'belirsiz') === k ? 'selected' : ''}>${a}</option>`).join('')}</select></label>
    <label>Meslek kodu (İŞKUR)<input name="meslekKodu" value="${esc(p.meslekKodu ?? '')}" placeholder="5223.08"></label>`;
}
function personelBordroAlanlari(p) {
  const ic = p.icra ?? {};
  return `<fieldset><legend>Bordroyu etkileyenler</legend><div class="grid two">
    <label>Engellilik<select name="engellilikDerecesi"><option value="">Yok</option>${[[1, '1. derece (%80 ve üstü) · aylık 12.000 TL indirim'], [2, '2. derece (%60-79) · 7.000 TL'], [3, '3. derece (%40-59) · 3.000 TL']].map(([k, a]) => `<option value="${k}" ${p.engellilikDerecesi == k ? 'selected' : ''}>${a}</option>`).join('')}</select></label>
    <label><span><input type="checkbox" name="emekli" ${p.emekli ? 'checked' : ''}> Emekli, çalışmaya devam ediyor (SGDP · belge türü 02)</span></label>
    <label><span><input type="checkbox" name="bes" ${p.bes ? 'checked' : ''}> BES otomatik katılım (prime esas kazancın %3'ü kesilir; cayarsa kaldırın)</span></label>
    <label><span><input type="checkbox" name="imalat" ${p.imalat ? 'checked' : ''}> İmalat sektöründe (hazine indirimi 5 puan)</span></label>
    <label>Devreden kümülatif matrah (yıl içinde başka programdan geçişte)<span class="ikili-alan"><input name="devirMatrah" inputmode="decimal" placeholder="0,00" value="${p.kumulatifDevir ? esc(tl(p.kumulatifDevir.matrah).replace(/\s?₺/, '')) : ''}">${aySecici('', p.kumulatifDevir?.donem ?? '').replace('<select id=""', '<select name="devirDonem" title="Devrin son ayı"')}</span></label></div>
    <details ${p.icra ? 'open' : ''}><summary>Maaş haczi (icra)</summary><div class="grid two">
      <label>İcra dairesi<input name="icraDaire" value="${esc(ic.daire ?? '')}" placeholder="İstanbul 5. İcra Dairesi"></label><label>Dosya no<input name="icraDosya" value="${esc(ic.dosyaNo ?? '')}" placeholder="2026/1234 E."></label>
      <label>Kalan borç<input name="icraKalan" inputmode="decimal" value="${ic.kalan !== undefined ? esc(tl(ic.kalan).replace(/\s?₺/, '')) : ''}" placeholder="0,00"></label><label>Kesinti oranı (netin %)<input name="icraOran" inputmode="numeric" value="${esc(ic.oran ?? 25)}" size="4"></label>
      <label><span><input type="checkbox" name="icraNafaka" ${ic.nafaka ? 'checked' : ''}> Nafaka borcu (dörtte bir sınırı yok)</span></label></div>
      <p class="sub">Haciz net ücretin en çok dörtte biridir (İİK 83); kesinti 336 hesabında toplanır, icra dairesine yatırılır.</p></details></fieldset>`;
}
function personelVerisi(v) {
  const o = {};
  for (const k of ['dogumTarihi', 'cinsiyet', 'uyruk', 'telefon', 'adres', 'iban', 'gorevAdi', 'departman', 'sozlesme', 'meslekKodu', 'ucretTuru']) if (v[k] !== undefined && String(v[k]).trim()) o[k] = String(v[k]).trim();
  if (o.ucretTuru === 'brut') delete o.ucretTuru;
  o.emekli = v.emekli === 'on'; o.bes = v.bes === 'on'; o.imalat = v.imalat === 'on';
  if (v.engellilikDerecesi) { o.engellilikDerecesi = Number(v.engellilikDerecesi); o.engelli = true; }
  if (v.devirMatrah && String(v.devirMatrah).trim()) { const m = kurusOku(v.devirMatrah); if (m === null || m === undefined) throw new Error('Devreden kümülatif matrah okunamadı'); if (!v.devirDonem) throw new Error('Devrin son ayını seçin'); o.kumulatifDevir = { donem: v.devirDonem, matrah: m }; }
  if (v.icraDaire && String(v.icraDaire).trim()) { const k = kurusOku(v.icraKalan); if (!k) throw new Error('İcra kalan borcu okunamadı'); o.icra = { daire: v.icraDaire.trim(), dosyaNo: String(v.icraDosya ?? '').trim(), kalan: k, oran: Number(v.icraOran || 25), nafaka: v.icraNafaka === 'on' }; }
  for (const k of ['devirMatrah', 'devirDonem', 'icraDaire', 'icraDosya', 'icraKalan', 'icraOran', 'icraNafaka']) delete v[k];
  return o;
}
function bordroCiktilari(b) {
  return `<div class="bordro-cikti"><b>Kesinleşti.</b> Şimdi:
    <button class="btn sm" data-bordro-cikti="pusula">Bordro pusulaları (PDF)</button>
    <button class="btn sm" data-bordro-cikti="banka">Banka ödeme listesi (Excel)</button>
    <button class="btn sm" data-bordro-cikti="fis">Muhasebe fişi · yevmiye ${esc(b.yevmiyeNo)}</button>
    <button class="btn sm" data-git="vergi">Muhtasar ve SGK bildirgesine git</button></div>`;
}
$('#sayfa').addEventListener('click', async e => {
  if (e.target.closest('[data-puantaj-sifirla]')) { BORDRO.ekler = {}; return git('bordro'); }
  if (e.target.closest('[data-puantaj-hesapla]')) {
    const ek = {};
    for (const x of document.querySelectorAll('[data-pj]')) {
      const v = x.value.trim(); if (!v) continue;
      const k = x.dataset.pj; ek[k] ||= {};
      ek[k][x.name] = ['ek', 'yemekNakit', 'avansKesintisi'].includes(x.name) ? (v === '0' ? '0' : String(kurusOku(v) ?? v)) : v;
    }
    BORDRO.ekler = ek; return git('bordro').catch(er => { $('#bordroPanel').innerHTML = `<div class="err">${esc(er.message)}</div>`; });
  }
  const c = e.target.closest('[data-bordro-cikti]'); if (!c) return;
  const b = BORDRO.son, ad = kod => b.personel.find(p => p.kod === kod) ?? {};
  if (c.dataset.bordroCikti === 'banka') {
    const satir = b.satirlar.filter(r => BigInt(r.odenecek ?? r.net) > 0n).map(r => [r.ad, ad(r.personel).iban ?? '(IBAN eksik)', (Number(BigInt(r.odenecek ?? r.net)) / 100).toFixed(2).replace('.', ','), `${ayYaz(b.donem)} maaş`]);
    const eksik = satir.filter(x => x[1].startsWith('(')).length;
    dosyaIndir(`maas-odeme-${b.donem}.xlsx`, xlsxYaz({ sutunlar: ['Ad soyad', 'IBAN', 'Tutar (TL)', 'Açıklama'], satirlar: satir }), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    if (eksik) bilgiSatir(`${eksik} çalışanın IBAN'ı eksik; Bilgiler'den girin`);
    return;
  }
  if (c.dataset.bordroCikti === 'fis') { await git('bakiyeler'); return bilgiSatir(`Bordro fişi yevmiye ${b.yevmiyeNo}: 770 borç; 335, 336, 360, 361 alacak`); }
  // Pusula: her çalışan için bir sayfa, yazdır penceresinden PDF
  const f = FIRMA_BILGI ?? (await api('/firma').then(r => r.firma).catch(() => ({}))) ?? {};
  const sat = (a, v, kalin) => `<tr><td>${a}</td><td class="r">${kalin ? '<b>' : ''}${tl(v ?? 0)}${kalin ? '</b>' : ''}</td></tr>`;
  const html = b.satirlar.map(r => `<section class="pusula"><h2>Ücret bordrosu · ${esc(ayYaz(b.donem))}</h2><p>${esc(f.unvan ?? '')}<br><b>${esc(r.ad)}</b> · ${esc(ad(r.personel).tckn ?? '')} · ${esc(r.gun ?? 30)} gün</p>
    <table>${sat('Brüt ücret', r.brut)}${r.prim ? sat('Prim / fazla mesai', r.prim) : ''}${sat('SGK işçi payı', r.sgkIsci)}${sat('İşsizlik işçi payı', r.issizlikIsci)}${r.engellilikIndirimi ? sat('Engellilik indirimi (matrahtan)', r.engellilikIndirimi) : ''}${sat('Gelir vergisi matrahı', r.gvMatrahi)}${sat('Gelir vergisi', r.gv)}${sat('Damga vergisi', r.damga)}${sat('Net ücret', r.net, true)}
    ${r.bes ? sat('BES kesintisi', r.bes) : ''}${r.icra ? sat('İcra kesintisi', r.icra) : ''}${r.avans ? sat('Avans mahsubu', r.avans) : ''}${sat('Ödenecek', r.odenecek ?? r.net, true)}${sat('Kümülatif GV matrahı', r.yeniKumulatifMatrah)}</table>
    <p class="imza">Tahakkuku yapılan ücretimi aldım. &nbsp; İmza: ____________________</p></section>`).join('');
  const w = document.createElement('iframe'); w.style.display = 'none'; document.body.append(w);
  w.contentDocument.write(`<!doctype html><html><head><meta charset="utf-8"><title>Bordro ${esc(b.donem)}</title><style>body{font:12px system-ui,sans-serif}.pusula{page-break-after:always;max-width:520px}table{width:100%;border-collapse:collapse}td{padding:3px 0;border-bottom:1px solid #ddd}.r{text-align:right}.imza{margin-top:28px}</style></head><body>${html}</body></html>`);
  w.contentDocument.close(); setTimeout(() => { w.contentWindow.print(); setTimeout(() => w.remove(), 2000); }, 200);
});
// İzin ve avans; kıdem / ihbar
$('#sayfa').addEventListener('click', async e => {
  const pa = e.target.closest('[data-personel-ayrinti]');
  if (pa) {
    const p = BORDRO.son.personel.find(x => x.kod === pa.dataset.personelAyrinti);
    try {
      const [d, h] = await Promise.all([api(`/personel/ayrinti?kod=${encodeURIComponent(p.kod)}`), api('/kasa-banka').catch(() => [])]);
      const TUR = { yillik: 'Yıllık izin', mazeret: 'Mazeret izni', ucretsiz: 'Ücretsiz izin', rapor: 'Rapor (istirahat)', 'dogum-ucretsiz': 'Ücretsiz doğum izni', 'yol-ucretsiz': 'Ücretsiz yol izni', devamsizlik: 'Devamsızlık' };
      $('#bordroPanel').innerHTML = `<div class="card" style="margin-bottom:14px"><h2>${esc(p.ad)} · izin ve avans</h2><div class="grid two">
        <div><h3>Yıllık izin</h3><p><b>${esc(d.izinHakki.kalan)}</b> gün kaldı <span class="sub">(${esc(d.izinHakki.kazanilan)} kazanıldı, ${esc(d.izinHakki.kullanilan)} kullanıldı${d.izinHakki.sonrakiHak ? `; sonraki hak ${tarih(d.izinHakki.sonrakiHak)}` : ''})</span></p>
          <table class="sade"><tbody>${d.izinler.length ? d.izinler.map(i => `<tr><td>${esc(TUR[i.tur] ?? i.tur)}</td><td class="num">${tarih(i.baslangic)} – ${tarih(i.bitis)}</td><td class="r">${i.tur === 'yillik' ? `${i.isGunu} iş günü` : `${i.takvimGunu} gün`}</td><td><button class="link" data-izin-sil="${i.no}">Sil</button></td></tr>`).join('') : '<tr><td class="empty">Kayıtlı izin yok</td></tr>'}</tbody></table>
          <form id="izinFormu" class="grid two" style="margin-top:8px"><input type="hidden" name="personel" value="${esc(p.kod)}">
            <label>Tür<select name="tur">${Object.entries(TUR).map(([k, a]) => `<option value="${k}">${a}</option>`).join('')}</select></label><label>Açıklama<input name="aciklama"></label>
            <label>Başlangıç<input type="date" name="baslangic" required></label><label>Bitiş<input type="date" name="bitis" required></label><div><button class="btn sm pri">İzni kaydet</button></div></form>
          <p class="sub">Ücretsiz izin, rapor ve devamsızlık o ayın bordrosunda gün düşürür ve eksik gün nedeniyle bildirilir.</p></div>
        <div><h3>Avans</h3><table class="sade"><tbody>${d.avanslar.length ? d.avanslar.map(a => `<tr><td class="num">${tarih(a.tarih)}</td><td class="r num">${tl(a.tutar)}</td><td class="r num">${BigInt(a.kalan) ? `kalan ${tl(a.kalan)}` : 'mahsup edildi'}</td></tr>`).join('') : '<tr><td class="empty">Avans yok</td></tr>'}</tbody></table>
          <form id="avansFormu" class="grid two" style="margin-top:8px"><input type="hidden" name="personel" value="${esc(p.kod)}">
            <label>Tarih<input type="date" name="tarih" value="${esc(BUGUN)}" required></label><label>Tutar<input name="tutar" inputmode="decimal" placeholder="0,00" required></label>
            <label>Ödendiği hesap<select name="odemeHesabi">${(h ?? []).map(x => `<option value="${esc(x.hesap)}">${esc(x.ad)} (${esc(x.hesap)})</option>`).join('')}</select></label><div><button class="btn sm pri">Avansı kaydet</button></div></form>
          <p class="sub">Avans 196 hesabına yazılır; ay sonu bordroda netten düşülür (puantajdaki "Avans kesintisi" ile sınırlanabilir).</p></div></div>
        <button type="button" class="btn" data-bordro-kapat>Kapat</button><div class="err" id="bordroHata" hidden></div></div>`;
      $('#bordroPanel').dataset.kod = p.kod;
    } catch (er) { $('#bordroPanel').innerHTML = `<div class="err">${esc(er.message)}</div>`; }
    return;
  }
  const iz = e.target.closest('[data-izin-sil]');
  if (iz) { try { await api('/izin/sil', { no: Number(iz.dataset.izinSil) }); document.querySelector(`[data-personel-ayrinti="${$('#bordroPanel').dataset.kod}"]`)?.click(); } catch (er) { const x = $('#bordroHata'); x.hidden = false; x.textContent = er.message; } return; }
  const tz = e.target.closest('[data-tazminat]');
  if (tz) {
    const p = BORDRO.son.personel.find(x => x.kod === tz.dataset.tazminat);
    $('#bordroPanel').innerHTML = `<form class="card" id="tazminatFormu" style="margin-bottom:14px"><h2>${esc(p.ad)} · kıdem ve ihbar tazminatı</h2><input type="hidden" name="kod" value="${esc(p.kod)}">
      <p class="sub">Çıkış ${tarih(p.cikis)} · neden ${esc(p.cikisNedeni ?? '')} ${esc(BORDRO.son.cikisNedenleri?.[p.cikisNedeni] ?? '')}</p><div class="grid two">
      <label>Giydirilmiş brüt ücret (brüt + düzenli yemek, yol, ikramiye)<input name="giydirilmisBrut" inputmode="decimal" value="${esc(tl(p.brut).replace(/\s?₺/, ''))}" required></label>
      <label>Yılın kümülatif GV matrahı (ihbarın vergisi için)<input name="kumulatifMatrah" inputmode="decimal" placeholder="0,00"></label>
      <label><span><input type="checkbox" name="bildirimVerildi"> Bildirim süresine uyuldu (ihbar tazminatı yok)</span></label></div>
      <div id="tazminatSonuc"></div><button class="btn" type="button" data-tazminat-hesapla>Hesapla</button> <button class="btn pri" type="submit">Kaydet (fiş yazılır)</button> <button type="button" class="btn" data-bordro-kapat>Vazgeç</button><div class="err" id="bordroHata" hidden></div></form>`;
    return;
  }
  if (e.target.closest('[data-tazminat-hesapla]')) {
    const v = Object.fromEntries(new FormData($('#tazminatFormu')));
    try {
      const q = new URLSearchParams({ kod: v.kod, giydirilmisBrut: String(kurusOku(v.giydirilmisBrut)), ...(v.kumulatifMatrah ? { kumulatifMatrah: String(kurusOku(v.kumulatifMatrah)) } : {}), ...(v.bildirimVerildi ? { bildirimVerildi: 'true' } : {}) });
      const r = await api(`/tazminat?${q}`);
      $('#tazminatSonuc').innerHTML = `<table class="sade"><tbody><tr><td>Hizmet süresi</td><td class="r">${esc(r.sure.yil)} yıl ${esc(r.sure.ay)} ay ${esc(r.sure.gun)} gün</td></tr>
        <tr><td>Kıdem tazminatı ${r.kidem.hak ? '' : `<small class="sub">(${esc(r.kidem.gerekce)})</small>`}</td><td class="r num">${tl(r.kidem.brut)} brüt · <b>${tl(r.kidem.net)}</b> net${r.kidem.tavanUygulandi ? ' <small>tavan</small>' : ''}</td></tr>
        <tr><td>İhbar tazminatı ${r.ihbar.hak ? `<small class="sub">(${esc(r.ihbar.hafta)} hafta)</small>` : `<small class="sub">(${esc(r.ihbar.gerekce)})</small>`}</td><td class="r num">${tl(r.ihbar.brut)} brüt · <b>${tl(r.ihbar.net)}</b> net</td></tr>
        <tr><td><b>Toplam net</b></td><td class="r num"><b>${tl(r.toplamNet)}</b></td></tr></tbody></table>${r.uyarilar.length ? `<p class="sub">${r.uyarilar.map(esc).join('<br>')}</p>` : ''}`;
    } catch (er) { $('#tazminatSonuc').innerHTML = `<div class="err">${esc(er.message)}</div>`; }
  }
});
$('#sayfa').addEventListener('submit', async e => {
  const id = e.target.id; if (!['izinFormu', 'avansFormu', 'tazminatFormu'].includes(id)) return;
  e.preventDefault();
  const v = Object.fromEntries(new FormData(e.target)), hata = m => { const x = $('#bordroHata'); x.hidden = false; x.textContent = m; };
  try {
    if (id === 'izinFormu') { const r = await api('/izin', v); if (r.uyarilar?.length) bilgiSatir(r.uyarilar.join(' · ')); document.querySelector(`[data-personel-ayrinti="${v.personel}"]`)?.click(); }
    if (id === 'avansFormu') { const t = kurusOku(v.tutar); if (!t) return hata('Tutar okunamadı'); const r = await api('/avans', { ...v, tutar: t }); bilgiSatir(`Avans yevmiye ${r.yevmiyeNo} ile kaydedildi`); document.querySelector(`[data-personel-ayrinti="${v.personel}"]`)?.click(); }
    if (id === 'tazminatFormu') { const r = await api('/tazminat', { kod: v.kod, giydirilmisBrut: kurusOku(v.giydirilmisBrut), ...(v.kumulatifMatrah ? { kumulatifMatrah: kurusOku(v.kumulatifMatrah) } : {}), bildirimVerildi: !!v.bildirimVerildi }); bilgiSatir(`Tazminat kaydedildi${r.yevmiyeNo ? ` · yevmiye ${r.yevmiyeNo}` : ''}; toplam net ${tl(r.toplamNet)}`); await git('bordro'); }
  } catch (er) { hata(er.message); }
});

$('#sayfa').addEventListener('change', e => { if (e.target.id === 'bordroDonem' && e.target.value) { BORDRO.donem = e.target.value; BORDRO.ekler = {}; git('bordro'); } });
$('#sayfa').addEventListener('click', async e => {
  if (e.target.closest('[data-personel-yeni]')) {
    $('#bordroPanel').innerHTML = `<form class="card" id="personelFormu" style="margin-bottom:14px"><h2>Personel ekle</h2>
      <fieldset><legend>Kimlik</legend><div class="grid two">
      <label>Ad soyad<input name="ad" required></label><label>T.C. kimlik no<input name="tckn" inputmode="numeric" maxlength="11" required></label>
      ${personelAlanlari({})}</div></fieldset>
      <fieldset><legend>İş ve ücret</legend><div class="grid two">
      <label>İşe giriş<input name="giris" type="date" value="${esc(BUGUN)}" required></label>
      <label>Aylık ücret<span class="ikili-alan"><input name="brut" inputmode="decimal" placeholder="0,00" required><select name="ucretTuru"><option value="brut">brüt</option><option value="net">net (brütü program bulur)</option></select></span></label>
      ${personelIsAlanlari({})}</div></fieldset>
      ${personelBordroAlanlari({})}
      <p class="sub">Kimlik numarası ve IBAN kişisel veridir; ekranlarda maskeli görünür.</p>
      <button class="btn pri" type="submit">Ekle</button> <button type="button" class="btn" data-bordro-kapat>Vazgeç</button><div class="err" id="bordroHata" hidden></div></form>`;
    return;
  }
  if (e.target.closest('[data-bordro-kapat]')) { $('#bordroPanel').innerHTML = ''; return; }
  if (e.target.closest('[data-tesvik]')) {
    try {
      const r = await api(`/bordro/tesvik?donem=${BORDRO.donem}`);
      const DUR = { uygun: ['Uygun', 'p-ok'], 'uygun-degil': ['Uygun değil', 'p-ink'], belirsiz: ['Bilgi eksik', 'p-warn'] };
      $('#bordroPanel').innerHTML = `<div class="card" style="margin-bottom:14px"><h2>${esc(r.donem)} · SGK teşvik önerisi</h2>
        <p class="sub">Tutarlar işverene bu ayki tahmini prim indirimidir. Teşviki muhtasar ve prim hizmet beyannamesinde seçilen kanun kodu belirler; kesin tutarı SGK hesaplar, son kararı mali müşaviriniz verir.</p>
        ${r.kisiler.length ? r.kisiler.map(k => `<div style="margin:10px 0"><b>${esc(k.ad)}</b> · şu an ${esc(k.secili)}, önerilen <b>${esc(k.oneri)}</b>${k.ekKazanc ? ` <span class="pill p-ok">ayda ${tl(k.ekKazanc)} fazla indirim</span>` : ''}
          ${k.secenekler.map(s => `<div class="row"><div>${esc(s.kanun)} · ${esc(s.ad)}<small>${esc([...s.gerekce, ...s.eksik.map(x => 'Eksik bilgi: ' + x)].join(' · '))}${s.bitis ? ` · bitiş ${tarih(s.bitis)}` : ''}</small></div><span class="num">${s.aylikEtki ? tl(s.aylikEtki) : '–'}</span> <span class="pill ${DUR[s.durum][1]}">${DUR[s.durum][0]}</span></div>`).join('')}</div>`).join('') : '<div class="empty">Bu ayda çalışan yok.</div>'}
        <div class="row"><div>Asgari ücret desteği<small>${esc(r.asgariUcret.gerekce.join(' · '))}</small></div><span class="num">${r.asgariUcret.tutar ? tl(r.asgariUcret.tutar) : '–'}</span></div>
        <p class="sub"><b>Tüm teşviklerin ortak şartları:</b><br>${r.ortakSartlar.map(esc).join('<br>')}</p>
        ${r.sorular.length ? `<p class="sub"><b>Netleştirilecekler:</b><br>${r.sorular.map(esc).join('<br>')}</p>` : ''}
        <p class="sub">Önerilen kodu uygulamak için çalışanın "Bilgiler" ekranında kanun kodunu değiştirin.</p><button type="button" class="btn" data-bordro-kapat>Kapat</button></div>`;
    } catch (er) { $('#bordroPanel').innerHTML = `<div class="err" style="margin-bottom:14px">${esc(er.message)}</div>`; }
    return;
  }
  const sb = e.target.closest('[data-sgk-bilgi]');
  if (sb) {
    const p = BORDRO.son.personel.find(x => x.kod === sb.dataset.sgkBilgi);
    $('#bordroPanel').innerHTML = `<form class="card" id="sgkBilgiFormu" style="margin-bottom:14px"><h2>${esc(p.ad)} · SGK bilgileri</h2><input type="hidden" name="kod" value="${esc(p.kod)}"><div class="grid two">
      <label>Soyadı (birden çok kelimeyse)<input name="soyad" value="${esc(p.soyad ?? '')}"></label><label>Meslek kodu (İŞKUR, 9999.99)<input name="meslekKodu" value="${esc(p.meslekKodu ?? '')}" placeholder="5223.08"></label>
      <label>Belge türü<input name="belgeTuru" value="${esc(p.belgeTuru)}" maxlength="2"></label><label>Kanun (teşvik) kodu<input name="kanun" value="${esc(p.kanun)}" maxlength="5"></label>
      <label>Öğrenim (0 bilinmiyor … 7 doktora)<input name="ogrenim" inputmode="numeric"></label><label>Görev (1 işveren/vekili, 2 işçi, 5 çırak/stajyer, 6 diğer)<input name="gorev" inputmode="numeric"></label></div>
      <h2 style="margin-top:12px">Kimlik, iletişim ve iş</h2><div class="grid two">${personelAlanlari(p, true)}${personelIsAlanlari(p)}</div>
      ${personelBordroAlanlari(p)}
      <h2 style="margin-top:12px">Teşvik için</h2><p class="sub">Bu bilgilerle program hangi SGK teşvikinin uygun olduğunu hesaplar. Bilmediğiniz alanı boş bırakın; o zaman teşvik önerilmez, sorulur.</p><div class="grid two">
            <label>Mesleki belge<select name="meslekiBelge"><option value="">Yok / bilinmiyor</option><option value="yeterlik"${p.meslekiBelge === 'yeterlik' ? ' selected' : ''}>Mesleki yeterlik belgesi</option><option value="teknik"${p.meslekiBelge === 'teknik' ? ' selected' : ''}>Meslek lisesi / meslek yüksekokulu</option></select></label>
      ${[['issizAltiAy', 'İşe girmeden önceki 6 ay işsiz miydi?'], ['iskurKayitli', 'İŞKUR\'a kayıtlı işsiz miydi?'], ['tesvik6111Kullanildi', 'Daha önce 6111 teşvikinden yararlandı mı?'], ['ilaveIstihdam', 'İşe alındığında çalışan sayısı arttı mı? (program geçmiş bordrolardan kendisi de bakar)']].map(([k, a]) => `<label>${a}<select name="${k}"><option value="">Bilinmiyor</option><option value="evet"${p[k] === true ? ' selected' : ''}>Evet</option><option value="hayir"${p[k] === false ? ' selected' : ''}>Hayır</option></select></label>`).join('')}</div>
      <p class="sub">Belge türü çoğunlukla 01 (tüm sigorta kolları); emekli çalışan için 02. Kanun kodu 05510 beş puanlık hazine indirimidir; başka teşvikten yararlanılıyorsa mali müşaviriniz değiştirir.</p>
      <button class="btn pri" type="submit">Kaydet</button> <button type="button" class="btn" data-bordro-kapat>Vazgeç</button><div class="err" id="bordroHata" hidden></div></form>`;
    return;
  }
  const sc = e.target.closest('[data-sgk-cikis]');
  if (sc) {
    const p = BORDRO.son.personel.find(x => x.kod === sc.dataset.sgkCikis);
    $('#bordroPanel').innerHTML = `<form class="card" id="sgkCikisFormu" style="margin-bottom:14px"><h2>${esc(p.ad)} · işten çıkış</h2><input type="hidden" name="kod" value="${esc(p.kod)}"><div class="grid two">
      <label>Çıkış tarihi (son çalıştığı gün)<input name="tarih" type="date" value="${esc(BUGUN)}" required></label>
      <label>Ayrılış nedeni<select name="neden">${Object.entries(BORDRO.son.cikisNedenleri).map(([k, a]) => `<option value="${esc(k)}">${esc(k)} · ${esc(a)}</option>`).join('')}</select></label></div>
      <p class="sub">Çıkış bildirgesi 10 gün içinde SGK'ya verilir. Ayrılış nedeni işsizlik ödeneğini etkiler; emin değilseniz mali müşavirinize sorun.</p>
      <button class="btn pri" type="submit">Çıkışı kaydet</button> <button type="button" class="btn" data-bordro-kapat>Vazgeç</button><div class="err" id="bordroHata" hidden></div></form>`;
    return;
  }
  const bd = e.target.closest('[data-sgk-bildirge]');
  if (bd) {
    try {
      const r = await api(`/bordro/sgk-bildirge?tur=${bd.dataset.sgkBildirge}&kod=${encodeURIComponent(bd.dataset.kod)}`);
      const url = URL.createObjectURL(new Blob([r.xml], { type: 'application/xml' }));
      $('#bordroPanel').innerHTML = `<div class="card" style="margin-bottom:14px"><h2>SGK ${bd.dataset.sgkBildirge === 'giris' ? 'işe giriş' : 'işten ayrılış'} bildirgesi</h2>
        <p class="sub">Dosyayı uyg.sgk.gov.tr/SgkTescil4a adresinde "Toplu işe giriş / işten ayrılış" bölümüne yükleyin. Son gün: ${r.sonGun.map(x => tarih(x.sonGun)).join(', ')}.</p>
        ${r.uyarilar.length ? `<p class="sub">${r.uyarilar.map(esc).join('<br>')}</p>` : ''}
        <a class="btn" href="${url}" download="${esc(r.dosyaAdi)}">Dosyayı indir (${esc(r.dosyaAdi)})</a> <button type="button" class="btn" data-bordro-kapat>Kapat</button></div>`;
    } catch (er) { $('#bordroPanel').innerHTML = `<div class="err" style="margin-bottom:14px">${esc(er.message)}</div>`; }
    return;
  }
  const k = e.target.closest('[data-bordro-kaydet]');
  if (k) {
    k.disabled = true;
    try { await api('/bordro', { donem: BORDRO.donem, ekler: BORDRO.ekler ?? {} }); BORDRO.ekler = {}; await git('bordro'); }
    catch (er) { $('#bordroPanel').innerHTML = `<div class="err" style="margin-bottom:14px">${esc(er.message)}</div>`; k.disabled = false; }
  }
});
$('#sayfa').addEventListener('submit', async e => {
  if (e.target.id === 'personelFormu') {
    e.preventDefault();
    const f = e.target, v = Object.fromEntries(new FormData(f));
    const hata = m => { const h = $('#bordroHata'); h.hidden = false; h.textContent = m; };
    const brut = kurusOku(v.brut); if (!brut) return hata('Brüt ücret okunamadı (örnek: 33.030,00)');
    const d = f.querySelector('[type=submit]'); d.disabled = true;
    try {
      const ucret = v.ucretTuru === 'net' ? (await api(`/bordro/netten-brute?net=${brut}&tarih=${v.giris}`)).brut : brut;
      await api('/personel', { ad: v.ad.trim(), tckn: v.tckn.trim(), giris: v.giris, brut: ucret, ...personelVerisi(v) }); await git('bordro');
    }
    catch (er) { hata(er.message); d.disabled = false; }
  }
  if (e.target.id === 'sgkBilgiFormu' || e.target.id === 'sgkCikisFormu') {
    e.preventDefault();
    const f = e.target, v = Object.fromEntries(new FormData(f));
    for (const [k, x] of Object.entries(v)) if (x === 'evet' || x === 'hayir') v[k] = x === 'evet'; else if (x === '' && ['issizAltiAy', 'iskurKayitli', 'tesvik6111Kullanildi', 'ilaveIstihdam'].includes(k)) delete v[k];
    if (f.id === 'sgkBilgiFormu') { try { Object.assign(v, personelVerisi(v)); } catch (er) { const h = $('#bordroHata'); h.hidden = false; h.textContent = er.message; return; } }
    const d = f.querySelector('[type=submit]'); d.disabled = true;
    try { await api(f.id === 'sgkBilgiFormu' ? '/personel/guncelle' : '/personel/cikis', v); await git('bordro'); }
    catch (er) { const h = $('#bordroHata'); h.hidden = false; h.textContent = er.message; d.disabled = false; }
  }
  if (e.target.id === 'nettenBruteFormu') {
    e.preventDefault();
    const net = kurusOku(new FormData(e.target).get('net'));
    const o = $('#nettenBruteSonuc');
    if (!net) { o.textContent = 'Tutar okunamadı'; return; }
    try { const r = await api(`/bordro/netten-brute?net=${net}&tarih=${BORDRO.donem.slice(0, 4)}-01-31`); o.innerHTML = `Brüt ücret: <b>${tl(r.brut)}</b>`; }
    catch (er) { o.textContent = er.message; }
  }
});

// ── Cari: ayrıntı, e-Fatura posta kutusu seçimi, yeni cari ve vergi numarası sorgusu ──
const CARI_TUR = { musteri: 'Müşteri', tedarikci: 'Tedarikçi', 'musteri-tedarikci': 'Müşteri ve tedarikçi' };
async function cariGoster(kod) {
  const c = await api(`/cari?kod=${encodeURIComponent(kod)}`);
  const satir = (ad, d) => (d ? `<div class="row"><div>${ad}</div><span>${d}</span></div>` : '');
  $('#cariPanel').innerHTML = `<div class="card" style="margin-bottom:14px"><h2>${esc(c.kod)} · ${esc(c.unvan)}</h2><div class="list">
    ${satir('Tür', esc(CARI_TUR[c.tur] ?? c.tur))}${satir(c.kisiselVeri ? 'T.C. kimlik no' : 'Vergi no', c.vergiNo ? `<span class="num">${esc(c.vergiNo)}</span>` : '')}${satir('Vergi dairesi', esc(c.vergiDairesi ?? ''))}
    ${satir('Adres', esc([c.adres, c.ilce, c.il].filter(Boolean).join(', ')))}${satir('E-posta', esc(c.eposta ?? ''))}${satir('Telefon', esc(c.telefon ?? ''))}${satir('Vade', c.vadeGun ? `${esc(c.vadeGun)} gün` : '')}${satir('Varsayılan tevkifat', c.tevkifatIsTuru ? esc(TEVKIFAT_ADI[c.tevkifatIsTuru] ?? c.tevkifatIsTuru) : '')}${satir('Belirlenmiş alıcı', c.belirlenmisAlici ? 'Evet' : '')}
    ${satir('Bakiye', `<span class="num">${tl(c.bakiye.net)}</span> <small>(alacak ${tl(c.bakiye.alacak)} · borç ${tl(c.bakiye.borc)})</small>`)}
    ${satir('Fatura türü', c.eFatura ? '<span class="pill p-ok">e-Fatura</span>' : '<span class="pill p-ink">e-Arşiv</span>')}
    ${c.eFatura ? satir('e-Fatura posta kutusu', c.ebelgeEtiketi ? `<span class="num">${esc(c.ebelgeEtiketi)}</span>` : '<small>Seçilmedi (tek kutu varsa o kullanılır)</small>') : ''}
  </div>
  ${c.eFatura && c.vergiNo && !c.kisiselVeri ? `<div id="postaKutusu" style="margin-top:10px"><button class="btn sm" data-posta-kutusu="${esc(c.kod)}" ${c.entegrator ? '' : 'disabled title="Entegratör bağlantısı yok"'}>GİB'den posta kutularını getir</button></div>` : ''}
  <button type="button" class="btn sm" data-cari-kapat style="margin-top:8px">Kapat</button><div class="err" id="cariHata" hidden></div></div>`;
}
const cariHata = m => { const h = $('#cariHata'); if (h) { h.hidden = !m; h.textContent = m ?? ''; } };
$('#sayfa').addEventListener('click', async e => {
  if (e.target.closest('[data-cari-kapat]')) { $('#cariPanel').innerHTML = ''; return; }
  if (e.target.closest('[data-cari-yeni]')) {
    SECENEK ??= await api('/fatura-secenekleri');
    $('#cariPanel').innerHTML = `<form class="card" id="cariFormu" style="margin-bottom:14px"><h2>Yeni cari</h2><div class="grid two">
      <label>Tür<select name="tur"><option value="musteri">Müşteri</option><option value="tedarikci">Tedarikçi</option><option value="musteri-tedarikci">Müşteri ve tedarikçi</option></select></label>
      <label>Vergi no ya da T.C. kimlik no<span class="row"><input name="vergiNo" inputmode="numeric" maxlength="11"> <button type="button" class="btn sm" data-vkn-sorgu>Sorgula</button></span><small id="vknSonuc" class="sub"></small></label>
      <label>Unvan ya da ad soyad<input name="unvan" required></label><label>Vergi dairesi<input name="vergiDairesi"></label>
      <label>İl<input name="il"></label><label>Adres<input name="adres"></label>
      <label>E-posta<input name="eposta" type="email"></label><label>Telefon<input name="telefon" inputmode="tel"></label>
      <label>Vade (gün)<input name="vadeGun" inputmode="numeric"></label><label><span><input type="checkbox" name="eFatura"> GİB e-Fatura kayıtlı kullanıcısı</span></label>
      <label>Satışlarda varsayılan tevkifat<select name="tevkifatIsTuru"><option value="">Yok</option>${SECENEK.tevkifat.map(t => `<option value="${t.kod}">${esc(TEVKIFAT_ADI[t.kod] ?? t.kod)} (${t.oran}/10)</option>`).join('')}</select><small class="sub">Bu cariye kesilen faturada kaleme kendiliğinden gelir, kalemde değiştirilebilir.</small></label>
      <label><span><input type="checkbox" name="belirlenmisAlici"> Belirlenmiş alıcı (kamu kurumu, belediye, banka…)</span></label></div>
      <button class="btn pri" type="submit">Kaydet</button> <button type="button" class="btn" data-cari-kapat>Vazgeç</button><div class="err" id="cariHata" hidden></div></form>`;
    return;
  }
  if (e.target.closest('[data-vkn-sorgu]')) {
    const f = $('#cariFormu'), no = f.vergiNo.value.trim(), o = $('#vknSonuc');
    try {
      const r = await api(`/vkn-sorgu?no=${encodeURIComponent(no)}`);
      if (r.unvan && !f.unvan.value) f.unvan.value = r.unvan;
      if (r.eFatura !== undefined) f.eFatura.checked = r.eFatura;
      o.textContent = [r.gecerli ? (r.tur === 'tckn' ? 'Geçerli T.C. kimlik no' : 'Geçerli vergi no') : 'Geçersiz numara', r.kaynak === 'entegrator' ? (r.eFatura ? 'e-Fatura kayıtlı' : 'e-Fatura kayıtlı değil') : '', r.mevcutCari ? `zaten kayıtlı: ${r.mevcutCari.unvan}` : '', r.uyari ?? ''].filter(Boolean).join(' · ');
    } catch (er) { o.textContent = er.message; }
    return;
  }
  const pk = e.target.closest('[data-posta-kutusu]');
  if (pk) {
    pk.disabled = true;
    try {
      const r = await api(`/cari/posta-kutulari?kod=${encodeURIComponent(pk.dataset.postaKutusu)}`);
      $('#postaKutusu').innerHTML = !r.kayitli ? '<div class="sub">Bu numara GİB e-Fatura listesinde yok; fatura e-Arşiv olarak kesilir.</div>'
        : `<form id="postaKutusuFormu" data-kod="${esc(pk.dataset.postaKutusu)}"><div class="sub">${r.secimGerekli ? 'Birden çok posta kutusu var; faturanın gideceğini seçin:' : 'Posta kutuları:'}</div>
          ${r.adaylar.map(a => `<label><input type="radio" name="etiket" value="${esc(a)}" ${a === r.kullanilacak ? 'checked' : ''}> <span class="num">${esc(a)}</span></label>`).join('')}
          <button class="btn sm">Seçimi kaydet</button></form>`;
    } catch (er) { cariHata(er.message); pk.disabled = false; }
    return;
  }
  const r = e.target.closest('[data-cari]'); if (r) { try { await cariGoster(r.dataset.cari); } catch (er) { $('#cariPanel').innerHTML = `<div class="err">${esc(er.message)}</div>`; } }
});
$('#sayfa').addEventListener('keydown', e => { const r = e.target.closest?.('[data-cari]'); if (r && e.key === 'Enter') r.click(); });
$('#sayfa').addEventListener('submit', async e => {
  if (e.target.id === 'cariFormu') {
    e.preventDefault();
    const f = e.target, v = Object.fromEntries([...new FormData(f)].map(([k, x]) => [k, String(x).trim()]).filter(([, x]) => x !== ''));
    const g = { ...v, eFatura: v.eFatura === 'on', belirlenmisAlici: v.belirlenmisAlici === 'on' };
    if (v.vadeGun) g.vadeGun = Number(v.vadeGun);
    const d = f.querySelector('[type=submit]'); d.disabled = true;
    try { const c = await api('/cari', g); await git('cariler'); await cariGoster(c.kod); }
    catch (er) { cariHata(er.message); d.disabled = false; }
  }
  if (e.target.id === 'postaKutusuFormu') {
    e.preventDefault();
    const f = e.target, etiket = new FormData(f).get('etiket');
    if (!etiket) return cariHata('Bir posta kutusu seçin');
    try { await api('/cari/posta-kutusu', { kod: f.dataset.kod, etiket }); await cariGoster(f.dataset.kod); }
    catch (er) { cariHata(er.message); }
  }
});

// ── Kasa & Banka: hesap ayrıntısı, tahsilat/ödeme, virman, ekstre yükleme ve hareket onayı ──
const KASA = { kod: '', bas: '', bit: '' };
const kasaHata = m => { const h = $('#kasaHata'); if (h) { h.hidden = !m; h.textContent = m ?? ''; } };
async function kasaGoster(kod) {
  KASA.kod = kod; KASA.bas ||= `${(BUGUN || new Date().toISOString()).slice(0, 7)}-01`; KASA.bit ||= (BUGUN || new Date().toISOString()).slice(0, 10);
  const r = await api(`/kasa-banka/hesap?kod=${encodeURIComponent(kod)}&bas=${KASA.bas}&bit=${KASA.bit}`), h = r.hesap, e = r.ekstre;
  const secenek = (sec) => r.karsiHesaplar.map(k => `<option value="${esc(k.kod)}" ${k.kod === sec ? 'selected' : ''}>${esc(k.kod)} ${esc(k.ad)}</option>`).join('');
  $('#kasaPanel').innerHTML = `<div class="card" style="margin-bottom:14px"><h2>${esc(h.ad)} <small class="sub">${esc(h.kod)} · ${esc(h.hesap)}${h.iban ? ` · ${esc(h.iban)}` : ''}</small></h2>
    ${h.paraBirimi === 'TRY' ? `<form id="kasaHareketFormu" class="grid two" style="margin-bottom:10px">
      <label>İşlem<select name="yon"><option value="giris">${h.tur === 'kasa' ? 'Tahsilat (kasaya giriş)' : 'Hesaba giriş'}</option><option value="cikis">${h.tur === 'kasa' ? 'Ödeme (kasadan çıkış)' : 'Hesaptan çıkış'}</option></select></label>
      <label>Tarih<input type="date" name="tarih" value="${esc(BUGUN)}" required></label>
      <label>Karşı hesap<select name="karsiHesap">${secenek()}</select></label><label>Tutar<input name="tutar" inputmode="decimal" placeholder="0,00" required></label>
      <label>Açıklama<input name="aciklama" required></label><div><button class="btn pri">Kaydet</button></div></form>` : '<p class="sub">Döviz hesabı: hareketler banka ekstresinden kurla onaylanır.</p>'}
    ${h.tur === 'banka' ? `<label class="btn sm" style="cursor:pointer">Banka ekstresi yükle (PDF, Excel, CSV, MT940, camt.053)<input type="file" id="ekstreDosya" accept=".pdf,.xlsx,.csv,.txt,.sta,.940,.xml" hidden></label>` : ''}
    <div class="err" id="kasaHata" hidden></div><div id="ekstreSonuc"></div>
    ${r.bekleyen.length ? `<h2 style="margin-top:14px">Onay bekleyen banka hareketleri (${r.bekleyen.length})</h2>
      <div class="tbl-wrap"><table><thead><tr><th>Tarih</th><th>Açıklama</th><th class="r">Tutar</th><th>Karşı hesap</th><th></th></tr></thead><tbody>
      ${r.bekleyen.map(x => `<tr><td class="num">${tarih(x.tarih)}</td><td>${esc(x.aciklama)}${x.olasiTekrar ? '<small class="down" style="display:block">Aynı gün aynı tutarda başka hareket var: tekrar olabilir, kontrol edin (gerekirse yok sayın)</small>' : ''}${x.oneriler[0] ? `<small class="sub" style="display:block">Öneri: ${esc(x.oneriler[0].gerekce)} (%${x.oneriler[0].guven})</small>` : ''}</td>
        <td class="r num ${BigInt(x.tutar) < 0n ? 'down' : ''}">${tl(x.tutar)}</td><td><select data-hareket-hesap="${esc(x.id)}">${x.oneriler[0] ? '' : '<option value="">Seçin</option>'}${secenek(x.oneriler[0]?.hesap)}</select></td>
        <td><button class="btn sm pri" data-hareket-onayla="${esc(x.id)}">Onayla</button> <button class="btn sm" data-hareket-yoksay="${esc(x.id)}">Yok say</button></td></tr>`).join('')}
      </tbody></table></div>
      ${r.bekleyen.some(x => x.oneriler[0]?.guven >= 90) ? '<button class="btn sm" data-hareket-toplu>Güçlü önerisi olanları toplu onayla (%90 ve üzeri)</button>' : ''}` : ''}
    <h2 style="margin-top:14px">Hareketler</h2>
    <div class="row" style="gap:8px;margin-bottom:6px"><label class="yan">Başlangıç <input type="date" id="kasaBas" value="${esc(r.bas)}"></label><label class="yan">Bitiş <input type="date" id="kasaBit" value="${esc(r.bit)}"></label></div>
    <div class="tbl-wrap"><table><thead><tr><th>Tarih</th><th>Yevmiye</th><th>Belge</th><th>Açıklama</th><th class="r">Giriş</th><th class="r">Çıkış</th><th class="r">Bakiye</th><th></th></tr></thead><tbody>
      <tr><td></td><td></td><td></td><td><i>Devreden</i></td><td></td><td></td><td class="r num">${tl(e.devir)}</td><td></td></tr>
      ${e.satirlar.map(x => `<tr ${x.iptal ? 'class="iptal" title="İptal edilmiş"' : ''}><td class="num">${tarih(x.tarih)}</td><td class="num">${x.yevmiyeNo}</td><td class="num">${esc(x.kaynakBelge ?? '')}</td><td>${esc(x.aciklama)}</td><td class="r num">${BigInt(x.borc) ? tl(x.borc) : ''}</td><td class="r num">${BigInt(x.alacak) ? tl(x.alacak) : ''}</td><td class="r num">${tl(x.bakiye)}</td><td>${x.iptal ? '' : `<button class="btn sm" data-fis-geri-al="${x.yevmiyeNo}" title="Fişi ters kayıtla iptal eder">Geri al</button>`}</td></tr>`).join('')}
      <tr><td></td><td></td><td></td><td><b>Toplam</b></td><td class="r num"><b>${tl(e.toplamBorc)}</b></td><td class="r num"><b>${tl(e.toplamAlacak)}</b></td><td class="r num"><b>${tl(e.bakiye)}</b></td></tr>
    </tbody></table></div>
    <button type="button" class="btn sm" data-kasa="kapat" style="margin-top:8px">Kapat</button></div>`;
}
$('#sayfa').addEventListener('click', async e => {
  const r = e.target.closest('[data-kasa-hesap]');
  if (r) { try { KASA.bas = ''; KASA.bit = ''; await kasaGoster(r.dataset.kasaHesap); } catch (er) { $('#kasaPanel').innerHTML = `<div class="err">${esc(er.message)}</div>`; } return; }
  const d = e.target.closest('[data-kasa]');
  if (d) {
    const p = $('#kasaPanel');
    if (d.dataset.kasa === 'kapat') { p.innerHTML = ''; return; }
    if (d.dataset.kasa === 'yeni') p.innerHTML = `<form class="card" id="kasaHesapFormu" style="margin-bottom:14px"><h2>Yeni kasa ya da banka hesabı</h2><div class="grid two">
      <label>Tür<select name="tur"><option value="banka">Banka</option><option value="kasa">Kasa</option></select></label><label>Hesap adı<input name="ad" required placeholder="Örn. Ziraat ticari"></label>
      <label>IBAN (banka için)<input name="iban" placeholder="TR.."></label><label>Para birimi<select name="paraBirimi"><option>TRY</option><option>USD</option><option>EUR</option><option>GBP</option></select></label>
      <label>Banka<input name="banka"></label><label>Şube<input name="sube"></label></div>
      <button class="btn pri">Aç</button> <button type="button" class="btn" data-kasa="kapat">Vazgeç</button><div class="err" id="kasaHata" hidden></div></form>`;
    if (d.dataset.kasa === 'virman') {
      const h = await api('/kasa-banka');
      const tlHesap = h.filter(x => x.paraBirimi === 'TRY').map(x => `<option value="${esc(x.kod)}">${esc(x.ad)} (${tl(x.bakiye)})</option>`).join('');
      p.innerHTML = `<form class="card" id="virmanFormu" style="margin-bottom:14px"><h2>Virman (kendi hesaplarınız arasında)</h2><div class="grid two">
        <label>Çıkan hesap<select name="cikisHesabi">${tlHesap}</select></label><label>Giren hesap<select name="girisHesabi">${tlHesap}</select></label>
        <label>Tarih<input type="date" name="tarih" value="${esc(BUGUN)}" required></label><label>Tutar<input name="tutar" inputmode="decimal" placeholder="0,00" required></label>
        <label>Açıklama<input name="aciklama" placeholder="Virman"></label></div>
        <p class="sub">Virman gelir ya da gider değildir. Döviz bozdurma için banka ekstresinden kurla onaylayın.</p>
        <button class="btn pri">Kaydet</button> <button type="button" class="btn" data-kasa="kapat">Vazgeç</button><div class="err" id="kasaHata" hidden></div></form>`;
    }
    return;
  }
  const o = e.target.closest('[data-hareket-onayla]');
  if (o) {
    const karsiHesap = $(`[data-hareket-hesap="${CSS.escape(o.dataset.hareketOnayla)}"]`).value;
    if (!karsiHesap) return kasaHata('Karşı hesap seçin');
    o.disabled = true;
    try { await api('/banka/hareket/onayla', { id: o.dataset.hareketOnayla, karsiHesap }); await kasaYenile(); }
    catch (er) { kasaHata(er.message); o.disabled = false; }
    return;
  }
  const ga = e.target.closest('[data-fis-geri-al]');
  if (ga) {
    ga.closest('tr').insertAdjacentHTML('afterend', `<tr><td colspan="8"><form id="fisGeriAlFormu" data-no="${esc(ga.dataset.fisGeriAl)}" class="row" style="gap:8px"><input type="date" name="tarih" value="${esc(BUGUN)}" required><input name="gerekce" required placeholder="Neden geri alınıyor? (örn. yanlış hesaba girildi)" style="flex:1"><button class="btn sm">Ters kayıtla geri al</button></form></td></tr>`);
    ga.disabled = true; return;
  }
  const y = e.target.closest('[data-hareket-yoksay]');
  if (y) {
    const tr = y.closest('tr');
    tr.insertAdjacentHTML('afterend', `<tr><td colspan="5"><form id="yokSayFormu" data-id="${esc(y.dataset.hareketYoksay)}" class="row" style="gap:8px"><input name="gerekce" required placeholder="Neden kayda gerek yok? (örn. zaten elle girildi)" style="flex:1"><button class="btn sm">Yok say</button></form></td></tr>`);
    y.disabled = true; return;
  }
  if (e.target.closest('[data-hareket-toplu]')) {
    const r = await api('/kasa-banka/hesap?kod=' + encodeURIComponent(KASA.kod) + `&bas=${KASA.bas}&bit=${KASA.bit}`);
    const idler = r.bekleyen.filter(x => x.oneriler[0]?.guven >= 90).map(x => x.id);
    try { const s = await api('/banka/hareket/toplu', { idler }); await kasaYenile(); if (s.hatalar.length) kasaHata(`${s.onaylanan} onaylandı; ${s.hatalar.length} hareket onaylanamadı: ${s.hatalar.map(h => h.hata).join('; ')}`); }
    catch (er) { kasaHata(er.message); }
  }
});
async function kasaYenile() { const kod = KASA.kod; await git('kasa'); await kasaGoster(kod); }
$('#sayfa').addEventListener('keydown', e => { const r = e.target.closest?.('[data-kasa-hesap]'); if (r && e.key === 'Enter') r.click(); });
$('#sayfa').addEventListener('change', async e => {
  if ((e.target.id === 'kasaBas' || e.target.id === 'kasaBit') && e.target.value) { KASA[e.target.id === 'kasaBas' ? 'bas' : 'bit'] = e.target.value; await kasaGoster(KASA.kod); return; }
  if (e.target.id !== 'ekstreDosya' || !e.target.files.length) return;
  const f = e.target.files[0];
  $('#ekstreSonuc').innerHTML = '<div class="empty">Ekstre okunuyor…</div>';
  try {
    const r = await api('/banka/ekstre-dosyasi', { hesapKodu: KASA.kod, dosyaAdi: f.name, veri: await dosyaBase64(f) });
    await kasaYenile();
    const uy = [...(r.ekstre.uyarilar ?? []), ...(r.uyarilar ?? []), ...r.hatalar];
    $('#ekstreSonuc').innerHTML = `<div class="list" style="margin-top:8px"><div class="row"><div>${r.eklenen.length} yeni hareket eklendi${r.tekrar ? `, ${r.tekrar} hareket daha önce yüklendiği için atlandı` : ''}<small>${esc(r.ekstre.banka ?? '')} ${esc(r.ekstre.bicim ?? '')}</small></div></div></div>${uy.length ? `<div class="err">${uy.map(esc).join('<br>')}</div>` : ''}`;
  } catch (er) { $('#ekstreSonuc').innerHTML = ''; kasaHata(er.message); }
});
$('#sayfa').addEventListener('submit', async e => {
  const f = e.target, v = Object.fromEntries(new FormData(f));
  if (!['kasaHesapFormu', 'virmanFormu', 'kasaHareketFormu', 'yokSayFormu', 'fisGeriAlFormu'].includes(f.id)) return;
  e.preventDefault();
  const d = f.querySelector('button'); d.disabled = true;
  try {
    if (f.id === 'kasaHesapFormu') { await api('/kasa-banka/hesap', v); await git('kasa'); return; }
    if (f.id === 'fisGeriAlFormu') { await api('/kasa-banka/geri-al', { yevmiyeNo: Number(f.dataset.no), tarih: v.tarih, gerekce: v.gerekce.trim() }); await kasaYenile(); return; }
    if (f.id === 'yokSayFormu') { await api('/banka/hareket/yok-say', { id: f.dataset.id, gerekce: v.gerekce.trim() }); await kasaYenile(); return; }
    const tutar = kurusOku(v.tutar); if (!tutar) throw new Error('Tutar okunamadı (örnek: 1.250,50)');
    if (f.id === 'virmanFormu') { await api('/kasa-banka/virman', { ...v, tutar }); await git('kasa'); return; }
    if (f.id === 'kasaHareketFormu') { await api('/kasa-banka/hareket', { ...v, hesapKodu: KASA.kod, tutar }); await kasaYenile(); }
  } catch (er) { kasaHata(er.message); d.disabled = false; }
});

// ── Ayarlar: firma, kullanıcılar, bulut, e-Belge, yapay zekâ bağlantısı, kurtarma anahtarı ──
const AYAR = { sekme: 'firma', mcpAnahtar: '' };
const AYAR_SEKMELER = [['firma', 'Firma'], ['kullanicilar', 'Kullanıcılar'], ['bulut', 'Bulut ve cihazlar'], ['ebelge', 'e-Belge'], ['muhur', 'Mali mühür'], ['yz', 'Yapay zekâ bağlantısı'], ['guvenlik', 'Kurtarma anahtarı']];
const HUKUKI = { sahis: 'Şahıs işletmesi', 'adi-ortaklik': 'Adi ortaklık', 'serbest-meslek': 'Serbest meslek', kollektif: 'Kollektif şirket', komandit: 'Komandit şirket', limited: 'Limited şirket', anonim: 'Anonim şirket', kooperatif: 'Kooperatif', 'dernek-vakif-iktisadi': 'Dernek/vakıf iktisadi işletmesi', 'kamu-iktisadi': 'Kamu iktisadi işletmesi' };
const FAALIYET = { 'alim-satim': 'Alım satım (ticaret)', imalat: 'İmalat', hizmet: 'Hizmet', karma: 'Karma', 'serbest-meslek': 'Serbest meslek', tarim: 'Tarım' };
const DEFTER = { bilanco: 'Bilanço esası', isletme: 'İşletme hesabı', 'serbest-meslek': 'Serbest meslek kazanç defteri', 'ciftci-isletme': 'Çiftçi işletme defteri' };
const KUL_ROL = { sahip: 'İşletme sahibi', calisan: 'Çalışan', 'mali-musavir': 'Mali müşavir', 'salt-okunur': 'Yalnız görüntüler' };
const zamanYaz = t => `${tarih(new Date(t).toLocaleDateString('sv-SE'))} ${new Date(t).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })}`;
const ayarHata = m => { const h = $('#ayarHata'); if (h) { h.hidden = !m; h.textContent = m ?? ''; } };
const secimListesi = (ad, liste, deger) => `<select name="${ad}">${Object.entries(liste).map(([k, v]) => `<option value="${k}" ${k === deger ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select>`;
async function ayarSayfasi() {
  const sekmeler = AYAR_SEKMELER.map(([k, ad]) => `<button class="${AYAR.sekme === k ? 'btn pri sm' : 'btn sm'}" data-ayar-sekme="${k}" aria-pressed="${AYAR.sekme === k}">${ad}</button>`).join(' ');
  let ic;
  try { ic = await AYAR_BOLUM[AYAR.sekme](); } catch (er) { ic = `<div class="err">${esc(er.message)}</div>`; }
  if (GORUNUM === 'kucuk') return ayarlarKucuk(ic);
  if (ornek('ayarlar')) return ayarlarKucuk(ic, ornek('ayarlar') - 1);
  return `<div class="head"><div><h1>Ayarlar</h1></div></div><div class="sekmeler">${sekmeler}</div>${ic}<div class="err" id="ayarHata" hidden></div>`;
}
// Küçük işletme Ayarlar: sade adlar ve her bölümün ne işe yaradığı. Örnek A solda bölüm listesi, örnek B kartlardan seçme.
const AYAR_SADE = { firma: ['Firma bilgileri', 'Unvan, vergi no, adres, mali müşaviriniz', '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 21V5l8-3v19M12 9h8v12M3 21h18M8 8h.01M8 12h.01M8 16h.01M16 13h.01M16 17h.01"/></svg>'], kullanicilar: ['Kullanıcılar', 'Kimler girebilir, ne yapabilir', '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.5 3.4-5.5 6.5-5.5s5.7 2 6.5 5.5M16 4.5a3.5 3.5 0 0 1 0 7M18 14.8c2 .7 3.2 2.6 3.6 5.2"/></svg>'], bulut: ['Bulut ve cihazlar', 'Bilgisayar kapalıyken çalışma, telefon ve diğer cihazlar', '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 18h10a4 4 0 0 0 .5-8 6 6 0 0 0-11.5 1.5A3.3 3.3 0 0 0 7 18z"/></svg>'], ebelge: ['e-Fatura bağlantısı', 'Entegratör, gelen faturaların her gece alınması', '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/></svg>'], muhur: ['Mali mühür', 'e-Defter imzası için mühür kartı', '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 3h6v6l2 3H7l2-3z"/><path d="M5 15h14v3H5zM7 21h10"/></svg>'], yz: ['Yapay zekâ bağlantısı', 'Asistanın daha iyi cevap vermesi için', '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="8" width="14" height="11" rx="3"/><path d="M12 4v4M9.5 13h.01M14.5 13h.01M9.5 16.5h5"/></svg>'], guvenlik: ['Kurtarma anahtarı', 'Şifrenizi unutursanız verilerinizi geri açan anahtar', '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="8" cy="15" r="4"/><path d="M11 12l8-8M16 7l3 3M14 9l2 2"/></svg>'] };
let AYAR_KART_ACIK = false;
function ayarlarKucuk(ic, sira = ornek('ayarlar')) {
  const [ad, acik] = AYAR_SADE[AYAR.sekme] ?? [AYAR.sekme, ''];
  const hata = '<div class="err" id="ayarHata" hidden></div>';
  if (sira === 1) {
    if (!AYAR_KART_ACIK) return `<div class="head"><div><h1>Ayarlar</h1><div class="sub">Değiştirmek istediğiniz bölümü seçin</div></div></div>
      <div class="ayar-kartlar">${AYAR_SEKMELER.map(([k]) => { const [a, d, i] = AYAR_SADE[k] ?? [k, '', '']; return `<button class="ayar-kart" data-ayar-kart="${k}"><span class="ak-ikon">${i}</span><b>${a}</b><small class="sub">${d}</small></button>`; }).join('')}</div>`;
    return `<div class="head"><div><button class="link geri" data-ayar-kart="">← Ayarlar</button><h1>${ad}</h1><div class="sub">${acik}</div></div></div>${ic}${hata}`;
  }
  return `<div class="head"><div><h1>Ayarlar</h1></div></div><div class="ayar-duzen"><nav class="ayar-menu">${AYAR_SEKMELER.map(([k]) => { const [a, d, i] = AYAR_SADE[k] ?? [k, '', '']; return `<button class="${AYAR.sekme === k ? 'secili' : ''}" data-ayar-sekme="${k}"><span>${i}</span><span><b>${a}</b><small>${d}</small></span></button>`; }).join('')}</nav>
    <div class="ayar-ic">${ic}${hata}</div></div>`;
}
$('#sayfa').addEventListener('click', e => { const k = e.target.closest('[data-ayar-kart]'); if (!k) return; AYAR_KART_ACIK = !!k.dataset.ayarKart; if (AYAR_KART_ACIK) AYAR.sekme = k.dataset.ayarKart; git('ayarlar'); });
const AYAR_BOLUM = {
  async firma() {
    const { firma: f, duzenleyebilir } = await api('/firma');
    const yeni = !f, k = f ?? { eFatura: false, eArsiv: true, eDefter: false, eIrsaliye: false };
    const alan = (ad, etiket, ek = '') => `<label>${etiket}<input name="${ad}" value="${esc(k[ad] ?? '')}" ${ek} ${duzenleyebilir ? '' : 'disabled'}></label>`;
    const kutu = (ad, etiket) => `<label><span><input type="checkbox" name="${ad}" ${k[ad] ? 'checked' : ''} ${duzenleyebilir ? '' : 'disabled'}> ${etiket}</span></label>`;
    return `<form class="card" id="firmaFormu"><h2>${yeni ? 'Firma bilgilerini girin' : 'Firma bilgileri'}</h2>
      ${yeni ? '<p class="sub">Program faturaları, beyannameleri ve e-Defteri bu bilgilerle hazırlar. Vergi numarası, hukuki yapı ve defter türü sonradan buradan değiştirilemez; emin değilseniz mali müşavirinize sorun.</p>' : '<p class="sub">Vergi numarası, hukuki yapı, faaliyet ve defter türü değişikliği yıl başında mali müşavirle yapılır (VUK 177-180). Her değişiklik kimin yaptığıyla kayda geçer.</p>'}
      <div class="grid two">
        ${yeni ? alan('vergiNo', 'Vergi no ya da T.C. kimlik no', 'inputmode="numeric" maxlength="11" required') : `<label>Vergi no<input value="${esc(f.vergiNo)}" disabled></label>`}
        ${alan('unvan', 'Unvan', 'required')}${alan('vergiDairesi', 'Vergi dairesi', 'required')}
        ${yeni ? `<label>Hukuki yapı${secimListesi('hukukiYapi', HUKUKI, 'sahis')}</label><label>Faaliyet${secimListesi('faaliyet', FAALIYET, 'alim-satim')}</label><label>Defter türü${secimListesi('defterTuru', DEFTER, 'isletme')}</label>`
          : `<label>Hukuki yapı<input value="${esc(HUKUKI[f.hukukiYapi] ?? f.hukukiYapi)}" disabled></label><label>Faaliyet<input value="${esc(FAALIYET[f.faaliyet] ?? f.faaliyet)}" disabled></label><label>Defter türü<input value="${esc(DEFTER[f.defterTuru] ?? f.defterTuru)}" disabled></label>`}
        ${alan('nace', 'NACE faaliyet kodu', 'placeholder="47.11.01"')}${alan('iseBaslama', 'İşe başlama tarihi', 'type="date"')}
        ${alan('adres', 'Adres')}${alan('binaNo', 'Bina no')}${alan('ilce', 'İlçe')}${alan('il', 'İl')}${alan('postaKodu', 'Posta kodu')}
        ${alan('telefon', 'Telefon')}${alan('eposta', 'E-posta', 'type="email"')}${alan('webSitesi', 'Web sitesi')}
        ${alan('mersisNo', 'MERSİS no', 'inputmode="numeric" maxlength="16"')}${alan('ticaretSicilNo', 'Ticaret sicil no')}${alan('sgkSicil', 'SGK işyeri sicil no (26 hane)', 'inputmode="numeric" maxlength="30"')}
        <label>Mali müşavirin adı<input name="musavirAd" value="${esc(k.musavir?.ad ?? '')}" ${duzenleyebilir ? '' : 'disabled'}></label>
        <label>Sözleşme (tarih ve no)<input name="musavirSozlesme" value="${esc(k.musavir?.sozlesme ?? '')}" placeholder="SMMM sözleşmesi, 2026-01-01, M10120" ${duzenleyebilir ? '' : 'disabled'}></label>
      </div>
      <h2 style="margin-top:10px">e-Belge kullanımı</h2><div class="grid two">${kutu('eFatura', 'e-Fatura mükellefi')}${kutu('eArsiv', 'e-Arşiv fatura')}${kutu('eIrsaliye', 'e-İrsaliye')}${kutu('eDefter', 'e-Defter')}</div>
      ${duzenleyebilir ? `<button class="btn pri">${yeni ? 'Kaydet' : 'Değişiklikleri kaydet'}</button>` : '<p class="sub">Firma bilgilerini işletme sahibi ya da mali müşavir değiştirir.</p>'}</form>`;
  },
  async kullanicilar() {
    const k = await api('/kullanicilar');
    return `<div class="card tbl-wrap"><h2>Kullanıcılar</h2><table><thead><tr><th>Ad</th><th>Rol</th><th>İki adımlı giriş</th><th>Son giriş</th><th>Durum</th><th></th></tr></thead><tbody>
      ${k.length ? '' : '<tr><td colspan="6" class="empty">Bu kurulumda kullanıcı girişi yok (deneme verisi).</td></tr>'}${k.map(h => `<tr><td>${esc(h.ad)}${h.eposta ? `<small class="sub" style="display:block">${esc(h.eposta)}</small>` : ''}</td><td>${h.rol === 'sahip' ? KUL_ROL.sahip : `<select data-kul-rol="${esc(h.id)}">${Object.entries(KUL_ROL).filter(([r]) => r !== 'sahip').map(([r, ad]) => `<option value="${r}" ${r === h.rol ? 'selected' : ''}>${ad}</option>`).join('')}</select>`}</td>
        <td>${h.ikiAdimli ? '<span class="pill p-ok">Açık</span>' : '<span class="pill p-ink">Kapalı</span>'}</td><td class="num">${h.sonGiris ? tarih(h.sonGiris) : ''}</td><td>${h.aktif ? '<span class="pill p-ok">Etkin</span>' : '<span class="pill p-ink">Kapalı</span>'}</td>
        <td>${h.rol === 'sahip' ? '' : `<button class="btn sm" data-kul-aktif="${esc(h.id)}" data-aktif="${h.aktif ? 0 : 1}">${h.aktif ? 'Girişini kapat' : 'Girişini aç'}</button>`}</td></tr>`).join('')}
      </tbody></table></div>
      <form class="card" id="kullaniciFormu" style="margin-top:14px"><h2>Kullanıcı ekle</h2><div class="grid two">
        <label>Kullanıcı adı<input name="ad" required autocomplete="off"></label><label>Rol${secimListesi('rol', Object.fromEntries(Object.entries(KUL_ROL).filter(([r]) => r !== 'sahip')), 'calisan')}</label>
        <label>Geçici parola<input name="parola" type="password" required autocomplete="new-password"></label><label>E-posta (isteğe bağlı)<input name="eposta" type="email"></label></div>
        <p class="sub">Çalışan kayıt girer ama kullanıcı ve firma ayarlarını değiştiremez; mali müşavir defteri kapatır ve bordroyu kesinleştirir. Kullanıcı silinmez, girişi kapatılır (kayıtlarda adı kalır).</p>
        <button class="btn pri">Ekle</button></form>`;
  },
  async bulut() { return SAYFALAR._bulut(); },
  async ebelge() {
    const [b, g] = await Promise.all([api('/ebelge/baglanti'), api('/ebelge/gece')]);
    const k = b.baglanti, v = b.vekalet;
    // Mükellef defterinde: gönderim mükellefin kendi hesabıyla ve izniyle. İşletmede: müşavire izin verme.
    const vekalet = b.musavirAdina
      ? `<div class="card" style="margin-bottom:14px"><h2>Mükellef adına e-Belge ${v?.acik ? '<span class="pill p-ok">İzin var</span>' : '<span class="pill p-bad">İzin yok</span>'}</h2>
        <p class="sub">${v?.acik ? `Mükellef ${tarih(v.zaman)} tarihinde izin verdi. Belgeler mükellefin vergi numarası ve mükellefin kendi entegratör hesabıyla gider; aşağıya mükellefin API anahtarını girin. Ofisinizin kendi anahtarı burada kullanılmaz.` : 'Mükellef kendi Denk\'inde Ayarlar &gt; e-Belge\'den "Mali müşavirim benim adıma e-Belge gönderebilir" iznini vermeden bu mükellef adına bağlantı kurulamaz.'}</p></div>`
      : b.ofis ? '' : `<div class="card" style="margin-bottom:14px"><h2>Mali müşavirimin e-Belge göndermesi ${v?.acik ? '<span class="pill p-ok">İzin verildi</span>' : '<span class="pill p-ink">İzin yok</span>'}</h2>
        <p class="sub">İzin verirseniz mali müşaviriniz, kendi programından sizin adınıza ve sizin entegratör hesabınızla e-Fatura, e-Arşiv ve e-İrsaliye gönderebilir. Bunun için API anahtarınızı ona ayrıca vermeniz gerekir. İzni istediğiniz an kaldırabilirsiniz; kaldırınca müşavir gönderemez.</p>
        <button class="btn ${v?.acik ? '' : 'pri'}" data-vekalet="${v?.acik ? 0 : 1}">${v?.acik ? 'İzni kaldır' : 'İzin ver'}</button></div>`;
    const baglanti = vekalet + `<form class="card" id="entegratorFormu"><h2>Entegratör bağlantısı ${k ? (k.acik ? '<span class="pill p-ok">Açık</span>' : '<span class="pill p-ink">Kapalı</span>') : '<span class="pill p-ink">Kurulmadı</span>'}</h2>
      <p class="sub">e-Fatura, e-Arşiv, e-İrsaliye ve e-Defter GİB'e özel entegratör üzerinden gider. API anahtarı veritabanına yazılmaz; bilgisayarın anahtar zincirinde saklanır.</p>
      ${k?.sonDeneme ? `<div class="list"><div class="row"><div>Son deneme<small>${zamanYaz(k.sonDeneme.zaman)} · ${esc(k.sonDeneme.mesaj ?? '')}</small></div><span class="pill ${k.sonDeneme.basarili ? 'p-ok' : 'p-bad'}">${k.sonDeneme.basarili ? 'Başarılı' : 'Hata'}</span></div></div>` : ''}
      <div class="grid two">
        <label>Entegratör${secimListesi('saglayici', Object.fromEntries(b.entegratorler.map(e => [e.kod, e.ad])), k?.saglayici ?? 'nilvera')}</label>
        <label>Ortam${secimListesi('ortam', b.testFirmasi ? { test: 'Test ortamı' } : { test: 'Test ortamı', canli: 'Canlı (gerçek gönderim)' }, k?.ortam ?? 'test')}</label>
        <label>API anahtarı<input name="anahtar" type="password" autocomplete="off" placeholder="${k?.anahtarVar ? 'Kayıtlı; değiştirmek için yeni anahtarı yazın' : 'Entegratör panelinden alınan anahtar'}"></label>
        <label>Gönderici posta kutusu (NES, isteğe bağlı)<input name="gondericiEtiketi" value="${esc(k?.gondericiEtiketi ?? '')}" placeholder="urn:mail:defaultgb@..."></label>
      </div>
      ${b.kasaVar ? '' : '<p class="sub">Bu kurulumda anahtar zinciri yok (deneme verisi); yalnız "Test" entegratörü denenebilir.</p>'}
      <button class="btn pri">Kaydet ve bağlantıyı dene</button> ${k?.acik ? '<button type="button" class="btn" data-entegrator-kapat>Bağlantıyı kapat</button>' : ''}</form>`;
    const gece = g.ayar ? `<div class="card" style="margin-top:14px"><h2>Gelen e-Fatura çekimi</h2><div class="list">
      <div class="row"><div>Son çekim<small>${g.sonBasari ? zamanYaz(g.sonBasari) : 'Henüz yok'}${g.son && !g.son.hata ? ` · ${g.son.gelen} yeni e-Fatura` : ''}</small></div></div>
      <div class="row"><div>Sıradaki çekim<small>${g.sonraki ? zamanYaz(g.sonraki) : '-'}</small></div>${g.calisiyor ? '<span class="pill p-warn">Çalışıyor</span>' : ''}</div>
      ${g.ardisikHata ? `<div class="row"><div>Art arda hata<small>${esc(g.son?.hata ?? '')}</small></div><span class="pill p-bad">${g.ardisikHata}</span></div>` : ''}
    </div><button class="btn" data-ebelge-cek style="margin-top:10px">Şimdi çek</button><div id="ebelgeSonuc" class="sub"></div></div>`
      : '<div class="card" style="margin-top:14px"><h2>Gelen e-Fatura çekimi</h2><div class="empty">Deneme verisinde gece çekimi çalışmaz. Gerçek firmada gelen e-Faturalar her gece kendiliğinden çekilip Belgeler ekranına düşer.</div></div>';
    return baglanti + gece;
  },
  // Mali mühür kartı: e-Defter ve beratlar bununla imzalanır. PIN yalnız imza anında karta gider, saklanmaz.
  async muhur() {
    const k = await api(`/muhur/kartlar${AYAR.kitaplik ? `?kitaplik=${encodeURIComponent(AYAR.kitaplik)}` : ''}`).catch(er => ({ hata: er.message, masaustu: true, kartlar: [] }));
    if (!k.masaustu) return '<div class="card"><h2>Mali mühür</h2><div class="empty">Mali mühür kartı yalnız masaüstü programında kullanılır (tarayıcıdaki geliştirme kipinde kart yok).</div></div>';
    const sertler = k.kartlar.flatMap(c => c.sertifikalar.map(s => ({ ...s, yuva: c.yuva, kart: c.etiket || c.uretici })));
    return `<div class="card"><h2>Mali mühür kartı</h2>
      <p class="sub">e-Defter ve beratları Kamu SM'den alınan mali mühürle imzalanır. Kartı takın; kartın sürücüsü (ör. AKİS) kurulu olmalı. Özel anahtar kartta kalır, PIN yalnız imza sırasında karta iletilir ve hiçbir yere kaydedilmez.</p>
      ${k.hata ? `<div class="err">${esc(k.hata)}</div>` : ''}${k.kitaplik ? `<p class="sub">Kart kitaplığı: ${esc(k.kitaplik)}</p>` : ''}
      ${sertler.length ? `<div class="list">${sertler.map(s => `<div class="row"><div>${esc(s.sahibi)}<small>${esc(s.kart)} · ${esc(s.duzenleyen)} · ${tarih(s.gecerlilikBit)} tarihine kadar${s.vergiNo ? ` · VKN ${esc(s.vergiNo)}` : ''}</small></div>${s.suresiGecmis ? '<span class="pill p-bad">Süresi geçmiş</span>' : '<span class="pill p-ok">Geçerli</span>'}</div>`).join('')}</div>
      <form id="muhurFormu" style="margin-top:10px"><div class="grid two"><label>Sertifika<select name="secim">${sertler.map(s => `<option value="${s.yuva}|${esc(s.kimlik)}">${esc(s.sahibi)} (${esc(s.kart)})</option>`).join('')}</select></label>
        <label>PIN<input name="pin" type="password" autocomplete="off" inputmode="numeric" required></label></div>
        <p class="sub">"Dene" kartın imza attığını ve imzanın sertifikayla doğrulandığını sınar. PIN'i art arda yanlış girmek kartı kilitler.</p><button class="btn pri">Dene</button><div id="muhurSonuc" class="sub"></div></form>`
      : '<div class="empty">Takılı kart ya da kartta sertifika bulunamadı.</div>'}
      <form id="kitaplikFormu" style="margin-top:10px"><label>Kart kitaplığı (listede yoksa; ör. C:\\Windows\\System32\\akisp11.dll)<input name="kitaplik" value="${esc(AYAR.kitaplik ?? '')}" placeholder="Boş bırakılırsa bilinen yerler denenir"></label><button class="btn">Kartları yeniden ara</button></form></div>`;
  },
  async yz() {
    const m = await api('/mcp');
    return `<div class="card"><h2>Yapay zekâ bağlantısı (MCP) ${m.acik ? '<span class="pill p-ok">Açık</span>' : '<span class="pill p-ink">Kapalı</span>'}</h2>
      <p class="sub">Claude gibi bir yapay zekâ uygulaması Denk kayıtlarınızı yalnız okuyarak sorgulayabilir: cariler, bakiyeler, kasa ve banka, belgeler. Kayıt yazamaz, silemez. Her okuma kayda geçer.</p>
      ${m.acik ? `<p class="sub">${m.acilis ? `${tarih(m.acilis)} tarihinde açıldı.` : ''}</p>${AYAR.mcpAnahtar ? `<div class="list"><div class="row"><div>Bağlantı anahtarı<small>Bir kez gösterilir. Yapay zekâ uygulamanızın MCP ayarına DENK_MCP_ANAHTAR olarak yazın.</small></div><span class="num">${esc(AYAR.mcpAnahtar)}</span></div></div>` : ''}<button class="btn" data-mcp="kapat">Bağlantıyı kapat</button>`
        : `<form id="mcpFormu"><label><span><input type="checkbox" name="kvkk" required> Okunan verilerin seçtiğim yapay zekâ uygulamasına (sunucuları yurt dışında olabilir) aktarılacağını biliyorum ve onaylıyorum (KVKK md. 9).</span></label><div style="margin-top:8px"><button class="btn pri">Bağlantıyı aç</button></div></form>`}</div>`;
  },
  async guvenlik() {
    let k;
    try { k = await api('/kurtarma-anahtari'); } catch { return '<div class="card"><h2>Kurtarma anahtarı</h2><div class="empty">Bu kurulumda veritabanı şifrelemesi yok (deneme verisi).</div></div>'; }
    return `<div class="card"><h2>Kurtarma anahtarı</h2><p class="sub">Bilgisayar bozulur ya da kaybolursa şifreli kayıtlarınızı yalnız bu anahtarla açabilirsiniz. Kâğıda yazıp güvenli bir yerde saklayın; kimseyle paylaşmayın.</p>
      ${k.kod ? `<div class="list"><div class="row"><div>Anahtar<small>Kaydettiğinizi onaylayınca bir daha gösterilmez</small></div><span class="num">${esc(k.kod)}</span></div></div><button class="btn pri" data-kurtarma="onayla">Kâğıda yazdım</button>` : '<p class="sub">Anahtarı kaydettiğinizi onayladınız. Kaybettiyseniz yenisini üretin. Yenisini onaylayınca eski anahtar bu veritabanını açmaz; eski yedekler yine eski anahtarla açılır.</p><form id="kurtarmaYenileFormu"><label>Parolanız<input name="parola" type="password" autocomplete="current-password" required></label><label>İki adımlı kod (açıksa)<input name="kod" inputmode="numeric" autocomplete="one-time-code"></label><button class="btn">Yeni anahtar üret</button></form>'}</div>`;
  },
};
$('#sayfa').addEventListener('click', async e => {
  const s = e.target.closest('[data-ayar-sekme]'); if (s) { AYAR.sekme = s.dataset.ayarSekme; AYAR.mcpAnahtar = ''; return git('ayarlar'); }
  const a = e.target.closest('[data-kul-aktif]');
  if (a) { a.disabled = true; try { await api('/kullanici/guncelle', { id: a.dataset.kulAktif, aktif: a.dataset.aktif === '1' }); await git('ayarlar'); } catch (er) { ayarHata(er.message); a.disabled = false; } return; }
  if (e.target.closest('[data-ebelge-cek]')) { const d = e.target.closest('[data-ebelge-cek]'); d.disabled = true; try { const r = await api('/ebelge/gece/calistir', {}); $('#ebelgeSonuc').textContent = r.hata ? `Çekim tamamlanamadı: ${r.hata}` : `${r.gelen} yeni e-Fatura geldi, ${r.durumGuncellenen} gönderilen belgenin durumu güncellendi.`; } catch (er) { ayarHata(er.message); } d.disabled = false; return; }
  const vk = e.target.closest('[data-vekalet]');
  if (vk) { vk.disabled = true; try { await api('/ebelge/vekalet', { acik: vk.dataset.vekalet === '1' }); await git('ayarlar'); } catch (er) { ayarHata(er.message); vk.disabled = false; } return; }
  if (e.target.closest('[data-entegrator-kapat]')) { try { await api('/ebelge/baglanti/kapat', {}); await git('ayarlar'); } catch (er) { ayarHata(er.message); } return; }
  const m = e.target.closest('[data-mcp]'); if (m) { try { await api('/mcp/kapat', {}); AYAR.mcpAnahtar = ''; await git('ayarlar'); } catch (er) { ayarHata(er.message); } return; }
  const k = e.target.closest('[data-kurtarma]');
  if (k) { try { await api('/kurtarma-anahtari/onayla', {}); await git('ayarlar'); } catch (er) { ayarHata(er.message); } }
});
$('#sayfa').addEventListener('change', async e => {
  const r = e.target.closest('[data-kul-rol]'); if (!r) return;
  try { await api('/kullanici/guncelle', { id: r.dataset.kulRol, rol: r.value }); await git('ayarlar'); } catch (er) { ayarHata(er.message); }
});
$('#sayfa').addEventListener('submit', async e => {
  const f = e.target;
  if (f.id === 'kitaplikFormu') { e.preventDefault(); AYAR.kitaplik = new FormData(f).get('kitaplik').trim(); return git('ayarlar'); }
  if (f.id === 'muhurFormu') {
    e.preventDefault();
    const v = Object.fromEntries(new FormData(f)), [yuva, sertifika] = v.secim.split('|'), d = f.querySelector('button.pri'); d.disabled = true;
    try { const r = await api('/muhur/dene', { yuva: Number(yuva), sertifika, pin: v.pin, ...(AYAR.kitaplik ? { kitaplik: AYAR.kitaplik } : {}) }); $('#muhurSonuc').textContent = `Kart çalışıyor: ${r.sahibi} adına imza atıldı ve doğrulandı.`; }
    catch (er) { $('#muhurSonuc').textContent = er.message; }
    f.pin.value = ''; d.disabled = false; return;
  }
  if (!['firmaFormu', 'kullaniciFormu', 'mcpFormu', 'entegratorFormu', 'kurtarmaYenileFormu'].includes(f.id)) return;
  e.preventDefault();
  const v = Object.fromEntries(new FormData(f)), d = f.querySelector('button'); if (d) d.disabled = true;
  try {
    if (f.id === 'firmaFormu') {
      for (const k of ['eFatura', 'eArsiv', 'eIrsaliye', 'eDefter']) v[k] = v[k] === 'on';
      await api('/firma', v); await git('ana'); AYAR.sekme = 'firma'; await git('ayarlar');
      $('#ayarHata').insertAdjacentHTML('beforebegin', '<p class="sub">Firma bilgileri kaydedildi.</p>');
      return;
    }
    if (f.id === 'kullaniciFormu') { await api('/kullanici', { ad: v.ad.trim(), rol: v.rol, parola: v.parola, ...(v.eposta ? { eposta: v.eposta } : {}) }); await git('ayarlar'); return; }
    if (f.id === 'entegratorFormu') { await api('/ebelge/baglanti', v); await git('ayarlar'); return; }
    // Yenileme parola (ve açıksa iki adımlı kod) ister; motor girisYap ile doğrular.
    if (f.id === 'kurtarmaYenileFormu') { await api('/kurtarma-anahtari/yenile', { parola: v.parola, ...(v.kod ? { kod: v.kod.trim() } : {}) }); await git('ayarlar'); return; }
    if (f.id === 'mcpFormu') { const r = await api('/mcp/ac', { kvkkOnayi: v.kvkk === 'on' }); AYAR.mcpAnahtar = r.anahtar; await git('ayarlar'); }
  } catch (er) { ayarHata(er.message); if (d) d.disabled = false; }
});

// ── Hesap Bakiyeleri: tarih aralığı, alt hesaplar, hesap hareketleri (muavin) ──
const BAKIYE = { bas: '', bit: '', detay: false };
$('#sayfa').addEventListener('change', e => {
  if (e.target.id === 'bakiyeDetay') { BAKIYE.detay = e.target.checked; git('bakiyeler'); }
  if ((e.target.id === 'bakiyeBas' || e.target.id === 'bakiyeBit') && e.target.value) { BAKIYE[e.target.id === 'bakiyeBas' ? 'bas' : 'bit'] = e.target.value; git('bakiyeler'); }
});
$('#sayfa').addEventListener('click', async e => {
  if (e.target.closest('[data-bakiye-kapat]')) { $('#bakiyePanel').innerHTML = ''; return; }
  const r = e.target.closest('[data-bakiye-hesap]'); if (!r) return;
  try {
    const x = await api(`/hesap-ekstresi?hesap=${encodeURIComponent(r.dataset.bakiyeHesap)}&bas=${BAKIYE.bas}&bit=${BAKIYE.bit}`);
    $('#bakiyePanel').innerHTML = `<div class="card tbl-wrap" style="margin-bottom:14px"><h2>${esc(x.hesap)} ${esc(x.ad)}</h2><table><thead><tr><th>Tarih</th><th>Yevmiye</th><th>Belge</th><th>Açıklama</th><th class="r">Borç</th><th class="r">Alacak</th><th class="r">Bakiye</th></tr></thead><tbody>
      <tr><td></td><td></td><td></td><td><i>Devreden</i></td><td></td><td></td><td class="r num">${tl(x.devir)}</td></tr>
      ${x.satirlar.map(s => `<tr ${s.iptal ? 'class="iptal" title="İptal edilmiş"' : ''}><td class="num">${tarih(s.tarih)}</td><td class="num">${s.yevmiyeNo}</td><td class="num">${esc(s.kaynakBelge ?? '')}</td><td>${esc(s.aciklama)}</td><td class="r num">${BigInt(s.borc) ? tl(s.borc) : ''}</td><td class="r num">${BigInt(s.alacak) ? tl(s.alacak) : ''}</td><td class="r num">${tl(s.bakiye)}</td></tr>`).join('')}
      <tr class="tot"><td></td><td></td><td></td><td>Toplam</td><td class="r num">${tl(x.toplamBorc)}</td><td class="r num">${tl(x.toplamAlacak)}</td><td class="r num">${tl(x.bakiye)}</td></tr></tbody></table>
      <p class="sub">Bakiye borç eksi alacaktır; eksi bakiye alacak bakiyesi demektir.</p><button class="btn sm" data-bakiye-kapat>Kapat</button></div>`;
    $('#bakiyePanel').scrollIntoView({ block: 'start' });
  } catch (er) { $('#bakiyePanel').innerHTML = `<div class="err">${esc(er.message)}</div>`; }
});
$('#sayfa').addEventListener('keydown', e => { const r = e.target.closest?.('[data-bakiye-hesap]'); if (r && e.key === 'Enter') r.click(); });

// ── Mükellefler (ofis kipi) ──
const OFIS_DURUM = { yil: 0 };
// Bir mükellefin defterine geçilince üst şeritte görünür; bütün ekranlar o mükellefin defterinde çalışır.
function seritCiz(m) {
  const s = $('#mukellefSerit');
  s.hidden = !m; MUKELLEF = m ?? null;
  s.innerHTML = m ? `Mükellef defteri: <b>${esc(m.unvan)}</b> <small>${esc(m.vkn)}</small> <button class="btn sm" data-serit="ofis">Ofise dön</button>` : '';
}
$('#mukellefSerit').addEventListener('click', async e => {
  if (!e.target.closest('[data-serit]')) return;
  await api('/ofis/gec', { vkn: null }); seritCiz(null); git('mukellefler');
});
const DEFTER_DURUMU = { hazir: ['Eşitlendi', 'p-ok'], 'anahtar-bekleniyor': ['Mükellef onayı bekleniyor', 'p-warn'], 'baglanti-yok': ['Buluta ulaşılamadı', 'p-warn'], cakisma: ['Çakışma', 'p-bad'] };
function defterDurumu(d) {
  if (!d) return '';
  if (d.hata) return `<span class="pill p-bad" title="${esc(d.hata)}">Açılamadı</span>`;
  if (!d.dosya) return '<span class="pill p-ink">Bağlı değil</span>';
  const [ad, sinif] = DEFTER_DURUMU[d.durum] ?? ['Kapalı', 'p-ink'];
  return `<span class="pill ${sinif}" title="${esc(d.mesaj ?? '')}${d.sonEsitleme ? ` Son eşitleme ${esc(d.sonEsitleme.slice(0, 16).replace('T', ' '))}` : ''}">${ad}</span>`;
}
const ofisHata = m => { const h = $('#ofisHata'); if (h) { h.hidden = !m; h.textContent = m ?? ''; } };
const ofisForm = (baslik, ic, dugme) => `<form class="card" id="ofisFormu" style="margin-bottom:14px"><h2>${baslik}</h2>${ic}<button class="btn pri">${dugme}</button> <button type="button" class="btn" data-ofis="kapat">Vazgeç</button><div class="err" id="ofisHata" hidden></div></form>`;
$('#sayfa').addEventListener('change', e => { if (e.target.id === 'ofisYil' && Number(e.target.value) >= 2000) { OFIS_DURUM.yil = Number(e.target.value); git('mukellefler'); } });
$('#sayfa').addEventListener('click', async e => {
  const d = e.target.closest('[data-ofis]'); if (!d) return;
  const p = $('#ofisPanel'), is = d.dataset.ofis;
  if (is === 'kapat') { p.innerHTML = ''; return; }
  if (is === 'gec' || is === 'esitle') {
    d.disabled = true;
    try {
      if (is === 'esitle') { await api('/ofis/esitle', { vkn: d.dataset.vkn }); return git('mukellefler'); }
      const r = await api('/ofis/gec', { vkn: d.dataset.vkn }); seritCiz(r.mukellef); return git('ana');
    } catch (er) { p.innerHTML = `<div class="card err" style="margin-bottom:14px">${esc(er.message)}</div>`; d.disabled = false; return; }
  }
  if (is === 'davet') {
    const o = await api(`/ofis?yil=${OFIS_DURUM.yil}`);
    p.innerHTML = ofisForm('Mükellefin defterini davetle bağla', `<input type="hidden" name="islem" value="davet">
    <p class="sub">Mükellef kendi Denk'inde Ayarlar &gt; Bulut'tan "mali müşavir" daveti oluşturur ve kodu size verir. Kodu girince bu bilgisayarın parmak izi çıkar; mükellef onu kendi ekranında onaylayınca defter buraya gelir. Defter bu bilgisayarda şifreli durur.</p>
    <div class="grid two"><label>Vergi ya da T.C. kimlik no<input name="vkn" inputmode="numeric" maxlength="11" required></label><label>Unvan<input name="unvan" required></label>
    <label>Davet kodu<input name="kod" autocomplete="off" spellcheck="false" required></label><label>Bu bilgisayarın adı<input name="cihazAdi" value="Müşavir ofisi" required></label>
    ${o.bulutAdresi ? '' : '<label>Bulut adresi<input name="adres" placeholder="https://" required></label>'}</div>`, 'Bağla');
  }
  if (is === 'mukellef') p.innerHTML = ofisForm('Mükellef ekle', `<input type="hidden" name="islem" value="mukellef"><div class="grid two"><label>Vergi ya da T.C. kimlik no<input name="vkn" inputmode="numeric" maxlength="11" required></label><label>Unvan<input name="unvan" required></label>
    <label>Veri dosyası<input name="dosya" placeholder="Boş bırakılırsa vergino.denk"></label></div>`, 'Ekle');
  if (is === 'ice-al') p.innerHTML = ofisForm('Excel\'den mükellef al', `<input type="hidden" name="islem" value="ice-al"><p class="sub">Excel'de "Vergi No; Unvan; Dosya" sütunlarıyla CSV olarak kaydedin. İlk satır başlıktır; hatalı satırlar atlanıp listelenir.</p>
    <label>CSV dosyası<input type="file" name="csv" accept=".csv,text/csv" required></label>`, 'İçe al');
  if (is === 'calisan') p.innerHTML = ofisForm('Ofis çalışanı ekle', `<input type="hidden" name="islem" value="calisan"><div class="grid two"><label>Ad soyad<input name="ad" required></label><label>Kullanıcı adı<input name="id" required></label>
    <label>Rol<select name="rol"><option value="musavir-calisani">Müşavir çalışanı (yalnız atananları görür)</option><option value="mali-musavir">Mali müşavir (hepsini görür)</option></select></label></div>`, 'Ekle');
  if (is === 'ata') {
    const o = await api(`/ofis?yil=${OFIS_DURUM.yil}`);
    p.innerHTML = ofisForm('Mükellefi çalışana ata', `<input type="hidden" name="islem" value="ata"><input type="hidden" name="vkn" value="${esc(d.dataset.vkn)}"><label>Çalışan<select name="calisan">${(o.calisanlar ?? []).map(c => `<option value="${esc(c.id)}">${esc(c.ad)}</option>`).join('')}</select></label>`, 'Ata');
  }
  if (is === 'pasifle') p.innerHTML = ofisForm(`${esc(d.dataset.unvan)} ile çalışmayı bırak`, `<input type="hidden" name="islem" value="pasifle"><input type="hidden" name="vkn" value="${esc(d.dataset.vkn)}"><p class="sub">Mükellef listeden çıkar; dosyası silinmez (yasal saklama).</p><label>Neden<input name="not" required></label>`, 'Listeden çıkar');
});
$('#sayfa').addEventListener('submit', async e => {
  if (e.target.id !== 'ofisFormu') return;
  e.preventDefault();
  const f = e.target, v = Object.fromEntries(new FormData(f)), d = f.querySelector('button'); d.disabled = true;
  try {
    if (v.islem === 'mukellef') await api('/ofis/mukellef', { vkn: v.vkn.trim(), unvan: v.unvan.trim(), dosya: v.dosya.trim() });
    if (v.islem === 'calisan') await api('/ofis/calisan', { id: v.id.trim(), ad: v.ad.trim(), rol: v.rol });
    if (v.islem === 'ata') await api('/ofis/ata', { vkn: v.vkn, calisan: v.calisan });
    if (v.islem === 'pasifle') await api('/ofis/pasifle', { vkn: v.vkn, not: v.not.trim() });
    if (v.islem === 'davet') {
      const r = await api('/ofis/davet', { vkn: v.vkn.trim(), unvan: v.unvan.trim(), kod: v.kod.trim(), cihazAdi: v.cihazAdi.trim(), ...(v.adres ? { adres: v.adres.trim() } : {}) });
      await git('mukellefler');
      $('#ofisPanel').innerHTML = `<div class="card" style="margin-bottom:14px"><h2>Bağlandı, mükellefin onayı bekleniyor</h2><p>Mükellefe bu parmak izini söyleyin; Ayarlar &gt; Bulut &gt; Cihazlar'da aynı parmak izini görüp onaylamalı:</p><p style="font:600 18px var(--mono, monospace)">${esc(r.parmakIzi ?? '')}</p><p class="sub">Onaydan sonra "Eşitle"ye basın ya da bir dakika bekleyin.</p></div>`;
      return;
    }
    if (v.islem === 'ice-al') {
      const r = await api('/ofis/ice-al', { metin: await v.csv.text() });
      await git('mukellefler');
      $('#ofisPanel').innerHTML = `<div class="card" style="margin-bottom:14px">${r.eklenen} mükellef eklendi.${r.hatalar.length ? `<div class="err">${r.hatalar.map(h => `${h.satir}. satır: ${esc(h.hata)}`).join('<br>')}</div>` : ''}</div>`;
      return;
    }
    await git('mukellefler');
  } catch (er) { ofisHata(er.message); d.disabled = false; }
});

// ── Mali Müşavirim: talepler, mesajlar, aktarım ──
const MUSAVIR = { rol: '' };
const AKTARIM = { hedef: 'luca', bas: '', bit: '', gunluk: false, son: null };
const TALEP_TUR = { 'eksik-belge': 'Eksik belge', bilgi: 'Bilgi', onay: 'Onay', odeme: 'Ödeme' };
const TALEP_DURUM = { acik: ['Açık', 'p-warn'], yanitlandi: ['Yanıtlandı', 'p-ok'], kapandi: ['Kapandı', 'p-ink'] };
const ROL_ADI = { sahip: 'İşletme sahibi', 'mali-musavir': 'Mali müşavir', 'musavir-calisani': 'Müşavir çalışanı', calisan: 'Çalışan', 'salt-okunur': 'Salt okunur' };
const PROGRAM_ADI = { luca: 'Luca', zirve: 'Zirve', logo: 'Logo', mikro: 'Mikro', eta: 'ETA', genel: 'Genel (CSV)' };
const kimAdi = s => { const [, ad, r] = String(s).match(/^(.*) \(([^)]+)\)$/) ?? [, String(s), '']; const rol = ROL_ADI[r] ?? r; return esc(!rol || rol === ad ? ad : `${ad} (${rol})`); };
const musavirHata = (id, m) => { const h = $(id); if (h) { h.hidden = !m; h.textContent = m ?? ''; } };
async function talepGoster(no) {
  const [m, b] = await Promise.all([api('/musavir'), api('/belgeler')]);
  const t = m.talepler.find(x => x.no === Number(no)); if (!t) return;
  const mm = m.rol === 'mali-musavir';
  $('#musavirPanel').innerHTML = `<div class="card" style="margin-bottom:14px"><h2>${esc(t.baslik)} <span class="pill ${TALEP_DURUM[t.durum][1]}">${TALEP_DURUM[t.durum][0]}</span></h2>
    <p class="sub">${TALEP_TUR[t.tur] ?? esc(t.tur)}${t.donem ? ` · dönem ${esc(t.donem)}` : ''} · ${kimAdi(t.acan)} · ${tarih(t.acilis)}${t.sonTarih ? ` · son gün ${tarih(t.sonTarih)}` : ''}</p>
    ${t.ayrinti ? `<p>${esc(t.ayrinti)}</p>` : ''}
    <div class="list">${t.yanitlar.map(y => `<div class="row"><div>${esc(y.metin)}<small>${kimAdi(y.kim)} · ${tarih(y.zaman)}${y.belgeler.length ? ` · ${y.belgeler.length} belge eklendi` : ''}</small></div></div>`).join('')}</div>
    ${t.durum === 'kapandi' ? '' : `<form id="talepYanitFormu" data-no="${t.no}" style="margin-top:10px"><label>Yanıt<textarea name="metin" rows="2" required></textarea></label>
      ${!mm && b.length ? `<label>Belge ekle<select name="belge"><option value="">Belge eklemeden</option>${b.map(x => `<option value="${esc(x.id)}">${esc(x.dosyaAdi ?? x.id)} · ${tarih(x.geldi)}</option>`).join('')}</select></label>` : ''}
      ${!mm ? '<p class="sub">İstenen belgeyi önce Belgeler ekranından yükleyin, sonra burada seçin.</p>' : ''}
      <button class="btn pri sm">Yanıtla</button> ${mm ? '<button type="button" class="btn sm" data-talep-kapat>Talebi kapat</button>' : ''}</form>`}
    <button type="button" class="btn sm" data-musavir-kapat style="margin-top:8px">Kapat</button><div class="err" id="talepHata" hidden></div></div>`;
}
$('#sayfa').addEventListener('click', async e => {
  if (e.target.closest('[data-musavir-kapat]')) { $('#musavirPanel').innerHTML = ''; return; }
  if (e.target.closest('[data-talep-yeni]')) {
    $('#musavirPanel').innerHTML = `<form class="card" id="talepFormu" style="margin-bottom:14px"><h2>Yeni talep</h2><div class="grid two">
      <label>Tür<select name="tur">${Object.entries(TALEP_TUR).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label><label>Başlık<input name="baslik" required></label>
      <label>Dönem<input type="month" name="donem" value="${esc((BUGUN || '').slice(0, 7))}"></label><label>Son gün<input type="date" name="sonTarih"></label></div>
      <label>Ayrıntı<textarea name="ayrinti" rows="2"></textarea></label>
      <p class="sub">İşletmeye bildirim düşer; eksik belge talebi uyarı olarak görünür.</p>
      <button class="btn pri">Talep aç</button> <button type="button" class="btn" data-musavir-kapat>Vazgeç</button><div class="err" id="talepHata" hidden></div></form>`;
    return;
  }
  const k = e.target.closest('[data-talep-kapat]');
  if (k) {
    const no = k.closest('form').dataset.no; k.disabled = true;
    try { await api('/talep/kapat', { no: Number(no) }); await git('musavir'); }
    catch (er) { musavirHata('#talepHata', er.message); k.disabled = false; }
    return;
  }
  if (e.target.closest('[data-aktarim-isaretle]')) {
    const d = e.target.closest('[data-aktarim-isaretle]'); d.disabled = true;
    try { const r = await api('/aktarim/isaretle', AKTARIM.son); $('#aktarimSonuc').innerHTML = `<p class="sub">${r.fisler} fiş ${PROGRAM_ADI[r.hedef] ?? r.hedef} için aktarıldı olarak işaretlendi. Hata olursa mali müşaviriniz işareti geri alabilir.</p>`; }
    catch (er) { musavirHata('#aktarimHata', er.message); d.disabled = false; }
    return;
  }
  const r = e.target.closest('[data-talep]');
  if (r) { try { await talepGoster(r.dataset.talep); } catch (er) { $('#musavirPanel').innerHTML = `<div class="err">${esc(er.message)}</div>`; } }
});
$('#sayfa').addEventListener('keydown', e => { const r = e.target.closest?.('[data-talep]'); if (r && e.key === 'Enter') r.click(); });
$('#sayfa').addEventListener('submit', async e => {
  const f = e.target, v = Object.fromEntries(new FormData(f));
  if (f.id === 'talepFormu') {
    e.preventDefault(); const d = f.querySelector('button'); d.disabled = true;
    try { await api('/talep', { tur: v.tur, baslik: v.baslik.trim(), ayrinti: v.ayrinti.trim(), donem: v.donem, sonTarih: v.sonTarih }); await git('musavir'); }
    catch (er) { musavirHata('#talepHata', er.message); d.disabled = false; }
  }
  if (f.id === 'talepYanitFormu') {
    e.preventDefault(); const d = f.querySelector('button'); d.disabled = true;
    try { await api('/talep/yanit', { no: Number(f.dataset.no), metin: v.metin.trim(), belgeler: v.belge ? [v.belge] : [] }); await git('musavir'); await talepGoster(f.dataset.no); }
    catch (er) { musavirHata('#talepHata', er.message); d.disabled = false; }
  }
  if (f.id === 'mesajFormu') {
    e.preventDefault(); const d = f.querySelector('button'); d.disabled = true;
    try { await api('/mesaj', { metin: v.metin.trim() }); await git('musavir'); }
    catch (er) { musavirHata('#mesajHata', er.message); d.disabled = false; }
  }
  if (f.id === 'whatsappNumaralar') {
    e.preventDefault(); const kutu = $('#whatsappSonuc');
    try {
      const r = await api('/bulut/whatsapp', { numaralar: v.numaralar.split(/\n/).map(x => x.trim()).filter(Boolean) });
      kutu.innerHTML = `<p class="sub">${r.kayitli.length} numara kaydedildi.${r.cakisan.length ? ` Şu numaralar başka bir işletmeye kayıtlı olduğu için eklenmedi: ${r.cakisan.map(esc).join(', ')}` : ''}</p>`;
    } catch (er) { kutu.innerHTML = `<div class="err">${esc(er.message)}</div>`; }
  }
  if (f.id === 'epostaBaglanti') {
    e.preventDefault(); const kutu = $('#epostaSonuc');
    try {
      const r = await api('/belge/eposta/baglanti', { sunucu: v.sunucu.trim(), port: Number(v.port || 993), kullanici: v.kullanici.trim(), ...(v.sifre ? { sifre: v.sifre } : {}), izinli: v.izinli });
      if (r.basarili) await git('belgeler'); else kutu.innerHTML = `<div class="err">${esc(r.mesaj ?? 'Bağlanamadı')}</div>`;
    } catch (er) { kutu.innerHTML = `<div class="err">${esc(er.message)}</div>`; }
  }
  if (f.id === 'ebyForm') {
    e.preventDefault(); const kutu = $('#ebySonuc');
    const kk = v.krediKarti.trim() ? kurusOku(v.krediKarti) : '';
    if (kk === null) { kutu.innerHTML = '<div class="err">Tutarı 1.250,50 biçiminde yazın.</div>'; return; }
    try {
      const p = await api(`/vergi/ebeyanname?donem=${encodeURIComponent(VERGI.donem || BUGUN.slice(0, 7))}${kk ? `&krediKarti=${kk}` : ''}`);
      const bayt = Uint8Array.from(atob(p.paket), c => c.charCodeAt(0));
      const url = URL.createObjectURL(new Blob([bayt], { type: 'application/zip' }));
      const o = p.ozet;
      kutu.innerHTML = `<div class="list">
        <div class="row"><div>Toplam matrah</div><span class="num">${tl(o.toplamMatrah)}</span></div>
        <div class="row"><div>Hesaplanan KDV</div><span class="num">${tl(o.hesaplananKdv)}</span></div>
        <div class="row"><div>İndirimler (önceki aydan devreden dahil)</div><span class="num">${tl(o.indirimler)}</span></div>
        <div class="row"><div><b>${BigInt(o.odenecek) ? 'Ödenecek KDV' : 'Sonraki aya devreden'}</b></div><span class="num"><b>${tl(BigInt(o.odenecek) ? o.odenecek : o.sonrakiDevreden)}</b></span></div></div>
        ${p.uyarilar.length ? `<p class="sub">${p.uyarilar.map(esc).join('<br>')}</p>` : ''}
        <a class="btn" href="${url}" download="${esc(p.paketAdi)}">Paketi indir (${esc(p.paketAdi)})</a>`;
    } catch (er) { kutu.innerHTML = `<div class="err">${esc(er.message)}</div>`; }
  }
  if (f.id === 'ebyMuhsgkForm') {
    e.preventDefault(); const kutu = $('#ebyMuhsgkSonuc');
    try {
      const p = await api(`/vergi/ebeyanname?tur=muhsgk&donem=${encodeURIComponent(VERGI.donem || BUGUN.slice(0, 7))}`);
      const bayt = Uint8Array.from(atob(p.paket), c => c.charCodeAt(0));
      const url = URL.createObjectURL(new Blob([bayt], { type: 'application/zip' }));
      const o = p.ozet;
      kutu.innerHTML = `<div class="list">
        <div class="row"><div>Ödemelerin gayrisafi tutarı</div><span class="num">${tl(o.gayrisafi)}</span></div>
        <div class="row"><div>Gelir vergisi kesintisi</div><span class="num">${tl(o.gelirVergisi)}</span></div>
        <div class="row"><div>Damga vergisi</div><span class="num">${tl(o.damgaVergisi)}</span></div>
        <div class="row"><div><b>Ödenecek vergi</b></div><span class="num"><b>${tl(o.odenecek)}</b></span></div>
        <div class="row"><div>SGK bildirimi</div><span class="num">${esc(o.sigortali)} sigortalı · prime esas ${tl(o.sgkMatrah)}</span></div></div>
        ${p.uyarilar.length ? `<p class="sub">${p.uyarilar.map(esc).join('<br>')}</p>` : ''}
        <a class="btn" href="${url}" download="${esc(p.paketAdi)}">Paketi indir (${esc(p.paketAdi)})</a>`;
    } catch (er) { kutu.innerHTML = `<div class="err">${esc(er.message)}</div>`; }
  }
  if (f.id === 'ebyGeciciForm') {
    e.preventDefault(); const kutu = $('#ebyGeciciSonuc');
    try {
      const p = await api(`/vergi/ebeyanname?tur=gecici&yil=${encodeURIComponent(v.yil.trim())}&ceyrek=${encodeURIComponent(v.ceyrek)}`);
      const bayt = Uint8Array.from(atob(p.paket), c => c.charCodeAt(0));
      const url = URL.createObjectURL(new Blob([bayt], { type: 'application/zip' }));
      const o = p.ozet;
      kutu.innerHTML = `<div class="list">
        <div class="row"><div>Geçici vergi matrahı (yılbaşından)</div><span class="num">${tl(o.matrah)}</span></div>
        <div class="row"><div>Hesaplanan vergi</div><span class="num">${tl(o.hesaplanan)}</span></div>
        <div class="row"><div>Önceki dönemlerde hesaplanan</div><span class="num">${tl(o.oncekiDonemdeHesaplanan)}</span></div>
        <div class="row"><div>Mahsup edilen stopaj</div><span class="num">${tl(o.mahsupTevkifat)}</span></div>
        <div class="row"><div><b>Ödenecek geçici vergi</b></div><span class="num"><b>${tl(o.odenecek)}</b></span></div>
        <div class="row"><div>Damga vergisi (ayrıca)</div><span class="num">${tl(o.damgaVergisi)}</span></div></div>
        ${p.uyarilar.length ? `<p class="sub">${p.uyarilar.map(esc).join('<br>')}</p>` : ''}
        <a class="btn" href="${url}" download="${esc(p.paketAdi)}">Paketi indir (${esc(p.paketAdi)})</a>`;
    } catch (er) { kutu.innerHTML = `<div class="err">${esc(er.message)}</div>`; }
  }
  if (f.id === 'aktarimFormu') {
    e.preventDefault(); musavirHata('#aktarimHata');
    Object.assign(AKTARIM, { hedef: v.hedef, bas: v.bas, bit: v.bit, gunluk: v.gunluk === 'on' });
    try {
      const p = await api(`/musavir/aktarim?hedef=${encodeURIComponent(v.hedef)}&bas=${v.bas}&bit=${v.bit}&gunluk=${AKTARIM.gunluk ? 1 : 0}`);
      AKTARIM.son = { hedef: p.hedef, bas: p.bas, bit: p.bit, nolar: p.nolar }; // yalnız dosyaya giren fişler işaretlenir
      const url = p.fisler ? URL.createObjectURL(new Blob([p.dosya], { type: 'text/csv;charset=utf-8' })) : '';
      $('#aktarimSonuc').innerHTML = `<div class="list"><div class="row"><div>${p.fisler} fiş aktarılacak<small>${p.atlanan ? `${p.atlanan} fiş daha önce aktarıldığı için dosyaya alınmadı · ` : ''}${p.uyarilar.map(esc).join(' · ')}</small></div></div></div>
        ${p.fisler ? `<a class="btn" href="${url}" download="${esc(p.dosyaAdi)}">Dosyayı indir</a> <button type="button" class="btn pri" data-aktarim-isaretle>Programa aktarıldı, işaretle</button>` : '<p class="sub">Bu aralıkta aktarılacak yeni fiş yok.</p>'}`;
    } catch (er) { musavirHata('#aktarimHata', er.message); }
  }
});

// ── TASARIM ÖRNEKLERİ: büyük işletme ve mali müşavir görünümleri (17 Ara). Her sayfanın A örneği eski tam ekrandır ("Klasik");
// B ve C yeni öneriler. Seçimler kullanıcıyla ortak kararla yapılacak; seçilmeyenler o zaman silinecek. ──
const ORNEKLER_BUYUK = {
  ana: [['Klasik', 'Dört rakam, aylık gelir-gider grafiği, vergi günleri ve uyarılar.'], ['Yönetim paneli', 'Altı rakam (net çalışma sermayesi ve bu ayın sonucu dahil), ay ay sonuç ve kâr oranı tablosu, onay bekleyen işler.'], ['İş kutusu', 'Bütün uyarılar ve vergi günleri konularına göre gruplu iş listesi; her birinde "Aç" düğmesi. Rakamlar sağda dar sütunda.']],
  faturalar: [['Klasik', 'Tek tablo: tarih, no, cari, belge türü, matrah, KDV, toplam, durum.'], ['Filtreli tablo', 'Hazır filtreler (vadesi geçen, bu ay, e-Fatura, e-Arşiv), satır seçip toplu işlem (PDF, e-posta, Excel), altta seçilenlerin toplamı.'], ['Bölmeli', 'Solda fatura listesi, sağda seçilen faturanın kendisi; liste kaybolmadan fatura fatura gezilir.']],
  cariler: [['Klasik', 'Kod, unvan, tür, vergi no, fatura türü, alacak, borç, vadesi geçen.'], ['Yaşlandırma', 'Her müşterinin alacağı gecikme gününe göre sütunlarda (0-30, 31-60, 61-90, 90+), renk yoğunluğu riski gösterir; tedarikçi borçları altta.'], ['Bölmeli', 'Solda aranabilir cari listesi, sağda seçilen carinin kartı.']],
  kasa: [['Klasik', 'Hesap tablosu; hesaba tıklayınca hareketler açılır.'], ['Banka eşleştirme', 'Bankadan gelen hareketler solda, programın önerdiği kayıt ve güven oranı sağda; tek tek ya da toplu onay.'], ['Nakit planı', 'Hesaplar ve önümüzdeki dört haftanın beklenen giriş, çıkış ve bakiyesi.']],
  stok: [['Klasik', 'Stok kartları tablosu.'], ['Depo tablosu', 'Ürünler satırda, depolar sütunda; kritik olanlar için sipariş önerisi.']],
  vergi: [['Klasik', 'KDV, muhtasar ve geçici vergi ayrıntıları, dosya hazırlama ve yıllık takvim alt alta.'], ['Beyanname masası', 'Bu ayın beyannameleri tek tabloda: son gün, kalan gün, tutar, durum, sorumlu; hesap ayrıntıları altta açılır.'], ['Yıllık ızgara', 'Beyanname türleri satırda, aylar sütunda; her hücrede son gün ve durumu.']],
  bordro: [['Klasik', 'Dört rakam, kısa bordro tablosu, personel ve netten brüt.'], ['Ayrıntılı bordro', 'Bordronun bütün sütunları (SGK işçi/işveren, işsizlik, vergi matrahı, istisnalar) ve toplam satırı; personel altta.']],
  raporlar: [['Klasik', 'Gelir tablosu, bilanço, yaşlandırma, nakit, masraf merkezleri ve denetim alt alta.'], ['Rapor merkezi', 'Solda rapor listesi (ne işe yaradığıyla), sağda seçilen rapor.'], ['Oranlar', 'Yöneticinin baktığı oranlar: kâr marjları, cari oran, nakit oranı, özkaynak oranı, alacak tahsil süresi; her biri ne demek yazılı.']],
  bakiyeler: [['Klasik', 'Borç, alacak ve bakiye sütunlu tek tablo.'], ['Gruplu ağaç', 'Hesaplar sınıflarına göre (dönen varlıklar, kısa vadeli borçlar...) açılır kapanır gruplarda, her grubun ara toplamıyla.']],
  belgeler: [['Klasik', 'Kanal ayarları üstte, belge tablosu altta.'], ['Toplu onay', 'Okunan belgeler güven oranı ve önerilen hesapla; seçip sırayla onaylanır. Kanal ayarları en altta kapalı.']],
  musavir: [['Klasik', 'Talepler ve mesajlar yan yana, aktarım altta.'], ['Talep panosu', 'Talepler üç sütunda: açık, yanıtlandı, kapandı; mesajlar altta.']],
  ayarlar: [['Sekmeli', 'Üstte sekmeler, altta seçilen bölüm.'], ['Solda bölümler', 'Solda bölüm listesi ve ne işe yaradıkları, sağda seçilen bölüm.'], ['Kartlar', 'Önce bütün bölümler kart olarak, tıklayınca o bölüm.']],
};
const ORNEKLER_MUSAVIR = {
  ...ORNEKLER_BUYUK,
  ofisAna: [['Bugün', 'Bu ayın beyanname işleri son güne göre, dikkat isteyen mükellefler sağda, dört rakam üstte.'], ['Takvim', 'Ay takvimi: her günde o gün son günü olan beyanname sayısı; yanda yaklaşanlar.'], ['Ekip', 'Her çalışanın sütununda kendisine atanan mükellefler ve bekleyen işleri.']],
  mukellefler: [['Dönem tablosu', 'Mükellef × ay tablosu (kapandı, fiş sayısı), bekleyen belge, talep, kritik bulgu.'], ['Kartlar', 'Her mükellef bir kart: 12 ayın durumu noktalarla, bekleyenler, sorumlu.'], ['Öncelik sırası', 'Mükellefler ilgilenilme sırasına göre; her satırda nedenleri.']],
  isTakvimi: [['Güne göre', 'Son günler sırayla; her günün altında o gün verilecek beyannameler mükellef mükellef.'], ['Izgara', 'Mükellefler satırda, beyannameler sütunda; her hücrede durum.']],
  ofisIstekler: [['Gelen kutusu', 'Bütün mükelleflerden gelen talepler, mesajlar ve okunamayan belgeler tek listede, en yenisi üstte.'], ['Mükellefe göre', 'Her mükellef bir kart: açık talepleri, son mesajı, okunamayan belgeleri.']],
};
const EK_BUYUK = { ana: [['doviz', 'Döviz köşesi', [['Başlıkta', 'Selamın sağında küçük bir şerit: dolar ve euro, önceki güne göre değişim, kurun tarihi.'], ['Kart', 'Vergi günlerinin üstünde küçük bir kart; alış ve satış ayrı görünür.'], ['Üst çubukta', 'Tarihin yanında; her ekranda görünür, ana sayfaya yer kaplamaz.'], ['Sol menüde', 'Menünün altında liste: dolar ve euro alt alta, değişim ve kurun tarihi; her ekranda görünür.']]], ['menu', 'Menü düzeni', [['Modüllere göre', 'Genel, Satış ve alış, Finans, Muhasebe, Personel, Sistem.'], ['Departmanlara göre', 'Satış, Satın alma ve gider, Finans, Vergi ve muhasebe, İnsan kaynakları: her departman kendi başlığında.'], ['Simgeli', 'Modüllere göre, her satırın başında kobalt simge.']]]] };
const EK_MUSAVIR = { ofisAna: [['menu', 'Menü düzeni', [['Önce ofis', 'Üstte ofis ekranları; bir mükellefin defteri açılınca onun ekranları altta belirir.'], ['Mükellef seçici', 'Menünün en üstünde mükellef seçme kutusu; defter ekranları hep görünür, mükellef seçilince açılır.'], ['Simgeli', 'Önce ofis düzeni, her satırın başında kobalt simge.']]]] };
const ornekListe = () => GORUNUM === 'kucuk' ? [ORNEKLER, EK_ORNEKLER] : GORUNUM === 'buyuk' ? [ORNEKLER_BUYUK, EK_BUYUK] : [ORNEKLER_MUSAVIR, EK_MUSAVIR];
const MENU_DEPARTMAN = [
  ['Genel', [['ana', 'Ana Sayfa'], ['musavir', 'Mali Müşavirim']]],
  ['Satış', [['faturalar', 'Faturalar'], ['pazaryeri', 'Pazaryeri'], ['cariler', 'Müşteriler ve Tedarikçiler']]],
  ['Satın alma ve gider', [['belgeler', 'Gelen Belgeler'], ['stok', 'Stok ve Depo']]],
  ['Finans', [['kasa', 'Kasa & Banka'], ['raporlar', 'Mali Tablolar']]],
  ['Vergi ve muhasebe', [['vergi', 'Vergi & Beyanname'], ['hesapPlani', 'Hesap Planı'], ['bakiyeler', 'Hesap Bakiyeleri']]],
  ['İnsan kaynakları', [['bordro', 'Personel & Bordro']]],
  ['Sistem', [['ayarlar', 'Ayarlar']]],
];
MENULER.musavir = {
  ofis: ['Ofis', [['ofisAna', 'Ofis Paneli'], ['mukellefler', 'Mükellefler'], ['isTakvimi', 'Beyanname Takvimi'], ['ofisIstekler', 'İstekler ve Mesajlar']]],
  defter: [['Mükellef defteri', [['ana', 'Özet'], ['belgeler', 'Belgeler'], ['faturalar', 'Faturalar'], ['cariler', 'Cari Hesaplar'], ['kasa', 'Kasa & Banka'], ['stok', 'Stok']]],
    ['Muhasebe', [['hesapPlani', 'Hesap Planı'], ['bakiyeler', 'Hesap Bakiyeleri'], ['raporlar', 'Mali Tablolar'], ['vergi', 'Vergi & Beyanname'], ['bordro', 'Personel & Bordro'], ['musavir', 'Mükellefle Yazışma']]]],
  sistem: ['Sistem', [['ayarlar', 'Ayarlar']]],
};
const sv = d => `<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const MENU_SIMGE = {
  ana: sv('<path d="M3 11l9-7 9 7v9H3z"/><path d="M9 20v-6h6v6"/>'), belgeler: sv('<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 13h6M9 17h6"/>'),
  musavir: sv('<path d="M4 5h16v11H8l-4 4z"/><path d="M8 10h8"/>'), faturalar: sv('<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/>'),
  pazaryeri: sv('<path d="M4 9h16l-1 11H5z"/><path d="M8 9V7a4 4 0 0 1 8 0v2"/>'), cariler: sv('<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.5 3.4-5.5 6.5-5.5s5.7 2 6.5 5.5M16 4.5a3.5 3.5 0 0 1 0 7M18 14.8c2 .7 3.2 2.6 3.6 5.2"/>'),
  stok: sv('<path d="M3 7l9-4 9 4v10l-9 4-9-4z"/><path d="M3 7l9 4 9-4M12 11v10"/>'), kasa: sv('<rect x="3" y="6" width="18" height="13" rx="2"/><path d="M3 10h18M7 15h3"/>'),
  bakiyeler: sv('<path d="M12 4v16M5 8h14"/><path d="M5 8l-2.5 6h5zM19 8l-2.5 6h5z"/>'), hesapPlani: sv('<path d="M4 5h4v4H4zM4 15h4v4H4z"/><path d="M8 7h12M14 12h6M8 17h12M6 9v6M10 12h4"/>'), raporlar: sv('<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>'),
  vergi: sv('<rect x="4" y="4" width="16" height="17" rx="2"/><path d="M4 9h16M9 2v4M15 2v4M9 14l2 2 4-4"/>'), bordro: sv('<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4-6 8-6s7 2 8 6"/>'),
  ayarlar: sv('<circle cx="12" cy="12" r="3"/><path d="M19 12a7 7 0 0 0-.1-1.2l2-1.6-2-3.4-2.4 1a7 7 0 0 0-2-1.2L14 3h-4l-.5 2.6a7 7 0 0 0-2 1.2l-2.4-1-2 3.4 2 1.6a7 7 0 0 0 0 2.4l-2 1.6 2 3.4 2.4-1a7 7 0 0 0 2 1.2L10 21h4l.5-2.6a7 7 0 0 0 2-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2z"/>'),
  ofisAna: sv('<rect x="3" y="3" width="8" height="8" rx="1.5"/><rect x="13" y="3" width="8" height="5" rx="1.5"/><rect x="13" y="10" width="8" height="11" rx="1.5"/><rect x="3" y="13" width="8" height="8" rx="1.5"/>'),
  mukellefler: sv('<path d="M4 21V5l8-3v19M12 9h8v12M3 21h18"/>'), isTakvimi: sv('<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>'),
  ofisIstekler: sv('<path d="M3 7l9 6 9-6"/><rect x="3" y="5" width="18" height="14" rx="2"/>'),
};
let MUKELLEF = null, OFIS_LISTE = [];
function menuGruplari() {
  if (GORUNUM === 'musavir') {
    const M = MENULER.musavir;
    const defter = MUKELLEF ? M.defter : ornek('menu') === 1 ? M.defter.map(([g, l]) => [g, l.map(([k, a]) => [k, a, 'seçin'])]) : [];
    return [M.ofis, ...defter, M.sistem];
  }
  if (GORUNUM === 'buyuk' && ornek('menu') === 1) return MENU_DEPARTMAN;
  return OFIS ? [['Ofis', [['mukellefler', 'Mükellefler']]], ...MENU] : MENU;
}
const sayfaAdi = k => { for (const [, l] of menuGruplari()) for (const [a, ad] of l) if (a === k) return ad; return k; };
const simgeli = () => GORUNUM !== 'kucuk' && ornek('menu') === 2;
function mukellefSecici() {
  if (GORUNUM !== 'musavir' || ornek('menu') !== 1) return '';
  return `<label class="mk-sec"><span>Çalışılan mükellef</span><select id="mukellefSec"><option value="">Ofis (mükellef seçilmedi)</option>${OFIS_LISTE.filter(m => !m.hata).map(m => `<option value="${esc(m.vkn)}" ${MUKELLEF?.vkn === m.vkn ? 'selected' : ''}>${esc(m.unvan.replace(' (DENEME)', ''))}</option>`).join('')}</select></label>`;
}
$('#menu').addEventListener('change', async e => {
  if (e.target.id !== 'mukellefSec') return;
  try {
    const r = await api('/ofis/gec', { vkn: e.target.value || null }); seritCiz(r.mukellef ?? null);
    await git(r.mukellef ? 'ana' : 'ofisAna');
  } catch (er) { e.target.value = MUKELLEF?.vkn ?? ''; alertSatir(er.message); }
});
// Menüde kısa uyarı (önizlemede yalnız Lezzet Durağı'nın defteri açılır gibi). Pencere açmaz.
function alertSatir(m) { const f = $('#menu .foot'); if (f) { f.innerHTML = `<span class="down">${esc(m)}</span>`; } }
async function ofisListesiAl() { try { const o = await api(`/ofis?yil=${(BUGUN || '2026').slice(0, 4)}`); OFIS_LISTE = o.mukellefler ?? []; return o; } catch { return null; } }

// ── Büyük işletme: Ana Sayfa ──
function anaBuyuk(s, o, ay, yuzde, AYLAR) {
  const son = ay[ay.length - 1], nisc = BigInt(o.nakitToplam) + BigInt(o.alacak) - BigInt(o.borc);
  const kpi = (l, v, d, git_, sinif = '') => `<div class="card kpi tikla" ${git_ ? `data-git="${git_}"` : ''} tabindex="0"><div class="l">${l}</div><div class="v ${sinif}">${v}</div>${d ? `<div class="d">${d}</div>` : ''}</div>`;
  const yakin = o.takvim.filter(t => t.sonGun >= o.bugun).sort((a, b) => a.sonGun.localeCompare(b.sonGun));
  const ONEM = { kritik: ['Acil', 'p-bad'], uyari: ['Uyarı', 'p-warn'], bilgi: ['Bilgi', 'p-ink'] };
  const head = `<div class="head"><div><h1>Ana Sayfa</h1><div class="sub">${esc(o.firma?.unvan ?? '')} · ${tarih(o.bugun)} itibarıyla</div></div></div>`;
  if (s === 1) return `${head}
    <div class="grid bk-kpi6">
      ${kpi('Kasa ve banka', tl(o.nakitToplam), `${o.nakit.length} hesap`, 'kasa')}
      ${kpi('Müşterilerden alacak', tl(o.alacak), `<span class="${BigInt(o.vadesiGecen) ? 'down' : ''}">Vadesi geçen ${tl(o.vadesiGecen)}</span>`, 'cariler')}
      ${kpi('Tedarikçilere borç', tl(o.borc), '', 'cariler')}
      ${kpi('Net çalışma sermayesi', tl(nisc), 'Nakit + alacak − borç', '', nisc < 0n ? 'down' : '')}
      ${kpi(son ? `${AY_ADI[+son.ay.slice(5) - 1]} sonucu` : 'Bu ay sonucu', son ? tl(son.fark) : '–', son ? `Gelir ${tl(son.gelir)} · gider ${tl(son.gider)}` : '', 'raporlar', son && BigInt(son.fark) < 0n ? 'down' : '')}
      ${kpi(o.kdv ? `${AY_ADI[+o.kdv.donem.slice(5) - 1]} KDV` : 'KDV', o.kdv ? tl(o.kdv.odenecek) : '–', 'Taslak, ödenecek', 'vergi')}
    </div>
    <div class="grid bk-iki">
      <div class="card tbl-wrap"><h2>Ay ay sonuç</h2>${ay.length ? `<table><thead><tr><th>Ay</th><th class="r">Gelir</th><th class="r">Gider</th><th class="r">Sonuç</th><th class="r">Kâr oranı</th><th style="width:34%"></th></tr></thead><tbody>
        ${ay.map(x => { const g = BigInt(x.gelir), f = BigInt(x.fark); const oran = g ? Number(f * 1000n / g) / 10 : null;
          return `<tr><td>${AY_ADI[+x.ay.slice(5) - 1]}</td><td class="r num">${tl(x.gelir)}</td><td class="r num">${tl(x.gider)}</td><td class="r num ${f < 0n ? 'down' : ''}">${tl(x.fark)}</td><td class="r num ${oran !== null && oran < 0 ? 'down' : ''}">${oran === null ? '–' : `${oran < 0 ? '−' : ''}%${Math.abs(oran).toLocaleString('tr-TR')}`}</td>
          <td><div class="bk-cubuk"><i style="width:${yuzde(x.gelir)}%"></i><i class="gd" style="width:${yuzde(x.gider)}%"></i></div></td></tr>`; }).join('')}</tbody></table>
        <div class="legend"><span><i style="background:var(--ink)"></i>Gelir</span><span><i style="background:#c5cfe0"></i>Gider</span></div>` : '<div class="empty">Bu yıl kayıt yok.</div>'}</div>
      <div class="bk-sag">
        <div class="card"><h2>Onay ve kontrol bekleyen</h2><div class="list">
          <div class="row tikla" data-git="belgeler"><div>Belgeler<small>Okunan ya da okunamayan, deftere yazılmayı bekleyen</small></div><span class="pill ${o.bekleyenBelge ? 'p-warn' : 'p-ok'}">${o.bekleyenBelge || 'Yok'}</span></div>
          <div class="row tikla" data-git="musavir"><div>Mali müşavir talepleri<small>Sizden belge ya da bilgi bekliyor</small></div><span class="pill ${o.acikTalep ? 'p-warn' : 'p-ok'}">${o.acikTalep || 'Yok'}</span></div>
          <div class="row tikla" data-git="kasa"><div>Banka hareketleri<small>Ekstreden gelen, eşleştirilecek</small></div><span class="pill p-ink">Aç</span></div>
          ${o.uyarilar.filter(u => u.onem === 'kritik').map(u => `<div class="row"><div>${esc(u.baslik)}<small>${esc(u.metin)}</small></div><span class="pill p-bad">Acil</span></div>`).join('')}
        </div></div>
        <div class="card"><h2>Yaklaşan vergi günleri</h2><div class="list">${yakin.map(t => `<div class="row"><div>${esc(kisaAd(t.ad))} <small>${esc(t.donem)} · son gün ${tarih(t.sonGun)}</small></div><span class="pill ${gunKaldi(t.sonGun) <= 3 ? 'p-bad' : gunKaldi(t.sonGun) <= 10 ? 'p-warn' : 'p-ink'}">${kalanYazi(t.sonGun)}</span></div>`).join('') || '<div class="empty">Yok</div>'}</div></div>
      </div>
    </div>`;
  // s === 2: İş kutusu
  const KONU = { belge: 'Belgeler', vergi: 'Vergi ve beyanname', stok: 'Stok', musavir: 'Mali müşavir', kasa: 'Kasa ve banka', banka: 'Kasa ve banka', cari: 'Cari hesaplar', fatura: 'Faturalar' };
  const gruplar = {};
  for (const u of o.uyarilar) { const k = String(u.hizmet ?? '').split('.')[0]; (gruplar[KONU[k] ?? 'Diğer'] ??= []).push({ ...u, ekran: UYARI_EKRAN[k] ?? 'ana' }); }
  for (const t of yakin) if (gunKaldi(t.sonGun) > 0) (gruplar['Vergi ve beyanname'] ??= []).push({ baslik: `${t.ad} (${t.donem})`, metin: `Son gün ${tarih(t.sonGun)} · ${kalanYazi(t.sonGun)}`, onem: gunKaldi(t.sonGun) <= 10 ? 'uyari' : 'bilgi', ekran: 'vergi' });
  const toplam = Object.values(gruplar).reduce((a, l) => a + l.length, 0);
  return `<div class="head"><div><h1>Ana Sayfa</h1><div class="sub">${toplam} iş · ${o.uyarilar.filter(u => u.onem === 'kritik').length} acil</div></div></div>
    <div class="grid bk-kutu">
      <div>${Object.entries(gruplar).map(([g, l]) => `<div class="card bk-grup"><h2>${g} <span class="pill p-ink">${l.length}</span></h2><div class="list">
        ${l.map(u => `<div class="row bk-is ${u.onem}"><div><b>${esc(u.baslik)}</b><small>${esc(u.metin)}</small></div><span class="bk-is-sag"><span class="pill ${(ONEM[u.onem] ?? ONEM.bilgi)[1]}">${(ONEM[u.onem] ?? ONEM.bilgi)[0]}</span><button class="btn sm" data-git="${u.ekran}">Aç</button></span></div>`).join('')}</div></div>`).join('')}</div>
      <div class="bk-dar">
        ${[['Kasa ve banka', tl(o.nakitToplam), 'kasa'], ['Alacak', tl(o.alacak), 'cariler'], ['Vadesi geçen', tl(o.vadesiGecen), 'cariler'], ['Borç', tl(o.borc), 'cariler'], ['KDV (taslak)', o.kdv ? tl(o.kdv.odenecek) : '–', 'vergi']].map(([l, v, g]) => `<div class="card kpi tikla" data-git="${g}"><div class="l">${l}</div><div class="v">${v}</div></div>`).join('')}
      </div>
    </div>`;
}

// ── Büyük işletme: Faturalar ──
FATURA.filtre ??= 'tumu';
function faturalarKlasik(l, tur) {
  const BELGE = { 'e-fatura': 'e-Fatura', 'e-arsiv': 'e-Arşiv' };
  const acik = l.filter(f => !f.iptal);
  const toplam = acik.reduce((a, f) => a + BigInt(f.odenecek), 0n);
  return `<div class="head"><div><h1>${tur === 'satis' ? 'Satış faturaları' : 'Alış faturaları'}</h1><div class="sub">${acik.length} fatura · toplam ${tl(toplam)}${l.length > acik.length ? ` · ${l.length - acik.length} iptal` : ''}</div></div>
    <div class="sp"></div>${faturaYeniDugme(tur === 'satis', 'btn ai')}</div>
  <div class="card tbl-wrap"><table><thead><tr><th>Tarih</th><th>No</th><th>${tur === 'satis' ? 'Müşteri' : 'Tedarikçi'}</th><th>Belge</th><th class="r">Matrah</th><th class="r">KDV</th><th class="r">Toplam</th><th>Durum</th></tr></thead><tbody>
  ${l.length ? l.map(f => `<tr class="tikla" data-fatura="${esc(f.anahtar)}" tabindex="0"><td class="num">${tarih(f.tarih)}</td><td class="num">${esc(f.no)}</td><td>${esc(f.cariUnvan)}</td><td>${BELGE[f.belgeTuru] ?? '–'}</td><td class="r num">${tl(f.matrah)}</td><td class="r num">${tl(f.kdv)}</td><td class="r num">${tl(f.odenecek)}</td><td>${f.iptal ? '<span class="pill p-bad">İptal</span>' : f.vadeTarihi && f.vadeTarihi < BUGUN ? '<span class="pill p-warn">Vadesi geçti</span>' : '<span class="pill p-ok">Kayıtlı</span>'}${gonderimRozeti(f)}</td></tr>`).join('') : `<tr><td colspan="8" class="empty">${tur === 'satis' ? 'Satış faturası yok.' : 'Alış faturası yok.'}</td></tr>`}
  </tbody></table></div>`;
}
function faturalarBuyuk(s, l, tur) {
  const BELGE = { 'e-fatura': 'e-Fatura', 'e-arsiv': 'e-Arşiv' };
  const head = `<div class="head"><div><h1>${tur === 'satis' ? 'Satış faturaları' : 'Alış faturaları'}</h1><div class="sub">${l.filter(f => !f.iptal).length} fatura · toplam ${tl(l.filter(f => !f.iptal).reduce((a, f) => a + BigInt(f.odenecek), 0n))}</div></div>
    <div class="sp"></div>${faturaYeniDugme(tur === 'satis', 'btn ai')}</div>`;
  const durum = f => (f.iptal ? '<span class="pill p-bad">İptal</span>' : f.vadeTarihi && f.vadeTarihi < BUGUN ? '<span class="pill p-warn">Vadesi geçti</span>' : '<span class="pill p-ok">Kayıtlı</span>') + gonderimRozeti(f);
  if (s === 1) {
    const buAy = (BUGUN || '').slice(0, 7);
    const F = { tumu: ['Tümü', () => true], gecikmis: ['Vadesi geçen', f => !f.iptal && f.vadeTarihi && f.vadeTarihi < BUGUN], buay: ['Bu ay', f => f.tarih.startsWith(buAy)], efatura: ['e-Fatura', f => f.belgeTuru === 'e-fatura'], earsiv: ['e-Arşiv', f => f.belgeTuru === 'e-arsiv'], iptal: ['İptal', f => f.iptal] };
    const sec = F[FATURA.filtre] ?? F.tumu, g = l.filter(sec[1]);
    return `${head}
      <div class="bk-filtre">${Object.entries(F).map(([k, [ad, fn]]) => `<button class="cip ${FATURA.filtre === k ? 'secili' : ''}" data-fatura-filtre="${k}">${ad} <b>${l.filter(fn).length}</b></button>`).join('')}
</div>
      <div class="card tbl-wrap"><div class="bk-toplu" id="fToplu"><span><b id="fSecSay">0</b> fatura seçili · toplam <b id="fSecTop">0,00 ₺</b></span><button class="btn sm" disabled>PDF indir</button><button class="btn sm" disabled>E-postayla gönder</button><button class="btn sm" disabled>Excel'e aktar</button></div>
      <table id="fTablo"><thead><tr><th style="width:28px"><input type="checkbox" data-fsec-hepsi aria-label="Hepsini seç"></th><th>Tarih</th><th>No</th><th>${tur === 'satis' ? 'Müşteri' : 'Tedarikçi'}</th><th>Vade</th><th class="r">Matrah</th><th class="r">KDV</th><th class="r">Toplam</th><th>Durum</th></tr></thead><tbody>
      ${g.length ? g.map(f => `<tr data-ara="${esc((f.no + ' ' + f.cariUnvan).toLocaleLowerCase('tr'))}"><td><input type="checkbox" data-fsec="${esc(f.odenecek)}"></td><td class="num">${tarih(f.tarih)}</td><td class="num"><button class="link" data-fatura="${esc(f.anahtar)}">${esc(f.no)}</button><small class="sub" style="display:block">${BELGE[f.belgeTuru] ?? ''}</small></td><td>${esc(f.cariUnvan)}</td>
        <td class="num">${f.vadeTarihi ? `${tarih(f.vadeTarihi)}${f.vadeTarihi < BUGUN && !f.iptal ? `<small class="down" style="display:block">${-gunKaldi(f.vadeTarihi)} gün geçti</small>` : ''}` : '–'}</td><td class="r num">${tl(f.matrah)}</td><td class="r num">${tl(f.kdv)}</td><td class="r num"><b>${tl(f.odenecek)}</b></td><td>${durum(f)}</td></tr>`).join('') : '<tr><td colspan="9" class="empty">Bu filtrede fatura yok.</td></tr>'}
      </tbody><tfoot><tr><td></td><td colspan="4">${sec[0]}: ${g.length} fatura</td><td class="r num">${tl(g.reduce((a, f) => a + BigInt(f.matrah), 0n))}</td><td class="r num">${tl(g.reduce((a, f) => a + BigInt(f.kdv), 0n))}</td><td class="r num">${tl(g.reduce((a, f) => a + BigInt(f.odenecek), 0n))}</td><td></td></tr></tfoot></table></div>`;
  }
  // s === 2: Bölmeli
  if (l.length) SONRA = async () => { await faturaGoster(l[0].anahtar); document.querySelector('.bl-satir')?.classList.add('secili'); };
  return `${head}<div class="bk-bolmeli">
    <div class="card bl-liste">${l.map(f => `<div class="bl-satir tikla" data-fatura="${esc(f.anahtar)}" data-ara="${esc((f.no + ' ' + f.cariUnvan).toLocaleLowerCase('tr'))}" tabindex="0"><div><b>${esc(f.cariUnvan)}</b><small class="sub">${esc(f.no)} · ${tarih(f.tarih)}</small></div><div class="r"><b class="num">${tl(f.odenecek)}</b>${durum(f)}</div></div>`).join('') || '<div class="empty">Fatura yok.</div>'}</div>
    <div id="faturaPanel" class="bl-detay"></div></div>`;
}

// ── Büyük işletme: Cari Hesaplar ──
async function carilerBuyuk(s, c) {
  const TUR = { musteri: 'Müşteri', tedarikci: 'Tedarikçi', 'musteri-tedarikci': 'Müşteri ve tedarikçi' };
  const head = (alt) => `<div class="head"><div><h1>${sayfaAdi('cariler')}</h1><div class="sub">${alt}</div></div><div class="sp"></div><button class="btn ai" data-cari-yeni>Yeni cari</button></div><div id="cariPanel"></div>`;
  if (s === 1) {
    RAPOR.bas ||= `${(BUGUN || new Date().toISOString()).slice(0, 4)}-01-01`; RAPOR.bit ||= (BUGUN || new Date().toISOString()).slice(0, 10);
    const r = await api(`/raporlar?bas=${RAPOR.bas}&bit=${RAPOR.bit}`);
    const en = r.yaslandirma.reduce((m, y) => { for (const f of ['g1_30', 'g31_60', 'g61_90', 'g90']) if (BigInt(y[f]) > m) m = BigInt(y[f]); return m; }, 1n);
    const isi = v => { const n = Number(BigInt(v) * 4n / en); return BigInt(v) ? `isi${Math.max(1, n)}` : ''; };
    const top = f => r.yaslandirma.reduce((a, y) => a + BigInt(y[f]), 0n);
    const alacak = top('toplam'), gecen = top('g1_30') + top('g31_60') + top('g61_90') + top('g90');
    const ted = c.filter(x => BigInt(x.borc));
    return `${head(`${c.length} cari · alacağın %${alacak ? Number(gecen * 100n / alacak) : 0}'i vadesini geçmiş`)}
      <div class="card tbl-wrap"><h2>Müşteri alacakları, gecikmeye göre</h2><table class="bk-yas"><thead><tr><th>Müşteri</th><th class="r">Vadesi gelmemiş</th><th class="r">1-30 gün</th><th class="r">31-60 gün</th><th class="r">61-90 gün</th><th class="r">90+ gün</th><th class="r">Toplam</th><th>Risk</th></tr></thead><tbody>
      ${r.yaslandirma.map(y => { const risk = BigInt(y.g90) || BigInt(y.g61_90) ? ['Yüksek', 'p-bad'] : BigInt(y.g31_60) ? ['Orta', 'p-warn'] : ['Düşük', 'p-ok'];
        return `<tr class="tikla" data-cari="${esc(y.cariKodu)}"><td>${esc(y.unvan)}</td><td class="r num">${tl(y.vadesiGelmemis)}</td>${['g1_30', 'g31_60', 'g61_90', 'g90'].map(f => `<td class="r num ${isi(y[f])}">${BigInt(y[f]) ? tl(y[f]) : '–'}</td>`).join('')}<td class="r num"><b>${tl(y.toplam)}</b></td><td><span class="pill ${risk[1]}">${risk[0]}</span></td></tr>`; }).join('') || '<tr><td colspan="8" class="empty">Açık alacak yok.</td></tr>'}
      </tbody><tfoot><tr><td>Toplam</td>${['vadesiGelmemis', 'g1_30', 'g31_60', 'g61_90', 'g90', 'toplam'].map(f => `<td class="r num">${tl(top(f))}</td>`).join('')}<td></td></tr></tfoot></table>
      <p class="sub">Renk koyulaştıkça o sütundaki tutar büyür. Satıra tıklayınca cari kartı açılır.</p></div>
      <div class="card tbl-wrap" style="margin-top:14px"><h2>Tedarikçilere borç</h2><table><thead><tr><th>Tedarikçi</th><th>Vergi no</th><th class="r">Borç</th></tr></thead><tbody>${ted.map(x => `<tr class="tikla" data-cari="${esc(x.kod)}"><td>${esc(x.unvan)}</td><td class="num">${esc(x.vergiNo ?? '')}</td><td class="r num">${tl(x.borc)}</td></tr>`).join('') || '<tr><td colspan="3" class="empty">Borç yok.</td></tr>'}</tbody></table></div>`;
  }
  if (c.length) SONRA = async () => { await cariGoster(c[0].kod); document.querySelector('.bl-satir')?.classList.add('secili'); };
  return `<div class="head"><div><h1>${sayfaAdi('cariler')}</h1><div class="sub">${c.length} kayıt</div></div><div class="sp"></div><button class="btn ai" data-cari-yeni>Yeni cari</button></div>
    <div class="bk-bolmeli"><div class="card bl-liste">
      ${c.map(x => `<div class="bl-satir tikla" data-cari="${esc(x.kod)}" data-ara="${esc((x.unvan + ' ' + (x.vergiNo ?? '')).toLocaleLowerCase('tr'))}" tabindex="0"><div><b>${esc(x.unvan)}</b><small class="sub">${TUR[x.tur] ?? esc(x.tur)} · ${x.eFatura ? 'e-Fatura' : 'e-Arşiv'}</small></div><div class="r"><b class="num ${BigInt(x.net) < 0n ? 'down' : ''}">${tl(x.net)}</b>${BigInt(x.vadesiGecen) ? '<span class="pill p-warn">Vadesi geçen</span>' : ''}</div></div>`).join('')}</div>
    <div id="cariPanel" class="bl-detay"></div></div>`;
}

// ── Büyük işletme: Kasa & Banka ──
async function kasaBuyuk(s, h) {
  const bas = `${(BUGUN || new Date().toISOString()).slice(0, 7)}-01`, bit = (BUGUN || new Date().toISOString()).slice(0, 10);
  const head = alt => `<div class="head"><div><h1>${sayfaAdi('kasa')}</h1><div class="sub">${alt}</div></div><div class="sp"></div><button class="btn" data-kasa="virman">Virman</button> <button class="btn ai" data-kasa="yeni">Yeni hesap</button></div><div id="kasaPanel"></div><div class="err" id="kasaHata" hidden></div>`;
  const toplam = h.filter(x => x.paraBirimi === 'TRY').reduce((a, x) => a + BigInt(x.bakiye), 0n);
  const hesapSerit = `<div class="bk-hesaplar">${h.map(x => `<button class="bk-hesap tikla" data-kasa-hesap="${esc(x.kod)}"><span class="sub">${x.tur === 'kasa' ? 'Kasa' : 'Banka'} · ${esc(x.hesap)}</span><b>${esc(x.ad)}</b><span class="num">${tl(x.bakiye)}</span>${x.bekleyen ? `<span class="pill p-warn">${x.bekleyen} bekleyen</span>` : ''}</button>`).join('')}<div class="bk-hesap toplam"><span class="sub">Toplam (TL)</span><b class="num">${tl(toplam)}</b></div></div>`;
  if (s === 1) {
    const detay = await Promise.all(h.filter(x => x.tur === 'banka').map(x => api(`/kasa-banka/hesap?kod=${encodeURIComponent(x.kod)}&bas=${bas}&bit=${bit}`)));
    const bek = detay.flatMap(d => d.bekleyen.map(b => ({ ...b, d })));
    KASA.kod = bek[0]?.hesapKodu ?? h[0]?.kod ?? ''; KASA.bas = bas; KASA.bit = bit;
    return `${head(`${bek.length} banka hareketi eşleştirme bekliyor`)}${hesapSerit}
      <div class="card"><div class="bk-esle-bas"><h2>Eşleştirme</h2><span class="sp"></span>${bek.some(x => x.oneriler[0]?.guven >= 90) ? '<button class="btn sm" data-hareket-toplu>%90 ve üzerini toplu onayla</button>' : ''}<label class="btn sm" style="cursor:pointer">Ekstre yükle<input type="file" id="ekstreDosya" hidden></label></div>
      ${bek.length ? `<div class="bk-esle">${bek.map(x => { const o = x.oneriler[0]; const secenek = x.d.karsiHesaplar.map(k => `<option value="${esc(k.kod)}" ${k.kod === o?.hesap ? 'selected' : ''}>${esc(k.kod)} ${esc(k.ad)}</option>`).join('');
        return `<div class="bk-esle-satir"><div class="bk-banka"><small class="sub">${tarih(x.tarih)} · ${esc(x.d.hesap.ad)}</small><b>${esc(x.aciklama)}</b><span class="num ${BigInt(x.tutar) < 0n ? 'down' : 'yukari'}">${tl(x.tutar)}</span></div>
          <div class="bk-ok">→</div>
          <div class="bk-oneri">${o ? `<small class="sub">Önerilen kayıt</small><div class="bk-guven"><i style="width:${o.guven}%"></i></div><small>%${o.guven} · ${esc(o.gerekce)}</small>` : '<small class="sub">Öneri yok; hesap seçin</small>'}
            <select data-hareket-hesap="${esc(x.id)}">${o ? '' : '<option value="">Seçin</option>'}${secenek}</select></div>
          <div class="bk-esle-dugme"><button class="btn sm pri" data-hareket-onayla="${esc(x.id)}">Onayla</button><button class="btn sm" data-hareket-yoksay="${esc(x.id)}">Yok say</button></div></div>`; }).join('')}</div>` : '<div class="empty">Eşleştirilecek banka hareketi yok.</div>'}</div>`;
  }
  RAPOR.bas ||= `${(BUGUN || new Date().toISOString()).slice(0, 4)}-01-01`; RAPOR.bit ||= (BUGUN || new Date().toISOString()).slice(0, 10);
  const n = (await api(`/raporlar?bas=${RAPOR.bas}&bit=${RAPOR.bit}`)).nakit;
  const gun = d => { const t = new Date(Date.parse(BUGUN || bit)); t.setUTCDate(t.getUTCDate() + d); return t.toISOString().slice(0, 10); };
  let bakiye = BigInt(n.bugunkuNakit);
  const haftalar = [0, 1, 2, 3].map(i => { const a = gun(i * 7 + 1), b = gun(i * 7 + 7);
    const gir = n.beklenenGiris.filter(x => x.tarih >= a && x.tarih <= b).reduce((t, x) => t + BigInt(x.tutar), 0n), cik = n.beklenenCikis.filter(x => x.tarih >= a && x.tarih <= b).reduce((t, x) => t + BigInt(x.tutar), 0n);
    const basB = bakiye; bakiye += gir - cik; return { a, b, basB, gir, cik, son: bakiye }; });
  return `${head(`${h.length} hesap · toplam ${tl(toplam)}`)}${hesapSerit}
    <div class="card tbl-wrap"><h2>Önümüzdeki dört hafta</h2><table><thead><tr><th>Hafta</th><th class="r">Başlangıç</th><th class="r">Beklenen giriş</th><th class="r">Beklenen çıkış</th><th class="r">Hafta sonu</th></tr></thead><tbody>
      ${haftalar.map((w, i) => `<tr><td>${i + 1}. hafta <small class="sub">${tarih(w.a)} – ${tarih(w.b)}</small></td><td class="r num">${tl(w.basB)}</td><td class="r num yukari">${w.gir ? tl(w.gir) : '–'}</td><td class="r num down">${w.cik ? tl(-w.cik) : '–'}</td><td class="r num"><b class="${w.son < 0n ? 'down' : ''}">${tl(w.son)}</b></td></tr>`).join('')}
    </tbody></table><p class="sub">Açık fatura vadeleri, çek ve senetlerden hesaplanır. Vadesi geçmiş alacakların ödeneceği varsayılmaz.${n.beklenenGiris.length || n.beklenenCikis.length ? '' : ' Önümüzdeki dört haftada vadesi gelen açık kalem yok.'}</p></div>`;
}

// ── Büyük işletme: Stok (depo tablosu) ──
function stokBuyuk(l, birimAdi) {
  const depolar = [...new Set(l.stoklar.flatMap(s => (s.depolar ?? []).map(d => d.ad ?? d.depo)))];
  const kol = depolar.length ? depolar : ['Merkez depo'];
  const kritik = l.stoklar.filter(s => s.kritik);
  return `<div class="head"><div><h1>${sayfaAdi('stok')}</h1><div class="sub">${l.stoklar.length} ürün · ${kol.length} depo${kritik.length ? ` · <span class="down">${kritik.length} ürün kritik</span>` : ''}</div></div><div class="sp"></div><button class="btn">Depolar arası transfer</button> <button class="btn ai" data-stok-yeni>Yeni stok kartı</button></div>
    <div id="stokPanel"></div>
    <div class="card tbl-wrap"><table><thead><tr><th>Kod</th><th>Ürün</th><th>Birim</th>${kol.map(d => `<th class="r">${esc(d)}</th>`).join('')}<th class="r">Toplam</th><th class="r">Kritik seviye</th><th class="r">Sipariş önerisi</th></tr></thead><tbody>
    ${l.stoklar.map(s => { const m = d => depolar.length ? ((s.depolar ?? []).find(x => (x.ad ?? x.depo) === d)?.miktar ?? '0') : s.miktar; const eksik = s.kritik ? Math.max(0, Number(s.kritikSeviye) * 2 - Number(s.miktar)) : 0;
      return `<tr class="tikla ${s.kritik ? 'bk-kritik' : ''}" data-stok="${esc(s.kod)}"><td class="num">${esc(s.kod)}</td><td>${esc(s.ad)}</td><td>${esc(birimAdi(s.birim))}</td>${kol.map(d => `<td class="r num ${Number(m(d)) <= 0 ? 'down' : ''}">${esc(m(d))}</td>`).join('')}<td class="r num"><b>${esc(s.miktar)}</b></td><td class="r num">${esc(s.kritikSeviye ?? '–')}</td><td class="r">${eksik ? `<span class="pill p-warn">${eksik} ${esc(birimAdi(s.birim))} sipariş</span>` : '–'}</td></tr>`; }).join('') || `<tr><td colspan="${6 + kol.length}" class="empty">Stok kartı yok.</td></tr>`}
    </tbody></table><p class="sub">Sipariş önerisi: kritik seviyenin iki katına tamamlayacak miktar. Öneri yalnız gösterilir, sipariş verilmez.</p></div>`;
}

// ── Büyük işletme: Vergi & Beyanname ──
const ayYaz = d => `${AY_ADI[+d.slice(5, 7) - 1]} ${d.slice(0, 4)}`;
function vergiBuyuk(s, v, tam) {
  const k = v.kdv, g = v.gecici;
  const aylar = Array.from({ length: 14 }, (_, i) => { const d = new Date(Date.UTC(+v.bugun.slice(0, 4), +v.bugun.slice(5, 7) - 1 - 12 + i, 1)); return d.toISOString().slice(0, 7); });
  const donemSec = `<label class="yan">Dönem <select id="vergiDonem">${aylar.map(a => `<option value="${a}" ${a === v.donem ? 'selected' : ''}>${ayYaz(a)}</option>`).join('')}</select></label>`;
  const head = `<div class="head"><div><h1>${sayfaAdi('vergi')}</h1><div class="sub">Taslaklar defterden hesaplanır; beyannameyi mali müşavir kontrol edip verir.</div></div><div class="sp"></div>${donemSec}</div>`;
  const ayrinti = `<details class="vergi-ayrinti"><summary class="link">Hesap ayrıntıları ve e-Beyanname dosyaları</summary>${tam.slice(tam.indexOf('<div class="grid kpis">'))}</details>`;
  if (s === 1) {
    const bul = m => v.takvim.find(t => t.mevzuat === m && t.donem === v.donem);
    const satirlar = [['KDV beyannamesi (1 No.lu)', bul('KDVK'), BigInt(k.odenecek) ? k.odenecek : null, k.uyarilar.length ? ['Kontrol gerekli', 'p-warn'] : ['Taslak hazır', 'p-ok'], 'ebyForm'],
      ['Muhtasar ve prim hizmet', bul('MUHSGK'), v.muhtasar.toplam, v.muhtasar.eksikKimlik ? ['Kimlik no eksik', 'p-bad'] : ['Taslak hazır', 'p-ok'], 'ebyMuhsgkForm'],
      ...v.takvim.filter(t => t.mevzuat === 'E-DEFTER' && t.sonGun >= v.bugun).slice(0, 1).map(t => ['e-Defter berat yükleme', t, null, ['Mühür gerekli', 'p-ink'], '']),
      ...(g && !g.hata ? [['Geçici vergi', v.takvim.find(t => t.mevzuat === 'GVK' && t.sonGun >= v.bugun), g.odenecek, ['Taslak hazır', 'p-ok'], 'ebyGeciciForm']] : [])];
    return `${head}<div class="card tbl-wrap"><h2>${ayYaz(v.donem)} beyannameleri</h2><table class="bk-masa"><thead><tr><th>Beyanname</th><th>Son gün</th><th>Kalan</th><th class="r">Tutar</th><th>Durum</th><th>Sorumlu</th><th></th></tr></thead><tbody>
      ${satirlar.map(([ad, t, tutar, [d, ds], form]) => `<tr><td><b>${ad}</b><small class="sub" style="display:block">${t ? `${esc(t.donem)} dönemi` : ''}</small></td><td class="num">${t ? tarih(t.sonGun) : '–'}</td><td>${t ? `<span class="pill ${gunKaldi(t.sonGun) < 0 ? 'p-ink' : gunKaldi(t.sonGun) <= 3 ? 'p-bad' : gunKaldi(t.sonGun) <= 10 ? 'p-warn' : 'p-ink'}">${kalanYazi(t.sonGun)}</span>` : ''}</td><td class="r num">${tutar === null ? '–' : `<b>${tl(tutar)}</b>`}</td><td><span class="pill ${ds}">${d}</span></td><td><span class="bk-avatar" title="Mali müşavir">MM</span></td><td>${form ? `<button class="btn sm" data-vergi-form="${form}">Dosyayı hazırla</button>` : ''}</td></tr>`).join('')}
      </tbody></table><p class="sub">KDV ${tl(k.hesaplananToplam)} hesaplanan − ${tl(k.indirilecekToplam)} indirilecek${BigInt(k.oncekiDevreden) ? ` − ${tl(k.oncekiDevreden)} önceki aydan devreden` : ''} = ${BigInt(k.odenecek) ? `${tl(k.odenecek)} ödenecek` : `${tl(k.sonrakiDevreden)} sonraki aya devreden`}.</p></div>${ayrinti}`;
  }
  const TUR = [['KDV', 'KDVK'], ['Muhtasar ve prim', 'MUHSGK'], ['e-Defter berat', 'E-DEFTER'], ['Geçici vergi', 'GVK']];
  const yil = v.donem.slice(0, 4);
  const AYK = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];
  return `${head}<div class="card tbl-wrap"><h2>${yil} beyanname takvimi</h2><table class="bk-izgara"><thead><tr><th>Beyanname</th>${AYK.map(a => `<th class="c">${a}</th>`).join('')}</tr></thead><tbody>
    ${TUR.map(([ad, m]) => `<tr><td><b>${ad}</b></td>${AYK.map((_, i) => { const ay = `${yil}-${String(i + 1).padStart(2, '0')}`; const t = v.takvim.find(x => x.mevzuat === m && x.sonGun.startsWith(ay));
      if (!t) return '<td class="c"></td>'; const kg = gunKaldi(t.sonGun); const sinif = kg < 0 ? 'gecti' : kg <= 10 ? 'yakin' : 'ileri';
      return `<td class="c"><span class="bk-hucre ${sinif}" title="${esc(t.ad)} · ${esc(t.donem)} dönemi · son gün ${tarih(t.sonGun)}">${t.sonGun.slice(8, 10)}<small>${esc(t.donem.slice(5))}</small></span></td>`; }).join('')}</tr>`).join('')}
    </tbody></table><div class="legend"><span><i class="bk-l gecti"></i>Son günü geçti</span><span><i class="bk-l yakin"></i>10 gün içinde</span><span><i class="bk-l ileri"></i>İleride</span></div>
    <p class="sub">Hücrede son günün günü ve altında beyannamenin dönemi yazar. Tatil nedeniyle kayan günler takvimde işlenmiştir.</p></div>${ayrinti}`;
}
$('#sayfa').addEventListener('click', e => { const b = e.target.closest('[data-vergi-form]'); if (!b) return; const d = $('.vergi-ayrinti'); if (d) d.open = true; document.getElementById(b.dataset.vergiForm)?.scrollIntoView({ block: 'center' }); });

// ── Büyük işletme: Personel & Bordro (ayrıntılı) ──
function bordroBuyuk(b, tam) {
  const top = f => b.satirlar.reduce((a, r) => a + BigInt(r[f]), 0n);
  const aylar = Array.from({ length: 14 }, (_, i) => { const d = new Date(Date.UTC(+(BUGUN || b.donem).slice(0, 4), +(BUGUN || b.donem).slice(5, 7) - 1 - 12 + i, 1)); return d.toISOString().slice(0, 7); });
  const S = [['brut', 'Brüt'], ['sgkIsci', 'SGK işçi'], ['issizlikIsci', 'İşsizlik işçi'], ['gvMatrahi', 'GV matrahı'], ['hesaplananGv', 'Hesaplanan GV'], ['asgariGvIstisnasi', 'GV istisnası'], ['gv', 'Gelir vergisi'], ['damga', 'Damga'], ['net', 'Net'], ['sgkIsveren', 'SGK işveren'], ['issizlikIsveren', 'İşsizlik işveren'], ['hazineIndirimi', 'Hazine indirimi'], ['isverenMaliyeti', 'İşveren maliyeti']];
  return `<div class="head"><div><h1>${sayfaAdi('bordro')}</h1><div class="sub">${b.personel.filter(p => !p.cikis).length} çalışan · ${ayYaz(b.donem)} bordrosu ${b.kayitli ? 'kesinleşti' : 'önizleme'}</div></div>
      <div class="sp"></div><label class="yan">Dönem <select id="bordroDonem">${aylar.map(a => `<option value="${a}" ${a === b.donem ? 'selected' : ''}>${ayYaz(a)}</option>`).join('')}</select></label> <button class="btn" data-tesvik>Teşvik önerisi</button> <button class="btn ai" data-personel-yeni>Personel ekle</button></div>
    <div id="bordroPanel"></div>
    <div class="bk-ozet">${[['Brüt', 'brut'], ['Net ödenecek', 'net'], ['Vergi (GV + damga)', null], ['SGK (işçi + işveren)', 'sgk'], ['İşveren maliyeti', 'isverenMaliyeti']].map(([ad, f]) => `<div><span class="sub">${ad}</span><b class="num">${tl(f === null ? top('gv') + top('damga') : f === 'sgk' ? top('sgkIsci') + top('issizlikIsci') + top('sgkIsveren') + top('issizlikIsveren') - top('hazineIndirimi') : top(f))}</b></div>`).join('')}</div>
    <div class="card tbl-wrap bk-genis"><h2>${ayYaz(b.donem)} bordrosu ${b.kayitli ? '<span class="pill p-ok">Kesinleşti</span>' : '<span class="pill p-warn">Önizleme</span>'}</h2>
      ${b.satirlar.length ? `<table><thead><tr><th>Personel</th>${S.map(([, ad]) => `<th class="r">${ad}</th>`).join('')}</tr></thead><tbody>
      ${b.satirlar.map(r => `<tr title="${esc(r.notlar.join(' · '))}"><td>${esc(r.ad)}</td>${S.map(([f]) => `<td class="r num ${f === 'net' || f === 'isverenMaliyeti' ? 'kalin' : ''}">${tl(r[f])}</td>`).join('')}</tr>`).join('')}
      </tbody><tfoot><tr><td>Toplam</td>${S.map(([f]) => `<td class="r num">${tl(top(f))}</td>`).join('')}</tr></tfoot></table>${b.kayitli ? bordroCiktilari(b) : '<button class="btn pri" data-bordro-kaydet style="margin-top:10px">Bordroyu kesinleştir (mali müşavir)</button>'}` : '<div class="empty">Bu ayda çalışan personel yok.</div>'}</div>
    ${b.kayitli ? '' : puantajKarti(b)}${tam.slice(tam.indexOf('<div class="personel-blok" style="margin-top:14px">'))}`;
}

// ── Büyük işletme: Mali Tablolar ──
RAPOR.secili ??= 'gelir';
function raporlarBuyuk(s, r, tam) {
  const g = r.gelirTablosu, b = r.bilanco;
  const satir = (ad, v, kalin) => `<div class="row"><div>${kalin ? `<b>${ad}</b>` : ad}</div><span class="num ${BigInt(v) < 0n ? 'down' : ''}">${kalin ? `<b>${tl(v)}</b>` : tl(v)}</span></div>`;
  const aralik = `<label class="yan">Başlangıç <input type="date" id="raporBas" value="${esc(r.bas)}"></label> <label class="yan">Bitiş <input type="date" id="raporBit" value="${esc(r.bit)}"></label>`;
  if (s === 1) {
    const yTop = f => r.yaslandirma.reduce((a, y) => a + BigInt(y[f]), 0n);
    const SEV = { kritik: ['Acil', 'p-bad'], uyari: ['Uyarı', 'p-warn'], bilgi: ['Bilgi', 'p-ink'] };
    const R = {
      gelir: ['Gelir tablosu', 'Satışlardan dönem kârına', () => `<div class="list">${satir('Brüt satışlar', g.brutSatislar)}${satir('Satış indirimleri (−)', -BigInt(g.indirimler))}${satir('Net satışlar', g.netSatislar, true)}${satir('Satışların maliyeti (−)', -BigInt(g.satislarinMaliyeti))}${satir('Brüt satış kârı', g.brutKar, true)}${satir('Faaliyet giderleri (−)', -BigInt(g.faaliyetGiderleri))}${satir('Faaliyet kârı', g.faaliyetKari, true)}${satir('Diğer gelirler', g.digerGelirler)}${satir('Diğer giderler (−)', -BigInt(g.digerGiderler))}${satir('Finansman giderleri (−)', -BigInt(g.finansmanGiderleri))}${satir('Olağan kâr', g.olaganKar, true)}${satir('Dönem kârı (vergi öncesi)', g.donemKari, true)}</div>`],
      bilanco: ['Bilanço', 'Varlıklar ve kaynaklar', () => `<div class="grid bk-iki-esit"><div><div class="sub">Aktif</div><div class="list">${b.aktif.map(x => satir(`${esc(x.kod)} ${esc(x.ad)}`, x.tutar)).join('')}${satir('Aktif toplamı', b.aktifToplam, true)}</div></div><div><div class="sub">Pasif</div><div class="list">${b.pasif.map(x => satir(`${esc(x.kod)} ${esc(x.ad)}`, x.tutar)).join('')}${satir('Pasif toplamı', b.pasifToplam, true)}</div></div></div>`],
      yas: ['Alacak yaşlandırma', 'Kim, ne kadar süredir borçlu', () => `<table><thead><tr><th>Müşteri</th><th class="r">Gelmemiş</th><th class="r">1-30</th><th class="r">31-60</th><th class="r">61-90</th><th class="r">90+</th><th class="r">Toplam</th></tr></thead><tbody>${r.yaslandirma.map(y => `<tr><td>${esc(y.unvan)}</td>${['vadesiGelmemis', 'g1_30', 'g31_60', 'g61_90', 'g90', 'toplam'].map(f => `<td class="r num">${tl(y[f])}</td>`).join('')}</tr>`).join('')}</tbody><tfoot><tr><td>Toplam</td>${['vadesiGelmemis', 'g1_30', 'g31_60', 'g61_90', 'g90', 'toplam'].map(f => `<td class="r num">${tl(yTop(f))}</td>`).join('')}</tr></tfoot></table>`],
      nakit: ['Nakit tahmini', 'Önümüzdeki 30 gün', () => `<div class="list">${satir('Bugünkü kasa ve banka', r.nakit.bugunkuNakit, true)}${satir(`Beklenen tahsilat (${r.nakit.beklenenGiris.length})`, r.nakit.beklenenGiris.reduce((a, x) => a + BigInt(x.tutar), 0n))}${satir(`Beklenen ödeme (${r.nakit.beklenenCikis.length})`, -r.nakit.beklenenCikis.reduce((a, x) => a + BigInt(x.tutar), 0n))}${r.nakit.son ? satir(`30 gün sonra (${tarih(r.nakit.son.tarih)})`, r.nakit.son.bakiye, true) : ''}</div>`],
      merkez: ['Masraf merkezleri', 'Şube, proje ya da departman sonucu', () => r.merkezler.length ? `<table><thead><tr><th>Merkez</th><th class="r">Gelir</th><th class="r">Gider</th><th class="r">Sonuç</th></tr></thead><tbody>${r.merkezler.map(m => `<tr><td>${esc(m.merkez)} ${esc(m.ad)}</td><td class="r num">${tl(m.gelir)}</td><td class="r num">${tl(m.gider)}</td><td class="r num">${tl(m.sonuc)}</td></tr>`).join('')}</tbody></table>` : '<div class="empty">Masraf merkezi tanımlı değil.</div>'],
      denetim: ['Dijital denetim', 'İncelemede ilk bakılanlar', () => `<div class="list">${r.denetim.map(x => `<div class="row"><div>${esc(x.baslik)}<small>${esc(x.ayrinti)}</small></div><span class="pill ${(SEV[x.seviye] ?? SEV.bilgi)[1]}">${(SEV[x.seviye] ?? SEV.bilgi)[0]}</span></div>`).join('') || '<div class="empty">Bulgu yok.</div>'}</div>`],
    };
    const sec = R[RAPOR.secili] ?? R.gelir;
    return `<div class="head"><div><h1>${sayfaAdi('raporlar')}</h1><div class="sub">${tarih(r.bas)} – ${tarih(r.bit)}</div></div><div class="sp"></div>${aralik}</div>
      <div class="bk-rapor"><nav class="card bk-rapor-menu">${Object.entries(R).map(([k, [ad, acik]]) => `<button class="${(R[RAPOR.secili] ? RAPOR.secili : 'gelir') === k ? 'secili' : ''}" data-rapor-sec="${k}"><b>${ad}</b><small>${acik}${k === 'denetim' && r.denetim.length ? ` · ${r.denetim.length} bulgu` : ''}</small></button>`).join('')}</nav>
      <div class="card tbl-wrap"><div class="bk-rapor-bas"><h2>${sec[0]}</h2><span class="sp"></span><button class="btn sm">PDF</button><button class="btn sm">Excel</button></div>${sec[2]()}</div></div>`;
  }
  const kod = (l, on) => l.filter(x => on.some(o => String(x.kod).startsWith(o))).reduce((a, x) => a + BigInt(x.tutar), 0n);
  const donen = kod(b.aktif, ['1']), nakitV = kod(b.aktif, ['10']), alac = kod(b.aktif, ['12']), kvyk = kod(b.pasif, ['3']), oz = kod(b.pasif, ['5']);
  const yuzdeS = (a, c) => c ? Number(a * 1000n / c) / 10 : null, katS = (a, c) => c ? Number(a * 100n / c) / 100 : null;
  const gunS = Math.max(1, Math.round((Date.parse(r.bit) - Date.parse(r.bas)) / 86_400_000) + 1);
  const ns = BigInt(g.netSatislar);
  const O = [
    ['Brüt kâr marjı', yuzdeS(BigInt(g.brutKar), ns), '%', 'Her 100 TL satışın maliyet düşüldükten sonra kalan kısmı.', v => v >= 20],
    ['Faaliyet kâr marjı', yuzdeS(BigInt(g.faaliyetKari), ns), '%', 'Giderler de düşülünce 100 TL satıştan kalan.', v => v >= 5],
    ['Cari oran', katS(donen, kvyk), 'kat', 'Bir yıl içinde paraya dönecek varlıkların kısa vadeli borçlara oranı. 1,5 ve üstü rahat sayılır.', v => v >= 1.5],
    ['Nakit oranı', katS(nakitV, kvyk), 'kat', 'Yalnız kasa ve bankadaki parayla kısa vadeli borçların ne kadarı ödenir.', v => v >= 0.2],
    ['Özkaynak oranı', yuzdeS(oz, BigInt(b.pasifToplam)), '%', 'Varlıkların ne kadarı ortakların parasıyla, ne kadarı borçla finanse edilmiş.', v => v >= 40],
    ['Alacak tahsil süresi', ns ? Math.round(Number(alac) / Number(ns) * gunS) : null, 'gün', 'Bir satışın parası ortalama kaç günde tahsil ediliyor.', v => v <= 60],
  ];
  return `<div class="head"><div><h1>${sayfaAdi('raporlar')}</h1><div class="sub">${tarih(r.bas)} – ${tarih(r.bit)} · oranlar defterden anında hesaplanır</div></div><div class="sp"></div>${aralik}</div>
    <div class="bk-ozet">${[['Net satışlar', g.netSatislar], ['Brüt kâr', g.brutKar], ['Faaliyet kârı', g.faaliyetKari], ['Dönem kârı', g.donemKari], ['Kasa ve banka', r.nakit.bugunkuNakit]].map(([a, v]) => `<div><span class="sub">${a}</span><b class="num ${BigInt(v) < 0n ? 'down' : ''}">${tl(v)}</b></div>`).join('')}</div>
    <div class="bk-oranlar">${O.map(([ad, v, birim, acik, iyi]) => `<div class="card bk-oran ${v === null ? '' : iyi(v) ? 'iyi' : 'dikkat'}"><span class="sub">${ad}</span><b class="num">${v === null ? '–' : birim === '%' ? `%${v.toLocaleString('tr-TR')}` : `${v.toLocaleString('tr-TR')} ${birim}`}</b><small>${acik}</small>${v === null ? '' : `<span class="pill ${iyi(v) ? 'p-ok' : 'p-warn'}">${iyi(v) ? 'İyi' : 'Dikkat'}</span>`}</div>`).join('')}</div>
    <details class="vergi-ayrinti"><summary class="link">Tablolar (gelir tablosu, bilanço, yaşlandırma, nakit, denetim)</summary>${tam.slice(tam.indexOf('<div class="grid two">'))}</details>`;
}
$('#sayfa').addEventListener('click', e => { const b = e.target.closest('[data-rapor-sec]'); if (b) { RAPOR.secili = b.dataset.raporSec; git('raporlar'); } });

// ── Büyük işletme: Hesap Bakiyeleri (gruplu ağaç) ──
const HESAP_SINIF_MUH = { 1: 'Dönen varlıklar', 2: 'Duran varlıklar', 3: 'Kısa vadeli yabancı kaynaklar', 4: 'Uzun vadeli yabancı kaynaklar', 5: 'Özkaynaklar', 6: 'Gelir tablosu hesapları', 7: 'Maliyet hesapları', 8: 'Serbest', 9: 'Nazım hesaplar' };
function bakiyelerBuyuk(m) {
  const gr = {}; for (const s of m.satirlar) (gr[s.hesap[0]] ??= []).push(s);
  const t = (l, f) => l.reduce((a, s) => a + BigInt(s[f]), 0n);
  return `<div class="head"><div><h1>Hesap Bakiyeleri</h1><div class="sub">${tarih(m.bas)} – ${tarih(m.bit)} · ${m.dengede ? '<span class="pill p-ok">Dengede</span>' : '<span class="pill p-bad">Denge bozuk</span>'}</div></div>
      <div class="sp"></div><label class="yan"><input type="checkbox" id="bakiyeDetay" ${BAKIYE.detay ? 'checked' : ''}> Alt hesaplar</label>
      <label class="yan">Başlangıç <input type="date" id="bakiyeBas" value="${esc(m.bas)}"></label><label class="yan">Bitiş <input type="date" id="bakiyeBit" value="${esc(m.bit)}"></label></div>
    <div id="bakiyePanel"></div>
    <div class="card tbl-wrap"><table class="bk-agac"><thead><tr><th>Hesap</th><th class="r">Borç</th><th class="r">Alacak</th><th class="r">Borç bakiye</th><th class="r">Alacak bakiye</th></tr></thead>
    ${Object.entries(gr).map(([k, l]) => `<tbody class="bk-agac-grup"><tr class="grup-satir" data-agac="${k}"><td><span class="ok">▾</span> <b>${k} · ${HESAP_SINIF_MUH[k] ?? ''}</b> <small class="sub">${l.length} hesap</small></td><td class="r num">${tl(t(l, 'borc'))}</td><td class="r num">${tl(t(l, 'alacak'))}</td><td class="r num"><b>${tl(t(l, 'borcBakiye'))}</b></td><td class="r num"><b>${tl(t(l, 'alacakBakiye'))}</b></td></tr>
      ${l.map(s => `<tr class="tikla alt" data-bakiye-hesap="${esc(s.hesap)}"><td><span class="num">${esc(s.hesap)}</span> ${esc(s.ad)}</td><td class="r num">${tl(s.borc)}</td><td class="r num">${tl(s.alacak)}</td><td class="r num">${tl(s.borcBakiye)}</td><td class="r num">${tl(s.alacakBakiye)}</td></tr>`).join('')}</tbody>`).join('')}
    <tfoot><tr><td>Toplam</td><td class="r num">${tl(m.toplam.borc)}</td><td class="r num">${tl(m.toplam.alacak)}</td><td class="r num">${tl(m.toplam.borcBakiye)}</td><td class="r num">${tl(m.toplam.alacakBakiye)}</td></tr></tfoot></table></div>
    <p class="sub" style="margin-top:8px">Grup satırına tıklayınca grup kapanır ya da açılır; hesaba tıklayınca hareketleri (muavin) açılır.</p>`;
}
$('#sayfa').addEventListener('click', e => { const g = e.target.closest('[data-agac]'); if (g) g.closest('tbody').classList.toggle('kapali'); });

// ── Büyük işletme: Belgeler (toplu onay) ──
function belgelerBuyuk(b, DURUM, KANAL) {
  const okunan = b.filter(x => x.durum === 'okundu'), sorunlu = b.filter(x => x.durum === 'okunamadi' || x.durum === 'mukerrer');
  return `<div class="head"><div><h1>${sayfaAdi('belgeler')}</h1><div class="sub">${okunan.length} belge onay bekliyor · ${sorunlu.length} sorunlu · hiçbiri onaysız deftere yazılmaz</div></div>
      <div class="sp"></div><label class="btn ai" style="cursor:pointer">Belge yükle<input type="file" id="belgeDosya" accept="image/*,application/pdf,.xml,.zip" multiple hidden></label></div>
    <div id="belgePanel"></div>
    <div class="card tbl-wrap"><div class="bk-toplu" id="bToplu"><span><b id="bSecSay">0</b> belge seçili</span><button class="btn sm pri" data-belge-toplu disabled>Seçilenleri sırayla onayla</button><span class="sub">Önerilen hesap doğruysa onay bir tık; değilse belge açılır, düzeltilir.</span></div>
      <table><thead><tr><th style="width:28px"><input type="checkbox" data-bsec-hepsi aria-label="Hepsini seç"></th><th>Geldi</th><th>Kanal</th><th>Satıcı</th><th>Belge tarihi</th><th class="r">Tutar</th><th>Okuma güveni</th><th>Önerilen hesap</th><th>Durum</th></tr></thead><tbody>
      ${b.map(x => `<tr class="${x.durum === 'okundu' ? '' : 'bk-sorunlu'}"><td>${x.durum === 'okundu' ? `<input type="checkbox" data-bsec="${esc(x.id)}">` : ''}</td><td class="num">${tarih(x.geldi)}</td><td>${KANAL[x.kanal] ?? esc(x.kanal)}</td><td><button class="link" data-belge="${esc(x.id)}">${esc(x.unvan ?? x.dosyaAdi)}</button>${x.unvan ? `<small class="sub" style="display:block">${esc(x.dosyaAdi)}</small>` : ''}</td><td class="num">${tarih(x.tarih)}</td><td class="r num">${x.toplam ? tl(x.toplam) : '–'}</td>
        <td>${x.guven ? `<div class="bk-guven kucuk"><i style="width:${x.guven}%"></i></div><small>%${x.guven}</small>` : '–'}</td><td>${x.oneri ? `<span class="num">${esc(x.oneri.giderHesabi)}</span><small class="sub bk-neden">${esc(x.oneri.neden)}</small>` : x.hata ? `<small class="down bk-neden">${esc(x.hata)}</small>` : ''}</td>
        <td><span class="pill ${(DURUM[x.durum] ?? ['', 'p-ink'])[1]}">${(DURUM[x.durum] ?? [esc(x.durum)])[0]}</span></td></tr>`).join('') || '<tr><td colspan="9" class="empty">Belge yok.</td></tr>'}
      </tbody></table></div>
    <details class="card" style="margin-top:14px"><summary><b>Belgelerin geldiği yollar</b> · e-posta, WhatsApp, klasör, e-Fatura</summary><p class="sub">Ayarlar burada; klasik görünümdeki formların aynısı.</p></details>`;
}
$('#sayfa').addEventListener('change', e => {
  if (e.target.matches('[data-fsec], [data-fsec-hepsi]')) {
    if (e.target.matches('[data-fsec-hepsi]')) document.querySelectorAll('[data-fsec]').forEach(c => { if (!c.closest('tr').hidden) c.checked = e.target.checked; });
    const s = [...document.querySelectorAll('[data-fsec]:checked')];
    $('#fSecSay').textContent = s.length; $('#fSecTop').textContent = tl(s.reduce((a, c) => a + BigInt(c.dataset.fsec), 0n));
    document.querySelectorAll('#fToplu button').forEach(b => { b.disabled = !s.length; }); $('#fToplu').classList.toggle('dolu', !!s.length);
  }
  if (e.target.matches('[data-bsec], [data-bsec-hepsi]')) {
    if (e.target.matches('[data-bsec-hepsi]')) document.querySelectorAll('[data-bsec]').forEach(c => { c.checked = e.target.checked; });
    const n = document.querySelectorAll('[data-bsec]:checked').length;
    $('#bSecSay').textContent = n; $('[data-belge-toplu]').disabled = !n; $('#bToplu').classList.toggle('dolu', !!n);
  }
});
$('#sayfa').addEventListener('click', async e => {
  const f = e.target.closest('[data-fatura-filtre]'); if (f) { FATURA.filtre = f.dataset.faturaFiltre; return git('faturalar'); }
  if (e.target.closest('[data-belge-toplu]')) { const ilk = $('[data-bsec]:checked'); if (ilk) await belgeGoster(ilk.dataset.bsec); $('#belgePanel').scrollIntoView({ block: 'start' }); }
  const bl = e.target.closest('.bl-satir'); if (bl) document.querySelectorAll('.bl-satir').forEach(x => x.classList.toggle('secili', x === bl));
});
$('#sayfa').addEventListener('input', e => {
  const t = e.target;
  if (t.dataset.tabloAra) { const q = t.value.toLocaleLowerCase('tr'); document.querySelectorAll(`#${t.dataset.tabloAra} tbody tr[data-ara]`).forEach(r => { r.hidden = !r.dataset.ara.includes(q); }); }
  if (t.dataset.listeAra) { const q = t.value.toLocaleLowerCase('tr'); document.querySelectorAll(`.${t.dataset.listeAra}`).forEach(r => { r.hidden = !r.dataset.ara.includes(q); }); }
});

// ── Büyük işletme: Mali Müşavirim (talep panosu) ──
function musavirBuyuk(m, mm, talepSatiri, aktarim) {
  const sut = (d, ad) => { const l = m.talepler.filter(t => t.durum === d); return `<div class="bk-pano-sutun"><h3>${ad} <span class="pill ${TALEP_DURUM[d][1]}">${l.length}</span></h3>${l.map(t => `<div class="card bk-pano-kart tikla" data-talep="${t.no}"><span class="pill p-ink">${TALEP_TUR[t.tur] ?? esc(t.tur)}</span><b>${esc(t.baslik)}</b><small class="sub">${esc(t.ayrinti ?? '')}</small><small>${t.donem ? `${esc(t.donem)} · ` : ''}${t.sonTarih ? `son gün ${tarih(t.sonTarih)} (${kalanYazi(t.sonTarih)})` : ''}</small></div>`).join('') || '<div class="empty">Yok</div>'}</div>`; };
  return `<div class="head"><div><h1>${sayfaAdi('musavir')}</h1><div class="sub">Talepler durumlarına göre; her adım tarih ve kişi adıyla saklanır</div></div><div class="sp"></div>${mm ? '<button class="btn ai" data-talep-yeni>Yeni talep</button>' : ''}</div>
    <div id="musavirPanel"></div>
    <div class="bk-pano">${sut('acik', 'Açık')}${sut('yanitlandi', 'Yanıtlandı')}${sut('kapandi', 'Kapandı')}</div>
    <div class="card" style="margin-top:14px"><h2>Mesajlar</h2><div class="list sohbet">${m.mesajlar.map(x => `<div class="row"><div>${esc(x.metin)}<small>${esc(x.kim)} · ${tarih(x.zaman)}</small></div></div>`).join('') || '<div class="empty">Henüz mesaj yok.</div>'}</div>
      <form id="mesajFormu" class="row" style="margin-top:10px;gap:8px"><input name="metin" placeholder="Yazın" required style="flex:1"><button class="btn sm pri">Gönder</button></form><div class="err" id="mesajHata" hidden></div></div>
    ${aktarim}`;
}

// ── MALİ MÜŞAVİR OFİSİ ──
// Bütün mükelleflerin bu dönem işleri: her mükellef × takvimdeki her yaklaşan beyanname. Durum mükellefin o ayki kaydından gelir.
function ofisIsleri(o, takvim, bugun) {
  const isler = [];
  for (const m of o.mukellefler) for (const t of takvim.filter(x => x.sonGun >= bugun)) {
    const ay = m.aylar?.find(a => a.donem === t.donem);
    const d = m.hata ? ['Defter açılamadı', 'p-bad'] : ay?.durum === 'kapandi' ? ['Kapandı', 'p-ok'] : (m.okunamayan || m.onayBekleyen) ? ['Belge bekliyor', 'p-warn'] : m.acikTalep ? ['Mükelleften yanıt bekleniyor', 'p-warn'] : ['Hazırlanacak', 'p-ink'];
    isler.push({ m, t, d, sorumlu: o.atamalar?.[m.vkn] ?? [] });
  }
  return isler.sort((a, b) => a.t.sonGun.localeCompare(b.t.sonGun) || a.m.unvan.localeCompare(b.m.unvan, 'tr'));
}
const KISA_AD = { 'KDV beyannamesi ve ödemesi': 'KDV', 'Muhtasar ve prim hizmet beyannamesi': 'Muhtasar ve prim', 'e-Defter berat yükleme': 'e-Defter berat', 'Geçici vergi beyannamesi': 'Geçici vergi' };
const kisaAd = a => KISA_AD[a] ?? a;
const unvanKisa = u => esc(String(u).replace(' (DENEME)', ''));
const gunAdi = d => ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'][new Date(d + 'T00:00:00Z').getUTCDay()];
function sorumluYaz(o, l) { return l.length ? l.map(id => `<span class="bk-avatar" title="${esc(o.calisanlar?.find(c => c.id === id)?.ad ?? id)}">${basHarf(o.calisanlar?.find(c => c.id === id)?.ad ?? id)}</span>`).join('') : '<span class="bk-avatar ben" title="Siz">Siz</span>'; }
function oncelik(m) {
  const gecmisAcik = (m.aylar ?? []).filter(a => a.donem < (BUGUN || '').slice(0, 7) && a.durum !== 'kapandi' && a.fisSayisi).length;
  const nedenler = [];
  if (m.hata) nedenler.push(['Defter açılamadı', 'p-bad']);
  if (m.kritikBulgu) nedenler.push([`${m.kritikBulgu} kritik bulgu`, 'p-bad']);
  if (m.okunamayan) nedenler.push([`${m.okunamayan} okunamayan belge`, 'p-warn']);
  if (m.onayBekleyen) nedenler.push([`${m.onayBekleyen} belge onay bekliyor`, 'p-warn']);
  if (m.acikTalep) nedenler.push([`${m.acikTalep} açık talep`, 'p-ink']);
  if (gecmisAcik) nedenler.push([`${gecmisAcik} geçmiş ay kapanmadı`, 'p-ink']);
  return { puan: (m.hata ? 100 : 0) + m.kritikBulgu * 30 + m.okunamayan * 10 + m.onayBekleyen * 5 + m.acikTalep * 8 + gecmisAcik * 3, nedenler };
}
async function ofisVerisi() {
  OFIS_DURUM.yil ||= Number((BUGUN || new Date().toISOString()).slice(0, 4));
  const [o, a] = await Promise.all([api(`/ofis?yil=${OFIS_DURUM.yil}`), api('/ana-sayfa')]);
  BUGUN = a.bugun; $('#tarih').textContent = tarih(a.bugun); OFIS_LISTE = o.mukellefler ?? [];
  if (simgeli() || ornek('menu') === 1) menuCiz(aktif);
  return { o, a };
}
Object.assign(SAYFALAR, {
  async ofisAna() {
    const { o, a } = await ofisVerisi(), t = o.toplam, s = ornek('ofisAna');
    $('#firma').textContent = 'Mali müşavir ofisi';
    const isler = ofisIsleri(o, a.takvim, a.bugun), acikIs = isler.filter(x => x.d[0] !== 'Kapandı');
    const head = `<div class="head"><div><h1>Ofis Paneli</h1><div class="sub">${t.mukellef} mükellef · ${tarih(a.bugun)}</div></div><div class="sp"></div><button class="btn" data-git="mukellefler">Mükellefler</button> <button class="btn ai" data-git="isTakvimi">Beyanname takvimi</button></div><div id="ofisPanel"></div>`;
    const kpi = `<div class="grid kpis">
      <div class="card kpi tikla" data-git="isTakvimi"><div class="l">Bu dönem verilecek beyanname</div><div class="v">${acikIs.length}</div><div class="d">${isler.length - acikIs.length} tanesi kapandı</div></div>
      <div class="card kpi tikla" data-git="ofisIstekler"><div class="l">Onay bekleyen belge</div><div class="v">${t.onayBekleyen}</div><div class="d ${t.okunamayan ? 'down' : ''}">${t.okunamayan} belge okunamadı</div></div>
      <div class="card kpi tikla" data-git="ofisIstekler"><div class="l">Mükelleften yanıt beklenen</div><div class="v">${t.acikTalep}</div><div class="d">Açık talep</div></div>
      <div class="card kpi tikla" data-git="mukellefler"><div class="l">Sorunlu mükellef</div><div class="v ${t.hatali || t.kritikBulgu ? 'down' : ''}">${t.hatali + (t.kritikBulgu ? 1 : 0)}</div><div class="d">Defteri açılamayan ya da kritik bulgulu</div></div></div>`;
    const dikkat = o.mukellefler.map(m => ({ m, ...oncelik(m) })).filter(x => x.puan).sort((x, y) => y.puan - x.puan);
    const dikkatKart = `<div class="card"><h2>Dikkat isteyen mükellefler</h2><div class="list">${dikkat.map(x => `<div class="row"><div><b>${unvanKisa(x.m.unvan)}</b><small>${x.nedenler.map(([n, c]) => `<span class="pill ${c}">${n}</span>`).join(' ')}</small></div>${x.m.hata ? '' : `<button class="btn sm" data-ofis="gec" data-vkn="${esc(x.m.vkn)}">Aç</button>`}</div>`).join('') || '<div class="empty">Hepsi yolunda.</div>'}</div></div>`;
    if (s === 1) {
      const ay = ((acikIs.find(x => x.t.sonGun > a.bugun) ?? acikIs[0])?.t.sonGun ?? a.bugun).slice(0, 7), ilk = new Date(ay + '-01T00:00:00Z'), gunSay = new Date(Date.UTC(+ay.slice(0, 4), +ay.slice(5, 7), 0)).getUTCDate();
      const bosluk = (ilk.getUTCDay() + 6) % 7;
      const gunIs = d => isler.filter(x => x.t.sonGun === d);
      const hucre = i => { const d = `${ay}-${String(i).padStart(2, '0')}`, l = gunIs(d), tur = [...new Set(l.map(x => kisaAd(x.t.ad)))];
        return `<div class="bk-gun ${d === a.bugun ? 'bugun' : ''} ${d < a.bugun ? 'gecmis' : ''} ${l.length ? 'dolu' : ''}"><span class="no">${i}</span>${tur.map(tt => { const n = l.filter(x => kisaAd(x.t.ad) === tt); const acik = n.filter(x => x.d[0] !== 'Kapandı').length; return `<span class="bk-etiket ${acik ? '' : 'bitti'}" title="${n.map(x => unvanKisa(x.m.unvan)).join(', ')}">${tt} <b>${acik}/${n.length}</b></span>`; }).join('')}</div>`; };
      return `${head}${kpi}<div class="grid bk-iki" style="margin-top:14px"><div class="card"><h2>${ayYaz(ay)}</h2><div class="bk-takvim">${['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'].map(g => `<span class="bk-gb">${g}</span>`).join('')}${'<div class="bk-gun bos"></div>'.repeat(bosluk)}${Array.from({ length: gunSay }, (_, i) => hucre(i + 1)).join('')}</div>
        <p class="sub">Etikette "kalan / toplam": o gün son günü olan beyannamelerden kaçının henüz kapanmadığı. Üzerine gelince mükellefler görünür.</p></div>${dikkatKart}</div>`;
    }
    if (s === 2) {
      const ekip = (o.calisanlar ?? []).map(c => [c.id, c.ad, c.rol === 'mali-musavir' ? 'Mali müşavir · kimseye atanmamış mükellefler' : ROL_ADI[c.rol] ?? c.rol, c.rol === 'mali-musavir']);
      return `${head}${kpi}<div class="bk-ekip">${ekip.map(([id, ad, rol, mm]) => { const l = o.mukellefler.filter(m => mm ? !(o.atamalar?.[m.vkn] ?? []).length : (o.atamalar?.[m.vkn] ?? []).includes(id)); const yuk = l.reduce((x, m) => x + oncelik(m).puan, 0);
        return `<div class="card bk-ekip-sutun"><div class="bk-ekip-bas"><span class="bk-avatar buyuk">${basHarf(ad)}</span><div><b>${esc(ad)}</b><small class="sub">${esc(rol)} · ${l.length} mükellef</small></div></div><div class="bk-yuk"><i style="width:${Math.min(100, yuk * 2)}%"></i></div>
          ${l.map(m => { const p = oncelik(m); const kap = (m.aylar ?? []).filter(x => x.durum === 'kapandi').length; return `<div class="bk-ekip-mk"><b>${unvanKisa(m.unvan)}</b><small class="sub">${m.hata ? 'Defter açılamadı' : `${kap}/12 ay kapandı`}</small>${p.nedenler.slice(0, 2).map(([n, c]) => `<span class="pill ${c}">${n}</span>`).join(' ')}</div>`; }).join('') || '<div class="empty">Mükellef yok</div>'}</div>`; }).join('')}</div>`;
    }
    const gunler = [...new Set(acikIs.map(x => x.t.sonGun))].slice(0, 4);
    return `${head}${kpi}<div class="grid bk-iki" style="margin-top:14px"><div class="card tbl-wrap"><h2>Son günü yaklaşan işler</h2><table><tbody>
      ${gunler.map(g => `<tr class="bk-gun-bas"><td colspan="4"><b>${tarih(g)} ${gunAdi(g)}</b> <span class="pill ${gunKaldi(g) <= 3 ? 'p-bad' : gunKaldi(g) <= 10 ? 'p-warn' : 'p-ink'}">${kalanYazi(g)}</span></td></tr>
        ${acikIs.filter(x => x.t.sonGun === g).map(x => `<tr><td>${unvanKisa(x.m.unvan)}</td><td>${kisaAd(x.t.ad)} <small class="sub">${esc(x.t.donem)}</small></td><td><span class="pill ${x.d[1]}">${x.d[0]}</span></td><td class="r">${sorumluYaz(o, x.sorumlu)} ${x.m.hata ? '' : `<button class="btn sm" data-ofis="gec" data-vkn="${esc(x.m.vkn)}">Aç</button>`}</td></tr>`).join('')}`).join('') || '<tr><td class="empty">Yaklaşan iş yok.</td></tr>'}
      </tbody></table></div>${dikkatKart}</div>`;
  },
  async isTakvimi() {
    const { o, a } = await ofisVerisi(), s = ornek('isTakvimi');
    const isler = ofisIsleri(o, a.takvim, a.bugun);
    const head = `<div class="head"><div><h1>Beyanname Takvimi</h1><div class="sub">${isler.length} iş · ${isler.filter(x => x.d[0] === 'Kapandı').length} kapandı · son günler GİB takviminden, tatil kaymaları işlenmiş</div></div></div><div id="ofisPanel"></div>`;
    if (s === 1) {
      const turler = [...new Map(a.takvim.filter(t => t.sonGun >= a.bugun).map(t => [`${t.ad}|${t.donem}`, t])).values()];
      return `${head}<div class="card tbl-wrap"><table class="bk-izgara-mk"><thead><tr><th>Mükellef</th>${turler.map(t => `<th>${kisaAd(t.ad)}<small class="sub" style="display:block">${esc(t.donem)} · ${tarih(t.sonGun)}</small></th>`).join('')}<th></th></tr></thead><tbody>
        ${o.mukellefler.map(m => `<tr><td><b>${unvanKisa(m.unvan)}</b><small class="sub" style="display:block">${esc(m.vkn)}</small></td>${turler.map(t => { const x = isler.find(i => i.m === m && i.t.ad === t.ad && i.t.donem === t.donem); return `<td><span class="pill ${x.d[1]}">${x.d[0]}</span></td>`; }).join('')}<td>${m.hata ? '' : `<button class="btn sm" data-ofis="gec" data-vkn="${esc(m.vkn)}">Aç</button>`}</td></tr>`).join('')}
        </tbody></table></div>`;
    }
    const gunler = [...new Set(isler.map(x => x.t.sonGun))];
    return `${head}${gunler.map(g => { const l = isler.filter(x => x.t.sonGun === g); const bitti = l.filter(x => x.d[0] === 'Kapandı').length;
      return `<div class="card bk-gun-kart"><div class="bk-gun-kart-bas"><div class="bk-tarih"><b>${g.slice(8, 10)}</b><small>${AY_ADI[+g.slice(5, 7) - 1]}</small></div><div><b>${gunAdi(g)}</b><small class="sub">${kalanYazi(g)} · ${l.length} beyanname · ${bitti} kapandı</small></div><div class="bk-yuk genis"><i style="width:${l.length ? bitti * 100 / l.length : 0}%"></i></div></div>
        <table><tbody>${l.map(x => `<tr><td>${unvanKisa(x.m.unvan)}</td><td>${kisaAd(x.t.ad)} <small class="sub">${esc(x.t.donem)}</small></td><td><span class="pill ${x.d[1]}">${x.d[0]}</span></td><td class="r">${sorumluYaz(o, x.sorumlu)} ${x.m.hata ? '' : `<button class="btn sm" data-ofis="gec" data-vkn="${esc(x.m.vkn)}">Aç</button>`}</td></tr>`).join('')}</tbody></table></div>`; }).join('') || '<div class="empty">Yaklaşan beyanname yok.</div>'}`;
  },
  async ofisIstekler() {
    const { o } = await ofisVerisi(), s = ornek('ofisIstekler');
    const m = await api('/musavir').catch(() => null);
    const sahip = o.mukellefler.find(x => !x.hata && x.acikTalep) ?? o.mukellefler[0];
    const ogeler = [];
    for (const t of m?.talepler ?? []) ogeler.push({ mk: sahip, tur: ['Talep', 'p-warn'], baslik: t.baslik, metin: t.ayrinti, zaman: t.acilis, durum: TALEP_DURUM[t.durum] });
    for (const x of m?.mesajlar ?? []) ogeler.push({ mk: sahip, tur: ['Mesaj', 'p-ink'], baslik: x.kim, metin: x.metin, zaman: x.zaman });
    for (const mk of o.mukellefler) { if (mk.okunamayan) ogeler.push({ mk, tur: ['Belge', 'p-bad'], baslik: `${mk.okunamayan} belge okunamadı`, metin: 'Mükelleften yeniden çekip göndermesini isteyin ya da elle girin.', zaman: '' }); if (mk.onayBekleyen) ogeler.push({ mk, tur: ['Belge', 'p-warn'], baslik: `${mk.onayBekleyen} belge onay bekliyor`, metin: 'Okundu, hesabı kontrol edilip onaylanacak.', zaman: '' }); if (mk.hata) ogeler.push({ mk, tur: ['Defter', 'p-bad'], baslik: 'Defter açılamadı', metin: mk.hata, zaman: '' }); }
    ogeler.sort((x, y) => (y.zaman || '').localeCompare(x.zaman || ''));
    const head = `<div class="head"><div><h1>İstekler ve Mesajlar</h1><div class="sub">${ogeler.length} kayıt · mükellefler Denk'ten yazar, belge gönderir; burada toplanır</div></div><div class="sp"></div><button class="btn ai" data-git="mukellefler">Mükellefe talep aç</button></div><div id="ofisPanel"></div>`;
    if (s === 1) {
      const mkler = o.mukellefler.map(mk => ({ mk, l: ogeler.filter(x => x.mk === mk) })).sort((x, y) => y.l.length - x.l.length);
      return `${head}<div class="bk-mk-kartlar">${mkler.map(({ mk, l }) => `<div class="card bk-mk-kart"><div class="bk-mk-bas"><span class="bk-avatar buyuk">${basHarf(unvanKisa(mk.unvan))}</span><div><b>${unvanKisa(mk.unvan)}</b><small class="sub">${esc(mk.vkn)}</small></div>${mk.hata ? '' : `<button class="btn sm" data-ofis="gec" data-vkn="${esc(mk.vkn)}">Aç</button>`}</div>
        ${l.map(x => `<div class="bk-mk-oge"><span class="pill ${x.tur[1]}">${x.tur[0]}</span> <b>${esc(x.baslik)}</b><small class="sub">${esc(x.metin ?? '')}</small></div>`).join('') || '<small class="sub">Bekleyen bir şey yok.</small>'}</div>`).join('')}</div>`;
    }
    return `${head}<div class="card"><div class="list">${ogeler.map(x => `<div class="row bk-gelen"><span class="bk-avatar">${basHarf(unvanKisa(x.mk.unvan))}</span><div style="flex:1"><b>${unvanKisa(x.mk.unvan)}</b> <span class="pill ${x.tur[1]}">${x.tur[0]}</span>${x.durum ? ` <span class="pill ${x.durum[1]}">${x.durum[0]}</span>` : ''}<div>${esc(x.baslik)}</div><small>${esc(x.metin ?? '')}</small></div><span class="sub">${x.zaman ? tarih(x.zaman) : ''}</span>${x.mk.hata ? '' : `<button class="btn sm" data-ofis="gec" data-vkn="${esc(x.mk.vkn)}">Defteri aç</button>`}</div>`).join('') || '<div class="empty">Gelen bir şey yok.</div>'}</div></div>`;
  },
});
// Mükellefler sayfası: B kartlar, C öncelik sırası (A eski dönem tablosu).
function mukelleflerOrnek(s, o) {
  const mm = o.rol === 'mali-musavir';
  const head = `<div class="head"><div><h1>Mükellefler</h1><div class="sub">${o.toplam.mukellef} mükellef · her mükellefin defteri ayrı dosyada</div></div><div class="sp"></div>${mm ? '<button class="btn" data-ofis="calisan">Çalışan ekle</button> <button class="btn" data-ofis="ice-al">Excel\'den al</button> <button class="btn ai" data-ofis="mukellef">Mükellef ekle</button>' : ''}</div><div id="ofisPanel"></div>`;
  const AYK = ['O', 'Ş', 'M', 'N', 'M', 'H', 'T', 'A', 'E', 'E', 'K', 'A'];
  if (s === 1) return `${head}<div class="bk-mk-kartlar">${o.mukellefler.map(m => { const p = oncelik(m);
    return `<div class="card bk-mk-kart ${m.hata ? 'hatali' : ''}"><div class="bk-mk-bas"><span class="bk-avatar buyuk">${basHarf(unvanKisa(m.unvan))}</span><div><b>${unvanKisa(m.unvan)}</b><small class="sub">${esc(m.vkn)}</small></div><span class="r">${sorumluYaz(o, o.atamalar?.[m.vkn] ?? [])}</span></div>
      ${m.hata ? `<small class="down">${esc(m.hata)}</small>` : `<div class="bk-aylar">${(m.aylar ?? []).map((a, i) => `<span class="bk-ay ${a.durum}" title="${esc(a.donem)}: ${a.durum === 'kapandi' ? 'kapandı' : a.durum === 'devam' ? `${a.fisSayisi} fiş, kapanmadı` : 'kayıt yok'}">${AYK[i]}</span>`).join('')}</div>`}
      <div class="bk-mk-say"><span><b>${m.onayBekleyen}</b> onay</span><span class="${m.okunamayan ? 'down' : ''}"><b>${m.okunamayan}</b> okunamayan</span><span><b>${m.acikTalep}</b> talep</span><span class="${m.kritikBulgu ? 'down' : ''}"><b>${m.kritikBulgu}</b> kritik</span></div>
      <div class="bk-mk-alt">${p.nedenler.length ? `<span class="pill ${p.nedenler[0][1]}">${p.nedenler[0][0]}</span>` : '<span class="pill p-ok">Yolunda</span>'}<span class="sp"></span>${m.hata ? '' : `<button class="btn sm pri" data-ofis="gec" data-vkn="${esc(m.vkn)}">Defteri aç</button>`}</div></div>`; }).join('')}</div>`;
  const sirali = o.mukellefler.map(m => ({ m, ...oncelik(m) })).sort((x, y) => y.puan - x.puan);
  return `${head}<div class="card tbl-wrap"><table><thead><tr><th>Sıra</th><th>Mükellef</th><th>Neden</th><th>Sorumlu</th><th></th></tr></thead><tbody>
    ${sirali.map((x, i) => `<tr><td><span class="bk-sira ${x.puan >= 30 ? 'yuksek' : x.puan ? 'orta' : ''}">${i + 1}</span></td><td><b>${unvanKisa(x.m.unvan)}</b><small class="sub" style="display:block">${esc(x.m.vkn)}</small></td><td>${x.nedenler.slice(0, 3).map(([n, c]) => `<span class="pill ${c}">${n}</span>`).join(' ') || '<span class="pill p-ok">Yolunda</span>'}${x.nedenler.length > 3 ? ` <span class="sub">+${x.nedenler.length - 3}</span>` : ''}</td><td>${sorumluYaz(o, o.atamalar?.[x.m.vkn] ?? [])}</td><td class="r">${x.m.hata ? '' : `<button class="btn sm" data-ofis="gec" data-vkn="${esc(x.m.vkn)}">Aç</button>`}</td></tr>`).join('')}
    </tbody></table><p class="sub">Sıra: defteri açılamayan, kritik bulgu, okunamayan belge, açık talep, onay bekleyen belge ve kapanmamış geçmiş aylara göre.</p></div>`;
}

let aktif = 'ana';
// Asistan düğmesi sayfa başlığının sağında, başlıkla aynı hizada durur; başlığı olmayan ekranda üstteki şeritte kalır.
// Şerit (mükellef şeridi ya da düğme) boşsa görünmez, böylece başlığın üstünde boş satır ve çizgi kalmaz.
function asistanDugmesiYerlestir() {
  const d = $('#asistanAc'), bas = $('#sayfa .head');
  if (bas) bas.append(d); else $('.toolbar').append(d);
  $('.toolbar').hidden = !$('.toolbar').contains(d) && $('#mukellefSerit').hidden;
}
// Sayfa gelene kadar soluk gri kutular (boş ekran yerine). Ekran okuyucuya "yükleniyor" denir.
const ISKELET = `<div class="iskelet" aria-busy="true" aria-label="Yükleniyor"><div class="isk-baslik"><i style="width:180px;height:22px"></i><i style="width:300px"></i></div>
  <div class="isk-satir">${'<i class="isk-dugme"></i>'.repeat(4)}</div><div class="isk-kutular">${'<i class="isk-kutu"></i>'.repeat(4)}</div>
  <div class="isk-iki"><i class="isk-buyuk"></i><i class="isk-buyuk"></i></div></div>`;
async function git(k) {
  $('.toolbar').append($('#asistanAc')); // sayfa yeniden çizilirken düğme silinmesin
  aktif = k; menuCiz(k);
  $('#sayfa').innerHTML = ISKELET;
  try { SONRA = null; $('#sayfa').innerHTML = await SAYFALAR[k](); menuCiz(k); asistanDugmesiYerlestir(); const s = SONRA; SONRA = null; await s?.(); window.dispatchEvent(new Event('denk-sayfa')); }
  catch (e) {
    if (e.kod === 'GIRIS' || e.kod === 'FIRMA') { await girisEkrani(); tamEkranKapat(); return git(k); }
    $('#sayfa').innerHTML = `<div class="err">Motora ulaşılamadı: ${esc(e.message)}</div>`;
  }
}

// ── Asistan ──
function mesaj(sinif, metin, not) {
  const d = document.createElement('div'); d.className = `msg ${sinif}`; d.textContent = metin;
  if (not) { const s = document.createElement('span'); s.className = 'not'; s.textContent = not; d.append(s); }
  $('#mesajlar').append(d); d.scrollIntoView({ block: 'end' });
}
mesaj('o', 'Merhaba. Bu ay KDV ne kadar, kim borçlu, beyanname ne zaman gibi soruları kendi kayıtlarınızdan cevaplarım. Hiçbir kaydı sizin onayınız olmadan değiştirmem.');
// Hazır sorular: muhasebe bilmeyen kişiye ne sorabileceğini gösterir. Yalnız asistanın kendi kayıtlardan cevaplayabildiği sorular.
const HAZIR_SORULAR = ['Bu ay ne kadar KDV ödeyeceğim?', 'Kim bana borçlu?', 'Vergi günlerim ne zaman?'];
{ const d = document.createElement('div'); d.className = 'hazir-sorular'; d.innerHTML = '<span class="sub">Şunları sorabilirsiniz:</span>' + HAZIR_SORULAR.map(q => `<button class="hazir-soru">${esc(q)}</button>`).join('');
  d.addEventListener('click', e => { const b = e.target.closest('.hazir-soru'); if (!b) return; $('#soru').value = b.textContent; $('#soruFormu').requestSubmit(); });
  $('#mesajlar').append(d); }
$('#soruFormu').addEventListener('submit', async e => {
  e.preventDefault();
  const soru = $('#soru').value.trim(); if (!soru) return;
  $('#soru').value = ''; mesaj('ben', soru);
  if (await faturaTaslagiMi(soru)) return;
  try { const c = await api('/asistan', { soru }); mesaj('o', c.cevap, [c.kaynak === 'yerel' ? 'Kendi kayıtlarınızdan' : 'Yapay zekâ', ...c.notlar].join(' · ')); }
  catch (er) { mesaj('o', `Cevap alınamadı: ${er.message}`); }
});
// Asistan genişliği: sol kenardaki çubuktan sürüklenir, seçilen genişlik saklanır.
const AI_EN = { min: 260, max: 680, varsayilan: 300 };
const asistanGenislik = w => { const g = Math.round(Math.min(AI_EN.max, Math.max(AI_EN.min, w))); $('#govde').style.setProperty('--ai-w', g + 'px'); try { localStorage.setItem('denk.asistanGenislik', String(g)); } catch {} return g; };
(() => {
  const t = $('#asistanTutamak'), govde = $('#govde'); if (!t) return;
  try { const k = +localStorage.getItem('denk.asistanGenislik'); if (k) asistanGenislik(k); } catch {}
  t.addEventListener('pointerdown', e => {
    e.preventDefault(); t.setPointerCapture(e.pointerId); document.body.classList.add('ai-suruklen');
    const hareket = ev => { const r = govde.getBoundingClientRect(), olcek = r.width / govde.offsetWidth || 1; asistanGenislik((r.right - ev.clientX) / olcek); };
    const birak = () => { t.removeEventListener('pointermove', hareket); document.body.classList.remove('ai-suruklen'); };
    t.addEventListener('pointermove', hareket); t.addEventListener('pointerup', birak, { once: true }); t.addEventListener('pointercancel', birak, { once: true });
  });
  t.addEventListener('dblclick', () => asistanGenislik(AI_EN.varsayilan));
  t.addEventListener('keydown', e => { const su = parseInt(getComputedStyle(govde).getPropertyValue('--ai-w')) || AI_EN.varsayilan; if (e.key === 'ArrowLeft') asistanGenislik(su + 20); else if (e.key === 'ArrowRight') asistanGenislik(su - 20); });
})();
const asistanGoster = a => { $('#govde').classList.toggle('ai-closed', !a); $('#asistan').hidden = !a; $('#asistanAc').setAttribute('aria-pressed', String(!!a)); $('#asistanYazi').textContent = a ? 'Asistanı gizle' : 'Asistana sor'; };
$('#asistanKapat').addEventListener('click', () => asistanGoster(false));
$('#asistanAc').addEventListener('click', () => asistanGoster($('#asistan').hidden));
// Dar ekranda (telefon) asistan tam ekran açılır; başlangıçta kapalı.
if (matchMedia('(max-width:760px)').matches) asistanGoster(false);

// ── Tema: beyaz varsayılan, koyu mod düğmeyle; tercih bu bilgisayarda hatırlanır. ──
function tema(t) {
  document.documentElement.dataset.theme = t;
  $('#tema').setAttribute('aria-pressed', t === 'dark');
  $('#tema').textContent = t === 'dark' ? '☀ Açık' : '☾ Koyu';
  try { localStorage.setItem('denk-tema', t); } catch {}
}
let kayitli = 'light'; try { kayitli = localStorage.getItem('denk-tema') || 'light'; } catch {}
tema(kayitli);
$('#tema').addEventListener('click', () => tema(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'));

// ── Güncelleme: kabuk yeni sürümü denetler; kurulum yalnız kullanıcı düğmeye basınca. Ağ yoksa sessizce geçer. ──
async function guncellemeDenetle() {
  const invoke = window.__TAURI__?.core?.invoke;
  if (!invoke) return;
  let y; try { y = await invoke('guncelleme_denetle'); } catch { return; }
  if (!y) return;
  const d = $('#guncelleme');
  d.hidden = false; d.textContent = `Yeni sürüm ${y.surum}`;
  d.title = `Şimdiki sürüm ${y.simdiki}.${y.notlar ? ` ${y.notlar}` : ''} Kayıtlarınız etkilenmez; program kapanıp yeniden açılır.`;
  let onay = false;
  d.onclick = async () => {
    // İki adım: ilk basışta ne olacağı söylenir, ikinci basışta kurulur (pencere içi onay kutusu her sistemde çalışmaz).
    if (!onay) { onay = true; d.textContent = `${y.surum} kurulsun mu? Program yeniden açılır, kayıtlar etkilenmez. Onay için tekrar basın`; return; }
    d.disabled = true; d.textContent = 'İndiriliyor…';
    const notlar = String(y.notlar ?? '').split(/\n+/).map(x => x.replace(/^[-*•]\s*/, '').trim()).filter(Boolean).slice(0, 4);
    guncellemeEkrani({ yeni: y.surum, simdiki: y.simdiki, ilerleme: null, notlar });
    const dinle = window.__TAURI__?.event?.listen;
    const birak = dinle ? await dinle('guncelleme-ilerleme', ev => { const [n, top] = ev.payload ?? []; const yuzde = top ? Math.min(99, Math.floor((n * 100) / top)) : null;
      guncellemeEkrani({ yeni: y.surum, simdiki: y.simdiki, ilerleme: yuzde, notlar, asama: yuzde === 99 ? 'kuruluyor' : 'indiriliyor' }); }) : null;
    try { await invoke('guncelleme_kur'); } catch (e) { birak?.(); tamEkranKapat(); d.disabled = false; d.textContent = 'Güncelleme olmadı'; d.title = String(e); }
  };
}

// ── Üst çubuk: bildirim zili (ana sayfadaki uyarılar) ve hesap menüsü (ad, rol, Ayarlar, Çıkış). ──
// Uyarının geldiği hizmete göre tıklanınca açılacak ekran.
const UYARI_EKRAN = { belge: 'belgeler', stok: 'stok', vergi: 'vergi', musavir: 'musavir', kasa: 'kasa', banka: 'kasa', cari: 'cariler', fatura: 'faturalar', bordro: 'bordro', pazaryeri: 'pazaryeri' };
let BILDIRIMLER = [];
function zilCiz() {
  const n = BILDIRIMLER.length;
  $('#zilSayi').hidden = !n; $('#zilSayi').textContent = n > 9 ? '9+' : n;
  $('#zil').setAttribute('aria-label', n ? `Bildirimler, ${n} yeni` : 'Bildirimler');
  $('#zilPanel').innerHTML = '<h3>Bildirimler</h3>' + (n ? BILDIRIMLER.map((u, i) => `<button class="bildirim" data-bildirim="${i}"><div>${esc(u.baslik)}<small>${esc(u.metin)}</small></div><span class="pill ${u.onem === 'kritik' ? 'p-bad' : u.onem === 'uyari' ? 'p-warn' : 'p-ink'}">${u.onem === 'kritik' ? 'Acil' : u.onem === 'uyari' ? 'Uyarı' : 'Bilgi'}</span></button>`).join('') : '<div class="bos">Yeni bildirim yok.</div>');
}
async function zilYenile() { try { BILDIRIMLER = (await api('/ana-sayfa')).uyarilar ?? []; zilCiz(); } catch { /* ağ yoksa eski liste kalır */ } }
function acilirKapat() { for (const [d, p] of [['#zil', '#zilPanel'], ['#kisi', '#kisiPanel']]) { $(p).hidden = true; $(d).setAttribute('aria-expanded', 'false'); } }
function acilirAc(d, p) { const acik = !$(p).hidden; acilirKapat(); if (!acik) { $(p).hidden = false; $(d).setAttribute('aria-expanded', 'true'); } }
$('#zil').addEventListener('click', e => { e.stopPropagation(); acilirAc('#zil', '#zilPanel'); });
$('#kisi').addEventListener('click', e => { e.stopPropagation(); acilirAc('#kisi', '#kisiPanel'); });
document.addEventListener('click', e => { if (!e.target.closest('.acilir-panel')) acilirKapat(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') acilirKapat(); });
$('#zilPanel').addEventListener('click', e => {
  const b = e.target.closest('[data-bildirim]'); if (!b) return;
  const u = BILDIRIMLER[+b.dataset.bildirim]; acilirKapat();
  git(UYARI_EKRAN[String(u?.hizmet ?? '').split('.')[0]] ?? 'ana');
});
function kisiCiz(k) {
  const ad = k?.ad ?? '';
  $('#kisi').textContent = ad.split(/\s+/).filter(Boolean).slice(0, 2).map(x => x[0].toLocaleUpperCase('tr')).join('') || '?';
  $('#kisi').title = ad;
  $('#kisiPanel').innerHTML = `<div class="kisi-bilgi"><b>${esc(ad)}</b>${(ROL_ADI[k?.rol] ?? k?.rol) && (ROL_ADI[k?.rol] ?? k?.rol) !== ad ? `<small>${esc(ROL_ADI[k?.rol] ?? k?.rol)}</small>` : ''}</div>
    <button data-kisi="ayarlar">Ayarlar</button><button class="cikis" data-kisi="cikis">Çıkış yap</button>`;
}
$('#kisiPanel').addEventListener('click', async e => {
  const b = e.target.closest('[data-kisi]'); if (!b) return;
  acilirKapat();
  if (b.dataset.kisi === 'ayarlar') return git('ayarlar');
  try { await api('/cikis', {}); } catch { /* oturum zaten kapanmış olabilir */ }
  OTURUM = ''; location.reload();
});

// ── Asistan: "Ayşe Demir'e 1.500 TL'lik pasta için fatura kes" gibi bir istekten fatura TASLAĞI hazırlar.
// Hiçbir şey kesilmez ve kaydedilmez: taslak fatura formunda açılır, kişi kontrol edip kendisi keser. ──
const trKucuk = t => String(t ?? '').toLocaleLowerCase('tr');
function tutarBul(metin) {
  const m = metin.match(/(\d{1,3}(?:[.\s]\d{3})+(?:,\d{1,2})?|\d+(?:,\d{1,2})?)\s*(?:tl|₺|lira|türk lirası)/i);
  if (!m) return null;
  const k = kurusOku(m[1].replace(/\s/g, '.'));
  return k ? BigInt(k) : null;
}
async function faturaTaslagiMi(soru) {
  const k = trKucuk(soru);
  if (!/fatura/.test(k) || !/(kes|hazırla|oluştur|yaz|düzenle)/.test(k)) return false;
  let cariler = [];
  try { cariler = (await api('/cariler')).filter(c => c.tur !== 'tedarikci'); } catch { /* aşağıda sorulur */ }
  // Kişi: unvanın ilk kelimesi (en az 3 harf) metinde geçiyorsa. Birden çok eşleşirse en çok kelimesi tutan seçilir.
  const puan = c => trKucuk(c.unvan).split(/[\s.,]+/).filter(w => w.length >= 3 && !['ltd', 'şti', 'a.ş'].includes(w)).filter(w => k.includes(w)).length;
  const aday = cariler.map(c => [c, puan(c)]).filter(([, p]) => p > 0).sort((a, b) => b[1] - a[1]);
  const cari = aday[0]?.[0];
  const tutar = tutarBul(soru);
  const oranM = k.match(/%\s?(\d{1,2})|(\d{1,2})\s*kdv/);
  const oran = oranM ? Number(oranM[1] ?? oranM[2]) : 20;
  const dahil = /kdv dahil|kdv'li|kdvli/.test(k);
  const ne = (soru.match(/([^\d,.;]{3,40}?)\s+için/i)?.[1] ?? '').replace(/^.*?(?:lik|lık|luk|lük)\s+/i, '').trim();
  const matrah = tutar === null ? null : dahil ? (tutar * 100n + (100n + BigInt(oran)) / 2n) / (100n + BigInt(oran)) : tutar;
  const kdv = matrah === null ? null : (matrah * BigInt(oran) + 50n) / 100n;
  const eksik = [!cari && 'kime kesileceği', tutar === null && 'tutar'].filter(Boolean);
  const d = document.createElement('div'); d.className = 'msg o taslak-kart';
  d.innerHTML = `<b>Fatura taslağı ${eksik.length ? '(eksik var)' : 'hazır'}</b>
    <dl><dt>Kime</dt><dd>${cari ? esc(cari.unvan) : '<span class="down">Bulamadım, formda seçin</span>'}</dd>
    ${ne ? `<dt>Ne için</dt><dd>${esc(ne)}</dd>` : ''}
    <dt>Tutar</dt><dd>${matrah === null ? '<span class="down">Yazmadınız, formda girin</span>' : `${tl(matrah)} + %${oran} KDV ${tl(kdv)} = <b>${tl(matrah + kdv)}</b>`}</dd></dl>
    <div class="taslak-dugme"><button class="btn sm pri" data-taslak-ac>Taslağı aç</button><button class="btn sm" data-taslak-vazgec>Vazgeç</button></div>
    <span class="not">Fatura kesilmedi. Formda kontrol edip siz kesersiniz.</span>`;
  $('#mesajlar').append(d); d.scrollIntoView({ block: 'end' });
  d.querySelector('[data-taslak-vazgec]').onclick = () => { d.querySelector('.taslak-dugme').innerHTML = '<span class="sub">Vazgeçildi.</span>'; };
  d.querySelector('[data-taslak-ac]').onclick = async () => {
    FATURA.tur = 'satis'; await git('faturalar');
    try { await faturaFormu(); } catch (er) { mesaj('o', `Form açılamadı: ${er.message}`); return; }
    const f = $('#faturaFormu'); if (!f) return;
    if (cari) f.cariKodu.value = cari.kod;
    const tr = f.querySelector('tr.kalem');
    if (tr) {
      if (ne) tr.querySelector('[name=aciklama]').value = ne.charAt(0).toLocaleUpperCase('tr') + ne.slice(1);
      tr.querySelector('[name=miktar]').value = '1';
      if (matrah !== null) tr.querySelector('[name=birimFiyat]').value = tl(matrah).replace(/\s*₺/, '');
      const sec = tr.querySelector('[name=kdvOrani]'); if ([...sec.options].some(o => o.value === String(oran))) sec.value = String(oran);
    }
    f.cariKodu.dispatchEvent(new Event('change', { bubbles: true })); faturaToplamGuncelle();
    f.classList.add('taslaktan'); f.scrollIntoView({ block: 'start' });
  };
  return true;
}

// ── Hızlı arama (⌘K / Ctrl+K): ekranlar, sık işler ve kişiler tek kutuda. Ok tuşlarıyla seçilir, Enter ile açılır. ──
const HIZLI_ISLER = [['Fatura kes', 'faturalar', 'fatura kes yeni satış'], ['Fiş ya da fatura yükle', 'belgeler', 'belge fiş yükle fotoğraf'], ['Tahsilat al', 'kasa', 'para girişi tahsilat'], ['Ödeme yap', 'kasa', 'para çıkışı ödeme'],
  ['KDV ne kadar?', 'vergi', 'kdv beyanname vergi'], ['Vergi günleri', 'vergi', 'takvim son gün'], ['Kim borçlu?', 'cariler', 'alacak borçlu hatırlat']];
let ARAMA_KISI = null;
async function hizliAramaAc() {
  if ($('#hizliArama')) return;
  const d = document.createElement('div'); d.id = 'hizliArama'; d.className = 'ha-perde';
  d.innerHTML = `<div class="ha-kutu" role="dialog" aria-label="Hızlı arama"><div class="ha-giris"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/></svg>
    <input id="haSoru" placeholder="Ekran, iş ya da kişi arayın…" autocomplete="off" spellcheck="false"><kbd>esc</kbd></div><div class="ha-liste" id="haListe" role="listbox"></div>
    <div class="ha-alt"><span><kbd>↑</kbd><kbd>↓</kbd> seç</span><span><kbd>↵</kbd> aç</span><span>Asistana sormak için yazıp <kbd>⇧↵</kbd></span></div></div>`;
  document.body.append(d);
  const kapat = () => d.remove();
  d.addEventListener('mousedown', e => { if (e.target === d) kapat(); });
  if (!ARAMA_KISI) { try { ARAMA_KISI = await api('/cariler'); } catch { ARAMA_KISI = []; } }
  const ekranlar = menuGruplari().flatMap(([g, o]) => o.filter(x => !x[2]).map(([k, ad]) => ({ tur: 'Ekran', ad, alt: g, git: k })));
  const isler = HIZLI_ISLER.map(([ad, k, ek]) => ({ tur: 'İş', ad, alt: sayfaAdi(k), git: k, ek }));
  const kisiler = (ARAMA_KISI ?? []).map(c => ({ tur: 'Kişi', ad: c.unvan, alt: c.tur === 'tedarikci' ? 'Tedarikçi' : 'Müşteri', git: 'cariler' }));
  let secili = 0, sonuc = [];
  const ciz = () => {
    const q = trKucuk($('#haSoru').value.trim());
    const uy = x => !q || trKucuk(`${x.ad} ${x.alt} ${x.ek ?? ''}`).split(/\s+/).some(w => w.startsWith(q)) || trKucuk(x.ad).includes(q);
    sonuc = [...isler.filter(uy).slice(0, q ? 6 : 4), ...ekranlar.filter(uy).slice(0, q ? 8 : 6), ...(q ? kisiler.filter(uy).slice(0, 6) : [])];
    if (q) sonuc.push({ tur: 'Asistan', ad: `“${$('#haSoru').value.trim()}” diye asistana sor`, alt: '', soru: $('#haSoru').value.trim() });
    secili = Math.min(secili, Math.max(0, sonuc.length - 1));
    let son = '';
    $('#haListe').innerHTML = sonuc.map((x, i) => { const bas = x.tur !== son ? `<div class="ha-grup">${x.tur === 'İş' ? 'Sık işler' : x.tur === 'Ekran' ? 'Ekranlar' : x.tur === 'Kişi' ? 'Kişiler' : 'Bulamadınız mı?'}</div>` : ''; son = x.tur;
      return `${bas}<button class="ha-oge ${i === secili ? 'secili' : ''}" role="option" aria-selected="${i === secili}" data-ha="${i}"><span>${esc(x.ad)}</span><small>${esc(x.alt)}</small></button>`; }).join('') || '<div class="ha-bos">Bir şey bulunamadı.</div>';
    $('#haListe .secili')?.scrollIntoView({ block: 'nearest' });
  };
  const ac = x => { if (!x) return; kapat(); if (x.soru) { asistanGoster(true); $('#soru').value = x.soru; $('#soruFormu').requestSubmit(); } else git(x.git); };
  $('#haSoru').addEventListener('input', () => { secili = 0; ciz(); });
  $('#haSoru').addEventListener('keydown', e => {
    if (e.key === 'ArrowDown') { secili = (secili + 1) % Math.max(1, sonuc.length); ciz(); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { secili = (secili - 1 + sonuc.length) % Math.max(1, sonuc.length); ciz(); e.preventDefault(); }
    else if (e.key === 'Enter') { e.preventDefault(); ac(e.shiftKey ? sonuc.find(x => x.soru) : sonuc[secili]); }
    else if (e.key === 'Escape') kapat();
  });
  $('#haListe').addEventListener('click', e => { const b = e.target.closest('[data-ha]'); if (b) ac(sonuc[+b.dataset.ha]); });
  ciz(); $('#haSoru').focus();
}
document.addEventListener('keydown', e => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); $('#hizliArama') ? $('#hizliArama').remove() : hizliAramaAc(); } });
$('#aramaAc')?.addEventListener('click', hizliAramaAc);
if (!/Mac|iPhone|iPad/.test(navigator.platform)) { const k = $('#aramaKisayol'); if (k) k.textContent = 'Ctrl K'; }

// ── Tam ekranlar: açılış, giriş, güncelleme. Her birinin seçenekleri önizlemede denkOrnek.ekran() ile gösterilir;
// seçim yapılınca seçilmeyenler silinir. Program açılırken açılış ekranı, girişte giriş ekranı, güncellemede güncelleme ekranı çıkar. ──
const LOGO_SVG = (b = 64) => `<svg viewBox="0 0 64 64" width="${b}" height="${b}" aria-hidden="true"><rect width="64" height="64" rx="15" fill="var(--logo-kare,#121417)"/><circle cx="24.5" cy="36.5" r="10" fill="none" stroke="var(--logo-harf,#fff)" stroke-width="6.5"/><path d="M35 14v34" stroke="var(--logo-harf,#fff)" stroke-width="6.5" stroke-linecap="round"/><circle cx="46" cy="44.5" r="4.2" fill="var(--logo-nokta,#2348c4)"/></svg>`;
const SURUM = '1.0.0';
const EKRAN_ORNEKLERI = {
  acilis: ['Program açılırken', [['Sade beyaz', 'Beyaz ekranın ortasında logo, altında ince yükleme çizgisi ve ne yapıldığı ("Kayıtlar açılıyor").'], ['Kobalt', 'Tüm ekran bizim mavimiz; logo ve yazı beyaz. Güçlü bir marka ilk izlenimi.'], ['Küçük pencere', 'Masaüstünde ortada küçük bir pencere: solda logo, sağda ad ve sürüm, altta yükleme çubuğu. Mac ve Windows programlarındaki gibi.']]],
  giris: ['Giriş ekranı', [['Ortada kart', 'Açık gri zemin, ortada beyaz kart: kullanıcı adı, parola, giriş. Sade ve tanıdık.'], ['İki bölmeli', 'Solda mavi bölmede logo ve üç güvence cümlesi, sağda form. Daha "ürün" hissi verir.'], ['Son giren kişi', 'Bu bilgisayarda en son giren kişinin adı ve baş harfleri hazır gelir; yalnız parola yazılır. "Başka kullanıcı" ile değişir.']]],
  guncelleme: ['Güncelleme yüklenirken', [['Tam ekran', 'Program kapanmadan önce tüm ekranda: yeni sürüm, yüzde ile ilerleme, "kayıtlarınız etkilenmez", bu sürümde neler var.'], ['Köşede kart', 'Çalışmanız sürerken sağ altta küçük kart indirir; bitince "Yeniden başlat" ya da "Sonra" sorar.'], ['Üst şerit', 'Sayfanın üstünde ince mavi şerit: "Yeni sürüm hazır". İndirme arka planda, kurulum kapatırken de olabilir.']]],
};
const EKRAN = { acilis: 0, giris: 0, guncelleme: 0 };
let GN_SAYAC = null; // önizlemede güncelleme benzetiminin sayacı
function tamEkranKapat() { clearInterval(GN_SAYAC); GN_SAYAC = null; document.querySelectorAll('[data-tam-ekran]').forEach(x => x.remove()); }
function tamEkran(html, sinif = '') { document.querySelectorAll('[data-tam-ekran]').forEach(x => x.remove()); const d = document.createElement('div'); d.className = `tam-ekran ${sinif}`; d.dataset.tamEkran = ''; d.innerHTML = html; document.body.append(d); return d; }

function acilisEkrani(durum = 'Kayıtlar açılıyor…') {
  const v = EKRAN.acilis;
  if (v === 2) return tamEkran(`<div class="ac-pencere"><div class="ac-p-ust">${LOGO_SVG(56)}<div><b class="ac-ad">denk</b><small>Ön muhasebe ve muhasebe · Sürüm ${SURUM}</small></div></div>
    <div class="ac-cizgi"><i></i></div><small class="ac-durum">${esc(durum)}</small></div>`, 'ac ac-masaustu');
  return tamEkran(`<div class="ac-orta">${LOGO_SVG(v === 1 ? 72 : 64)}<b class="ac-ad">denk</b><div class="ac-cizgi"><i></i></div><small class="ac-durum">${esc(durum)}</small></div>
    <small class="ac-surum">Sürüm ${SURUM}${WEB ? '' : ' · Kayıtlar bu bilgisayarda, şifreli'}</small>`, `ac ${v === 1 ? 'ac-kobalt' : ''}`);
}

const GOZ = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
/** Giriş ekranının HTML'i. kurulum: ilk açılışta işletme sahibi hesabı oluşturulur. */
function girisHtml({ kurulum = false, ofisSecilebilir = false, firma = '' } = {}) {
  const v = kurulum ? Math.min(EKRAN.giris, 1) : EKRAN.giris;
  let son = null; try { son = JSON.parse(localStorage.getItem('denk.sonGiren') ?? 'null'); } catch { /* yok */ }
  if (v === 2 && !son && window.__DENK__?.belirtec === 'onizleme') son = { ad: 'Ayşe Kaya' }; // önizleme: daha önce giren biri varmış gibi
  const kisiHazir = v === 2 && son;
  const bas = n => String(n).split(/\s+/).filter(Boolean).slice(0, 2).map(x => x[0].toLocaleUpperCase('tr')).join('');
  const parola = `<label class="gr-alan">Parola<span class="gr-parola"><input name="parola" type="password" autocomplete="${kurulum ? 'new-password' : 'current-password'}" required ${kisiHazir ? 'autofocus' : ''}><button type="button" class="gr-goz" data-parola-goster aria-label="Parolayı göster">${GOZ}</button></span></label>`;
  const form = `<form id="girisFormu" class="gr-form">
    ${kurulum && ofisSecilebilir ? `<fieldset class="gr-kip"><legend>Denk'i ne için kuruyorsunuz? <small>Sonradan değişmez.</small></legend>
      <label><input type="radio" name="kip" value="isletme" checked><span><b>Kendi işletmem</b><small>Kendi defterimi tutacağım</small></span></label>
      <label><input type="radio" name="kip" value="ofis"><span><b>Mali müşavir ofisi</b><small>Mükelleflerimin defterleri</small></span></label></fieldset>` : ''}
    ${kisiHazir ? `<div class="gr-kisi"><span class="gr-avatar">${esc(bas(son.ad))}</span><div><b>${esc(son.ad)}</b><button type="button" class="gr-baglanti" data-baska-kullanici>Başka kullanıcı</button></div><input type="hidden" name="ad" value="${esc(son.ad)}"></div>`
      : `<label class="gr-alan">Kullanıcı adı<input name="ad" autocomplete="username" required autofocus></label>`}
    ${parola}
    ${kurulum ? '<p class="gr-ipucu">En az 10 karakter. Bir cümle ya da birkaç kelime kolay hatırlanır.</p>' : `<details class="gr-kod"><summary>İki adımlı doğrulama açtıysanız</summary><label class="gr-alan">Telefonunuzdaki 6 haneli kod<input name="kod" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="123 456"></label></details>`}
    <button class="btn pri gr-dugme" type="submit">${kurulum ? 'Hesabı oluştur' : 'Giriş yap'}</button>
    <div class="err" id="girisHata" hidden></div>
    ${kurulum ? '' : '<button type="button" class="gr-baglanti gr-unuttum" data-parola-unuttum>Parolamı unuttum</button><p class="gr-unuttum-not" hidden>Parolanızı işletme sahibi Ayarlar › Kullanıcılar bölümünden sıfırlayabilir. İşletme sahibiyseniz kurtarma anahtarınızla girebilirsiniz. Güvenlik için parolanızı biz de bilmeyiz.</p>'}
  </form>`;
  const baslik = kurulum ? 'Hoş geldiniz' : kisiHazir ? 'Tekrar hoş geldiniz' : 'Giriş yapın';
  const alt = kurulum ? 'Önce işletme sahibi hesabını oluşturalım. Sonra çalışanlarınızı ve mali müşavirinizi ekleyebilirsiniz.' : firma ? esc(firma) : 'Kayıtlarınızı açmak için giriş yapın.';
  const guvence = `<p class="gr-guvence"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>${WEB ? 'Kayıtlar Türkiye\'deki Denk sunucusunda, şifreli.' : 'Kayıtlar bu bilgisayarda, şifreli.'}</p>`;
  if (v === 1) return `<div class="gr-bolmeli"><div class="gr-sol">${LOGO_SVG(44)}<b class="gr-marka">denk</b><h2>Defteriniz her gün denk.</h2>
      <ul><li>Vergi günlerini kaçırmazsınız; Denk günü gelmeden hatırlatır.</li><li>Fişinizi çekin, gerisini Denk okusun.</li><li>Mali müşavirinizle aynı defter, aynı rakamlar.</li></ul><small>Sürüm ${SURUM}</small></div>
    <div class="gr-sag"><div class="gr-icerik"><h1>${baslik}</h1><p class="sub">${alt}</p>${form}${guvence}</div></div></div>`;
  return `<div class="gr-ortala"><div class="gr-logo">${LOGO_SVG(36)}<b class="gr-marka">denk</b></div><div class="gr-kart"><h1>${baslik}</h1><p class="sub">${alt}</p>${form}</div>${guvence}<small class="gr-surum">Sürüm ${SURUM}</small></div>`;
}
function girisOlaylari(kok) {
  kok.querySelector('[data-parola-goster]')?.addEventListener('click', e => { const i = e.currentTarget.previousElementSibling; i.type = i.type === 'password' ? 'text' : 'password'; e.currentTarget.setAttribute('aria-label', i.type === 'password' ? 'Parolayı göster' : 'Parolayı gizle'); i.focus(); });
  kok.querySelector('[data-parola-unuttum]')?.addEventListener('click', () => { kok.querySelector('.gr-unuttum-not').hidden = false; });
  kok.querySelector('[data-baska-kullanici]')?.addEventListener('click', () => { const k = kok.querySelector('.gr-kisi'); k.outerHTML = '<label class="gr-alan">Kullanıcı adı<input name="ad" autocomplete="username" required></label>'; kok.querySelector('[name=ad]').focus(); });
}

/** Güncelleme ekranı. ilerleme: 0-100 ya da null (bilinmiyor). */
function guncellemeEkrani({ yeni = '1.1.0', simdiki = SURUM, ilerleme = 46, notlar = ['Fatura taslağını asistan hazırlayabiliyor', 'Hızlı arama (⌘K)', 'Kutucuklarda geçen aya göre fark'], asama = 'indiriliyor' } = {}) {
  const v = EKRAN.guncelleme;
  const yuzde = ilerleme === null ? '' : `%${ilerleme}`;
  const cubuk = `<div class="gn-cubuk ${ilerleme === null ? 'belirsiz' : ''}"><i style="width:${ilerleme ?? 30}%"></i></div>`;
  const yazi = asama === 'kuruluyor' ? 'Kuruluyor; program birazdan yeniden açılacak' : asama === 'hazir' ? 'İndirildi, kurulmaya hazır' : `İndiriliyor ${yuzde}`;
  if (v === 1) { document.querySelectorAll('[data-tam-ekran]').forEach(x => x.remove()); const d = document.createElement('div'); d.className = 'gn-kose'; d.dataset.tamEkran = '';
    d.innerHTML = `<div class="gn-kose-ust">${LOGO_SVG(28)}<div><b>Denk ${esc(yeni)}</b><small>${esc(yazi)}</small></div></div>${asama === 'hazir' ? '' : cubuk}
      <div class="gn-kose-dugme">${asama === 'hazir' ? '<button class="btn sm pri" data-gn-baslat>Yeniden başlat</button><button class="btn sm" data-gn-sonra>Kapatırken kur</button>' : '<span class="sub">Çalışmaya devam edebilirsiniz.</span>'}</div>`;
    document.body.append(d); return d; }
  if (v === 2) { document.querySelectorAll('[data-tam-ekran]').forEach(x => x.remove()); const d = document.createElement('div'); d.className = 'gn-serit'; d.dataset.tamEkran = '';
    d.innerHTML = `<span><b>Yeni sürüm ${esc(yeni)}</b> ${asama === 'hazir' ? 'hazır. Yeniden başlatınca kurulur, kayıtlarınız etkilenmez.' : `${esc(yazi)}…`}</span>${asama === 'hazir' ? '<button class="btn sm" data-gn-baslat>Şimdi yeniden başlat</button><button class="gn-x" data-gn-sonra aria-label="Sonra">Sonra</button>' : `<span class="gn-mini">${cubuk}</span>`}`;
    const ana = $('.main') ?? document.body; ana.prepend(d); return d; }
  return tamEkran(`<div class="gn-orta">${LOGO_SVG(56)}<h1>Denk güncelleniyor</h1><p class="sub">Sürüm ${esc(simdiki)} → <b>${esc(yeni)}</b></p>${cubuk}
    <div class="gn-bilgi"><span>${esc(yazi)}</span><span>${ilerleme === null ? '' : `${yuzde}`}</span></div>
    <p class="gn-guven">Kayıtlarınız etkilenmez. Bitince program kendiliğinden açılır; bilgisayarı kapatmayın.</p>
    ${notlar.length ? `<div class="gn-notlar"><b>Bu sürümde</b><ul>${notlar.map(n => `<li>${esc(n)}</li>`).join('')}</ul></div>` : ''}</div>`, 'gn');
}

// Önizleme: ekranları ve seçeneklerini göstermek için (programda kendi zamanında çıkarlar).
window.denkOrnek.ekranlar = () => Object.entries(EKRAN_ORNEKLERI).map(([k, [ad, o]]) => ({ anahtar: k, ad, ornekler: o, secili: EKRAN[k] }));
window.denkOrnek.ekran = (k, i = EKRAN[k]) => {
  EKRAN[k] = i;
  if (k === 'acilis') { const d = acilisEkrani(); d.addEventListener('click', tamEkranKapat); return; }
  if (k === 'giris') { const d = tamEkran(girisHtml({ firma: 'Lezzet Durağı Gıda Ltd. Şti.' }), 'gr'); girisOlaylari(d);
    d.querySelector('#girisFormu').addEventListener('submit', e => { e.preventDefault(); tamEkranKapat(); }); return; }
  if (k === 'guncelleme') { tamEkranKapat(); let n = 12; guncellemeEkrani({ ilerleme: n });
    GN_SAYAC = setInterval(() => { n += 11; if (n < 100) return guncellemeEkrani({ ilerleme: n });
      const t = GN_SAYAC; GN_SAYAC = null; clearInterval(t); guncellemeEkrani({ ilerleme: 100, asama: EKRAN.guncelleme === 0 ? 'kuruluyor' : 'hazir' }); }, 450); }

};
window.denkOrnek.ekranKapat = tamEkranKapat;
document.addEventListener('click', e => { if (e.target.closest('[data-gn-sonra]') || (window.__DENK__?.belirtec === 'onizleme' && e.target.closest('.gn, [data-gn-baslat]'))) tamEkranKapat(); });

acilisEkrani();
girisEkrani().then(async () => {
  try { kisiCiz((await api('/oturum')).kullanici); } catch { /* menü boş kalır */ }
  zilYenile(); setInterval(zilYenile, 5 * 60 * 1000);
  // Ofis kipinde açılış sayfası Mükellefler (bir mükellefin defterine geçilmediyse).
  let ilk = 'ana';
  try { const o = await api('/ana-sayfa'); if (o.ofis && !o.mukellef) { OFIS = true; ilk = 'mukellefler'; } } catch { /* sayfa hatayı gösterir */ }
  await git(ilk); tamEkranKapat(); guncellemeDenetle();
}).catch(e => { tamEkranKapat(); $('#sayfa').innerHTML = `<div class="err">Motora ulaşılamadı: ${esc(e.message)}</div>`; });
