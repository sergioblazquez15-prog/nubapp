// Scout · Análisis de vídeo. El motor que realmente hace el trabajo
// (cortes, marca de agua, descargas en segundo plano...) vive en
// utils/analisisVideoMotor.js, adaptado tal cual de la herramienta
// suelta que Sergio ya probó (analisis-partidos.html) - este componente
// solo pinta el HTML (con el estilo propio, negro + dorado, de
// styles/analisisVideo.css) y lo conecta con lo que ya existe en NUBAPP:
// el selector de partido, para que equipo/rival/fecha se rellenen solos
// si el vídeo es de un partido ya cargado.
import { useEffect, useRef, useState } from 'react';
import { api } from '../../api/client';
import { iniciarAnalisisVideo } from '../../utils/analisisVideoMotor';
import '../../styles/analisisVideo.css';

export default function AnalisisVideo() {
  const rootRef = useRef(null);
  const motorRef = useRef(null);
  const [partidos, setPartidos] = useState([]);
  const [partidoId, setPartidoId] = useState('');
  const [pantallaCompleta, setPantallaCompleta] = useState(false);

  useEffect(() => {
    api.get('/partidos').then(setPartidos).catch(() => setPartidos([]));
  }, []);

  // Pantalla completa real (Fullscreen API) sobre el propio panel de
  // Análisis de vídeo: el vídeo se ve mucho más grande aprovechando toda
  // la pantalla, y los botones de acción (crear corte) pasan a un lateral
  // en vez de ir debajo (ver av-video-card/av-reproductor/
  // av-acciones-lateral en el CSS). Se escucha "fullscreenchange" para
  // que el botón/estado se mantenga en sync si el usuario sale con Esc.
  useEffect(() => {
    function alCambiar() {
      setPantallaCompleta(document.fullscreenElement === rootRef.current);
    }
    document.addEventListener('fullscreenchange', alCambiar);
    return () => document.removeEventListener('fullscreenchange', alCambiar);
  }, []);

  function alternarPantallaCompleta() {
    if (document.fullscreenElement) {
      document.exitFullscreen();
    } else if (rootRef.current?.requestFullscreen) {
      rootRef.current.requestFullscreen().catch(() => {});
    }
  }

  useEffect(() => {
    if (!rootRef.current) return undefined;
    const motor = iniciarAnalisisVideo(rootRef.current);
    motorRef.current = motor;
    return () => {
      motor.destruir();
      motorRef.current = null;
    };
    // Se monta una sola vez: el motor gestiona su propio estado interno
    // (cortes, reproductor, cola de descargas) al margen de React.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function elegirPartido(id) {
    setPartidoId(id);
    if (!id) return;
    const p = partidos.find((x) => x.id === id);
    if (p && motorRef.current) {
      motorRef.current.cargarDatosPartido({
        equipoNombre: p.equipoNombre,
        rival: p.rival,
        fecha: p.fecha ? p.fecha.slice(0, 10) : '',
      });
    }
  }

  return (
    <div className={`av-raiz${pantallaCompleta ? ' av-pantalla-completa' : ''}`} ref={rootRef}>
      <div className="av-cabecera">
        <h1>⚽ Análisis <span>de vídeo</span></h1>
        <div className="av-hdr-right">
          <input type="text" id="av-local" placeholder="Equipo propio" size="14" />
          <span className="av-lbl">vs</span>
          <input type="text" id="av-rival" placeholder="Rival" size="14" />
          <input type="date" id="av-fecha" />
          <label className="av-btn av-btn-gold">
            📂 Cargar vídeo
            <input type="file" id="av-file" accept="video/*" hidden />
          </label>
          <button type="button" className="av-btn" onClick={alternarPantallaCompleta}>
            {pantallaCompleta ? '✕ Salir de pantalla completa' : '⛶ Pantalla completa'}
          </button>
        </div>
      </div>

      <div className="av-main">
        <div className="av-stack">
          {/* av-video-card: en pantalla completa pasa a disposición en
              fila (ver analisisVideo.css) - el reproductor ocupa la
              mayor parte del ancho y las acciones de crear corte se ven
              en un lateral estrecho, en vez de debajo del vídeo. */}
          <div className="card av-video-card">
            <div className="av-reproductor">
              {partidos.length > 0 && (
                <div className="av-partido-picker">
                  <span className="av-lbl">Partido ya cargado en NUBAPP (opcional)</span>
                  <select value={partidoId} onChange={(e) => elegirPartido(e.target.value)}>
                    <option value="">— Escribir los datos a mano —</option>
                    {partidos.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.equipoNombre} vs {p.rival} · {p.fecha ? p.fecha.slice(0, 10) : 'sin fecha'}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div id="av-drop">
                <div style={{ fontSize: 40 }}>🎥</div>
                <div><b>Arrastra aquí el vídeo del partido</b><br />o pulsa «Cargar vídeo» arriba</div>
                <div style={{ fontSize: 12 }}>El vídeo se abre en tu navegador, no se sube a ningún sitio.</div>
              </div>
              <div id="av-vwrap">
                <video id="av-v" playsInline />
                <div id="av-flash" />
              </div>

              <div className="av-ctrls">
                <button id="av-play" className="av-btn-gold" type="button">▶ Play</button>
                <div className="av-grp">
                  <button data-skip="-10" type="button">−10s</button><button data-skip="-5" type="button">−5s</button>
                  <button data-skip="5" type="button">+5s</button><button data-skip="10" type="button">+10s</button>
                </div>
                <div className="av-grp"><span className="av-lbl">Velocidad</span>
                  <button data-rate="1" className="on" type="button">x1</button>
                  <button data-rate="1.5" type="button">x1.5</button>
                  <button data-rate="2" type="button">x2</button>
                </div>
                <span id="av-time">00:00 / 00:00</span>
              </div>

              <div className="av-ctrls">
                <div className="av-grp"><span className="av-lbl">Antes</span>
                  <button data-pre="5" type="button">5s</button><button data-pre="10" className="on" type="button">10s</button>
                </div>
                <div className="av-grp"><span className="av-lbl">Después</span>
                  <button data-post="5" className="on" type="button">5s</button><button data-post="10" type="button">10s</button>
                </div>
                <div className="av-grp"><span className="av-lbl">Acción de</span>
                  <button data-team="pro" className="on" type="button">Nosotros</button><button data-team="riv" type="button">Rival</button>
                </div>
                <button id="av-undo" title="Borrar último corte (Retroceso)" type="button">↶ Deshacer</button>
              </div>
              <div id="av-safe">🔒 El vídeo se abre solo en tu navegador: no se sube ni ocupa espacio en el servidor.</div>

              <div id="av-timeline" title="Haz clic para saltar a ese minuto">
                <div id="av-tlprog" /><div id="av-tlhead" />
              </div>
            </div>

            <div className="av-acciones-lateral">
              <div className="av-actions" id="av-actions" />
            </div>
          </div>
        </div>

        <div className="av-stack">
          <div className="card">
            <h3>Cortes</h3>
            <div className="av-filters" id="av-filters" />
            <div className="av-exp" style={{ marginBottom: 8 }}>
              <button id="av-playall" className="av-btn-gold" type="button">▶ Ver todos en secuencia</button>
              <button id="av-stopall" type="button">■ Parar</button>
              <button id="av-dlall" type="button">⬇ Descargar todos juntos</button>
            </div>
            <div id="av-dlbar"><div id="av-dltxt" /><button id="av-dlcancel" type="button">Cancelar</button></div>
            <div id="av-clips"><div className="av-empty">Aún no hay cortes. Dale a un botón de acción mientras ves el partido.</div></div>
          </div>

          <div className="card">
            <h3>Resumen</h3>
            <div id="av-summary" />
          </div>

          <div className="card">
            <h3>Datos del análisis</h3>
            <div className="av-exp">
              <button id="av-xcsv" type="button">📄 CSV (Excel)</button>
              <button id="av-xjson" type="button">💾 Guardar análisis</button>
              <label className="av-btn">
                📥 Cargar análisis
                <input type="file" id="av-ijson" accept=".json" hidden />
              </label>
              <button id="av-clear" type="button">🗑 Borrar todo</button>
            </div>
            <p className="av-help" style={{ marginTop: 10 }}>
              <b>⬇ Descargar</b> (en cada corte) baja ese corte suelto.<br />
              <b>⬇ Descargar todos juntos</b> baja un solo vídeo con portada, rótulo antes de cada jugada y cierre.
              Respeta el filtro: si filtras «Balón parado», sale solo el balón parado.<br />
              Todos los vídeos llevan la marca de agua <b>© Propiedad de la AD Nuevo Baztán · Creado con NUBAPP</b>.
              Se generan en segundo plano y tardan lo que duran.
            </p>
          </div>

          <div className="card">
            <h3>Atajos de teclado</h3>
            <div className="av-help">
              <b>Espacio</b> play/pausa · <b>← →</b> ±5s · <b>Shift + ← →</b> ±1s<br />
              <b>1</b> Nosotros · <b>2</b> Rival · <b>7 / 8 / 9</b> velocidad x1 / x1.5 / x2<br />
              <b>Letra del botón</b> = crear corte · <b>Retroceso</b> = deshacer
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
