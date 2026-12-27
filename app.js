'use strict';
const $ = id => document.getElementById(id);
const { Karar, SINIFLAR } = window.KararKatmani;
const video = $('video'), cizim = $('cizim'), kalem = cizim.getContext('2d');
const oku = (k, v) => { try { return JSON.parse(localStorage.getItem(k)) ?? v; } catch { return v; } };
const yaz = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
const ayar = { model: oku('model', 'otomatik'), hiz: oku('hiz', 1.2), teknik: oku('teknik', false), ses: oku('ses', true) };
const karar = new Karar({ uzunKenarFov: oku('fov', 65) });

let isci, hazir = false, mesgul = false, calisiyor = false, akis = null, bekleyen = null, kilit = null;
let bilgi = {}, sonAnlat = -1e9, sonKaranlik = -1e9;
const kareler = [], uyarilar = [];   // ölçüm kaydı

// ---- Ses ----
let ses = null, trSes = null;
const sesSec = () => { trSes = (window.speechSynthesis?.getVoices() || []).find(v => /^tr/i.test(v.lang)) || null; };
if (window.speechSynthesis) { sesSec(); speechSynthesis.addEventListener?.('voiceschanged', sesSec); }
function sesAc() {   // tarayıcılar sesi ancak kullanıcı dokununca açar
  ses = ses || new (window.AudioContext || window.webkitAudioContext)(); ses.resume();
  if (window.speechSynthesis) { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; speechSynthesis.speak(u); }
}
function bip() {
  if (!ses) return;
  const o = ses.createOscillator(), g = ses.createGain(), t = ses.currentTime;
  o.type = 'square'; o.frequency.value = 880; g.gain.setValueAtTime(0.25, t); g.gain.setValueAtTime(0, t + 0.12);
  g.gain.setValueAtTime(0.25, t + 0.18); g.gain.setValueAtTime(0, t + 0.3);
  o.connect(g).connect(ses.destination); o.start(t); o.stop(t + 0.32);
}
function soyle(metin, kritik) {
  $('soz').textContent = metin; $('soz').className = kritik ? 'kritik' : 'normal';
  if (!ayar.ses) return;
  if (kritik) { bip(); navigator.vibrate?.([200, 80, 200]); }
  if (!window.speechSynthesis) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(metin); u.lang = 'tr-TR'; if (trSes) u.voice = trSes; u.rate = ayar.hiz;
  speechSynthesis.speak(u);
}

// ---- Model işçisi ----
let sonHaber = 0, guvenli = false;
function isciKur() {
  sonHaber = performance.now(); mesgul = false; hazir = false;
  isci = new Worker('isci.js');
  isci.onmessage = ({ data: d }) => {
    sonHaber = performance.now();
    if (d.tur === 'durum') durum(d.metin);
    if (d.tur === 'hazir') { hazir = true; bilgi = d; durum('Model hazır.'); if (bekleyen) { const f = bekleyen; bekleyen = null; f(); } }
    if (d.tur === 'hata') { mesgul = false; if (!d.kare) durum('Hata: ' + d.metin); console.error(d.metin); }
    if (d.tur === 'sonuc') { mesgul = false; if (calisiyor) isle(d); }
  };
  isci.onerror = e => durum('Hata: ' + e.message);
  isci.postMessage({ tur: 'kur', secim: ayar.model, guvenli });
}
// Takılırsa sessiz kalmak tehlikelidir: kullanıcıya söyle, işçiyi güvenli modda yeniden kur
setInterval(() => {
  const s = performance.now() - sonHaber;
  if (document.hidden || !isci || !(hazir ? mesgul && s > 5000 : s > (guvenli ? 120000 : 40000))) return;
  if (calisiyor) soyle('Görüntü işleme durdu, yeniden başlatılıyor. Dur ve çevreni kontrol et.', true);
  guvenli = true; isci.terminate(); isciKur();
}, 1000);
const durum = m => { $('durum').textContent = m; if (calisiyor === false) $('soz').textContent = m; };

function isle(d) {
  const simdi = performance.now();
  karar.guncelle(d.tespit, d.w, d.h, d.t0);
  kareler.push([d.t0, d.sure, simdi - d.t0]); if (kareler.length > 20000) kareler.shift();
  if (d.isik < 18 && simdi - sonKaranlik > 8000) { sonKaranlik = simdi; soyle('Görüntü çok karanlık, çevreyi algılayamıyorum.', false); }
  // İstek üzerine yapılan anlatımı sıradan uyarılar bölmez, kritik olan böler
  const u = karar.uyari(d.t0);
  if (u && (u.kritik || simdi - sonAnlat > 4000)) {
    soyle(u.metin, u.kritik);
    uyarilar.push([new Date().toISOString(), d.model, bilgi.motor, u.iz.sinif, u.iz.guven.toFixed(2), u.iz.uzak?.toFixed(2) ?? '', u.iz.bant, u.iz.yon, u.kritik ? 1 : 0, Math.round(performance.now() - d.t0), u.metin]);
  }
  ciz(d);
}

