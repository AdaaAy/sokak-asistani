// Model işçisi: ONNX Runtime Web ile nesne tespiti. Görüntü bu cihazdan çıkmaz.
importScripts('ort/ort.webgpu.min.js');
const N = 416;
const COCO = 'person,bicycle,car,motorcycle,airplane,bus,train,truck,boat,traffic light,fire hydrant,stop sign,parking meter,bench,bird,cat,dog,horse,sheep,cow,elephant,bear,zebra,giraffe,backpack,umbrella,handbag,tie,suitcase,frisbee,skis,snowboard,sports ball,kite,baseball bat,baseball glove,skateboard,surfboard,tennis racket,bottle,wine glass,cup,fork,knife,spoon,bowl,banana,apple,sandwich,orange,broccoli,carrot,hot dog,pizza,donut,cake,chair,couch,potted plant,bed,dining table,toilet,tv,laptop,mouse,remote,keyboard,cell phone,microwave,oven,toaster,sink,refrigerator,book,clock,vase,scissors,teddy bear,hair drier,toothbrush'.split(',');
const SOKAK = 'person,bicycle,car,motorcycle,bus,truck,dog,cat,traffic light,stop sign,bench,chair,fire hydrant,parking meter,potted plant,pole,tree trunk,trash can,electric scooter,traffic cone,barrier,fence,stairs,door,manhole cover,curb,crosswalk,traffic sign,bollard,baby stroller'.split(',');
const MODELLER = { hizli: { dosya: 'hizli.onnx', adlar: COCO }, kapsamli: { dosya: 'kapsamli.onnx', adlar: SOKAK } };
const oturum = {}; let guvenli = false, motor = null, aktif = null, hazirlik = null;
const tuval = new OffscreenCanvas(N, N), c = tuval.getContext('2d', { willReadFrequently: true });
const haber = m => postMessage({ tur: 'durum', metin: m });

async function ortHazirla() {
  // 25 MB'lık GitHub web yükleme sınırına takılmasın diye wasm gzip'li durur
  const y = await fetch('ort/ort-wasm-simd-threaded.asyncify.wasm.gz');
  if (!y.ok) throw new Error('ort dosyası yok: ' + y.status);
  let b = await y.arrayBuffer(); const u = new Uint8Array(b, 0, 2);   // bazı sunucular .gz'yi kendisi açar
  if (u[0] === 0x1f && u[1] === 0x8b) b = await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  ort.env.wasm.wasmBinary = b;
  ort.env.wasm.wasmPaths = new URL('ort/', self.location.href).href;
  ort.env.wasm.numThreads = self.crossOriginIsolated && !guvenli ? Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) >> 1)) : 1;
  ort.env.logLevel = 'error';
}

function hazirla(kaynak, w, h) {
  const o = Math.min(N / w, N / h), gw = Math.round(w * o), gh = Math.round(h * o), dx = (N - gw) >> 1, dy = (N - gh) >> 1;
  c.fillStyle = 'rgb(114,114,114)'; c.fillRect(0, 0, N, N); c.drawImage(kaynak, dx, dy, gw, gh);
  const p = c.getImageData(0, 0, N, N).data, x = new Float32Array(3 * N * N), a = N * N;
  let isik = 0;
  for (let i = 0, j = 0; i < a; i++, j += 4) {
    x[i] = p[j] / 255; x[i + a] = p[j + 1] / 255; x[i + 2 * a] = p[j + 2] / 255;
    const s = (i / N) | 0, k = i % N;
    if (s >= dy && s < dy + gh && k >= dx && k < dx + gw) isik += p[j + 1];
  }
  return { x, o, dx, dy, isik: isik / (gw * gh) };
}

