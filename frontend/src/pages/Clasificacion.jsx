// Clasificación — tabla de la liga/competición completa (todos los
// equipos, no solo el nuestro). Se actualiza SOLA desde la RFFM, igual
// que los resultados de "Partidos de competición": en cuanto el equipo
// tiene guardada su URL de calendario de rffm.es, la clasificación se
// trae de la página de clasificaciones de ese mismo grupo (misma URL,
// solo cambia el final de la ruta) cada vez que se importa/sincroniza el
// calendario — manualmente o en la sincronización automática de cada
// pocas horas. El botón "🔄 Actualizar ahora" de aquí abajo permite
// refrescar solo esta competición sin tener que ir a "Partidos de
// competición". Aun así se deja la edición manual como respaldo, por si
// un equipo no tiene URL de RFFM guardada o la RFFM cambia de formato.
import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { CabeceraInforme } from '../components/Informe';

const GESTION_DEPORTIVA = ['administrador', 'direccion_deportiva', 'coordinador'];

function filaVacia(posicion) {
  return { posicion, equipoNombre: '', esNuestroEquipo: false, pj: 0, pg: 0, pe: 0, pp: 0, gf: 0, gc: 0, tarjetasAmarillas: 0, tarjetasRojas: 0, puntos: 0, color: null };
}

