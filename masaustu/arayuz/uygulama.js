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

// ── Oturum: Tauri'de pencere motordan port ve belirteci komutla alır; geliştirmede sayfaya gömülüdür. ──
async function oturum() {
  if (window.__DENK__) return window.__DENK__;
  const invoke = window.__TAURI__?.core?.invoke;
  if (!invoke) throw new Error('Motor bilgisi yok');
  const m = await invoke('motor_bilgisi');
  return { adres: `http://127.0.0.1:${m.port}`, belirtec: m.belirtec };
}
let OT, OTURUM = '';
async function api(yol, govde) {
  OT ??= await oturum();
  const h = { 'x-denk-belirtec': OT.belirtec, ...(OTURUM ? { 'x-denk-oturum': OTURUM } : {}) };
  // Kayıt yazan her isteğe yeni kimlik: çift tıklamada motor işlemi ikinci kez yapmaz.
  if (govde) Object.assign(h, { 'content-type': 'application/json', 'x-denk-istek': crypto.randomUUID().replace(/-/g, '') });
  const r = await fetch(`${OT.adres}/api${yol}`, govde ? { method: 'POST', headers: h, body: JSON.stringify(govde) } : { headers: h });
  const v = await r.json();
  if (!r.ok) { const e = new Error(v.hata ?? `Hata ${r.status}`); e.kod = v.kod; throw e; }
  return v;
}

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
  $('#sayfa').innerHTML = kart(`<h1>Kayıtlar kilitli</h1>
    <p class="sub">Kayıtlarınız şifreli. Bu bilgisayarda anahtar bulunamadı. Kurulumda yazdığınız 24 karakterlik kurtarma anahtarını girin.</p>
    <form id="girisFormu"><label>Kurtarma anahtarı<input name="kurtarma" autocomplete="off" spellcheck="false" placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX" required></label>
    <button class="btn pri" type="submit">Kilidi aç</button><div class="err" id="girisHata" hidden></div></form>`);
  return formBekle(f => api('/kilit-ac', f));
}

