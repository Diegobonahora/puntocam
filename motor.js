// Motor de detección de PuntoCam: busca manchas rojas pequeñas y las sigue en el tiempo.
const Motor = (function () {
  "use strict";

  function umbralesPara(sens) {
    const s = Math.max(1, Math.min(10, Number(sens) || 5));
    return { rojoMin: Math.round(240 - s * 8), ventaja: Math.round(125 - s * 9) };
  }

  function clasificarPixeles(datos, total, u) {
    const mapa = new Uint8Array(total);
    for (let i = 0, p = 0; i < total; i++, p += 4) {
      const r = datos[p], g = datos[p + 1], b = datos[p + 2];
      const otro = g > b ? g : b;
      if (r >= u.rojoMin && r - otro >= u.ventaja) mapa[i] = 1;
      else if (r >= 235 && g >= 235 && b >= 235) mapa[i] = 2;
    }
    return mapa;
  }

  function medirMancha(m, P) {
    const n = m.n;
    if (n < P.manchaMin || n > P.manchaMax) return null;
    if (m.rojos < 2 || m.rojos / n < 0.25) return null;
    const ancho = m.xMax - m.xMin + 1, alto = m.yMax - m.yMin + 1;
    if (n / (ancho * alto) < P.rellenoMin) return null;
    const cx = m.sx / n, cy = m.sy / n;
    const a = m.sxx / n - cx * cx + 1 / 12;
    const b = m.syy / n - cy * cy + 1 / 12;
    const c = m.sxy / n - cx * cy;
    const raiz = Math.sqrt(Math.max(0, (a - b) * (a - b) / 4 + c * c));
    const mayor = (a + b) / 2 + raiz, menor = (a + b) / 2 - raiz;
    const alargado = Math.sqrt(mayor / Math.max(menor, 1e-6));
    if (alargado > P.alargadoMax) return null;
    return { x: cx, y: cy, area: n, alargado: alargado };
  }

  function buscarManchas(imagen, sens, P) {
    const w = imagen.width, h = imagen.height, total = w * h;
    const mapa = clasificarPixeles(imagen.data, total, umbralesPara(sens));
    const visto = new Uint8Array(total), pila = new Int32Array(total), salida = [];
    for (let ini = 0; ini < total; ini++) {
      if (!mapa[ini] || visto[ini]) continue;
      const m = { n: 0, rojos: 0, sx: 0, sy: 0, sxx: 0, syy: 0, sxy: 0, xMin: w, xMax: -1, yMin: h, yMax: -1 };
      let tope = 0; pila[tope++] = ini; visto[ini] = 1;
      while (tope > 0) {
        const i = pila[--tope], x = i % w, y = (i - x) / w;
        m.n++; if (mapa[i] === 1) m.rojos++;
        m.sx += x; m.sy += y; m.sxx += x * x; m.syy += y * y; m.sxy += x * y;
        if (x < m.xMin) m.xMin = x; if (x > m.xMax) m.xMax = x;
        if (y < m.yMin) m.yMin = y; if (y > m.yMax) m.yMax = y;
        for (let dy = -1; dy <= 1; dy++) {
          const ny = y + dy; if (ny < 0 || ny >= h) continue;
          for (let dx = -1; dx <= 1; dx++) {
            const nx = x + dx; if (nx < 0 || nx >= w) continue;
            const j = ny * w + nx;
            if (mapa[j] && !visto[j]) { visto[j] = 1; pila[tope++] = j; }
          }
        }
      }
      const r = medirMancha(m, P);
      if (r) salida.push(r);
    }
    return salida;
  }

  class Rastreador {
    constructor(P) { this.P = P; this.pistas = []; this.t0 = null; this.pausaHasta = 0; }
    aprendiendo(t) { return this.t0 !== null && t - this.t0 < this.P.msAprendizaje; }
    descansar(t) { this.pausaHasta = t + this.P.msPausaTrasFoto; }
    actualizar(candidatos, t) {
      const P = this.P;
      if (this.t0 === null) this.t0 = t;
      const tomadas = new Set();
      for (const c of candidatos) {
        let cerca = null, mejor = Infinity;
        for (const p of this.pistas) {
          if (tomadas.has(p)) continue;
          const d = Math.hypot(p.ox - c.x, p.oy - c.y);
          if (d <= P.radioMovimiento && d < mejor) { mejor = d; cerca = p; }
        }
        if (cerca) { cerca.x = c.x; cerca.y = c.y; cerca.visto = t; tomadas.add(cerca); }
        else {
          const nueva = { ox: c.x, oy: c.y, x: c.x, y: c.y, desde: t, visto: t, usada: false };
          this.pistas.push(nueva); tomadas.add(nueva);
        }
      }
      this.pistas = this.pistas.filter(p => t - p.visto <= P.msPerdida);
      const habilitado = !this.aprendiendo(t) && t >= this.pausaHasta;
      const marcas = []; let disparo = null;
      for (const p of this.pistas) {
        const edad = t - p.desde;
        const fijo = edad > P.msObjetoFijo || (this.aprendiendo(t) && edad >= P.msConfirmar);
        if (t - p.visto < P.msPerdida) marcas.push({ x: p.x, y: p.y, fijo: fijo });
        if (!disparo && habilitado && !fijo && !p.usada && edad >= P.msConfirmar) {
          p.usada = true; disparo = { x: p.x, y: p.y };
        }
      }
      return { marcas: marcas, disparo: disparo };
    }
  }

  return { buscarManchas: buscarManchas, Rastreador: Rastreador, umbralesPara: umbralesPara };
})();
if (typeof module !== "undefined" && module.exports) module.exports = Motor;