async function calistir(ad, kaynak, w, h) {
  const { x, o, dx, dy, isik } = hazirla(kaynak, w, h), s = oturum[ad], adlar = MODELLER[ad].adlar;
  const r = await s.run({ [s.inputNames[0]]: new ort.Tensor('float32', x, [1, 3, N, N]) });
  const y = r[s.outputNames[0]], v = await y.getData(), m = y.dims[2], aday = [];
  for (let i = 0; i < m; i++) {
    let e = 0.25, k = -1;
    for (let q = 0; q < adlar.length; q++) { const p = v[(4 + q) * m + i]; if (p > e) { e = p; k = q; } }
    if (k < 0) continue;
    const cx = v[i], cy = v[m + i], bw = v[2 * m + i], bh = v[3 * m + i];
    aday.push({ sinif: adlar[k], guven: e, kutu: [(cx - bw / 2 - dx) / o, (cy - bh / 2 - dy) / o, (cx + bw / 2 - dx) / o, (cy + bh / 2 - dy) / o] });
  }
  for (const n in r) r[n].dispose && r[n].dispose();
  aday.sort((p, q) => q.guven - p.guven);
  const tut = [];
  for (const p of aday) {
    const b = p.kutu; b[0] = Math.max(0, b[0]); b[1] = Math.max(0, b[1]); b[2] = Math.min(w, b[2]); b[3] = Math.min(h, b[3]);
    if (tut.length < 50 && !tut.some(q => q.sinif === p.sinif && iou(q.kutu, b) > 0.5)) tut.push(p);
  }
  return { tespit: tut, isik };
}
function iou(a, b) {
  const k = Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
  return k / ((a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - k + 1e-9);
}

// Öz sınama: içinde otobüs ve insan olan bilinen fotoğraf doğru tanınmazsa o motor kullanılmaz.
let ornek = null;
async function sina(ad) {
  ornek = ornek || await createImageBitmap(await (await fetch('ornek.jpg')).blob());
  let r, sure = 0;
  for (let i = 0; i < 4; i++) { const t = performance.now(); r = await calistir(ad, ornek, ornek.width, ornek.height); if (i) sure += (performance.now() - t) / 3; }
  const var_ = n => r.tespit.filter(d => d.sinif === n && d.guven > 0.4).length;
  return { tamam: var_('bus') === 1 && var_('person') >= 2, sure };
}
async function yukle(ad) {
  const y = await fetch(MODELLER[ad].dosya); if (!y.ok) throw new Error(ad + ' modeli indirilemedi: ' + y.status);
  const b = new Uint8Array(await y.arrayBuffer());
  let yedek = null;   // çalışan ama yavaş GPU: WASM daha hızlıysa o seçilir
  for (const m of motor ? [motor] : (navigator.gpu && !guvenli ? ['webgpu', 'wasm'] : ['wasm'])) {
    try {
      oturum[ad] = await ort.InferenceSession.create(b.slice(), { executionProviders: [m], graphOptimizationLevel: 'all' });
      const s = await sina(ad);
      if (s.tamam && !motor && m === 'webgpu' && s.sure > 250) { yedek = { m, sure: s.sure, o: oturum[ad] }; continue; }
      if (s.tamam && (!yedek || s.sure < yedek.sure)) { motor = m; return s.sure; }
      if (!s.tamam) console.warn(m, ad, 'öz sınamayı geçemedi');
    } catch (e) { console.warn(m, ad, e.message); }
    oturum[ad] = null;
  }
  if (yedek) { oturum[ad] = yedek.o; motor = yedek.m; return yedek.sure; }
  throw new Error(ad + ' modeli bu cihazda çalışmadı');
}
async function kur(secim) {
  if (!hazirlik) hazirlik = ortHazirla();
  haber('Yapay zekâ motoru hazırlanıyor…'); await hazirlik;
  let sure = 0, ilk = secim === 'kapsamli' ? 'kapsamli' : 'hizli';
  if (!oturum[ilk]) { haber('Model yükleniyor…'); sure = await yukle(ilk); }
  aktif = ilk;
  // Otomatik: cihaz yeterince hızlıysa direk, çöp kutusu, koni gibi sınıfları da tanıyan modele geç
  if (secim === 'otomatik' && sure < 90) {
    haber('Cihaz hızlı, geniş model yükleniyor…');
    try { const s2 = oturum.kapsamli ? 0 : await yukle('kapsamli'); if (s2 < 220) { aktif = 'kapsamli'; sure = s2; } }
    catch (e) { console.warn(e.message); }
  }
  postMessage({ tur: 'hazir', model: aktif, motor, sure });
}
let kuyruk = Promise.resolve();
onmessage = ({ data: d }) => {
  if (d.guvenli) guvenli = true;   // takılma sonrası: tek çekirdek, GPU yok
  if (d.tur === 'kur') kuyruk = kuyruk.then(() => kur(d.secim)).catch(e => postMessage({ tur: 'hata', metin: e.message }));
  if (d.tur === 'kare') kuyruk = kuyruk.then(async () => {
    const t = performance.now(), w = d.kare.width, h = d.kare.height;
    try { const r = await calistir(aktif, d.kare, w, h); postMessage({ tur: 'sonuc', t0: d.t0, w, h, sure: performance.now() - t, model: aktif, ...r }); }
    catch (e) { postMessage({ tur: 'hata', metin: e.message, kare: true }); }
    d.kare.close();
  });
};