// Kurtarma anahtarı: işletme sahibine bir kez gösterilir, yazdığını onaylayana kadar her girişte sorulur.
async function kurtarmaEkrani() {
  let { kod } = await api('/kurtarma-anahtari');
  if (!kod) {
    $('#sayfa').innerHTML = kart(`<h1>Kurtarma anahtarı</h1>
      <p class="sub">Kurtarma anahtarınız henüz onaylanmadı. Yeni bir anahtar üretmek için parolanızı girin; eski anahtar geçersiz olur.</p>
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
  let o = await api('/oturum');
  if (o.kilitli) { await kilitEkrani(); o = await api('/oturum'); }
  if (o.kullanici) { if (o.guvenlik?.kurtarmaOnayBekliyor && o.kullanici.rol === 'sahip') await kurtarmaEkrani(); return true; }
  const kurulum = o.kurulumGerekli;
  $('#sayfa').innerHTML = `<div class="card" style="max-width:380px;margin:40px auto;padding:20px">
    <h1>${kurulum ? 'İlk kurulum' : 'Giriş'}</h1>
    <p class="sub">${kurulum ? 'İşletme sahibi hesabını oluşturun. Parola en az 10 karakter.' : 'Kullanıcı adınız ve parolanızla girin.'}</p>
    <form id="girisFormu"><label>Kullanıcı adı<input name="ad" autocomplete="username" required></label>
    <label>Parola<input name="parola" type="password" autocomplete="${kurulum ? 'new-password' : 'current-password'}" required></label>
    ${kurulum ? '' : '<label>İki adımlı kod (açıksa)<input name="kod" inputmode="numeric" autocomplete="one-time-code"></label>'}
    <button class="btn pri" type="submit">${kurulum ? 'Hesabı oluştur' : 'Giriş yap'}</button><div class="err" id="girisHata" hidden></div></form></div>`;
  return new Promise(ok => $('#girisFormu').addEventListener('submit', async e => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    if (!f.kod) delete f.kod;
    try {
      const r = await api(kurulum ? '/kurulum' : '/giris', f); OTURUM = r.oturum;
      if (o.guvenlik?.kurtarmaOnayBekliyor && r.kullanici.rol === 'sahip') await kurtarmaEkrani();
      ok(true);
    }
    catch (er) { $('#girisHata').hidden = false; $('#girisHata').textContent = er.message; }
  }));
}

// ── Menü: alışılmış ön muhasebe programlarının sırası. Hazır olmayan ekranlar açıkça "sırada" yazar. ──
const MENU = [
  ['Genel', [['ana', 'Ana Sayfa'], ['faturalar', 'Faturalar', true], ['belgeler', 'Belgeler']]],
  ['Hesaplar', [['cariler', 'Cari Hesaplar'], ['kasa', 'Kasa & Banka'], ['stok', 'Stok', true]]],
  ['Raporlar', [['bakiyeler', 'Hesap Bakiyeleri'], ['vergi', 'Vergi & Beyanname', true], ['bordro', 'Personel & Bordro', true]]],
  ['Sistem', [['ayarlar', 'Ayarlar']]],
];
let rozet = {};
function menuCiz(aktif) {
  $('#menu').innerHTML = MENU.map(([g, ogeler]) => `<div class="grp">${g}</div>` + ogeler.map(([k, ad, sirada]) =>
    `<button class="nav" data-git="${k}" ${sirada ? 'disabled' : ''} ${k === aktif ? 'aria-current="page"' : ''}>${ad}${sirada ? '<span class="soon">sırada</span>' : rozet[k] ? `<span class="badge">${rozet[k]}</span>` : ''}</button>`).join('')).join('')
    + `<div class="foot">Kayıtlar bu bilgisayarda.<br>Tutarlar doğrulanmamış kural tablolarına dayanır; mali müşavir incelemesi bekleniyor.</div>`;
}
$('#menu').addEventListener('click', e => { const b = e.target.closest('[data-git]'); if (b && !b.disabled) git(b.dataset.git); });

// ── Sayfalar ──
const SAYFALAR = {
  async ana() {
    const o = await api('/ana-sayfa');
    $('#firma').textContent = o.firma?.unvan ?? 'Firma tanımlı değil';
    $('#tarih').textContent = tarih(o.bugun);
    rozet.belgeler = o.bekleyenBelge || '';
    const ay = o.gelirGider.filter(x => BigInt(x.gelir) || BigInt(x.gider));
    const enBuyuk = ay.reduce((m, x) => { const a = BigInt(x.gelir), b = BigInt(x.gider); return a > m ? a : b > m ? b : m; }, 1n);
    const yuzde = v => Number((BigInt(v) * 100n) / enBuyuk);
    const AYLAR = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];
    return `<div class="head"><div><h1>Ana Sayfa</h1><div class="sub">${esc(o.firma?.unvan ?? '')}</div></div></div>
    <div class="grid kpis">
      <div class="card kpi"><div class="l">Kasa ve banka</div><div class="v">${tl(o.nakitToplam)}</div><div class="d">${o.nakit.map(h => `${esc(h.ad)}: ${tl(h.bakiye)}`).join(' · ')}</div></div>
      <div class="card kpi"><div class="l">Müşterilerden alacak</div><div class="v">${tl(o.alacak)}</div><div class="d ${BigInt(o.vadesiGecen) ? 'down' : ''}">Vadesi geçen ${tl(o.vadesiGecen)}</div></div>
      <div class="card kpi"><div class="l">Tedarikçilere borç</div><div class="v">${tl(o.borc)}</div></div>
      <div class="card kpi"><div class="l">${o.kdv ? `${esc(o.kdv.donem)} KDV (taslak)` : 'KDV'}</div><div class="v">${o.kdv ? tl(o.kdv.odenecek) : '–'}</div><div class="d">${o.kdv && BigInt(o.kdv.devreden) ? `Sonraki aya devreden ${tl(o.kdv.devreden)}` : 'Ödenecek tutar'}</div></div>
    </div>
    <div class="grid two">
      <div class="card"><h2>Aylık gelir ve gider</h2>
        ${ay.length ? `<div class="bars" role="img" aria-label="Aylık gelir ve gider">${ay.map(x => `<div class="bar"><div class="pair"><div class="g" style="height:${yuzde(x.gelir)}%" title="Gelir ${tl(x.gelir)}"></div><div class="x" style="height:${yuzde(x.gider)}%" title="Gider ${tl(x.gider)}"></div></div><span>${AYLAR[Number(x.ay.slice(5)) - 1]}</span></div>`).join('')}</div>
        <div class="legend"><span><i style="background:var(--ink)"></i>Gelir</span><span><i style="background:var(--line)"></i>Gider</span></div>` : '<div class="empty">Bu yıl kayıt yok.</div>'}
      </div>
      <div class="card"><h2>Yaklaşan vergi günleri</h2><div class="list">
        ${o.takvim.length ? o.takvim.map(t => `<div class="row"><div>${esc(t.ad)}<small>${esc(t.donem)} · ${esc(t.mevzuat)}</small></div><span class="pill p-ink">${tarih(t.sonGun)}</span></div>`).join('') : '<div class="empty">30 gün içinde yok.</div>'}
      </div></div>
    </div>
    <div class="card" style="margin-top:14px"><h2>Uyarılar</h2><div class="list">
      ${o.uyarilar.length ? o.uyarilar.map(u => `<div class="row"><div>${esc(u.baslik)}<small>${esc(u.metin)}</small></div><span class="pill ${u.onem === 'kritik' ? 'p-bad' : u.onem === 'uyari' ? 'p-warn' : 'p-ink'}">${u.onem === 'kritik' ? 'Acil' : u.onem === 'uyari' ? 'Uyarı' : 'Bilgi'}</span></div>`).join('') : '<div class="empty">Uyarı yok.</div>'}
    </div></div>`;
  },

  async cariler() {
    const c = await api('/cariler');
    const TUR = { musteri: 'Müşteri', tedarikci: 'Tedarikçi', 'musteri-tedarikci': 'Müşteri ve tedarikçi' };
    return `<div class="head"><div><h1>Cari Hesaplar</h1><div class="sub">${c.length} kayıt</div></div></div>
    <div class="card tbl-wrap"><table><thead><tr><th>Kod</th><th>Unvan</th><th>Tür</th><th>Vergi no</th><th>Fatura</th><th class="r">Alacak</th><th class="r">Borç</th><th class="r">Vadesi geçen</th></tr></thead><tbody>
    ${c.map(x => `<tr><td class="num">${esc(x.kod)}</td><td>${esc(x.unvan)}</td><td>${TUR[x.tur] ?? esc(x.tur)}</td><td class="num">${x.kisiselVeri ? '<span title="Kişisel veri: T.C. kimlik no gizli">•••</span>' : esc(x.vergiNo ?? '')}</td><td>${x.eFatura ? '<span class="pill p-ok">e-Fatura</span>' : '<span class="pill p-ink">e-Arşiv</span>'}</td><td class="r num">${tl(x.alacak)}</td><td class="r num">${tl(x.borc)}</td><td class="r num ${BigInt(x.vadesiGecen) ? 'down' : ''}">${tl(x.vadesiGecen)}</td></tr>`).join('')}
    </tbody></table></div>`;
  },

  async belgeler() {
    const b = await api('/belgeler');
    const DURUM = { okundu: ['Onay bekliyor', 'p-warn'], okunamadi: ['Okunamadı', 'p-bad'], mukerrer: ['Mükerrer', 'p-bad'], onaylandi: ['Kaydedildi', 'p-ok'] };
    const KANAL = { yukleme: 'Yükleme', eposta: 'E-posta', whatsapp: 'WhatsApp', klasor: 'Klasör', qr: 'QR', 'e-fatura': 'e-Fatura', mobil: 'Mobil', api: 'API' };
    return `<div class="head"><div><h1>Belgeler</h1><div class="sub">Gelen fiş ve faturalar. Hiçbiri onayınız olmadan deftere yazılmaz.</div></div></div>
    <div class="card tbl-wrap"><table><thead><tr><th>Geldi</th><th>Kanal</th><th>Dosya</th><th>Satıcı</th><th class="r">Tutar</th><th>Durum</th><th>Not</th></tr></thead><tbody>
    ${b.length ? b.map(x => `<tr><td class="num">${tarih(x.geldi)}</td><td>${KANAL[x.kanal] ?? esc(x.kanal)}</td><td>${esc(x.dosyaAdi)}</td><td>${esc(x.unvan ?? '–')}</td><td class="r num">${x.toplam ? tl(x.toplam) : '–'}</td><td><span class="pill ${(DURUM[x.durum] ?? ['', 'p-ink'])[1]}">${(DURUM[x.durum] ?? [esc(x.durum)])[0]}</span></td><td class="sub">${esc(x.hata ?? x.uyarilar?.[0] ?? '')}</td></tr>`).join('') : '<tr><td colspan="7" class="empty">Belge yok.</td></tr>'}
    </tbody></table></div>`;
  },

  async kasa() {
    const h = await api('/kasa-banka');
    return `<div class="head"><div><h1>Kasa & Banka</h1></div></div>
    <div class="card tbl-wrap"><table><thead><tr><th>Kod</th><th>Hesap</th><th>Tür</th><th>Muhasebe hesabı</th><th class="r">Bakiye</th></tr></thead><tbody>
    ${h.map(x => `<tr><td class="num">${esc(x.kod)}</td><td>${esc(x.ad)}</td><td>${x.tur === 'kasa' ? 'Kasa' : 'Banka'}</td><td class="num">${esc(x.hesap)}</td><td class="r num">${tl(x.bakiye)}</td></tr>`).join('')}
    </tbody></table></div>`;
  },

  async bakiyeler() {
    const m = await api('/hesap-bakiyeleri');
    return `<div class="head"><div><h1>Hesap Bakiyeleri</h1><div class="sub">${tarih(m.bas)} – ${tarih(m.bit)} · ${m.dengede ? '<span class="pill p-ok">Dengede</span>' : '<span class="pill p-bad">Denge bozuk</span>'}</div></div></div>
    <div class="card tbl-wrap"><table><thead><tr><th>Hesap</th><th>Adı</th><th class="r">Borç</th><th class="r">Alacak</th><th class="r">Borç bakiye</th><th class="r">Alacak bakiye</th></tr></thead><tbody>
    ${m.satirlar.map(s => `<tr><td class="num">${esc(s.hesap)}</td><td>${esc(s.ad)}</td><td class="r num">${tl(s.borc)}</td><td class="r num">${tl(s.alacak)}</td><td class="r num">${tl(s.borcBakiye)}</td><td class="r num">${tl(s.alacakBakiye)}</td></tr>`).join('')}
    </tbody><tfoot><tr><td colspan="2">Toplam</td><td class="r num">${tl(m.toplam.borc)}</td><td class="r num">${tl(m.toplam.alacak)}</td><td class="r num">${tl(m.toplam.borcBakiye)}</td><td class="r num">${tl(m.toplam.alacakBakiye)}</td></tr></tfoot></table></div>`;
  },

  // Ayarlar: şimdilik yalnız "Bulut ve cihazlar" (diğer ayarlar arayüz çalışmasında).
  async ayarlar() {
    const b = await api('/bulut');
    const DURUM = { hazir: ['Eşitlendi', 'p-ok'], 'baglanti-yok': ['Bağlantı yok', 'p-warn'], 'anahtar-bekleniyor': ['İşletme sahibinin onayı bekleniyor', 'p-warn'], cakisma: ['Eşitleme durdu', 'p-bad'], kapali: ['Kapalı', 'p-ink'] };
    const adresAlani = b.varsayilanAdres ? '' : '<label>Bulut adresi<input name="adres" placeholder="https://..." required></label>';
    const cihazAlani = '<label>Bu bilgisayarın adı<input name="cihazAdi" placeholder="Örn. Dükkândaki bilgisayar" required></label>';
    const bas = `<div class="head"><div><h1>Ayarlar</h1><div class="sub">Bulut ve cihazlar</div></div></div>`;
    if (!b.kullanilabilir) return `${bas}<div class="card"><div class="empty">Bu kurulumda bulut kullanılamıyor.</div></div>`;
    if (!b.bagli) return `${bas}
      <div class="card"><h2>Bulut kapalı</h2><p class="sub">Kayıtlarınız yalnız bu bilgisayarda. Bulutu açarsanız mali müşaviriniz ve diğer bilgisayarlarınız aynı kayıtları görür; bilgisayar kaybolursa veriler geri gelir. Veriler bilgisayardan çıkmadan şifrelenir, sunucu Türkiye'dedir ve içeriği göremez.</p>${b.mesaj ? `<div class="err">${esc(b.mesaj)}</div>` : ''}</div>
      <div class="grid two">
        <form class="card" data-bulut="ac"><h2>Bu firma için bulutu aç</h2>${adresAlani}${cihazAlani}<button>Bulutu aç</button></form>
        <form class="card" data-bulut="katil"><h2>Davet koduyla katıl</h2><p class="sub">Mali müşavir ya da işletmenin ikinci bilgisayarı için. Bu bilgisayarda henüz kayıt olmamalı.</p>${adresAlani}<label>Davet kodu<input name="kod" autocomplete="off" required></label>${cihazAlani}<button>Katıl</button></form>
      </div>
      <form class="card" data-bulut="kurtar" style="margin-top:14px"><h2>Kaybolan bilgisayarın verisini geri getir</h2>${adresAlani}<label>Vergi numarası<input name="vkn" inputmode="numeric" required></label><label>Kurtarma anahtarı<input name="kurtarma" autocomplete="off" spellcheck="false" placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX" required></label>${cihazAlani}<button>Geri getir</button></form>
      <div class="err" id="bulutHata" hidden></div>`;
    const [ad, sinif] = DURUM[b.durum] ?? [esc(b.durum), 'p-ink'];
    const sahip = b.rol === 'sahip';
    let cihazlar = [];
    try { cihazlar = await api('/bulut/cihazlar'); } catch { /* bağlantı yok */ }
    const ROL = { sahip: 'İşletme sahibi', musavir: 'Mali müşavir', cihaz: 'İşletme bilgisayarı' };
    return `${bas}
      <div class="card"><h2>Bulut açık <span class="pill ${sinif}">${ad}</span></h2>
        <div class="list">
          <div class="row"><div>Gönderilmeyi bekleyen değişiklik<small>${b.sonEsitleme ? `Son eşitleme ${tarih(b.sonEsitleme)} ${b.sonEsitleme.slice(11, 16)}` : 'Henüz eşitlenmedi'}</small></div><span class="pill p-ink">${b.bekleyen}</span></div>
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

let aktif = 'ana';
async function git(k) {
  aktif = k; menuCiz(k);
  $('#sayfa').innerHTML = '<div class="empty">Yükleniyor…</div>';
  try { $('#sayfa').innerHTML = await SAYFALAR[k](); menuCiz(k); }
  catch (e) {
    if (e.kod === 'GIRIS') { await girisEkrani(); return git(k); }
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
$('#soruFormu').addEventListener('submit', async e => {
  e.preventDefault();
  const soru = $('#soru').value.trim(); if (!soru) return;
  $('#soru').value = ''; mesaj('ben', soru);
  try { const c = await api('/asistan', { soru }); mesaj('o', c.cevap, [c.kaynak === 'yerel' ? 'Kendi kayıtlarınızdan' : 'Yapay zekâ', ...c.notlar].join(' · ')); }
  catch (er) { mesaj('o', `Cevap alınamadı: ${er.message}`); }
});
const asistanGoster = a => { $('#govde').classList.toggle('ai-closed', !a); $('#asistan').hidden = !a; };
$('#asistanKapat').addEventListener('click', () => asistanGoster(false));
$('#asistanAc').addEventListener('click', () => asistanGoster($('#asistan').hidden));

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
    try { await invoke('guncelleme_kur'); } catch (e) { d.disabled = false; d.textContent = 'Güncelleme olmadı'; d.title = String(e); }
  };
}

girisEkrani().then(() => { git('ana'); guncellemeDenetle(); }).catch(e => { $('#sayfa').innerHTML = `<div class="err">Motora ulaşılamadı: ${esc(e.message)}</div>`; });