function ciz(d) {
  if (cizim.width !== d.w) cizim.width = d.w; if (cizim.height !== d.h) cizim.height = d.h;
  kalem.clearRect(0, 0, d.w, d.h);
  const b = Math.max(d.w, d.h) / 640; kalem.font = `700 ${16 * b}px system-ui`; kalem.textBaseline = 'top';
  for (const iz of karar.izler) {
    if (!iz.saglam || iz.t !== d.t0) continue;
    const [x1, y1, x2, y2] = iz.kutu, r = SINIFLAR[iz.sinif].tur === 'bilgi' ? '#4db8ff' : iz.bant === 'cokYakin' ? '#ff3b30' : iz.bant === 'yakin' ? '#ffd400' : '#ffffff';
    kalem.strokeStyle = r; kalem.lineWidth = (iz.onunde ? 4 : 2) * b; kalem.strokeRect(x1, y1, x2 - x1, y2 - y1);
    const y = SINIFLAR[iz.sinif].ad + (iz.bant === 'cokYakin' ? ', çok yakın' : iz.bant === 'yakin' ? ', yakın' : '') + (ayar.teknik && iz.uzak != null ? ` ~${iz.uzak.toFixed(1)} m` : '');
    const g = kalem.measureText(y).width + 8 * b, yy = Math.max(0, y1 - 21 * b);
    kalem.fillStyle = r; kalem.fillRect(x1, yy, g, 21 * b); kalem.fillStyle = r === '#ff3b30' ? '#fff' : '#000'; kalem.fillText(y, x1 + 4 * b, yy + 2 * b);
  }
  if (ayar.teknik) {
    const s = kareler.slice(-30), fps = s.length > 1 ? 1000 * (s.length - 1) / (s[s.length - 1][0] - s[0][0]) : 0;
    $('teknik').textContent = `model   ${bilgi.model} (${bilgi.motor})\nkare/sn ${fps.toFixed(1)}\nmodel   ${Math.round(d.sure)} ms\nkare→karar P95 ${yuzdelik(kareler.map(k => k[2]), 95)} ms\nuzaklıklar doğrulanmamış tahmindir`;
  }
}
function yuzdelik(a, p) { if (!a.length) return '-'; const s = [...a].sort((x, y) => x - y); return Math.round(s[Math.ceil(p / 100 * s.length) - 1]); }

// ---- Kare döngüsü: işçi boşaldıkça en güncel kare gider, kuyruk birikmez ----
async function dongu() {
  if (!calisiyor) return;
  if (hazir && !mesgul && video.readyState >= 2 && !video.paused && !document.hidden) {
    mesgul = true;
    const t0 = performance.now();
    try { const kare = await createImageBitmap(video); sonHaber = performance.now(); isci.postMessage({ tur: 'kare', kare, t0 }, [kare]); }
    catch { mesgul = false; }
  }
  requestAnimationFrame(dongu);
}
async function basla(kur) {
  sesAc();
  if (!hazir) { durum('Model hazırlanıyor, birazdan başlayacak…'); await new Promise(r => bekleyen = r); }
  try { await kur(); await video.play(); }
  catch (e) {
    durum(e.name === 'NotAllowedError' ? 'Kamera izni verilmedi. Tarayıcının site ayarlarından kameraya izin verin.'
      : e.name === 'NotFoundError' ? 'Kamera bulunamadı.' : 'Başlatılamadı: ' + e.message);
    return;
  }
  karar.sifirla(); kareler.length = 0; calisiyor = true; mesgul = false;
  $('giris').hidden = true; $('anlatAlani').hidden = false; $('anlatDugme').disabled = $('durDugme').disabled = false;
  soyle('Asistan başladı.' + (window.speechSynthesis && !trSes ? ' Bu cihazda Türkçe ses yüklü değil.' : ''), false);
  try { kilit = await navigator.wakeLock?.request('screen'); } catch {}
  dongu();
}
function dur() {
  calisiyor = false; akis?.getTracks().forEach(t => t.stop()); akis = null; video.pause(); video.srcObject = null; video.removeAttribute('src');
  kilit?.release().catch(() => {}); kilit = null; kalem.clearRect(0, 0, cizim.width, cizim.height);
  $('giris').hidden = false; $('anlatAlani').hidden = true; $('anlatDugme').disabled = $('durDugme').disabled = true; $('teknik').hidden = true;
  soyle('Asistan durdu.', false); $('teknik').hidden = !ayar.teknik; $('teknik').textContent = '';
}
const anlat = () => { sonAnlat = performance.now(); soyle(karar.anlat(performance.now()), false); };