export default function Clasificacion() {
  const { tieneRol } = useAuth();
  const puedeGestionar = tieneRol(...GESTION_DEPORTIVA);
  const [params, setParams] = useSearchParams();

  const [temporadas, setTemporadas] = useState([]);
  const [temporadaId, setTemporadaId] = useState('');
  const [equipos, setEquipos] = useState([]);
  const [equipoId, setEquipoId] = useState('');
  const [competiciones, setCompeticiones] = useState([]);
  const [competicionId, setCompeticionId] = useState(params.get('competicionId') || '');
  const [filas, setFilas] = useState([]);
  const [leyenda, setLeyenda] = useState([]);
  const [editando, setEditando] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');
  const [sincronizando, setSincronizando] = useState(false);
  const [avisoSincronizacion, setAvisoSincronizacion] = useState('');

  useEffect(() => {
    api.get('/temporadas').then((lista) => {
      setTemporadas(lista);
      const principal = lista.find((t) => t.esPrincipal) || lista[0];
      if (principal) setTemporadaId(principal.id);
    }).catch((err) => setError(err.message));
  }, []);

  useEffect(() => {
    if (!temporadaId) return;
    api.get(`/equipos?temporadaId=${temporadaId}&estado=activo`)
      .then((lista) => setEquipos(lista.filter((e) => e.deporteTipo === 'equipo')))
      .catch(() => {});
  }, [temporadaId]);

  useEffect(() => {
    if (!temporadaId || !equipoId) return;
    api.get(`/competiciones?equipoId=${equipoId}&temporadaId=${temporadaId}`)
      .then((lista) => {
        const noAmistosas = lista.filter((c) => c.tipo !== 'amistoso');
        setCompeticiones(noAmistosas);
        if (!noAmistosas.some((c) => c.id === competicionId)) {
          setCompeticionId(noAmistosas[0]?.id || '');
        }
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [equipoId, temporadaId]);

  // Si venimos de un enlace con competicionId ya puesto, averiguamos a
  // qué equipo/temporada pertenece para que los selectores cuadren.
  useEffect(() => {
    const idDeEnlace = params.get('competicionId');
    if (!idDeEnlace || equipos.length === 0) return;
    // No hay endpoint "una competición suelta"; probamos a buscarla entre
    // las competiciones de los equipos ya cargados, equipo por equipo.
    (async () => {
      for (const eq of equipos) {
        try {
          const lista = await api.get(`/competiciones?equipoId=${eq.id}&temporadaId=${temporadaId}`);
          if (lista.some((c) => c.id === idDeEnlace)) {
            setEquipoId(eq.id);
            setCompeticionId(idDeEnlace);
            return;
          }
        } catch { /* seguimos probando */ }
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [equipos.length]);

  async function cargarClasificacion() {
    if (!competicionId) { setFilas([]); setLeyenda([]); return; }
    setCargando(true);
    try {
      const datos = await api.get(`/competiciones/${competicionId}/clasificacion`);
      setFilas(datos.filas.length > 0 ? datos.filas : [filaVacia(1)]);
      setLeyenda(datos.leyenda || []);
      setError('');
    } catch (err) {
      setError(err.message);
    } finally {
      setCargando(false);
    }
  }

  useEffect(() => {
    cargarClasificacion();
    setAvisoSincronizacion('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [competicionId]);

  function actualizarFila(indice, campo, valor) {
    setFilas((prev) => prev.map((f, i) => (i === indice ? { ...f, [campo]: valor } : f)));
  }

  function anadirFila() {
    setFilas((prev) => [...prev, filaVacia(prev.length + 1)]);
  }

  function quitarFila(indice) {
    setFilas((prev) => prev.filter((_, i) => i !== indice));
  }

  async function sincronizarAhora() {
    setSincronizando(true);
    setAvisoSincronizacion('');
    try {
      const resultado = await api.post(`/competiciones/${competicionId}/clasificacion/sincronizar`, {});
      setAvisoSincronizacion(`✓ Clasificación actualizada desde la RFFM (${resultado.filas} equipos).`);
      cargarClasificacion();
    } catch (err) {
      setAvisoSincronizacion(`✕ ${err.message}`);
    } finally {
      setSincronizando(false);
    }
  }

  async function guardar() {
    setGuardando(true);
    try {
      const filasNumeros = filas.map((f, i) => ({
        ...f,
        posicion: i + 1,
        pj: Number(f.pj) || 0, pg: Number(f.pg) || 0, pe: Number(f.pe) || 0, pp: Number(f.pp) || 0,
        gf: Number(f.gf) || 0, gc: Number(f.gc) || 0,
        tarjetasAmarillas: Number(f.tarjetasAmarillas) || 0, tarjetasRojas: Number(f.tarjetasRojas) || 0,
        puntos: Number(f.puntos) || 0,
      }));
      await api.put(`/competiciones/${competicionId}/clasificacion`, { filas: filasNumeros });
      setEditando(false);
      cargarClasificacion();
    } catch (err) {
      setError(err.message);
    } finally {
      setGuardando(false);
    }
  }

  const nEquipos = filas.length;
  const competicionActual = competiciones.find((c) => c.id === competicionId);
  const ultimaActualizacion = filas.reduce((max, f) => (f.actualizadoEn && (!max || f.actualizadoEn > max) ? f.actualizadoEn : max), null);

  return (
    <div className="pantalla-clasificacion">
      <CabeceraInforme titulo="Clasificación" subtitulo="Tabla completa de la liga/competición, equipo por equipo." />
      <div className="barra-migas"><Link to="/partidos-competicion">Competición</Link> / Clasificación</div>

      <div className="filtros-informe" style={{ display: 'flex', gap: 10, flexWrap: 'wrap', margin: '14px 0' }}>
        <select value={temporadaId} onChange={(e) => setTemporadaId(e.target.value)}>
          {temporadas.map((t) => <option key={t.id} value={t.id}>{t.nombre}</option>)}
        </select>
        <select value={equipoId} onChange={(e) => { setEquipoId(e.target.value); setParams({}); }}>
          <option value="">Elige un equipo…</option>
          {equipos.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}
        </select>
        {competiciones.length > 0 && (
          <select value={competicionId} onChange={(e) => { setCompeticionId(e.target.value); setParams({}); }}>
            {competiciones.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
          </select>
        )}
      </div>

      {error && <p className="error">{error}</p>}

      {!equipoId ? (
        <p className="nota">Elige primero un equipo para ver su competición.</p>
      ) : competiciones.length === 0 ? (
        <p className="nota">Este equipo todavía no tiene ninguna competición (liga/copa/torneo) dada de alta. Puedes crear una desde Partidos de competición → ⚙️ Gestionar competiciones.</p>
      ) : cargando ? (
        <p className="cargando">Cargando…</p>
      ) : (
        <div className="cls-seccion">
          <div className="cls-cabecera-tabla">
            <span>
              {competicionActual?.nombre} <span className="nota">· {nEquipos} equipos</span>
              {ultimaActualizacion && (
                <span className="nota"> · actualizado {new Date(ultimaActualizacion).toLocaleString('es-ES', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</span>
              )}
            </span>
            {puedeGestionar && (
              editando ? (
                <span style={{ display: 'flex', gap: 8 }}>
                  <button onClick={anadirFila} disabled={guardando}>+ Añadir equipo</button>
                  <button className="boton-primario" onClick={guardar} disabled={guardando}>{guardando ? 'Guardando…' : 'Guardar cambios'}</button>
                  <button onClick={() => { setEditando(false); cargarClasificacion(); }} disabled={guardando}>Cancelar</button>
                </span>
              ) : (
                <span style={{ display: 'flex', gap: 8 }}>
                  <button onClick={sincronizarAhora} disabled={sincronizando}>
                    {sincronizando ? 'Actualizando…' : '🔄 Actualizar desde RFFM'}
                  </button>
                  <button onClick={() => setEditando(true)}>✎ Editar a mano</button>
                </span>
              )
            )}
          </div>
          {avisoSincronizacion && <p className="nota" style={{ marginTop: 4 }}>{avisoSincronizacion}</p>}

          <div style={{ overflowX: 'auto' }}>
            <table className="cls-tabla">
              <thead>
                <tr>
                  <th>#</th><th>Equipo</th><th>PJ</th><th>PG</th><th>PE</th><th>PP</th><th>GF</th><th>GC</th><th>DG</th><th>🟨</th><th>🟥</th><th>Pts</th>
                  {editando && <th></th>}
                </tr>
              </thead>
              <tbody>
                {filas.map((f, i) => {
                  return (
                    <tr key={i} className={f.esNuestroEquipo ? 'cls-nuestro' : ''}>
                      <td style={f.color ? { boxShadow: `inset 3px 0 0 ${f.color}` } : undefined}>{i + 1}</td>
                      <td>
                        {editando ? (
                          <span style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                            <input value={f.equipoNombre} onChange={(e) => actualizarFila(i, 'equipoNombre', e.target.value)} placeholder="Nombre del equipo" style={{ width: 140 }} />
                            <label className="nota" style={{ display: 'flex', gap: 4, alignItems: 'center', fontWeight: 400 }}>
                              <input type="checkbox" checked={f.esNuestroEquipo} onChange={(e) => actualizarFila(i, 'esNuestroEquipo', e.target.checked)} /> nuestro
                            </label>
                          </span>
                        ) : (
                          <>{f.equipoNombre}{f.esNuestroEquipo ? ' ⭐' : ''}</>
                        )}
                      </td>
                      {['pj', 'pg', 'pe', 'pp', 'gf', 'gc'].map((campo) => (
                        <td key={campo}>
                          {editando ? (
                            <input type="number" value={f[campo]} onChange={(e) => actualizarFila(i, campo, e.target.value)} style={{ width: 44 }} />
                          ) : f[campo]}
                        </td>
                      ))}
                      <td>{(f.gf || 0) - (f.gc || 0)}</td>
                      {['tarjetasAmarillas', 'tarjetasRojas'].map((campo) => (
                        <td key={campo}>
                          {editando ? (
                            <input type="number" value={f[campo]} onChange={(e) => actualizarFila(i, campo, e.target.value)} style={{ width: 40 }} />
                          ) : f[campo]}
                        </td>
                      ))}
                      <td style={{ fontWeight: 700 }}>
                        {editando ? (
                          <input type="number" value={f.puntos} onChange={(e) => actualizarFila(i, 'puntos', e.target.value)} style={{ width: 44 }} />
                        ) : f.puntos}
                      </td>
                      {editando && <td><button className="boton-peligro" onClick={() => quitarFila(i)}>✕</button></td>}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {leyenda.length > 0 ? (
            <p className="nota cls-leyenda" style={{ marginTop: 10 }}>
              {leyenda.map((l) => (
                <span key={l.nombre} className="cls-leyenda-item">
                  <span className="cls-leyenda-muestra" style={{ background: l.color }} />
                  {l.nombre.toLowerCase()}
                </span>
              ))}
            </p>
          ) : (
            <p className="nota" style={{ marginTop: 10 }}>
              La RFFM todavía no ha marcado zonas de ascenso/descenso para esta competición (pasa en varias
              categorías a mitad de temporada) — en cuanto las publique se pintarán solas, sin tener que hacer nada.
            </p>
          )}
          <p className="nota" style={{ marginTop: 6 }}>
            Se actualiza sola desde la RFFM (igual que los resultados de Partidos de competición) cada vez que se
            sincroniza el calendario, o pulsando "🔄 Actualizar desde RFFM" aquí arriba. "✎ Editar a mano" se deja
            como respaldo, por si este equipo no tiene URL de RFFM guardada o la RFFM cambia de formato.
          </p>
        </div>
      )}
    </div>
  );
}
