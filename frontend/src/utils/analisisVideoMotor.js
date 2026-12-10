// Motor de "Análisis de vídeo" (Scout): cortes de vídeo con marca de
// agua, descargas en segundo plano y guardado automático en este mismo
// navegador. Adaptado, función a función, de la herramienta suelta que
// Sergio ya probó en Chrome (analisis-partidos.html) - incluido el
// porqué de cada regla en los comentarios del documento que la
// acompañaba:
//
//  1. El vídeo NUNCA se sube a ningún sitio: se abre con
//     URL.createObjectURL y todo el trabajo (reproducir, cortar,
//     exportar) ocurre solo en el navegador del entrenador.
//  2. Solo dos salidas de vídeo: el corte suelto, o todos los cortes
//     visibles (según el filtro activo) juntos en un único vídeo con
//     portada, un rótulo antes de cada jugada y cierre.
//  3. TODO vídeo exportado lleva siempre, quemada en la imagen, la marca
//     "AD NUEVO BAZTÁN" + "© Propiedad de la AD Nuevo Baztán · Creado
//     con NUBAPP" - no hay ningún camino de exportación sin ella.
//  4. Las descargas se graban con un reproductor oculto en segundo
//     plano (barra de progreso + cola + cancelar), para que el
//     entrenador pueda seguir viendo y marcando el partido mientras se
//     graban.
//  5. Si hay cortes o descargas en marcha: aviso al cerrar/recargar la
//     pestaña (beforeunload) Y aviso al navegar a otro apartado DENTRO
//     de NUBAPP (ver utils/guardiaNavegacion.js - el beforeunload del
//     navegador no salta en una navegación de React Router). También se
//     avisa antes de cargar otro vídeo.
//
// Para que esto conviva con el resto de NUBAPP sin colisionar con nada,
// TODO se consulta con root.querySelector/querySelectorAll (root = el
// div.av-raiz del componente), nunca con document.querySelector - así
// aunque algún id se repitiera en otra pantalla, esto solo ve lo suyo.
//
// iniciarAnalisisVideo(root) engancha todos los eventos sobre el HTML ya
// pintado por el componente React (ver pages/scout/AnalisisVideo.jsx) y
// devuelve { destruir() } para quitar listeners/temporizadores al salir
// de la pantalla (cambiar de pestaña dentro de Scout, o de apartado).
import { registrarGuardiaSalida, quitarGuardiaSalida } from './guardiaNavegacion';

const GROUPS = [
  { id: 'atk', name: 'Ataque', hex: '#2fbf71', items: [
    ['ocasion', 'Ocasión clara', 'Q'], ['gol', 'Gol', 'W'], ['remate_p', 'Remate a puerta', 'E'], ['remate_f', 'Remate fuera', 'R'],
    ['centro', 'Centro peligroso', 'T'], ['contra', 'Contraataque', 'Y'], ['1v1', '1v1 ganado', 'U'], ['area', 'Llegada al área', 'I'],
  ] },
  { id: 'abp', name: 'Balón parado', hex: '#c9a227', items: [
    ['corner', 'Córner', 'A'], ['falta_d', 'Falta directa', 'S'], ['falta_l', 'Falta lateral / indirecta', 'D'],
    ['penalti', 'Penalti', 'F'], ['banda', 'Saque de banda ofensivo', 'G'], ['saque_p', 'Saque de puerta', 'H'],
  ] },
  { id: 'def', name: 'Defensa', hex: '#e5484d', items: [
    ['recup', 'Recuperación', 'Z'], ['presion', 'Robo en presión alta', 'X'], ['perdida', 'Pérdida peligrosa', 'C'],
    ['error', 'Error defensivo', 'V'], ['parada', 'Parada del portero', 'B'], ['offside', 'Fuera de juego provocado', 'N'],
    ['bloqueo', 'Despeje / bloqueo clave', 'M'],
  ] },
  { id: 'jue', name: 'Juego y transiciones', hex: '#4c8dff', items: [
    ['salida', 'Salida de balón', 'K'], ['trans_d', 'Transición defensiva', 'J'], ['tactica', 'Acción táctica a revisar', 'L'],
    ['tarjeta', 'Tarjeta / incidencia', 'O'], ['destacada', 'Jugada destacada', 'P'],
  ] },
];
const ACT = {};
GROUPS.forEach((g) => g.items.forEach(([id, name, key]) => { ACT[id] = { id, name, key, group: g }; }));
const KEYMAP = {};
Object.values(ACT).forEach((a) => { KEYMAP[a.key] = a.id; });

