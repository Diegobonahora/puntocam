"use strict";
(function () {
  const $ = s => document.querySelector(s);
  const visor = $("#visor"), video = $("#video"), capa = $("#capa"), cx = capa.getContext("2d");
  const lienzoAnalisis = document.createElement("canvas");
  const ctxAnalisis = lienzoAnalisis.getContext("2d", { willReadFrequently: true });

  // ---------- Preferencias ----------
  const CLAVE = "puntocam-cfg";
  function cargarPref() { try { return JSON.parse(localStorage.getItem(CLAVE) || "{}"); } catch (e) { return {}; } }
  const pref = Object.assign({
    sens: PARAM.sensibilidad, debug: false, expo: false, camId: "", zoom: 1,
    sonido: true, sello: true, estilo: "mira", color: "#00e5ff", oscuro: false, orden: "recientes"
  }, cargarPref());
  function guardarPref() { try { localStorage.setItem(CLAVE, JSON.stringify(pref)); } catch (e) {} }

  // ---------- Estado ----------
  let flujo = null, pista = null, rastreador = new Motor.Rastreador(PARAM);
  let tUltimo = 0, bd = null, fotoAbierta = null, urlsGaleria = [], avisoT = null;
  let pausado = false, luzEncendida = false, soloFav = false, audio = null;

  // ---------- Almacenamiento (IndexedDB) ----------
  function abrirBD() {
    return new Promise((ok, mal) => {
      const q = indexedDB.open("puntocam-db", 1);
      q.onupgradeneeded = () => q.result.createObjectStore("fotos", { keyPath: "id" });
      q.onsuccess = () => ok(q.result);
      q.onerror = () => mal(q.error);
    });
  }
  function operar(modo, accion) {
    return new Promise((ok, mal) => {
      const tx = bd.transaction("fotos", modo), q = accion(tx.objectStore("fotos"));
      tx.oncomplete = () => ok(q ? q.result : undefined);
      tx.onerror = () => mal(tx.error);
    });
  }
  const leerTodas = () => operar("readonly", s => s.getAll());
  const escribirFoto = f => operar("readwrite", s => s.put(f));
  const quitarFoto = id => operar("readwrite", s => s.delete(id));
  const vaciarTodo = () => operar("readwrite", s => s.clear());

  // ---------- Navegación ----------
  document.querySelectorAll(".tabs button").forEach(b => b.addEventListener("click", () => {
    document.querySelectorAll(".tabs button").forEach(x => x.classList.toggle("on", x === b));
    ["pCam", "pFotos", "pAjustes"].forEach(id => { $("#" + id).hidden = id !== b.dataset.p; });
    if (b.dataset.p === "pFotos") dibujarGaleria();
    if (b.dataset.p === "pAjustes") { dibujarMuestra(); mostrarResumen(); }
  }));

  // ---------- Cámara ----------
  const esAngular = t => /ultra|wide|0[.,]5|gran/i.test(t || "");

  async function llenarLentes() {
    const sel = $("#selCam");
    const lista = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === "videoinput");
    sel.innerHTML = '<option value="">Automática (evita gran angular)</option>';
    lista.forEach((d, i) => {
      const o = document.createElement("option");
      o.value = d.deviceId; o.textContent = d.label || ("Cámara " + (i + 1)); sel.appendChild(o);
    });
    sel.value = lista.some(d => d.deviceId === pref.camId) ? pref.camId : "";
    return lista;
  }

  async function obtenerFlujo() {
    const v = { width: { ideal: 1280 }, height: { ideal: 960 } };
    if (pref.camId) v.deviceId = { exact: pref.camId }; else v.facingMode = { ideal: "environment" };
    try { return await navigator.mediaDevices.getUserMedia({ video: v, audio: false }); }
    catch (e) {
      if (pref.camId) { pref.camId = ""; guardarPref(); return obtenerFlujo(); }
      throw e;
    }
  }

  function prepararAudio() {
    try { audio = audio || new (window.AudioContext || window.webkitAudioContext)(); if (audio.state === "suspended") audio.resume(); } catch (e) {}
  }
  function pitar() {
    if (!pref.sonido || !audio) return;
    try {
      const o = audio.createOscillator(), g = audio.createGain();
      o.frequency.value = 880; g.gain.value = 0.15; o.connect(g); g.connect(audio.destination);
      o.start(); o.stop(audio.currentTime + 0.12);
    } catch (e) {}
  }

  function poner(texto, clase) {
    $("#pill").textContent = texto; $("#pill").className = "pill" + (clase ? " " + clase : "");
  }

  async function encender() {
    apagar(true); prepararAudio();
    $("#estado").textContent = "Pidiendo permiso de cámara…";
    try {
      flujo = await obtenerFlujo();
      const lentes = await llenarLentes();
      pista = flujo.getVideoTracks()[0];
      if (!pref.camId && esAngular(pista.label)) {
        const otra = lentes.find(d => /back|rear|trasera|environment/i.test(d.label) && !esAngular(d.label) && d.deviceId !== pista.getSettings().deviceId);
        if (otra) {
          flujo.getTracks().forEach(t => t.stop());
          pref.camId = otra.deviceId; flujo = await obtenerFlujo(); pista = flujo.getVideoTracks()[0]; await llenarLentes();
        }
      }
      video.srcObject = flujo; await video.play();
      await new Promise(r => video.videoWidth ? r() : video.addEventListener("loadedmetadata", r, { once: true }));
      visor.style.aspectRatio = video.videoWidth + " / " + video.videoHeight;
      lienzoAnalisis.width = PARAM.resolucionAnalisis;
      lienzoAnalisis.height = Math.round(PARAM.resolucionAnalisis * video.videoHeight / video.videoWidth);
      capa.width = lienzoAnalisis.width; capa.height = lienzoAnalisis.height;
      leerCapacidades();
      rastreador = new Motor.Rastreador(PARAM); pausado = false; $("#bPausa").textContent = "Pausar";
      ["bCam"].forEach(i => { $("#" + i).hidden = true; });
      ["bFoto", "bApagar", "bPausa", "notaFoto"].forEach(i => { $("#" + i).hidden = false; });
      requestAnimationFrame(ciclo);
    } catch (e) {
      $("#estado").textContent = "No se pudo abrir la cámara: " + (e && e.name === "NotAllowedError" ? "permiso denegado." : (e && e.message || e));
      apagar(true);
    }
  }

  function leerCapacidades() {
    const cap = pista.getCapabilities ? pista.getCapabilities() : {};
    if (cap.zoom) {
      const z = $("#zoom"); z.min = cap.zoom.min; z.max = cap.zoom.max; z.step = cap.zoom.step || 0.1;
      const v = Math.min(Math.max(pref.zoom || 1, cap.zoom.min), cap.zoom.max);
      z.value = v; $("#zoomVal").textContent = v.toFixed(1) + "x"; $("#cajaZoom").hidden = false;
      pista.applyConstraints({ advanced: [{ zoom: v }] }).catch(() => {});
    } else $("#cajaZoom").hidden = true;
    $("#bLuz").hidden = !cap.torch; luzEncendida = false; $("#bLuz").textContent = "Linterna";
    aplicarExposicion();
  }

  function aplicarExposicion() {
    if (!pista || !pista.getCapabilities) return;
    const e = pista.getCapabilities().exposureCompensation; if (!e) return;
    const v = pref.expo ? e.min + (e.max - e.min) * 0.15 : Math.min(Math.max(0, e.min), e.max);
    pista.applyConstraints({ advanced: [{ exposureCompensation: v }] }).catch(() => {});
  }

  function apagar(callado) {
    if (flujo) flujo.getTracks().forEach(t => t.stop());
    flujo = null; pista = null; video.srcObject = null;
    cx.clearRect(0, 0, capa.width, capa.height);
    $("#bCam").hidden = false;
    ["bFoto", "bApagar", "bPausa", "bLuz", "notaFoto"].forEach(i => { $("#" + i).hidden = true; });
    poner("Apagada", "");
    if (!callado) $("#estado").textContent = "Cámara apagada.";
  }

  // ---------- Ciclo de análisis ----------
  function ciclo() {
    if (!flujo) return;
    const t = performance.now();
    if (t - tUltimo >= 1000 / PARAM.cuadrosPorSegundo && video.readyState >= 2) { tUltimo = t; analizar(t); }
    requestAnimationFrame(ciclo);
  }

  function analizar(t) {
    if (pausado) { poner("En pausa", ""); $("#estado").textContent = "Detección en pausa."; return; }
    ctxAnalisis.drawImage(video, 0, 0, lienzoAnalisis.width, lienzoAnalisis.height);
    const img = ctxAnalisis.getImageData(0, 0, lienzoAnalisis.width, lienzoAnalisis.height);
    const res = rastreador.actualizar(Motor.buscarManchas(img, pref.sens, PARAM), t);
    cx.clearRect(0, 0, capa.width, capa.height);
    if (pref.debug) {
      cx.lineWidth = 2;
      res.marcas.forEach(m => {
        cx.strokeStyle = m.fijo ? "#f97316" : "#22c55e";
        cx.beginPath(); cx.arc(m.x, m.y, 7, 0, Math.PI * 2); cx.stroke();
      });
    }
    if (rastreador.aprendiendo(t)) { poner("Calibrando", ""); $("#estado").textContent = "Aprendiendo el entorno… no apuntes el láser todavía."; }
    else if (t < rastreador.pausaHasta) { poner("Foto lista", "on"); $("#estado").textContent = "Foto guardada. Descansando un momento…"; }
    else { poner("Buscando", "alto"); $("#estado").textContent = "Buscando el punto láser…"; }
    if (res.disparo) { rastreador.descansar(t); guardarCaptura(res.disparo, "auto"); }
  }

  // ---------- Marca y captura ----------
  function dibujarMarca(c, x, y, r, estilo, color, grosor) {
    function trazo(ancho, col) {
      c.lineWidth = ancho; c.strokeStyle = col; c.lineCap = "round";
      if (estilo === "esquinas") {
        const k = r * 0.55;
        [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([sx, sy]) => {
          c.beginPath(); c.moveTo(x + sx * r, y + sy * (r - k)); c.lineTo(x + sx * r, y + sy * r); c.lineTo(x + sx * (r - k), y + sy * r); c.stroke();
        });
      } else {
        c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.stroke();
        if (estilo === "mira") {
          for (let i = 0; i < 4; i++) {
            const a = i * Math.PI / 2, ca = Math.cos(a), sa = Math.sin(a);
            c.beginPath(); c.moveTo(x + ca * r * 1.15, y + sa * r * 1.15); c.lineTo(x + ca * r * 1.6, y + sa * r * 1.6); c.stroke();
          }
        }
      }
    }
    trazo(grosor * 2.4, "#000"); trazo(grosor, color);
  }

  function componer(marca, tipo) {
    const w = video.videoWidth, h = video.videoHeight;
    const lienzo = document.createElement("canvas"); lienzo.width = w; lienzo.height = h;
    const c = lienzo.getContext("2d"); c.drawImage(video, 0, 0, w, h);
    if (marca) {
      const x = marca.x * w / lienzoAnalisis.width, y = marca.y * h / lienzoAnalisis.height;
      dibujarMarca(c, x, y, Math.max(26, w * PARAM.radioMarcaPct), pref.estilo, pref.color, Math.max(3, w / 320));
    }
    if (pref.sello) {
      const txt = new Date().toLocaleString("es-AR") + (tipo === "manual" ? " · manual" : "");
      const tam = Math.max(14, Math.round(w / 36));
      c.font = "600 " + tam + "px sans-serif";
      const ancho = c.measureText(txt).width;
      c.fillStyle = "rgba(0,0,0,.6)"; c.fillRect(8, h - tam * 1.9, ancho + 16, tam * 1.5);
      c.fillStyle = "#fff"; c.fillText(txt, 16, h - tam * 0.75);
    }
    return lienzo;
  }

  function guardarCaptura(marca, tipo) {
    if (!video.videoWidth) return;
    componer(marca, tipo).toBlob(async blob => {
      if (!blob) return;
      const f = { id: "p" + Date.now(), fecha: new Date().toISOString(), blob: blob, tipo: tipo, fav: false, titulo: "", notas: "", objetivo: "", etiquetas: [], editado: null };
      try { await escribirFoto(f); } catch (e) { $("#estado").textContent = "No se pudo guardar: " + e; return; }
      if (navigator.vibrate) navigator.vibrate(120);
      pitar(); mostrarAviso(f.id); contarFotos();
    }, "image/jpeg", PARAM.calidadJpg);
  }

  function mostrarAviso(id) {
    const a = $("#aviso");
    a.textContent = "Foto guardada · tocá para completar la información";
    a.hidden = false; a.onclick = () => { a.hidden = true; abrirHoja(id); };
    clearTimeout(avisoT); avisoT = setTimeout(() => { a.hidden = true; }, 6000);
  }

  // ---------- Fotos ----------
  async function contarFotos() {
    try { const n = (await leerTodas()).length; $("#cuenta").textContent = n ? "(" + n + ")" : ""; } catch (e) {}
  }

  async function dibujarGaleria() {
    urlsGaleria.forEach(u => URL.revokeObjectURL(u)); urlsGaleria = [];
    let lista = await leerTodas();
    $("#cuenta").textContent = lista.length ? "(" + lista.length + ")" : "";
    const q = $("#buscar").value.trim().toLowerCase();
    if (q) lista = lista.filter(f => [f.titulo, f.notas, f.objetivo, (f.etiquetas || []).join(" ")].join(" ").toLowerCase().includes(q));
    if (soloFav) lista = lista.filter(f => f.fav);
    lista.sort((a, b) => pref.orden === "antiguas" ? a.fecha.localeCompare(b.fecha)
      : pref.orden === "favoritas" ? (Number(b.fav) - Number(a.fav)) || b.fecha.localeCompare(a.fecha)
      : b.fecha.localeCompare(a.fecha));
    const g = $("#grilla"); g.innerHTML = "";
    $("#vacio").hidden = lista.length > 0;
    lista.forEach(f => {
      const u = URL.createObjectURL(f.blob); urlsGaleria.push(u);
      const b = document.createElement("button"); b.className = "foto";
      const im = document.createElement("img"); im.src = u; im.alt = "Foto";
      const d = document.createElement("div"); d.className = "info";
      const t = document.createElement("b"); t.textContent = f.titulo || "Sin título";
      const s = document.createElement("span"); s.textContent = new Date(f.fecha).toLocaleString("es-AR");
      d.append(t, s); b.append(im, d);
      if (f.fav) { const e = document.createElement("div"); e.className = "estrella"; e.textContent = "★"; b.append(e); }
      b.addEventListener("click", () => abrirHoja(f.id));
      g.appendChild(b);
    });
  }

  async function buscarFoto(id) { return (await leerTodas()).find(x => x.id === id); }

  async function abrirHoja(id) {
    const f = await buscarFoto(id); if (!f) return;
    fotoAbierta = id;
    const vieja = $("#hImg").dataset.u; if (vieja) URL.revokeObjectURL(vieja);
    const u = URL.createObjectURL(f.blob); $("#hImg").src = u; $("#hImg").dataset.u = u;
    $("#hFecha").textContent = (f.tipo === "manual" ? "Foto manual · " : "Detección automática · ") + new Date(f.fecha).toLocaleString("es-AR") +
      (f.editado ? " · editada " + new Date(f.editado).toLocaleString("es-AR") : "");
    $("#hTitulo").value = f.titulo || ""; $("#hNotas").value = f.notas || "";
    $("#hObjetivo").value = f.objetivo || ""; $("#hTags").value = (f.etiquetas || []).join(", ");
    $("#hFav").textContent = f.fav ? "★ Favorita" : "☆ Favorita";
    $("#hoja").showModal();
  }

  async function guardarHoja() {
    const f = await buscarFoto(fotoAbierta); if (!f) return;
    f.titulo = $("#hTitulo").value.trim(); f.notas = $("#hNotas").value.trim(); f.objetivo = $("#hObjetivo").value.trim();
    f.etiquetas = $("#hTags").value.split(",").map(s => s.trim()).filter(Boolean);
    f.editado = new Date().toISOString();
    await escribirFoto(f); $("#hoja").close();
    if (!$("#pFotos").hidden) dibujarGaleria();
  }

  async function alternarFav() {
    const f = await buscarFoto(fotoAbierta); if (!f) return;
    f.fav = !f.fav; await escribirFoto(f);
    $("#hFav").textContent = f.fav ? "★ Favorita" : "☆ Favorita";
    if (!$("#pFotos").hidden) dibujarGaleria();
  }

  const nombreArchivo = f => "puntocam-" + f.fecha.replace(/[:.]/g, "-") + ".jpg";

  async function bajarFoto() {
    const f = await buscarFoto(fotoAbierta); if (!f) return;
    descargarBlob(f.blob, nombreArchivo(f));
  }
  function descargarBlob(blob, nombre) {
    const u = URL.createObjectURL(blob), a = document.createElement("a");
    a.href = u; a.download = nombre; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 4000);
  }

  async function enviarFoto() {
    const f = await buscarFoto(fotoAbierta); if (!f) return;
    const arch = new File([f.blob], nombreArchivo(f), { type: "image/jpeg" });
    if (navigator.canShare && navigator.canShare({ files: [arch] })) {
      try { await navigator.share({ files: [arch], title: f.titulo || "PuntoCam", text: f.notas || "" }); } catch (e) {}
    } else alert("Este dispositivo no permite compartir archivos desde la app. Usá “Descargar”.");
  }

  async function borrarFoto() {
    if (!confirm("¿Eliminar esta foto y su información?")) return;
    await quitarFoto(fotoAbierta); $("#hoja").close(); dibujarGaleria();
  }

  // ---------- Respaldo ----------
  function aDataUrl(blob) {
    return new Promise((ok, mal) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => mal(r.error); r.readAsDataURL(blob); });
  }
  async function exportarRespaldo() {
    const todas = await leerTodas(), salida = [];
    for (const f of todas) { const o = Object.assign({}, f); o.imagen = await aDataUrl(f.blob); delete o.blob; salida.push(o); }
    descargarBlob(new Blob([JSON.stringify({ app: "PuntoCam", version: 1, fotos: salida })], { type: "application/json" }), "puntocam-respaldo.json");
  }
  async function importarRespaldo(archivo) {
    try {
      const datos = JSON.parse(await archivo.text());
      if (!datos || !Array.isArray(datos.fotos)) throw new Error("formato no reconocido");
      const existentes = new Set((await leerTodas()).map(f => f.id));
      let nuevas = 0;
      for (const o of datos.fotos) {
        if (!o.id || !o.imagen || existentes.has(o.id)) continue;
        const blob = await (await fetch(o.imagen)).blob();
        const f = Object.assign({}, o, { blob: blob }); delete f.imagen;
        await escribirFoto(f); nuevas++;
      }
      alert("Importación lista: " + nuevas + " foto(s) agregada(s).");
      contarFotos(); mostrarResumen();
    } catch (e) { alert("No se pudo importar el respaldo: " + e.message); }
  }
  async function borrarTodas() {
    if (!confirm("Se van a borrar TODAS las fotos y su información. ¿Continuar?")) return;
    if (!confirm("Última confirmación: esto no se puede deshacer.")) return;
    await vaciarTodo(); contarFotos(); mostrarResumen();
  }

  // ---------- Ajustes ----------
  async function mostrarResumen() {
    const l = await leerTodas();
    const ult = l.length ? new Date(l.map(f => f.fecha).sort().pop()).toLocaleString("es-AR") : "—";
    const celdas = [["Fotos", l.length], ["Favoritas", l.filter(f => f.fav).length], ["Automáticas", l.filter(f => f.tipo !== "manual").length], ["Manuales", l.filter(f => f.tipo === "manual").length]];
    $("#stats").innerHTML = celdas.map(c => "<div><b>" + c[1] + "</b><span>" + c[0] + "</span></div>").join("") +
      '<div style="grid-column:1/-1"><span>Última captura</span><br>' + ult + "</div>";
  }

  function dibujarMuestra() {
    const m = $("#muestra"), c = m.getContext("2d");
    c.fillStyle = "#3b3b3b"; c.fillRect(0, 0, m.width, m.height);
    dibujarMarca(c, 80, 50, 24, pref.estilo, pref.color, 3);
    c.fillStyle = "#ff5a4a"; c.beginPath(); c.arc(80, 50, 3, 0, Math.PI * 2); c.fill();
  }

  function aplicarTema() { document.body.dataset.tema = pref.oscuro ? "oscuro" : "claro"; }

  function conectarAjustes() {
    $("#sens").value = pref.sens; $("#sensVal").textContent = pref.sens;
    $("#debug").checked = pref.debug; $("#expo").checked = pref.expo; $("#sello").checked = pref.sello;
    $("#sonido").checked = pref.sonido; $("#oscuro").checked = pref.oscuro;
    $("#estilo").value = pref.estilo; $("#color").value = pref.color; $("#orden").value = pref.orden;
    $("#sens").addEventListener("input", e => { pref.sens = +e.target.value; $("#sensVal").textContent = pref.sens; guardarPref(); });
    $("#debug").addEventListener("change", e => { pref.debug = e.target.checked; guardarPref(); });
    $("#expo").addEventListener("change", e => { pref.expo = e.target.checked; guardarPref(); aplicarExposicion(); });
    $("#sello").addEventListener("change", e => { pref.sello = e.target.checked; guardarPref(); });
    $("#sonido").addEventListener("change", e => { pref.sonido = e.target.checked; guardarPref(); });
    $("#oscuro").addEventListener("change", e => { pref.oscuro = e.target.checked; guardarPref(); aplicarTema(); });
    $("#estilo").addEventListener("change", e => { pref.estilo = e.target.value; guardarPref(); dibujarMuestra(); });
    $("#color").addEventListener("change", e => { pref.color = e.target.value; guardarPref(); dibujarMuestra(); });
    $("#orden").addEventListener("change", e => { pref.orden = e.target.value; guardarPref(); dibujarGaleria(); });
    $("#selCam").addEventListener("change", e => { pref.camId = e.target.value; guardarPref(); if (flujo) encender(); });
    $("#zoom").addEventListener("input", e => {
      pref.zoom = +e.target.value; $("#zoomVal").textContent = pref.zoom.toFixed(1) + "x"; guardarPref();
      if (pista) pista.applyConstraints({ advanced: [{ zoom: pref.zoom }] }).catch(() => {});
    });
  }

  // ---------- Eventos ----------
  $("#bCam").addEventListener("click", encender);
  $("#bApagar").addEventListener("click", () => apagar());
  $("#bFoto").addEventListener("click", () => { prepararAudio(); guardarCaptura(null, "manual"); });
  $("#bPausa").addEventListener("click", () => { pausado = !pausado; $("#bPausa").textContent = pausado ? "Reanudar" : "Pausar"; if (!pausado) cx.clearRect(0, 0, capa.width, capa.height); });
  $("#bLuz").addEventListener("click", () => {
    if (!pista) return; luzEncendida = !luzEncendida;
    pista.applyConstraints({ advanced: [{ torch: luzEncendida }] }).catch(() => { luzEncendida = false; });
    $("#bLuz").textContent = luzEncendida ? "Apagar luz" : "Linterna";
  });
  $("#buscar").addEventListener("input", dibujarGaleria);
  $("#chFav").addEventListener("click", () => { soloFav = !soloFav; $("#chFav").classList.toggle("on", soloFav); dibujarGaleria(); });
  $("#hGuardar").addEventListener("click", guardarHoja);
  $("#hCerrar").addEventListener("click", () => $("#hoja").close());
  $("#hFav").addEventListener("click", alternarFav);
  $("#hBajar").addEventListener("click", bajarFoto);
  $("#hEnviar").addEventListener("click", enviarFoto);
  $("#hBorrar").addEventListener("click", borrarFoto);
  $("#bExpTodo").addEventListener("click", exportarRespaldo);
  $("#bImp").addEventListener("click", () => $("#archImp").click());
  $("#archImp").addEventListener("change", e => { if (e.target.files[0]) importarRespaldo(e.target.files[0]); e.target.value = ""; });
  $("#bBorrarTodo").addEventListener("click", borrarTodas);
  document.addEventListener("visibilitychange", () => { if (document.hidden && flujo) apagar(); });

  // ---------- Inicio ----------
  $("#ver").textContent = PARAM.version;
  aplicarTema(); conectarAjustes();
  abrirBD().then(d => { bd = d; contarFotos(); }).catch(e => { $("#estado").textContent = "No se pudo abrir el almacenamiento: " + e; });
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
})();
