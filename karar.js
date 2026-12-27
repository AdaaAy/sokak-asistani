// Karar katmanı: tespitler -> takip -> yakınlık ve yön -> tek bir sesli uyarı.
// Kameradan, modelden ve sesten bağımsızdır; bu yüzden testler/karar.test.js ile tek başına sınanır.
(function (kok) {
  'use strict';

  // ad: söylenecek ad, h/w: metre cinsinden tipik yükseklik/genişlik (uzaklık tahmini için),
  // tur: 'engel' uyarı üretir, 'zemin' yerdeki tehlike, 'bilgi' yalnızca "Çevremi anlat" içinde geçer.
  const SINIFLAR = {
    person: { ad: 'insan', h: 1.7, w: 0.5, tur: 'engel' },
    bicycle: { ad: 'bisiklet', h: 1.05, tur: 'engel', tasit: true },
    car: { ad: 'araba', h: 1.5, w: 1.8, tur: 'engel', tasit: true },
    motorcycle: { ad: 'motosiklet', h: 1.2, tur: 'engel', tasit: true },
    bus: { ad: 'otobüs', h: 3.0, w: 2.5, tur: 'engel', tasit: true },
    truck: { ad: 'kamyon', h: 2.8, w: 2.3, tur: 'engel', tasit: true },
    dog: { ad: 'köpek', h: 0.55, tur: 'engel' },
    cat: { ad: 'kedi', h: 0.3, tur: 'bilgi' },
    bench: { ad: 'bank', h: 0.85, w: 1.5, tur: 'engel' },
    chair: { ad: 'sandalye', h: 0.9, w: 0.5, tur: 'engel' },
    'fire hydrant': { ad: 'yangın musluğu', h: 0.75, w: 0.3, tur: 'engel' },
    'parking meter': { ad: 'parkmetre', h: 1.4, w: 0.3, tur: 'engel' },
    'potted plant': { ad: 'saksı', h: 0.7, w: 0.5, tur: 'engel' },
    pole: { ad: 'direk', w: 0.15, tur: 'engel', esik: 0.35 },
    bollard: { ad: 'duba', h: 0.9, w: 0.15, tur: 'engel', esik: 0.35 },
    'tree trunk': { ad: 'ağaç', w: 0.35, tur: 'engel', esik: 0.45 },
    'trash can': { ad: 'çöp kutusu', h: 1.0, w: 0.6, tur: 'engel', esik: 0.45 },
    'electric scooter': { ad: 'skuter', h: 1.1, tur: 'engel', esik: 0.45 },
    'traffic cone': { ad: 'trafik konisi', h: 0.6, w: 0.35, tur: 'engel', esik: 0.45 },
    barrier: { ad: 'bariyer', h: 1.0, tur: 'engel', esik: 0.45 },
    fence: { ad: 'çit', h: 1.5, tur: 'engel', esik: 0.45 },
    'baby stroller': { ad: 'bebek arabası', h: 1.0, w: 0.5, tur: 'engel', esik: 0.45 },
    stairs: { ad: 'merdiven', tur: 'zemin', esik: 0.45 },
    'manhole cover': { ad: 'rögar kapağı', tur: 'bilgi', esik: 0.45 },
    curb: { ad: 'kaldırım kenarı', tur: 'bilgi', esik: 0.45 },
    crosswalk: { ad: 'yaya geçidi', tur: 'bilgi', esik: 0.4 },
    door: { ad: 'kapı', tur: 'bilgi', esik: 0.45 },
    'traffic light': { ad: 'trafik ışığı', tur: 'bilgi' },
    'stop sign': { ad: 'dur levhası', tur: 'bilgi' },
    'traffic sign': { ad: 'trafik levhası', tur: 'bilgi', esik: 0.5 }
  };
  const VARSAYILAN = {
    esik: 0.4,          // sınıfın kendi eşiği yoksa en düşük güven
    uzunKenarFov: 65,   // derece; "Kamerayı ayarla" ile düzeltilir
    cokYakin: 2, yakin: 5,   // metre
    koridor: 0.5,       // yürüme koridorunun yarı genişliği, metre
    pencere: 5, gerekli: 3,  // son 5 karenin en az 3'ünde görülmeyen nesne söylenmez
    kayipMs: 600,
    tekrarMs: 6000, kritikTekrarMs: 3000, araMs: 2200
  };
  const SAYI = ['', 'bir', 'iki', 'üç', 'dört', 'beş'];
  const medyan = a => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };

  function iou(a, b) {
    const x = Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0]));
    const y = Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
    const k = x * y;
    return k / ((a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - k + 1e-9);
  }

  function odakPx(gen, yuk, fov) {
    return Math.max(gen, yuk) / 2 / Math.tan(fov * Math.PI / 360);
  }

  // Bilinen boydan yaklaşık uzaklık. Kutu kadrajdan taşıyorsa görünen boy gerçeğin altındadır,
  // o zaman genişlik de kullanılır ve küçük olan (daha temkinli) değer alınır.
  function uzaklik(sinif, kutu, gen, yuk, f) {
    const s = SINIFLAR[sinif]; if (!s) return null;
    const w = kutu[2] - kutu[0], h = kutu[3] - kutu[1];
    const tasma = kutu[1] < yuk * 0.01 || kutu[3] > yuk * 0.99;
    const dh = s.h ? s.h * f / h : null, dw = s.w ? s.w * f / w : null;
    if (dh == null) return dw;
    return tasma && dw != null ? Math.min(dh, dw) : dh;
  }

  class Karar {
    constructor(ayar) { this.a = Object.assign({}, VARSAYILAN, ayar); this.sifirla(); }
    sifirla() { this.sonKare = null; this.aralik = 100; this.izler = []; this.sonraki = 1; this.sonSoz = new Map(); this.sonSozT = -1e9; }

    // tespitler: [{sinif, guven, kutu:[x1,y1,x2,y2]}] (piksel), t: ms
    guncelle(tespitler, gen, yuk, t) {
      if (this.sonKare != null) this.aralik = 0.7 * this.aralik + 0.3 * (t - this.sonKare);
      this.sonKare = t;
      const a = this.a, f = odakPx(gen, yuk, a.uzunKenarFov);
      const d = tespitler.filter(x => SINIFLAR[x.sinif] && x.guven >= (SINIFLAR[x.sinif].esik || a.esik));
      const cift = [];
      this.izler.forEach((iz, i) => d.forEach((x, j) => {
        if (iz.sinif === x.sinif) { const o = iou(iz.kutu, x.kutu); if (o > 0.25) cift.push([o, i, j]); }
      }));
      cift.sort((p, q) => q[0] - p[0]);
      const I = new Set(), J = new Set();
      for (const [, i, j] of cift) {
        if (I.has(i) || J.has(j)) continue;
        I.add(i); J.add(j); this._isle(this.izler[i], d[j], gen, yuk, f, t);
      }
      this.izler.forEach((iz, i) => { if (!I.has(i)) { iz.gecmis.push(0); if (iz.gecmis.length > a.pencere) iz.gecmis.shift(); } });
      d.forEach((x, j) => {
        if (J.has(j)) return;
        const iz = { no: this.sonraki++, sinif: x.sinif, gecmis: [], uz: [], bant: null };
        this._isle(iz, x, gen, yuk, f, t); this.izler.push(iz);
      });
      this.izler = this.izler.filter(iz => t - iz.t <= Math.max(a.kayipMs, 2.5 * this.aralik)) // yavaş cihazda izler kopmasın;
      return this.izler;
    }

    _isle(iz, x, gen, yuk, f, t) {
      const a = this.a, s = SINIFLAR[x.sinif];
      iz.kutu = x.kutu; iz.guven = x.guven; iz.t = t;
      iz.gecmis.push(1); if (iz.gecmis.length > a.pencere) iz.gecmis.shift();
      const u = uzaklik(x.sinif, x.kutu, gen, yuk, f);
      if (u != null) { iz.uz.push([t, u]); while (iz.uz.length > 12 || t - iz.uz[0][0] > 1500) iz.uz.shift(); }
      iz.uzak = u == null ? null : medyan(iz.uz.slice(-5).map(p => p[1]));
      // Bant sınırında gidip gelmesin diye %15 pay
      const pay = b => iz.bant === b ? 1.15 : 1;
      if (iz.uzak == null) iz.bant = s.tur === 'zemin' && x.kutu[3] > yuk * 0.6 ? 'yakin' : 'uzak';
      else iz.bant = iz.uzak < a.cokYakin * pay('cokYakin') ? 'cokYakin'
        : iz.uzak < a.yakin * (iz.bant === 'uzak' || iz.bant == null ? 1 : 1.15) ? 'yakin' : 'uzak';
      // Yürüme koridoru: kutunun yatay kenarlarını metreye çevir, ortadaki şeritle kesişiyor mu bak
      const cx = (x.kutu[0] + x.kutu[2]) / 2 / gen;
      if (iz.uzak != null) {
        const m = p => (p - gen / 2) * iz.uzak / f;
        iz.onunde = m(x.kutu[0]) < a.koridor && m(x.kutu[2]) > -a.koridor;
      } else iz.onunde = cx > 0.3 && cx < 0.7;
      iz.yon = iz.onunde ? 'on' : cx < 0.5 ? 'sol' : 'sag';
      // Yaklaşma hızı (m/sn): yürüme hızından belirgin yüksekse taşıt kendisi geliyordur
      iz.hiz = 0;
      const n = iz.uz.length;
      if (n >= 6 && t - iz.uz[0][0] > 500) {
        const k = n >> 1, i1 = iz.uz.slice(0, k), i2 = iz.uz.slice(-k);
        const ort = (q, j) => q.reduce((r, p) => r + p[j], 0) / q.length;
        iz.hiz = (medyan(i1.map(p => p[1])) - medyan(i2.map(p => p[1]))) / ((ort(i2, 0) - ort(i1, 0)) / 1000);
      }
      iz.saglam = iz.gecmis.reduce((p, q) => p + q, 0) >= a.gerekli;
    }

    // Söylenecek tek uyarı ya da null.
    uyari(t) {
      const a = this.a; let en = null;
      for (const iz of this.izler) {
        const s = SINIFLAR[iz.sinif];
        if (!iz.saglam || s.tur === 'bilgi' || iz.t !== t) continue;
        const geliyor = s.tasit && iz.hiz > 2 && iz.uzak != null && iz.uzak < 15;
        let puan = 0, metin = '', kritik = false;
        if (iz.onunde && iz.bant === 'cokYakin') { puan = 100; kritik = true; metin = `Dur! Önünde ${s.ad} var, çok yakın.`; }
        else if (geliyor) { puan = 80; kritik = true; metin = { on: 'Önünden', sol: 'Soldan', sag: 'Sağdan' }[iz.yon] + ` ${s.ad} yaklaşıyor.`; }
        else if (iz.onunde && iz.bant === 'yakin') { puan = 60; metin = s.tur === 'zemin' ? `Dikkat, önünde ${s.ad} var.` : `Önünde ${s.ad} var, yakın.`; }
        else if (iz.bant === 'cokYakin') { puan = 40; metin = (iz.yon === 'sol' ? 'Solunda ' : 'Sağında ') + `${s.ad} var, çok yakın.`; }
        else continue;
        const son = this.sonSoz.get(metin);
        if (son != null && t - son < (kritik ? a.kritikTekrarMs : a.tekrarMs)) continue;
        puan += Math.max(0, 10 - (iz.uzak || 0));
        if (!en || puan > en.puan) en = { puan, metin, kritik, iz };
      }
      if (!en) return null;
      const ara = t - this.sonSozT;
      if (ara < a.araMs && !(en.kritik && !this.sonKritik)) return null; // kritik uyarı sıradanı keser
      this.sonSozT = t; this.sonKritik = en.kritik; this.sonSoz.set(en.metin, t);
      return en;
    }

    // "Çevremi anlat": istek üzerine kısa özet. Hiçbir durumda "yol açık" demez.
    anlat(simdi) {
      if (this.sonKare == null || (simdi != null && simdi - this.sonKare > 2500 + this.aralik)) return 'Henüz güncel görüntü yok, biraz bekleyip yeniden deneyin.';
      const yon = { on: 'önünde', sol: 'solunda', sag: 'sağında' }, grup = new Map();
      for (const iz of this.izler) {
        if (!iz.saglam) continue;
        const k = iz.yon + '|' + iz.sinif, g = grup.get(k) || { yon: iz.yon, ad: SINIFLAR[iz.sinif].ad, n: 0, u: 99, bant: 'uzak' };
        g.n++; if ((iz.uzak ?? 50) < g.u) { g.u = iz.uzak ?? 50; g.bant = iz.bant; }
        grup.set(k, g);
      }
      if (!grup.size) return 'Tanıdığım bir nesne görmüyorum. Bu, yolun boş olduğu anlamına gelmez.';
      const cumle = [];
      for (const y of ['on', 'sol', 'sag']) {
        const g = [...grup.values()].filter(q => q.yon === y).sort((p, q) => p.u - q.u).slice(0, 3);
        if (!g.length) continue;
        const p = g.map(q => (q.bant === 'cokYakin' ? 'çok yakında ' : q.bant === 'yakin' ? 'yakında ' : '') + (q.n > 5 ? 'çok sayıda' : SAYI[q.n]) + ' ' + q.ad);
        const l = p.length > 1 ? p.slice(0, -1).join(', ') + ' ve ' + p[p.length - 1] : p[0];
        cumle.push(yon[y][0].toLocaleUpperCase('tr') + yon[y].slice(1) + ' ' + l + ' var.');
      }
      return cumle.join(' ');
    }
  }

  const api = { Karar, SINIFLAR, VARSAYILAN, uzaklik, odakPx, iou };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else kok.KararKatmani = api;
})(typeof self !== 'undefined' ? self : this);
