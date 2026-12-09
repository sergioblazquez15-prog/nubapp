// Redes sociales: carteles de horarios y de resultados, e historias de
// Instagram de cada partido, generados a partir de los partidos ya
// cargados en NUBAPP (ver Partidos.jsx) — incluidos los que se
// actualizan solos mediante el enlace de la RFFM: esta pantalla no hace
// más que leer la misma tabla de partidos de siempre, así que en cuanto
// un partido se sincroniza (fecha/hora, o el resultado final) ya está
// disponible aquí, sin nada que rellenar a mano aparte de la sede.
// Pensado sobre todo para el nuevo rol community_manager, pero también
// entran administración y dirección deportiva.
//
// La imagen se dibuja con la API nativa de <canvas> (ver
// utils/cartelRedesSociales.js) - no depende de ninguna librería externa
// ni de subir nada a un servidor: todo ocurre en el navegador de quien
// lo usa, y de ahí sale directamente el PNG para descargar y subir a
// Instagram.
import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api/client';
import escudoAdnb from '../assets/escudo-adnb.png';
import {
  dibujarCartelSemana, dibujarHistoriaPartido,
  dibujarCartelResultados, dibujarHistoriaResultado,
  cargarImagen, ANCHO_CARTEL,
} from '../utils/cartelRedesSociales';

const DIAS_ES = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const MESES_ES = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio',
  'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
];

function formatoFecha(fechaIso) {
  const d = new Date(`${fechaIso}T00:00:00`);
  return `${DIAS_ES[d.getDay()]} ${d.getDate()} de ${MESES_ES[d.getMonth()]}`;
}

function aYMD(date) {
  return date.toISOString().slice(0, 10);
}

// Por defecto se propone el próximo fin de semana (viernes a domingo):
// si hoy ya es viernes, sábado o domingo, se queda con ESTE fin de
// semana en curso, que es lo normal cuando se genera el cartel entre
// semana para el fin de semana que viene. Se usa para la pestaña
// "Horarios".
function finDeSemanaPorDefecto() {
  const hoy = new Date();
  const dia = hoy.getDay(); // 0 domingo … 6 sábado
  const offsetAViernes = dia === 0 ? -2 : dia === 6 ? -1 : 5 - dia;
  const viernes = new Date(hoy);
  viernes.setDate(hoy.getDate() + offsetAViernes);
  const domingo = new Date(viernes);
  domingo.setDate(viernes.getDate() + 2);
  return { inicio: aYMD(viernes), fin: aYMD(domingo) };
}

// Por defecto se propone el ÚLTIMO fin de semana ya jugado (el domingo
// más reciente que no sea futuro, y el viernes de ese mismo fin de
// semana) - para generar el cartel de resultados el domingo por la
// noche o el lunes, que es cuando normalmente ya están todos los
// resultados cargados. Se usa para la pestaña "Resultados".
function finDeSemanaPasadoPorDefecto() {
  const hoy = new Date();
  const dia = hoy.getDay(); // 0 domingo … 6 sábado
  const domingo = new Date(hoy);
  domingo.setDate(hoy.getDate() - dia);
  const viernes = new Date(domingo);
  viernes.setDate(domingo.getDate() - 2);
  return { inicio: aYMD(viernes), fin: aYMD(domingo) };
}

function nombreEquipoCompleto(p) {
  return p.categoria ? `${p.equipoNombre} (${p.categoria})` : p.equipoNombre;
}

function descargarCanvas(canvas, nombreArchivo) {
  canvas.toBlob((blob) => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = nombreArchivo;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }, 'image/png');
}

// Agrupa una lista de partidos por fecha (día), ordenados por fecha y
// luego por hora, y aplica a cada uno la función de mapeo que le pase
// quien llama (los campos que necesita el dibujo cambian entre
// horarios y resultados).
function agruparPorDia(partidos, mapearPartido) {
  const porFecha = new Map();
  for (const p of partidos) {
    if (!porFecha.has(p.fecha)) porFecha.set(p.fecha, []);
    porFecha.get(p.fecha).push(p);
  }
  return [...porFecha.keys()].sort().map((fecha) => ({
    etiqueta: formatoFecha(fecha).toUpperCase(),
    partidos: porFecha.get(fecha)
      .slice()
      .sort((a, b) => (a.hora || '99').localeCompare(b.hora || '99'))
      .map(mapearPartido),
  }));
}

