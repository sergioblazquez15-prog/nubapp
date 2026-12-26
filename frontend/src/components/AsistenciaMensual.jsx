// Vista visual de asistencia: toda la plantilla de un equipo en una
// cuadrícula con los días del mes (una fila por jugador, una columna por
// día), pensada para marcar muy rápido desde una pantalla amplia — igual
// que se montaron las fichas de informe de jugador, pero para asistencia.
//
// El tipo de cada columna (entreno/partido/libre) no se elige a mano: se
// deduce de si ese día hay una sesión de grupo o un partido ya dados de
// alta en NUBAPP (ver backend/src/routes/sesiones.js, GET
// /cuadricula-mensual). Marcar una celda de un día sin sesión todavía la
// crea sola, así que nunca hace falta "preparar" el mes antes de usarlo.
import { useEffect, useState } from 'react';
import { api } from '../api/client';

const DOW = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
const CICLO_ESTADOS = [null, 'asistio', 'falta', 'justificada', 'lesionado', 'sancionado'];
const ICONO_ESTADO = { asistio: '✓', falta: '✕', justificada: 'J', lesionado: '+', sancionado: 'S' };
const ETIQUETA_ESTADO = {
  asistio: 'Asistió', falta: 'Falta', justificada: 'Falta justificada',
  lesionado: 'Lesionado', sancionado: 'Sancionado',
};

function hoyISO() {
  const h = new Date();
  return `${h.getFullYear()}-${String(h.getMonth() + 1).padStart(2, '0')}-${String(h.getDate()).padStart(2, '0')}`;
}