const WM_MAIN = 'AD NUEVO BAZTÁN';
const WM_SUB = '© Propiedad de la AD Nuevo Baztán · Creado con NUBAPP';

const fmt = (s) => {
  s = Math.max(0, s || 0);
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = Math.floor(s % 60);
  return (h ? h + ':' + String(m).padStart(2, '0') : String(m).padStart(2, '0')) + ':' + String(x).padStart(2, '0');
};
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const slug = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_|_$/g, '').toLowerCase();

export function grupos() { return GROUPS; }

export function iniciarAnalisisVideo(root) {
  const $ = (s) => root.querySelector(s);
  const $$ = (s) => root.querySelectorAll(s);
  const v = $('#av-v');

  let clips = [], pre = 10, post = 5, team = 'pro', fileInfo = null, filter = 'all', playing = null, queue = null;
  const limpiadores = []; // funciones a llamar en destruir() (quitar listeners, intervalos...)
  const on = (target, ev, fn, opts) => { target.addEventListener(ev, fn, opts); limpiadores.push(() => target.removeEventListener(ev, fn, opts)); };

  /* ---------- Botones de acción (se pintan una vez, en JS, como en el original) ---------- */
  $('#av-actions').innerHTML = GROUPS.map((g) => `
    <div class="av-agroup"><h4 style="color:${g.hex}"><span class="av-dot" style="background:${g.hex}"></span>${g.name}</h4>
    <div class="av-abtns">${g.items.map(([id, name, key]) => `
      <button class="av-abtn" style="--c:${g.hex}" data-act="${id}"><kbd>${key}</kbd>${name}<span class="av-cnt" id="av-cnt-${id}">0</span></button>`).join('')}
    </div></div>`).join('');
  $$('[data-act]').forEach((b) => on(b, 'click', () => addClip(b.dataset.act)));

  $('#av-filters').innerHTML = `<button data-f="all" class="on">Todos</button>` + GROUPS.map((g) => `<button data-f="${g.id}">${g.name}</button>`).join('') +
    `<button data-f="pro">Nosotros</button><button data-f="riv">Rival</button>`;
  $$('[data-f]').forEach((b) => on(b, 'click', () => { filter = b.dataset.f; $$('[data-f]').forEach((x) => x.classList.toggle('on', x === b)); render(); }));

  /* ---------- Carga de vídeo ---------- */
  function loadFile(f) {
    $('#av-file').value = '';
    if (!f || !f.type.startsWith('video')) { alert('Ese archivo no parece un vídeo.'); return; }
    if (v.src && (clips.length || busy())) {
      const msg = 'Vas a cargar otro vídeo.\n\nLos cortes y notas de este partido quedan guardados en este navegador' +
        (busy() ? ', PERO SE CANCELARÁN LAS DESCARGAS PENDIENTES' : '') + '.\n\n¿Seguro que quieres cambiar de vídeo?';
      if (!confirm(msg)) return;
      cancelRec();
    }
    v.pause(); playing = null; queue = null;
    if (v.src) URL.revokeObjectURL(v.src);
    v.src = URL.createObjectURL(f);
    rv.src = v.src;
    fileInfo = { name: f.name, size: f.size };
    $('#av-safe').innerHTML = '🔒 <b>' + esc(f.name) + '</b> (' + (f.size / 1073741824 >= 1 ? (f.size / 1073741824).toFixed(2) + ' GB' : Math.round(f.size / 1048576) + ' MB') + ') abierto en tu navegador · <b>0 MB</b> subidos al servidor';
    $('#av-drop').style.display = 'none'; $('#av-vwrap').style.display = 'block';
    loadState();
  }
  on($('#av-file'), 'change', (e) => loadFile(e.target.files[0]));
  const drop = $('#av-drop');
  ['dragover', 'dragenter'].forEach((ev) => on(document, ev, (e) => { e.preventDefault(); drop.classList.add('over'); }));
  ['dragleave', 'drop'].forEach((ev) => on(document, ev, (e) => { e.preventDefault(); drop.classList.remove('over'); }));
  on(document, 'drop', (e) => { const f = e.dataTransfer.files[0]; if (f) loadFile(f); });

  /* ---------- Controles ---------- */
  on($('#av-play'), 'click', () => (v.paused ? v.play() : v.pause()));
  on(v, 'play', () => { $('#av-play').textContent = '❚❚ Pausa'; });
  on(v, 'pause', () => { $('#av-play').textContent = '▶ Play'; });
  $$('[data-skip]').forEach((b) => on(b, 'click', () => seek(v.currentTime + +b.dataset.skip)));
  function seek(t) { v.currentTime = Math.min(Math.max(0, t), v.duration || 0); }
  function setRate(r) { v.playbackRate = r; $$('[data-rate]').forEach((b) => b.classList.toggle('on', +b.dataset.rate === r)); }
  $$('[data-rate]').forEach((b) => on(b, 'click', () => setRate(+b.dataset.rate)));
  $$('[data-pre]').forEach((b) => on(b, 'click', () => { pre = +b.dataset.pre; $$('[data-pre]').forEach((x) => x.classList.toggle('on', x === b)); }));
  $$('[data-post]').forEach((b) => on(b, 'click', () => { post = +b.dataset.post; $$('[data-post]').forEach((x) => x.classList.toggle('on', x === b)); }));
  function setTeam(t) { team = t; $$('[data-team]').forEach((b) => b.classList.toggle('on', b.dataset.team === t)); }
  $$('[data-team]').forEach((b) => on(b, 'click', () => setTeam(b.dataset.team)));
  on($('#av-undo'), 'click', () => { if (clips.length) { clips.pop(); save(); render(); } });

  on(v, 'timeupdate', () => {
    $('#av-time').textContent = fmt(v.currentTime) + ' / ' + fmt(v.duration);
    const p = v.duration ? (v.currentTime / v.duration) * 100 : 0;
    $('#av-tlprog').style.width = p + '%'; $('#av-tlhead').style.left = p + '%';
    if (playing && v.currentTime >= playing.end) {
      if (queue && queue.length) { playClip(queue.shift(), true); } else { v.pause(); playing = null; queue = null; render(); }
    }
  });
  on(v, 'loadedmetadata', () => { render(); });
  on($('#av-timeline'), 'click', (e) => { const r = e.currentTarget.getBoundingClientRect(); seek(((e.clientX - r.left) / r.width) * (v.duration || 0)); });

  /* ---------- Cortes ---------- */
  function addClip(act) {
    if (!v.src) { flash('Primero carga un vídeo'); return; }
    const t = v.currentTime, a = ACT[act];
    clips.push({ id: Date.now() + Math.random(), act, team, t, start: Math.max(0, t - pre), end: Math.min(v.duration || t + post, t + post), note: '' });
    clips.sort((x, y) => x.t - y.t);
    flash(`✂ ${a.name} · ${team === 'pro' ? 'Nosotros' : 'Rival'} · ${fmt(t)}`);
    save(); render();
  }
  function flash(msg) { const f = $('#av-flash'); f.textContent = msg; f.style.opacity = 1; clearTimeout(f._t); f._t = setTimeout(() => { f.style.opacity = 0; }, 1300); }
  function visible() { return clips.filter((c) => filter === 'all' || ACT[c.act].group.id === filter || c.team === filter); }
  function playClip(c, fromQueue) { if (!fromQueue) queue = null; playing = c; v.currentTime = c.start; v.play(); render(); }
  on($('#av-playall'), 'click', () => { const l = visible(); if (!l.length) return; queue = l.slice(1); playClip(l[0], true); });
  on($('#av-stopall'), 'click', () => { queue = null; playing = null; v.pause(); render(); });
  on($('#av-dlall'), 'click', () => { const l = visible(); if (!l.length) { flash('No hay cortes que descargar'); return; } enqueueAll(l); });
  on($('#av-dlcancel'), 'click', () => { if (confirm('¿Cancelar las descargas pendientes?')) cancelRec(); });

  function render() {
    Object.keys(ACT).forEach((id) => {
      const n = clips.filter((c) => c.act === id);
      $('#av-cnt-' + id).textContent = n.length ? `${n.filter((c) => c.team === 'pro').length} nos · ${n.filter((c) => c.team === 'riv').length} riv` : '0';
    });
    $$('.av-mk').forEach((m) => m.remove());
    const d = v.duration || 0;
    if (d) clips.forEach((c) => {
      const m = document.createElement('div');
      m.className = 'av-mk ' + c.team;
      m.style.left = (c.start / d) * 100 + '%'; m.style.width = ((c.end - c.start) / d) * 100 + '%'; m.style.background = ACT[c.act].group.hex;
      m.title = ACT[c.act].name + ' · ' + fmt(c.t);
      m.onclick = (e) => { e.stopPropagation(); playClip(c); };
      $('#av-timeline').appendChild(m);
    });
    const fa = root.ownerDocument.activeElement, fid = fa && fa.matches('.av-clip textarea') ? fa.closest('.av-clip').dataset.id : null, fpos = fid ? fa.selectionStart : 0;
    const l = visible();
    $('#av-clips').innerHTML = l.length ? l.map((c, i) => { const a = ACT[c.act]; return `
      <div class="av-clip ${playing && playing.id === c.id ? 'playing' : ''}" style="--c:${a.group.hex}" data-id="${c.id}">
        <div class="av-top"><div><span class="av-nm">${i + 1}. ${a.name}</span><span class="av-tag ${c.team}">${c.team === 'pro' ? 'Nosotros' : 'Rival'}</span></div>
        <span class="av-tm">${fmt(c.t)}</span></div>
        <div class="av-tm">Corte ${fmt(c.start)} → ${fmt(c.end)} (${Math.round(c.end - c.start)} s)</div>
        <div class="av-row">
          <button data-do="play">▶ Ver</button>
          <button data-do="s-">Inicio −2s</button><button data-do="e+">Final +2s</button>
          <button data-do="dl" title="Descargar este corte">${c.dl ? '✓ Descargado' : '⬇ Descargar'}</button>
          <button data-do="del" title="Borrar">🗑</button>
        </div>
        <textarea placeholder="Nota (jugador, qué corregir…)" data-do="note">${esc(c.note)}</textarea>
      </div>`; }).join('') : '<div class="av-empty">Aún no hay cortes. Dale a un botón de acción mientras ves el partido.</div>';
    $$('.av-clip').forEach((el) => {
      const c = clips.find((x) => x.id == el.dataset.id);
      el.querySelectorAll('button').forEach((b) => { b.onclick = () => {
        const d = b.dataset.do;
        if (d === 'play') playClip(c);
        if (d === 's-') { c.start = Math.max(0, c.start - 2); save(); render(); }
        if (d === 'e+') { c.end = Math.min(v.duration || c.end + 2, c.end + 2); save(); render(); }
        if (d === 'del') { clips = clips.filter((x) => x !== c); save(); render(); }
        if (d === 'dl') enqueueClip(c);
      }; });
      el.querySelector('textarea').oninput = (e) => { c.note = e.target.value; save(); };
    });
    if (fid) { const t = root.querySelector('.av-clip[data-id="' + fid + '"] textarea'); if (t) { t.focus(); t.selectionStart = t.selectionEnd = fpos; } }
    const rows = Object.values(ACT).map((a) => {
      const n = clips.filter((c) => c.act === a.id);
      return n.length ? [a, n.filter((c) => c.team === 'pro').length, n.filter((c) => c.team === 'riv').length] : null;
    }).filter(Boolean);
    const loc = $('#av-local').value || 'Nosotros', riv = $('#av-rival').value || 'Rival';
    $('#av-summary').innerHTML = rows.length ? `<span class="av-h">Acción</span><span class="av-h">${esc(loc)}</span><span class="av-h">${esc(riv)}</span>` +
      rows.map(([a, p, r]) => `<span><span class="av-dot" style="background:${a.group.hex}"></span> ${a.name}</span><b>${p}</b><b>${r}</b>`).join('') : '<span class="av-help">Sin datos todavía.</span>';
  }

  /* ---------- Descargas con marca de agua ---------- */
  const rv = document.createElement('video');
  rv.playsInline = true; rv.preload = 'auto';
  rv.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:2px;opacity:0;pointer-events:none;z-index:-1';
  document.body.appendChild(rv);
  const cv = document.createElement('canvas'), cx = cv.getContext('2d');
  let actx = null, aDest = null, jobs = [], job = null;
  function setupAudio() {
    if (actx) return;
    try {
      actx = new (window.AudioContext || window.webkitAudioContext)();
      const src = actx.createMediaElementSource(rv); aDest = actx.createMediaStreamDestination(); src.connect(aDest);
    } catch (e) { actx = null; rv.muted = true; }
  }
  function canRecord() { return !!(cv.captureStream && window.MediaRecorder); }
  function teamName(t) { return t === 'pro' ? ($('#av-local').value || 'Nosotros') : ($('#av-rival').value || 'Rival'); }
  function fechaTxt() { const f = $('#av-fecha').value; return f ? f.split('-').reverse().join('/') : ''; }

  function rr(x, y, w, h, r) { cx.beginPath(); if (cx.roundRect) cx.roundRect(x, y, w, h, r); else cx.rect(x, y, w, h); }
  function drawWM() {
    const W = cv.width, H = cv.height, k = H / 720, pad = 16 * k;
    cx.save();
    cx.font = `800 ${24 * k}px system-ui,Segoe UI,sans-serif`; const w1 = cx.measureText(WM_MAIN).width;
    cx.font = `500 ${15 * k}px system-ui,Segoe UI,sans-serif`; const w2 = cx.measureText(WM_SUB).width;
    const bw = Math.max(w1, w2) + pad * 2 + 6 * k, bh = 66 * k, x = W - bw - 18 * k, y = H - bh - 18 * k;
    cx.globalAlpha = .68; cx.fillStyle = '#000'; rr(x, y, bw, bh, 8 * k); cx.fill(); cx.globalAlpha = 1;
    cx.fillStyle = '#c9a227'; cx.fillRect(x, y + 8 * k, 4 * k, bh - 16 * k);
    cx.textBaseline = 'alphabetic'; cx.textAlign = 'left';
    cx.fillStyle = '#c9a227'; cx.font = `800 ${24 * k}px system-ui,Segoe UI,sans-serif`; cx.fillText(WM_MAIN, x + pad + 6 * k, y + 30 * k);
    cx.fillStyle = '#fff'; cx.font = `500 ${15 * k}px system-ui,Segoe UI,sans-serif`; cx.fillText(WM_SUB, x + pad + 6 * k, y + 53 * k);
    cx.restore();
  }
  function drawLabel(c) {
    const H = cv.height, k = H / 720, a = ACT[c.act], t = a.name + '  ·  ' + teamName(c.team) + '  ·  ' + fmt(c.t);
    cx.save(); cx.font = `700 ${20 * k}px system-ui,Segoe UI,sans-serif`;
    const w = cx.measureText(t).width + 34 * k;
    cx.globalAlpha = .68; cx.fillStyle = '#000'; rr(18 * k, 18 * k, w, 42 * k, 8 * k); cx.fill(); cx.globalAlpha = 1;
    cx.fillStyle = a.group.hex; cx.fillRect(18 * k, 26 * k, 5 * k, 26 * k);
    cx.fillStyle = '#fff'; cx.textBaseline = 'middle'; cx.fillText(t, 32 * k, 39 * k); cx.restore();
  }
  function drawCard(lines) {
    const W = cv.width, H = cv.height, k = H / 720;
    cx.save(); cx.fillStyle = '#000'; cx.fillRect(0, 0, W, H);
    cx.fillStyle = '#c9a227'; cx.fillRect(W / 2 - 60 * k, H * 0.30, 120 * k, 4 * k);
    cx.textAlign = 'center'; cx.textBaseline = 'middle';
    lines.forEach((l, i) => {
      const big = i === 0;
      cx.fillStyle = big ? '#c9a227' : '#fff';
      cx.font = (big ? `800 ${48 * k}px` : `500 ${28 * k}px`) + ' system-ui,Segoe UI,sans-serif';
      cx.fillText(l, W / 2, H * 0.40 + i * 52 * k + (big ? 0 : 16 * k));
    });
    cx.restore(); drawWM();
  }

  function addJob(j) {
    if (!v.src) { flash('Primero carga un vídeo'); return; }
    if (!canRecord()) { alert('Este navegador no permite descargar cortes. Usa Chrome o Edge en ordenador.'); return; }
    setupAudio(); if (actx && actx.state === 'suspended') actx.resume();
    jobs.push(j); flash('Añadido a descargas: ' + j.label);
    if (!job) startJob(); else updRec();
  }
  function enqueueClip(c) {
    if ((job && job.single === c) || jobs.some((j) => j.single === c)) { flash('Ese corte ya se está descargando'); return; }
    addJob({ label: ACT[c.act].name, name: fileName(c), single: c, items: [{ type: 'clip', clip: c }] });
  }
  function enqueueAll(list) {
    const n = list.length, items = [{ type: 'card', dur: 3, lines: [WM_MAIN, 'Análisis: ' + teamName('pro') + ' vs ' + teamName('riv'), [fechaTxt(), n + (n === 1 ? ' acción' : ' acciones')].filter(Boolean).join('  ·  ')] }];
    list.forEach((c, i) => {
      items.push({ type: 'card', dur: 2, lines: [(i + 1) + ' / ' + n, ACT[c.act].name, teamName(c.team) + '  ·  minuto ' + fmt(c.t)].concat(c.note ? [c.note.slice(0, 70)] : []) });
      items.push({ type: 'clip', clip: c });
    });
    items.push({ type: 'card', dur: 2.5, lines: [WM_MAIN, 'Creado con NUBAPP'] });
    addJob({ label: 'todos juntos (' + n + ' cortes)', name: baseName() + '_resumen', items });
  }
  function startJob() {
    job = jobs.shift(); if (!job) { updRec(); return; }
    const vw = rv.videoWidth || 1280, vh = rv.videoHeight || 720, sc = Math.min(1, 1280 / vw);
    cv.width = Math.round((vw * sc) / 2) * 2; cv.height = Math.round((vh * sc) / 2) * 2;
    const tracks = [...cv.captureStream(30).getVideoTracks()];
    if (aDest) tracks.push(...aDest.stream.getAudioTracks());
    const mime = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'].find((m) => MediaRecorder.isTypeSupported(m));
    job.chunks = []; job.started = false; job.idx = -1; job.playing = false;
    job.rec = new MediaRecorder(new MediaStream(tracks), mime ? { mimeType: mime, videoBitsPerSecond: 6000000 } : undefined);
    job.rec.ondataavailable = (e) => e.data.size && job && job.chunks.push(e.data);
    const me = job;
    job.rec.onstop = () => {
      if (me.cancelled) return;
      download(new Blob(me.chunks, { type: 'video/webm' }), me.name + '.webm');
      if (me.single) { me.single.dl = true; save(); }
      clearInterval(me.timer); job = null; rv.pause(); render(); startJob();
    };
    job.total = job.items.reduce((t, it) => t + (it.type === 'card' ? it.dur : it.clip.end - it.clip.start), 0);
    job.timer = setInterval(tick, 1000 / 30);
    startItem(0); updRec();
  }
  function begin() { if (!job.started) { job.started = true; job.t0 = performance.now(); job.rec.start(1000); } }
  function startItem(i) {
    job.idx = i; job.playing = false;
    if (i >= job.items.length) { rv.pause(); setTimeout(() => job && job.rec.state !== 'inactive' && job.rec.stop(), 150); return; }
    const it = job.items[i];
    if (it.type === 'card') {
      job.until = performance.now() + it.dur * 1000;
      const nx = job.items[i + 1]; if (nx && nx.type === 'clip') rv.currentTime = nx.clip.start;
    } else {
      rv.playbackRate = 1;
      const me = job, go = () => { if (job !== me) return; rv.play().then(() => { if (job === me && me.idx === i) me.playing = true; }).catch(() => { flash('No se pudo grabar el corte'); cancelRec(); }); };
      if (rv.seeking) rv.addEventListener('seeked', go, { once: true });
      else if (Math.abs(rv.currentTime - it.clip.start) < 0.25) go();
      else { rv.addEventListener('seeked', go, { once: true }); rv.currentTime = it.clip.start; }
    }
  }
  function tick() {
    if (!job || job.idx < 0 || job.idx >= job.items.length) return;
    const it = job.items[job.idx];
    if (it.type === 'card') { begin(); drawCard(it.lines); if (performance.now() >= job.until) startItem(job.idx + 1); }
    else if (job.playing) {
      begin(); cx.drawImage(rv, 0, 0, cv.width, cv.height); drawLabel(it.clip); drawWM();
      if (rv.currentTime >= it.clip.end || rv.ended) { rv.pause(); startItem(job.idx + 1); }
    }
    updRec();
  }
  function cancelRec() {
    jobs = [];
    if (job) { job.cancelled = true; clearInterval(job.timer); try { job.rec.state !== 'inactive' && job.rec.stop(); } catch (e) { /* ya estaba parado */ } }
    job = null; rv.pause(); updRec(); render();
  }
  function busy() { return !!job || jobs.length > 0; }
  function updRec() {
    const el = $('#av-dlbar');
    if (!busy()) { el.style.display = 'none'; return; }
    el.style.display = 'flex';
    let left = 0;
    if (job) { const el2 = job.started ? (performance.now() - job.t0) / 1000 : 0; left = Math.max(0, job.total - el2); }
    left += jobs.reduce((t, j) => t + j.items.reduce((a, it) => a + (it.type === 'card' ? it.dur : it.clip.end - it.clip.start), 0), 0);
    $('#av-dltxt').innerHTML = `⬇ Descargando: <b>${esc(job ? job.label : '')}</b>` + (jobs.length ? ` (+${jobs.length} en cola)` : '') +
      `<br><span class="av-tm">Faltan aprox. ${fmt(left)} · puedes seguir trabajando, no cierres la pestaña</span>`;
  }
  function fileName(c) {
    const i = clips.indexOf(c) + 1;
    return String(i).padStart(2, '0') + '_' + slug(ACT[c.act].name) + '_' + (c.team === 'pro' ? 'nos' : 'rival') + '_' + fmt(c.t).replace(/:/g, 'm');
  }

  /* ---------- Exportar / importar ---------- */
  function download(blob, name) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
  function baseName() { return slug(($('#av-local').value || 'partido') + '_vs_' + ($('#av-rival').value || 'rival') + '_' + ($('#av-fecha').value || '')); }
  on($('#av-xcsv'), 'click', () => {
    const r = [['N', 'Grupo', 'Accion', 'Equipo', 'Minuto', 'Inicio corte', 'Fin corte', 'Nota']];
    clips.forEach((c, i) => r.push([i + 1, ACT[c.act].group.name, ACT[c.act].name, c.team === 'pro' ? ($('#av-local').value || 'Nosotros') : ($('#av-rival').value || 'Rival'), fmt(c.t), fmt(c.start), fmt(c.end), c.note]));
    const csv = '﻿' + r.map((x) => x.map((y) => '"' + String(y).replace(/"/g, '""') + '"').join(';')).join('\n');
    download(new Blob([csv], { type: 'text/csv' }), baseName() + '.csv');
  });
  on($('#av-xjson'), 'click', () => download(new Blob([JSON.stringify({ meta: meta(), clips }, null, 1)], { type: 'application/json' }), baseName() + '.json'));
  on($('#av-ijson'), 'change', (e) => {
    const f = e.target.files[0]; if (!f) return;
    f.text().then((t) => {
      try {
        const d = JSON.parse(t);
        clips = d.clips || [];
        if (d.meta) { $('#av-local').value = d.meta.local || ''; $('#av-rival').value = d.meta.rival || ''; $('#av-fecha').value = d.meta.fecha || ''; }
        save(); render(); flash('Análisis cargado');
      } catch (err) { alert('Archivo no válido'); }
    });
  });
  on($('#av-clear'), 'click', () => { if (confirm('¿Borrar todos los cortes de este partido?')) { clips = []; save(); render(); } });

  /* ---------- Guardado automático (localStorage de este navegador) ---------- */
  const meta = () => ({ local: $('#av-local').value, rival: $('#av-rival').value, fecha: $('#av-fecha').value, video: fileInfo && fileInfo.name });
  const key = () => (fileInfo ? 'nubapp_analisis_' + fileInfo.name + '_' + fileInfo.size : null);
  function save() { try { if (key()) localStorage.setItem(key(), JSON.stringify({ meta: meta(), clips })); } catch (e) { /* localStorage lleno o bloqueado: no es crítico */ } }
  function loadState() {
    try {
      const d = JSON.parse(localStorage.getItem(key()) || 'null');
      if (d) {
        clips = d.clips || [];
        if (d.meta) {
          $('#av-local').value = d.meta.local || $('#av-local').value;
          $('#av-rival').value = d.meta.rival || $('#av-rival').value;
          $('#av-fecha').value = d.meta.fecha || $('#av-fecha').value;
        }
        flash('Recuperados ' + clips.length + ' cortes de este partido');
      } else clips = [];
    } catch (e) { clips = []; }
    render();
  }
  ['#av-local', '#av-rival', '#av-fecha'].forEach((s) => on($(s), 'input', () => { save(); render(); }));

  /* ---------- Teclado ---------- */
  on(document, 'keydown', (e) => {
    if (e.target.matches('input,textarea')) return;
    const k = e.key.toUpperCase();
    if (e.code === 'Space') { e.preventDefault(); v.paused ? v.play() : v.pause(); return; }
    if (e.key === 'ArrowRight') { e.preventDefault(); seek(v.currentTime + (e.shiftKey ? 1 : 5)); return; }
    if (e.key === 'ArrowLeft') { e.preventDefault(); seek(v.currentTime - (e.shiftKey ? 1 : 5)); return; }
    if (e.key === 'Backspace') { e.preventDefault(); $('#av-undo').click(); return; }
    if (k === '1') return setTeam('pro');
    if (k === '2') return setTeam('riv');
    if (k === '7') return setRate(1);
    if (k === '8') return setRate(1.5);
    if (k === '9') return setRate(2);
    if (KEYMAP[k] && !e.ctrlKey && !e.metaKey) { e.preventDefault(); addClip(KEYMAP[k]); }
  });

  /* ---------- Protección del trabajo ---------- */
  function hayTrabajoSinGuardar() { return clips.length > 0 || busy(); }
  const avisoBeforeUnload = (e) => {
    if (hayTrabajoSinGuardar()) { e.preventDefault(); e.returnValue = 'Tienes cortes sin terminar de descargar. Si sales, se perderá la sesión.'; return e.returnValue; }
  };
  on(window, 'beforeunload', avisoBeforeUnload);
  // Mismo aviso, pero para cuando se navega DENTRO de NUBAPP (menú,
  // botón de salir) en vez de cerrar/recargar la pestaña - ver
  // utils/guardiaNavegacion.js.
  const comprobarSalidaInterna = () => {
    if (!hayTrabajoSinGuardar()) return true;
    return window.confirm('Tienes cortes o descargas en marcha en Análisis de vídeo.\n\nSi sales de esta pantalla, se perderá el vídeo cargado y las descargas pendientes.\n\n¿Seguro que quieres salir?');
  };
  registrarGuardiaSalida(comprobarSalidaInterna);

  if (!$('#av-fecha').value) $('#av-fecha').valueAsDate = new Date();
  render();

  /* ---------- API pública para el componente React ---------- */
  function cargarDatosPartido({ equipoNombre, rival, fecha }) {
    if (equipoNombre != null) { $('#av-local').value = equipoNombre; $('#av-local').dispatchEvent(new Event('input', { bubbles: true })); }
    if (rival != null) { $('#av-rival').value = rival; $('#av-rival').dispatchEvent(new Event('input', { bubbles: true })); }
    if (fecha != null) { $('#av-fecha').value = fecha; $('#av-fecha').dispatchEvent(new Event('input', { bubbles: true })); }
  }

  function destruir() {
    quitarGuardiaSalida(comprobarSalidaInterna);
    cancelRec();
    limpiadores.forEach((fn) => { try { fn(); } catch (e) { /* ya desconectado */ } });
    if (v.src) { v.pause(); URL.revokeObjectURL(v.src); }
    if (actx) { try { actx.close(); } catch (e) { /* ya cerrado */ } }
    rv.pause();
    if (rv.parentNode) rv.parentNode.removeChild(rv);
  }

  return { destruir, cargarDatosPartido };
}