function estiloPestana(activa) {
  return activa
    ? {}
    : { background: 'transparent', color: 'var(--color-texto)', border: '1px solid var(--color-borde)' };
}

function SelectorRango({ fechaInicio, setFechaInicio, fechaFin, setFechaFin }) {
  return (
    <div className="barra-filtros" style={{ marginBottom: 20 }}>
      <label>
        Desde
        <input type="date" value={fechaInicio} onChange={(e) => setFechaInicio(e.target.value)} />
      </label>
      <label>
        Hasta
        <input type="date" value={fechaFin} onChange={(e) => setFechaFin(e.target.value)} />
      </label>
    </div>
  );
}

// --- Pestaña "Horarios" --------------------------------------------------

function PestanaHorarios({ escudoImg }) {
  const porDefecto = useMemo(finDeSemanaPorDefecto, []);
  const [fechaInicio, setFechaInicio] = useState(porDefecto.inicio);
  const [fechaFin, setFechaFin] = useState(porDefecto.fin);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');
  const [partidos, setPartidos] = useState([]);
  const [equiposSinPartido, setEquiposSinPartido] = useState([]);
  const [generando, setGenerando] = useState(false);
  const [generandoHistoriaId, setGenerandoHistoriaId] = useState(null);

  const canvasPreviewRef = useRef(null);
  const canvasOcultoRef = useRef(null);

  useEffect(() => {
    if (!fechaInicio || !fechaFin) return;
    setCargando(true);
    setError('');
    api.get(`/redes-sociales/semana?fechaInicio=${fechaInicio}&fechaFin=${fechaFin}`)
      .then((datos) => {
        setPartidos(datos.partidos || []);
        setEquiposSinPartido(datos.equiposSinPartido || []);
      })
      .catch((err) => setError(err.message))
      .finally(() => setCargando(false));
  }, [fechaInicio, fechaFin]);

  const grupos = useMemo(() => agruparPorDia(
    partidos,
    (p) => ({ hora: p.hora, equipoNombre: nombreEquipoCompleto(p), rival: p.rival, sede: p.sede })
  ), [partidos]);

  useEffect(() => {
    if (cargando || !escudoImg || !canvasPreviewRef.current) return;
    setGenerando(true);
    dibujarCartelSemana(canvasPreviewRef.current, {
      grupos,
      descansos: equiposSinPartido.map((e) => ({ equipoNombre: nombreEquipoCompleto(e) })),
      escudoImg,
    }).then((alto) => {
      canvasPreviewRef.current.style.width = '100%';
      canvasPreviewRef.current.style.maxWidth = '380px';
      canvasPreviewRef.current.style.height = `${(380 * alto) / ANCHO_CARTEL}px`;
    }).finally(() => setGenerando(false));
  }, [cargando, escudoImg, grupos, equiposSinPartido]);

  function descargarCartel() {
    if (!canvasPreviewRef.current) return;
    descargarCanvas(canvasPreviewRef.current, `horarios-${fechaInicio}-a-${fechaFin}.png`);
  }

  async function descargarHistoria(p) {
    if (!canvasOcultoRef.current) return;
    setGenerandoHistoriaId(p.id);
    try {
      await dibujarHistoriaPartido(canvasOcultoRef.current, {
        equipoNombre: nombreEquipoCompleto(p),
        rival: p.rival,
        fechaTexto: formatoFecha(p.fecha),
        horaTexto: p.hora ? p.hora.slice(0, 5) : '',
        sede: p.sede,
        localVisitante: p.localVisitante,
        escudoImg,
      });
      descargarCanvas(canvasOcultoRef.current, `historia-${p.equipoNombre}-vs-${p.rival}.png`.replace(/\s+/g, '-'));
    } finally {
      setGenerandoHistoriaId(null);
    }
  }

  return (
    <div>
      <SelectorRango fechaInicio={fechaInicio} setFechaInicio={setFechaInicio} fechaFin={fechaFin} setFechaFin={setFechaFin} />

      {error && <p className="error">{error}</p>}
      {cargando && <p style={{ color: 'var(--color-texto-tenue)' }}>Cargando partidos…</p>}

      {!cargando && !error && partidos.length === 0 && equiposSinPartido.length === 0 && (
        <p style={{ color: 'var(--color-texto-tenue)' }}>No hay equipos activos para generar un cartel en este rango de fechas.</p>
      )}

      {!cargando && (partidos.length > 0 || equiposSinPartido.length > 0) && (
        <div style={{ display: 'flex', gap: 32, flexWrap: 'wrap', alignItems: 'flex-start' }}>
          <div className="tarjeta" style={{ maxWidth: 420 }}>
            <h2 style={{ marginTop: 0 }}>Cartel combinado de horarios</h2>
            <canvas ref={canvasPreviewRef} style={{ width: '100%', borderRadius: 8, boxShadow: 'var(--sombra-tarjeta)' }} />
            <button type="button" onClick={descargarCartel} disabled={generando} style={{ marginTop: 14 }}>
              {generando ? 'Generando…' : '⬇ Descargar cartel (PNG)'}
            </button>
          </div>

          <div className="tarjeta" style={{ flex: 1, minWidth: 320 }}>
            <h2 style={{ marginTop: 0 }}>Historias individuales por partido</h2>
            {partidos.length === 0 && (
              <p style={{ color: 'var(--color-texto-tenue)' }}>No hay partidos en este rango de fechas.</p>
            )}
            {partidos.map((p) => (
              <div
                key={p.id}
                style={{
                  display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                  padding: '10px 0', borderBottom: '1px solid var(--color-borde)', gap: 12,
                }}
              >
                <span>
                  <strong>{nombreEquipoCompleto(p)}</strong> vs {p.rival}
                  <br />
                  <span style={{ color: 'var(--color-texto-tenue)' }}>
                    {formatoFecha(p.fecha)}{p.hora ? ` · ${p.hora.slice(0, 5)}` : ''}{p.sede ? ` · ${p.sede}` : ''}
                  </span>
                </span>
                <button type="button" onClick={() => descargarHistoria(p)} disabled={generandoHistoriaId === p.id}>
                  {generandoHistoriaId === p.id ? 'Generando…' : '⬇ Historia'}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      <canvas ref={canvasOcultoRef} style={{ display: 'none' }} />
    </div>
  );
}

// --- Pestaña "Resultados" -------------------------------------------------

function PestanaResultados({ escudoImg }) {
  const porDefecto = useMemo(finDeSemanaPasadoPorDefecto, []);
  const [fechaInicio, setFechaInicio] = useState(porDefecto.inicio);
  const [fechaFin, setFechaFin] = useState(porDefecto.fin);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');
  const [partidos, setPartidos] = useState([]);
  const [generando, setGenerando] = useState(false);
  const [generandoHistoriaId, setGenerandoHistoriaId] = useState(null);

  const canvasPreviewRef = useRef(null);
  const canvasOcultoRef = useRef(null);

  useEffect(() => {
    if (!fechaInicio || !fechaFin) return;
    setCargando(true);
    setError('');
    api.get(`/redes-sociales/semana?fechaInicio=${fechaInicio}&fechaFin=${fechaFin}`)
      .then((datos) => {
        // Solo partidos ya jugados y con resultado cargado - un cartel
        // de resultados no tiene nada que decir de un partido que
        // todavía no se ha disputado o cuyo resultado no ha llegado.
        const jugados = (datos.partidos || []).filter(
          (p) => p.jugado && p.resultadoPropio !== null && p.resultadoRival !== null
        );
        setPartidos(jugados);
      })
      .catch((err) => setError(err.message))
      .finally(() => setCargando(false));
  }, [fechaInicio, fechaFin]);

  const grupos = useMemo(() => agruparPorDia(partidos, (p) => ({
    equipoNombre: nombreEquipoCompleto(p),
    rival: p.rival,
    resultadoPropio: p.resultadoPropio,
    resultadoRival: p.resultadoRival,
    localVisitante: p.localVisitante,
  })), [partidos]);

  useEffect(() => {
    if (cargando || !escudoImg || !canvasPreviewRef.current) return;
    setGenerando(true);
    dibujarCartelResultados(canvasPreviewRef.current, { grupos, escudoImg }).then((alto) => {
      canvasPreviewRef.current.style.width = '100%';
      canvasPreviewRef.current.style.maxWidth = '380px';
      canvasPreviewRef.current.style.height = `${(380 * alto) / ANCHO_CARTEL}px`;
    }).finally(() => setGenerando(false));
  }, [cargando, escudoImg, grupos]);

  function descargarCartel() {
    if (!canvasPreviewRef.current) return;
    descargarCanvas(canvasPreviewRef.current, `resultados-${fechaInicio}-a-${fechaFin}.png`);
  }

  async function descargarHistoria(p) {
    if (!canvasOcultoRef.current) return;
    setGenerandoHistoriaId(p.id);
    try {
      await dibujarHistoriaResultado(canvasOcultoRef.current, {
        equipoNombre: nombreEquipoCompleto(p),
        rival: p.rival,
        resultadoPropio: p.resultadoPropio,
        resultadoRival: p.resultadoRival,
        fechaTexto: formatoFecha(p.fecha),
        sede: p.sede,
        localVisitante: p.localVisitante,
        escudoImg,
      });
      descargarCanvas(canvasOcultoRef.current, `resultado-${p.equipoNombre}-vs-${p.rival}.png`.replace(/\s+/g, '-'));
    } finally {
      setGenerandoHistoriaId(null);
    }
  }

  return (
    <div>
      <SelectorRango fechaInicio={fechaInicio} setFechaInicio={setFechaInicio} fechaFin={fechaFin} setFechaFin={setFechaFin} />

      {error && <p className="error">{error}</p>}
      {cargando && <p style={{ color: 'var(--color-texto-tenue)' }}>Cargando resultados…</p>}

      {!cargando && !error && partidos.length === 0 && (
        <p style={{ color: 'var(--color-texto-tenue)' }}>
          No hay partidos con resultado cargado en este rango de fechas — puede que la RFFM todavía no lo haya publicado.
        </p>
      )}

      {!cargando && partidos.length > 0 && (
        <div style={{ display: 'flex', gap: 32, flexWrap: 'wrap', alignItems: 'flex-start' }}>
          <div className="tarjeta" style={{ maxWidth: 420 }}>
            <h2 style={{ marginTop: 0 }}>Cartel combinado de resultados</h2>
            <canvas ref={canvasPreviewRef} style={{ width: '100%', borderRadius: 8, boxShadow: 'var(--sombra-tarjeta)' }} />
            <button type="button" onClick={descargarCartel} disabled={generando} style={{ marginTop: 14 }}>
              {generando ? 'Generando…' : '⬇ Descargar cartel (PNG)'}
            </button>
          </div>

          <div className="tarjeta" style={{ flex: 1, minWidth: 320 }}>
            <h2 style={{ marginTop: 0 }}>Historias individuales por resultado</h2>
            {partidos.map((p) => (
              <div
                key={p.id}
                style={{
                  display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                  padding: '10px 0', borderBottom: '1px solid var(--color-borde)', gap: 12,
                }}
              >
                <span>
                  <strong>{nombreEquipoCompleto(p)}</strong> {p.resultadoPropio}-{p.resultadoRival} {p.rival}
                  <br />
                  <span style={{ color: 'var(--color-texto-tenue)' }}>
                    {formatoFecha(p.fecha)}{p.sede ? ` · ${p.sede}` : ''}
                  </span>
                </span>
                <button type="button" onClick={() => descargarHistoria(p)} disabled={generandoHistoriaId === p.id}>
                  {generandoHistoriaId === p.id ? 'Generando…' : '⬇ Historia'}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      <canvas ref={canvasOcultoRef} style={{ display: 'none' }} />
    </div>
  );
}

export default function RedesSociales() {
  const [pestana, setPestana] = useState('horarios');
  const [escudoImg, setEscudoImg] = useState(null);

  useEffect(() => {
    cargarImagen(escudoAdnb).then(setEscudoImg).catch(() => setEscudoImg(null));
  }, []);

  return (
    <div className="pantalla-redes-sociales">
      <div className="cabecera">
        <h1>📱 Redes sociales</h1>
      </div>
      <p style={{ color: 'var(--color-texto-tenue)', maxWidth: 640 }}>
        Genera el cartel de horarios o de resultados del fin de semana y, si lo prefieres, una historia
        de Instagram por partido. Se crean en tu propio navegador a partir de los partidos ya cargados en
        NUBAPP — incluidos los que se actualizan solos mediante el enlace de la RFFM — no hace falta
        montar nada a mano.
      </p>

      <div className="barra-filtros" style={{ marginBottom: 4 }}>
        <button type="button" onClick={() => setPestana('horarios')} style={estiloPestana(pestana === 'horarios')}>
          Horarios
        </button>
        <button type="button" onClick={() => setPestana('resultados')} style={estiloPestana(pestana === 'resultados')}>
          Resultados
        </button>
      </div>

      {pestana === 'horarios' ? <PestanaHorarios escudoImg={escudoImg} /> : <PestanaResultados escudoImg={escudoImg} />}
    </div>
  );
}