export function AsistenciaMensualEquipo({ equipoId, temporadaId, puedeGestionar }) {
  const hoy = new Date();
  const [anio, setAnio] = useState(hoy.getFullYear());
  const [mes, setMes] = useState(hoy.getMonth() + 1); // 1-12
  const [datos, setDatos] = useState(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');
  const [guardandoClave, setGuardandoClave] = useState(''); // "<fecha>" o "<deportistaId>|<fecha>" en curso

  async function cargar() {
    setCargando(true);
    try {
      setDatos(await api.get(`/sesiones/cuadricula-mensual?equipoId=${equipoId}&temporadaId=${temporadaId}&anio=${anio}&mes=${mes}`));
      setError('');
    } catch (err) {
      setError(err.message);
    } finally {
      setCargando(false);
    }
  }

  useEffect(() => {
    cargar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [equipoId, temporadaId, anio, mes]);

  function cambiarMes(delta) {
    let m = mes + delta;
    let a = anio;
    if (m < 1) { m = 12; a--; }
    if (m > 12) { m = 1; a++; }
    setMes(m);
    setAnio(a);
  }

  async function marcarCelda(fecha, deportistaId, estadoActual) {
    if (!puedeGestionar) return;
    const idx = CICLO_ESTADOS.indexOf(estadoActual || null);
    const siguiente = CICLO_ESTADOS[(idx + 1) % CICLO_ESTADOS.length];
    const clave = `${deportistaId}|${fecha}`;
    setGuardandoClave(clave);
    // Optimista: refleja el cambio ya mismo, y lo confirma/corrige con cargar().
    setDatos((actuales) => actuales && ({
      ...actuales,
      estados: { ...actuales.estados, [clave]: siguiente || undefined },
    }));
    try {
      await api.put('/sesiones/cuadricula-mensual', { equipoId, temporadaId, fecha, deportistaId, estado: siguiente });
      await cargar();
    } catch (err) {
      setError(err.message);
      await cargar();
    } finally {
      setGuardandoClave('');
    }
  }

  async function marcarTodos(fecha) {
    if (!puedeGestionar) return;
    if (!confirm(`¿Marcar a toda la plantilla como "asistió" el ${fecha.slice(8, 10)}/${fecha.slice(5, 7)}? Luego puedes corregir uno a uno.`)) return;
    setGuardandoClave(fecha);
    try {
      await api.put('/sesiones/cuadricula-mensual/marcar-todos', { equipoId, temporadaId, fecha, estado: 'asistio' });
      await cargar();
    } catch (err) {
      setError(err.message);
    } finally {
      setGuardandoClave('');
    }
  }

  if (cargando && !datos) return <p className="cargando">Cargando…</p>;
  if (error && !datos) return <p className="error">{error}</p>;
  if (!datos) return null;

  const nombreMes = new Date(anio, mes - 1, 1).toLocaleDateString('es-ES', { month: 'long', year: 'numeric' });
  const nombreMesCap = nombreMes.charAt(0).toUpperCase() + nombreMes.slice(1);
  const hoyStr = hoyISO();

  return (
    <div className="asisg-envoltorio">
      {error && <p className="error">{error}</p>}

      <div className="asisg-barra">
        <div className="nav-mes">
          <button type="button" onClick={() => cambiarMes(-1)} title="Mes anterior">‹</button>
          <span className="mes-actual">{nombreMesCap}</span>
          <button type="button" onClick={() => cambiarMes(1)} title="Mes siguiente">›</button>
          <button
            type="button"
            className="boton-outline-dorado asisg-boton-hoy"
            onClick={() => { setAnio(hoy.getFullYear()); setMes(hoy.getMonth() + 1); }}
          >
            Hoy
          </button>
        </div>
        <div className="asisg-leyenda">
          <span><i className="asisg-pastilla" style={{ background: 'var(--asisg-ok)' }}>✓</i>Asistió</span>
          <span><i className="asisg-pastilla" style={{ background: 'var(--asisg-falta)' }}>✕</i>Falta</span>
          <span><i className="asisg-pastilla" style={{ background: 'var(--asisg-just)' }}>J</i>Justificada</span>
          <span><i className="asisg-pastilla" style={{ background: 'var(--asisg-lesion)' }}>+</i>Lesionado</span>
          <span><i className="asisg-pastilla" style={{ background: 'var(--asisg-sancion)' }}>S</i>Sancionado</span>
        </div>
      </div>

      {datos.jugadores.length === 0 ? (
        <p className="nota">Todavía no hay deportistas fichados por este equipo esta temporada.</p>
      ) : (
        <div className="asisg-tabla-envoltorio">
          <div className="asisg-tabla-scroll">
            <table className="asisg-tabla">
              <thead>
                <tr>
                  <th className="asisg-col-jugador asisg-cab-jugador">Jugador</th>
                  {datos.dias.map((dia) => {
                    const d = new Date(dia.fecha + 'T00:00:00');
                    const tipo = dia.tienePartido ? 'partido' : dia.tieneSesion ? 'entreno' : 'libre';
                    return (
                      <th
                        key={dia.fecha}
                        className={`asisg-cab-dia asisg-tipo-${tipo}${dia.fecha === hoyStr ? ' asisg-hoy' : ''}`}
                        title={dia.tienePartido ? `Partido vs ${dia.rival || '?'}` : tipo === 'entreno' ? 'Día de entreno' : 'Día libre'}
                      >
                        <span className="num">{d.getDate()}</span>
                        <span className="dow">{DOW[(d.getDay() + 6) % 7]}</span>
                        <span className="icono-tipo">{tipo === 'entreno' ? '●' : tipo === 'partido' ? '★' : ''}</span>
                        {puedeGestionar && tipo !== 'libre' && (
                          <button
                            type="button"
                            className="asisg-boton-todos"
                            disabled={guardandoClave === dia.fecha}
                            onClick={() => marcarTodos(dia.fecha)}
                            title="Marcar a toda la plantilla como asistió"
                          >
                            {guardandoClave === dia.fecha ? '…' : '✓ todos'}
                          </button>
                        )}
                      </th>
                    );
                  })}
                  <th className="asisg-col-resumen asisg-cab-resumen">Resumen del mes</th>
                </tr>
              </thead>
              <tbody>
                {datos.jugadores.map((j) => {
                  const r = datos.resumen[j.id] || { asistio: 0, falta: 0, justificada: 0, lesionado: 0, sancionado: 0, total: 0, porcentaje: null };
                  return (
                    <tr key={j.id}>
                      <td className="asisg-col-jugador">
                        <div className="asisg-celda-jugador">
                          <span className="asisg-avatar-mini">{j.nombre[0]}</span>
                          <div className="asisg-nombre-jugador">
                            <b>{j.nombre} {j.apellidos}</b>
                            <span>{j.dorsal ? `Dorsal ${j.dorsal}` : 'Sin dorsal'}</span>
                          </div>
                        </div>
                      </td>
                      {datos.dias.map((dia) => {
                        const d = new Date(dia.fecha + 'T00:00:00');
                        const esFinde = d.getDay() === 0 || d.getDay() === 6;
                        const clave = `${j.id}|${dia.fecha}`;
                        const estado = datos.estados[clave] || null;
                        return (
                          <td
                            key={dia.fecha}
                            className={`asisg-celda-dia${esFinde ? ' asisg-finde' : ''}${dia.fecha === hoyStr ? ' asisg-hoy' : ''}`}
                          >
                            <span
                              className={`asisg-marca${estado ? ' ' + estado : ''}${guardandoClave === clave ? ' asisg-guardando' : ''}${!puedeGestionar ? ' asisg-solo-lectura' : ''}`}
                              onClick={() => marcarCelda(dia.fecha, j.id, estado)}
                              title={estado ? ETIQUETA_ESTADO[estado] : 'Sin marcar'}
                              role={puedeGestionar ? 'button' : undefined}
                            >
                              {estado ? ICONO_ESTADO[estado] : ''}
                            </span>
                          </td>
                        );
                      })}
                      <td className="asisg-col-resumen">
                        <div className="asisg-celda-resumen">
                          <span>✓ <b>{r.asistio}</b></span>
                          <span className={r.falta >= 3 ? 'asisg-faltas-altas' : ''}>✕ <b>{r.falta}</b></span>
                          <span>J <b>{r.justificada}</b></span>
                          <span className="asisg-pct">{r.porcentaje !== null ? <b>{r.porcentaje}%</b> : '—'}</span>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
      <p className="nota" style={{ marginTop: 10 }}>
        Clic en una celda = marcar/cambiar la asistencia de ese jugador ese día · "✓ todos" en la cabecera marca a
        toda la plantilla de golpe, para luego corregir solo las excepciones · El tipo de día (● entreno / ★
        partido) se toma de las sesiones y partidos ya dados de alta para este equipo.
      </p>
    </div>
  );
}