$('kameraDugme').onclick = () => basla(async () => {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('kamera yalnızca https adresinde ya da localhost üzerinde çalışır');
  akis = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } } });
  video.srcObject = akis;
});
$('videoDugme').onclick = () => { sesAc(); $('dosya').click(); };
$('dosya').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) basla(async () => { video.src = URL.createObjectURL(f); video.loop = true; }); };
$('anlatDugme').onclick = $('anlatAlani').onclick = anlat;
$('durDugme').onclick = dur;
$('ayarDugme').onclick = () => { $('ayarNot').textContent = ''; $('ayarlar').showModal(); };
$('kapat').onclick = () => $('ayarlar').close();
$('model').value = ayar.model; $('hiz').value = ayar.hiz; $('teknikAc').checked = ayar.teknik; $('sesAc').checked = ayar.ses; $('teknik').hidden = !ayar.teknik;
$('model').onchange = e => { ayar.model = e.target.value; yaz('model', ayar.model); isci.postMessage({ tur: 'kur', secim: ayar.model }); $('ayarNot').textContent = 'Model değiştiriliyor…'; };
$('hiz').onchange = e => { ayar.hiz = +e.target.value; yaz('hiz', ayar.hiz); soyle('Konuşma hızı böyle.', false); };
$('teknikAc').onchange = e => { ayar.teknik = e.target.checked; yaz('teknik', ayar.teknik); $('teknik').hidden = !ayar.teknik; };
$('sesAc').onchange = e => { ayar.ses = e.target.checked; yaz('ses', ayar.ses); if (!ayar.ses) window.speechSynthesis?.cancel(); };
$('kalibre').onclick = () => {
  const p = karar.izler.filter(i => i.sinif === 'person' && i.saglam && i.kutu[1] > 2 && i.kutu[3] < cizim.height - 2).sort((a, b) => (b.kutu[3] - b.kutu[1]) - (a.kutu[3] - a.kutu[1]))[0];
  if (!p) { $('ayarNot').textContent = 'Baştan ayağa görünen bir insan bulunamadı. Uygulama çalışırken tekrar deneyin.'; return; }
  const f = (p.kutu[3] - p.kutu[1]) * 3 / 1.7, fov = 2 * Math.atan(Math.max(cizim.width, cizim.height) / 2 / f) * 180 / Math.PI;
  if (fov < 35 || fov > 110) { $('ayarNot').textContent = 'Sonuç tutarsız çıktı (' + fov.toFixed(0) + '°). Uzaklığı kontrol edip yineleyin.'; return; }
  karar.a.uzunKenarFov = fov; yaz('fov', fov); $('ayarNot').textContent = 'Ayarlandı: görüş açısı ' + fov.toFixed(0) + '°.';
};
$('kayit').onclick = () => {
  const o = [`# cihaz;${navigator.userAgent}`, `# model;${bilgi.model};${bilgi.motor}`, `# kare sayisi;${kareler.length}`,
    `# kare-karar gecikmesi ms;ortanca;${yuzdelik(kareler.map(k => k[2]), 50)};P95;${yuzdelik(kareler.map(k => k[2]), 95)}`,
    '# gecikme_ms: karenin alinmasindan sesin istenmesine kadar; hoparlorden gercek cikis ani dahil degildir',
    'zaman;model;motor;sinif;guven;tahmini_uzaklik_m;bant;yon;kritik;gecikme_ms;metin', ...uyarilar.map(u => u.join(';'))].join('\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + o], { type: 'text/csv' })); a.download = 'olcum-kaydi.csv'; a.click();
};
document.addEventListener('visibilitychange', async () => { if (!document.hidden && calisiyor) { ses?.resume(); try { kilit = await navigator.wakeLock?.request('screen'); } catch {} } });

(async () => {
  if ('serviceWorker' in navigator && window.isSecureContext) {
    try {
      await Promise.race([navigator.serviceWorker.register('sw.js').then(() => navigator.serviceWorker.ready), new Promise(r => setTimeout(r, 4000))]);
      if (!window.crossOriginIsolated && !sessionStorage.getItem('yenilendi')) { sessionStorage.setItem('yenilendi', '1'); location.reload(); return; }
    } catch (e) { console.warn('çevrimdışı destek yok:', e.message); }
  }
  isciKur();
})();
