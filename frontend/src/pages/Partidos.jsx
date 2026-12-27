// Partidos — sección propia dentro de Dirección deportiva (antes vivía
// dentro de la ficha de cada equipo, en Plantillas). Aquí se ven los
// partidos de todos los equipos de deporte de equipo (fútbol, baloncesto)
// a la vez, con un filtro opcional por equipo, se crean partidos nuevos,
// se importa el calendario desde la RFFM y se entra al Directo — que
// ahora es su propia pantalla completa (ver pages/Directo.jsx), ya no un
// desplegable dentro de la fila.
import { Fragment, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { CabeceraInforme, BotonInforme } from '../components/Informe';

const GESTION_DEPORTIVA = ['administrador', 'direccion_deportiva', 'coordinador'];

function inicialesRival(nombre) {
  return (nombre || '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 3)
    .map((p) => p[0])
    .join('')
    .toUpperCase() || '?';
}

// tipoDePartido: deriva amistoso/competición a partir de la competición
// enlazada (o su ausencia). Un partido sin competicion_id (amistoso
// suelto, el camino de siempre) o enlazado a una competición de tipo
// "amistoso" cuenta como amistoso; cualquier otra (liga/copa/torneo)
// cuenta como competición.
function tipoDePartido(p) {
  return (!p.competicionId || p.competicionTipo === 'amistoso') ? 'amistoso' : 'competicion';
}

const TEXTOS_FILTRO = {
  amistoso: {
    titulo: 'Amistosos',
    subtitulo: 'Solo los partidos amistosos, de todos los equipos.',
    miga: 'Competición / Amistosos',
    vacio: 'Todavía no hay amistosos registrados',
  },
  competicion: {
    titulo: 'Partidos de competición',
    subtitulo: 'Solo liga, copa y torneo, de todos los equipos.',
    miga: 'Competición / Partidos de competición',
    vacio: 'Todavía no hay partidos de competición registrados',
  },
};

export default function Partidos({ filtroTipo } = {}) {
  const { tieneRol } = useAuth();
  const puedeGestionar = tieneRol(...GESTION_DEPORTIVA);

  const [temporadas, setTemporadas] = useState([]);
  const [temporadaId, setTemporadaId] = useState('');
  const [equipos, setEquipos] = useState([]);
  const [equipoFiltroId, setEquipoFiltroId] = useState('');
  const [partidos, setPartidos] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');
  const [mostrarFormulario, setMostrarFormulario] = useState(false);
  const [mostrarImportar, setMostrarImportar] = useState(false);
  const [sincronizando, setSincronizando] = useState(false);
  const [resultadoSincronizacion, setResultadoSincronizacion] = useState(null);

  useEffect(() => {
    async function inicial() {
      try {
        const listaTemporadas = await api.get('/temporadas');
        setTemporadas(listaTemporadas);
        const principal = listaTemporadas.find((t) => t.esPrincipal) || listaTemporadas[0];
        if (principal) setTemporadaId(principal.id);
      } catch (err) {
        setError(err.message);
      }
    }
    inicial();
  }, []);

  useEffect(() => {
    if (!temporadaId) return;
    api.get(`/equipos?temporadaId=${temporadaId}&estado=activo`)
      .then((lista) => setEquipos(lista.filter((e) => e.deporteTipo === 'equipo')))
      .catch(() => {});
  }, [temporadaId]);

  async function cargarPartidos() {
    if (!temporadaId) return;
    setCargando(true);
    try {
      const parametros = new URLSearchParams({ temporadaId });
      if (equipoFiltroId) parametros.set('equipoId', equipoFiltroId);
      setPartidos(await api.get(`/partidos?${parametros.toString()}`));
      setError('');
    } catch (err) {
      setError(err.message);
    } finally {
      setCargando(false);
    }
  }

  useEffect(() => {
    cargarPartidos();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [temporadaId, equipoFiltroId]);

  async function crearPartido(equipoId, datos) {
    await api.post('/partidos', { ...datos, equipoId, temporadaId });
    setMostrarFormulario(false);
    cargarPartidos();
  }

  async function guardarResultado(partidoId, resultadoPropio, resultadoRival) {
    await api.put(`/partidos/${partidoId}`, { resultadoPropio, resultadoRival });
    cargarPartidos();
  }

  // Edición completa de un partido (fecha, hora, rival, competición,
  // resultado y notas del entrenador), sin pasar por el Directo — vale
  // tanto para meter los datos directamente como para corregir un
  // partido que ya se jugó con el Directo.
  async function guardarEdicionPartido(partidoId, datos) {
    await api.put(`/partidos/${partidoId}`, datos);
    cargarPartidos();
  }

  async function eliminarPartido(partidoId) {
    if (!confirm('¿Eliminar este partido?')) return;
    await api.delete(`/partidos/${partidoId}`);
    cargarPartidos();
  }

  // Relanza la importación de todos los equipos que ya tienen una URL de
  // RFFM guardada, de golpe (los resultados también se refrescan solos en
  // segundo plano cada pocas horas, esto es solo para no tener que
  // esperar si se quiere ver algo actualizado ya).
  async function sincronizarTodos() {
    setSincronizando(true);
    setResultadoSincronizacion(null);
    try {
      const r = await api.post('/partidos/sincronizar-todos', {});
      setResultadoSincronizacion(r.resultados);
      cargarPartidos();
    } catch (err) {
      setError(err.message);
    } finally {
      setSincronizando(false);
    }
  }

  const textos = filtroTipo ? TEXTOS_FILTRO[filtroTipo] : null;
  const partidosFiltrados = filtroTipo ? partidos.filter((p) => tipoDePartido(p) === filtroTipo) : partidos;

  return (
    <div className="pantalla-partidos">
      <CabeceraInforme titulo={textos ? `Informe de ${textos.titulo.toLowerCase()}` : 'Informe de partidos'} />
      <div className="barra-migas">{textos ? textos.miga : 'Competición / Calendario total'}</div>
      <div className="cabecera">
        <div>
          <h1>{textos ? textos.titulo : 'Calendario total'}</h1>
          <p className="subtitulo">
            {textos ? textos.subtitulo : 'Calendario, resultados y directo de todos los equipos de deporte de equipo.'}
          </p>
        </div>
        <div className="acciones-fila">
          <BotonInforme titulo="partidos" />
        </div>
      </div>

      <div className="barra-filtros" style={{ marginBottom: 16 }}>
        <select value={temporadaId} onChange={(e) => setTemporadaId(e.target.value)}>
          {temporadas.map((t) => <option key={t.id} value={t.id}>{t.nombre}</option>)}
        </select>
        <select value={equipoFiltroId} onChange={(e) => setEquipoFiltroId(e.target.value)}>
          <option value="">Todos los equipos</option>
          {equipos.map((eq) => <option key={eq.id} value={eq.id}>{eq.nombre} — {eq.deporteNombre}</option>)}
        </select>
        {puedeGestionar && filtroTipo === 'competicion' && (
          <Link to="/competiciones" className="boton-outline-dorado" style={{ textDecoration: 'none' }}>
            ⚙️ Gestionar competiciones
          </Link>
        )}
        {puedeGestionar && (
          <>
            <button onClick={() => setMostrarFormulario((v) => !v)}>
              {mostrarFormulario ? 'Cancelar' : '+ Nuevo partido'}
            </button>
            <button onClick={() => setMostrarImportar((v) => !v)}>
              {mostrarImportar ? 'Cancelar' : '🌐 Importar calendario (RFFM)'}
            </button>
            <button onClick={sincronizarTodos} disabled={sincronizando}>
              {sincronizando ? 'Actualizando…' : '🔄 Actualizar todos los calendarios'}
            </button>
          </>
        )}
      </div>

      {error && <p className="error">{error}</p>}

      {resultadoSincronizacion && (
        <div className="nota" style={{ background: 'var(--color-superficie-alt)', padding: 10, borderRadius: 8, marginBottom: 16 }}>
          <p style={{ margin: 0 }}>
            {resultadoSincronizacion.length === 0
              ? 'Ningún equipo tiene todavía una URL de RFFM guardada (impórtala una vez desde "Importar calendario" y a partir de ahí ya se actualiza sola).'
              : `Sincronizados ${resultadoSincronizacion.length} equipo(s) con calendario de RFFM.`}
          </p>
          <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
            {resultadoSincronizacion.map((r) => (
              <li key={r.equipoId} className={r.ok ? '' : 'texto-peligro'}>
                {r.equipoNombre}: {r.ok
                  ? `${r.partidosCreados} nuevos · ${r.partidosActualizados} actualizados${r.partidosEliminados > 0 ? ` · ${r.partidosEliminados} eliminados` : ''}`
                    + (r.clasificacionActualizada ? ' · clasificación al día' : ` · clasificación: ${r.clasificacionError}`)
                  : r.error}
              </li>
            ))}
          </ul>
        </div>
      )}

      {mostrarFormulario && (
        <FormularioPartido equipos={equipos} equipoInicialId={equipoFiltroId} onCrear={crearPartido} />
      )}
      {mostrarImportar && (
        <ImportarCalendarioRFFM equipos={equipos} equipoInicialId={equipoFiltroId} temporadaId={temporadaId} onImportado={cargarPartidos} />
      )}

      {cargando ? (
        <p className="cargando">Cargando…</p>
      ) : equipos.length === 0 ? (
        <p className="nota">No tienes equipos de deporte de equipo asignados esta temporada.</p>
      ) : partidosFiltrados.length === 0 ? (
        <p className="nota">{textos ? textos.vacio : 'Todavía no hay partidos registrados'}{equipoFiltroId ? ' para este equipo' : ''}.</p>
      ) : (
        <div className="tabla-partidos">
          {partidosFiltrados.map((p) => (
            <FilaPartidoLista
              key={p.id}
              partido={p}
              puedeGestionar={puedeGestionar}
              onGuardarResultado={(propio, rival) => guardarResultado(p.id, propio, rival)}
              onGuardarEdicion={(datos) => guardarEdicionPartido(p.id, datos)}
              onEliminar={() => eliminarPartido(p.id)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function FilaPartidoLista({ partido: p, puedeGestionar, onGuardarResultado, onGuardarEdicion, onEliminar }) {
  const [editando, setEditando] = useState(false);
  const [editandoCompleto, setEditandoCompleto] = useState(false);
  const [propio, setPropio] = useState(p.resultadoPropio ?? '');
  const [rival, setRival] = useState(p.resultadoRival ?? '');

  function guardar() {
    if (propio === '' || rival === '') return;
    onGuardarResultado(Number(propio), Number(rival));
    setEditando(false);
  }

  const estado = p.enDirecto ? 'directo' : p.jugado ? 'finalizado' : 'programado';

  return (
    <>
      <div className="fila-partido-lista">
        {p.escudoRival ? (
          <img src={p.escudoRival} alt="" className="escudo-mini-club" style={{ objectFit: 'cover' }} />
        ) : (
          <span className="escudo-mini-club">{inicialesRival(p.rival)}</span>
        )}
        <div className="info-fila-partido">
          <div style={{ fontWeight: 600 }}>
            {p.equipoNombre ? <span className="equipo-del-partido">{p.equipoNombre} · </span> : null}
            vs {p.rival}
          </div>
          <div className="nota" style={{ marginTop: 2 }}>
            {p.fecha?.slice(0, 10)}{p.hora ? ` · ${p.hora.slice(0, 5)}` : ''}
            {(p.competicionNombre || p.competicion) ? ` — ${p.competicionNombre || p.competicion}` : ''}
            {p.jornada ? ` · Jornada ${p.jornada}` : ''}
          </div>
          {p.notas && <div className="nota" style={{ marginTop: 2, fontStyle: 'italic' }}>📝 {p.notas}</div>}
        </div>
        <span className={`badge-partido ${estado === 'directo' ? 'badge-directo-en-vivo' : estado === 'finalizado' ? 'badge-finalizado' : 'badge-programado'}`}>
          {estado === 'directo' ? '● EN DIRECTO' : estado === 'finalizado' ? 'Finalizado' : 'Programado'}
        </span>
        {editando ? (
          <span style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}>
            <input type="number" min="0" style={{ maxWidth: 56 }} value={propio} onChange={(e) => setPropio(e.target.value)} onBlur={guardar} />
            -
            <input type="number" min="0" style={{ maxWidth: 56 }} value={rival} onChange={(e) => setRival(e.target.value)} onBlur={guardar} />
          </span>
        ) : (
          <span
            className="resultado-fila-partido"
            onClick={() => puedeGestionar && setEditando(true)}
            style={{ cursor: puedeGestionar ? 'pointer' : 'default' }}
            title={puedeGestionar ? 'Editar resultado' : ''}
          >
            {p.jugado || p.enDirecto ? `${p.resultadoPropio ?? 0} - ${p.resultadoRival ?? 0}` : '—'}
          </span>
        )}
        <div className="acciones-fila">
          <Link to={`/partidos/${p.id}/directo`} className="boton-ver-directo">
            ▶ {estado === 'directo' ? 'Ver directo' : estado === 'finalizado' ? 'Resumen' : 'Directo'}
          </Link>
          <Link to={`/partidos/${p.id}/informe`} className="boton-outline-dorado" style={{ textDecoration: 'none' }}>
            📄 Informe
          </Link>
          {puedeGestionar && (
            <button onClick={() => setEditandoCompleto((v) => !v)}>
              {editandoCompleto ? 'Cerrar' : '✎ Editar datos'}
            </button>
          )}
          {puedeGestionar && <button className="boton-peligro" onClick={onEliminar}>Eliminar</button>}
        </div>
      </div>
      {editandoCompleto && (
        <FormularioEditarPartido
          partido={p}
          onGuardar={async (datos) => { await onGuardarEdicion(datos); setEditandoCompleto(false); }}
          onCancelar={() => setEditandoCompleto(false)}
        />
      )}
    </>
  );
}

// Desplegable de competición de un equipo/temporada, con la opción de
// crear una nueva sin salir del formulario (para corregir sobre la
// marcha un partido mal clasificado - p.ej. uno que la RFFM trae dentro
// del calendario de la liga pero que en realidad es de Copa: antes no
// había forma de arreglarlo más que yendo a "⚙️ Gestionar competiciones"
// aparte). Se usa tanto al crear un partido a mano como al editar
// cualquiera, recién importado de la RFFM o metido a mano, de ahora o de
// hace tiempo.
function SelectorCompeticion({ equipoId, temporadaId, value, onChange }) {
  const [competiciones, setCompeticiones] = useState([]);
  const [creandoNueva, setCreandoNueva] = useState(false);
  const [nombreNueva, setNombreNueva] = useState('');
  const [tipoNueva, setTipoNueva] = useState('liga');
  const [creando, setCreando] = useState(false);
  const [error, setError] = useState('');

  async function cargar() {
    if (!equipoId || !temporadaId) { setCompeticiones([]); return; }
    try {
      setCompeticiones(await api.get(`/competiciones?equipoId=${equipoId}&temporadaId=${temporadaId}`));
    } catch { /* se deja la lista vacía, no es crítico */ }
  }

  useEffect(() => {
    cargar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [equipoId, temporadaId]);

  function manejarCambio(idSeleccionado) {
    if (idSeleccionado === '__nueva__') { setCreandoNueva(true); return; }
    onChange(idSeleccionado || null);
  }

  async function crearCompeticion() {
    if (!nombreNueva.trim()) return;
    setCreando(true);
    setError('');
    try {
      const { id } = await api.post('/competiciones', { equipoId, temporadaId, nombre: nombreNueva.trim(), tipo: tipoNueva });
      await cargar();
      onChange(id);
      setCreandoNueva(false);
      setNombreNueva('');
    } catch (err) {
      setError(err.message);
    } finally {
      setCreando(false);
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <select
        value={creandoNueva ? '__nueva__' : (value || '')}
        onChange={(e) => manejarCambio(e.target.value)}
        disabled={!equipoId || !temporadaId}
      >
        <option value="">Amistoso (sin competición)</option>
        {competiciones.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
        <option value="__nueva__">+ Crear competición nueva…</option>
      </select>
      {creandoNueva && (
        <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
          <input
            placeholder='Nombre (ej. "COPA AFICIONADOS")'
            value={nombreNueva}
            onChange={(e) => setNombreNueva(e.target.value)}
            style={{ flex: 2, minWidth: 160 }}
          />
          <select value={tipoNueva} onChange={(e) => setTipoNueva(e.target.value)}>
            <option value="liga">Liga</option>
            <option value="copa">Copa</option>
            <option value="torneo">Torneo</option>
            <option value="amistoso">Amistoso</option>
          </select>
          <button type="button" onClick={crearCompeticion} disabled={creando || !nombreNueva.trim()}>
            {creando ? 'Creando…' : 'Crear'}
          </button>
          <button type="button" onClick={() => setCreandoNueva(false)} disabled={creando}>Cancelar</button>
        </div>
      )}
      {error && <p className="error" style={{ margin: 0 }}>{error}</p>}
    </div>
  );
}

// Edición completa de los datos de un partido — fecha, hora, rival,
// local/visitante, competición, jornada, resultado y notas del
// entrenador — sin pasar por el Directo. Sirve tanto para meter los datos
// directamente (partido que no se ha jugado en directo) como para
// corregir cualquier dato después de haber usado el Directo: el backend
// (PUT /api/partidos/:id) no distingue el origen, siempre se puede editar.
function FormularioEditarPartido({ partido: p, onGuardar, onCancelar }) {
  const [fecha, setFecha] = useState(p.fecha?.slice(0, 10) || '');
  const [hora, setHora] = useState(p.hora?.slice(0, 5) || '');
  const [rival, setRival] = useState(p.rival || '');
  const [localVisitante, setLocalVisitante] = useState(p.localVisitante || 'local');
  const [competicion, setCompeticion] = useState(p.competicion || '');
  const [competicionId, setCompeticionId] = useState(p.competicionId || null);
  const [jornada, setJornada] = useState(p.jornada || '');
  const [resultadoPropio, setResultadoPropio] = useState(p.resultadoPropio ?? '');
  const [resultadoRival, setResultadoRival] = useState(p.resultadoRival ?? '');
  const [notas, setNotas] = useState(p.notas || '');
  const [sede, setSede] = useState(p.sede || '');
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');

  async function manejarEnvio(evento) {
    evento.preventDefault();
    setError('');
    setEnviando(true);
    try {
      await onGuardar({
        fecha: fecha || undefined,
        hora: hora || null,
        rival: rival || undefined,
        localVisitante,
        competicion: competicion || null,
        competicionId: competicionId || null,
        jornada: jornada || null,
        resultadoPropio: resultadoPropio !== '' ? Number(resultadoPropio) : null,
        resultadoRival: resultadoRival !== '' ? Number(resultadoRival) : null,
        notas: notas || null,
        sede: sede || null,
      });
    } catch (err) {
      setError(err.message);
      setEnviando(false);
    }
  }

  return (
    <form className="tarjeta formulario-usuario" onSubmit={manejarEnvio} style={{ maxWidth: 680, margin: '0 0 16px' }}>
      <div className="barra-filtros">
        <input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} required />
        <input type="time" value={hora} onChange={(e) => setHora(e.target.value)} placeholder="Hora (opcional)" />
        <input placeholder="Rival" value={rival} onChange={(e) => setRival(e.target.value)} required />
        <select value={localVisitante} onChange={(e) => setLocalVisitante(e.target.value)}>
          <option value="local">Local</option>
          <option value="visitante">Visitante</option>
        </select>
      </div>
      <label>
        Competición
        <SelectorCompeticion
          equipoId={p.equipoId}
          temporadaId={p.temporadaId}
          value={competicionId}
          onChange={setCompeticionId}
        />
      </label>
      <div className="barra-filtros">
        <input
          placeholder="Texto libre de competición (solo si no has elegido ninguna arriba)"
          value={competicion}
          onChange={(e) => setCompeticion(e.target.value)}
          style={{ flex: 2 }}
        />
        <input placeholder="Jornada (opcional)" value={jornada} onChange={(e) => setJornada(e.target.value)} style={{ maxWidth: 120 }} />
      </div>
      <label>
        Lugar y dirección (se usa en los carteles de Redes sociales — en los partidos con enlace RFFM se
        autorrellena con el recinto que da la federación; puedes completarlo con la calle)
        <input placeholder="Ej: Nuevo Baztán - Campo Municipal, C/ Mayor 1" value={sede} onChange={(e) => setSede(e.target.value)} />
      </label>
      <label>
        Resultado (déjalo en blanco si todavía no se ha jugado)
        <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center', marginTop: 4 }}>
          <input type="number" min="0" style={{ maxWidth: 70 }} value={resultadoPropio} onChange={(e) => setResultadoPropio(e.target.value)} placeholder="Nosotros" />
          -
          <input type="number" min="0" style={{ maxWidth: 70 }} value={resultadoRival} onChange={(e) => setResultadoRival(e.target.value)} placeholder="Rival" />
        </span>
      </label>
      <label>
        Notas para el entrenador
        <textarea
          value={notas}
          onChange={(e) => setNotas(e.target.value)}
          rows={3}
          placeholder="Observaciones sobre el partido, el rival, decisiones tácticas…"
        />
      </label>
      {error && <p className="error">{error}</p>}
      <div className="acciones-fila">
        <button type="submit" disabled={enviando}>{enviando ? 'Guardando…' : 'Guardar cambios'}</button>
        <button type="button" onClick={onCancelar} disabled={enviando}>Cancelar</button>
      </div>
    </form>
  );
}

function FormularioPartido({ equipos, equipoInicialId, onCrear }) {
  const [equipoId, setEquipoId] = useState(equipoInicialId || equipos[0]?.id || '');
  const [fecha, setFecha] = useState(new Date().toISOString().slice(0, 10));
  const [rival, setRival] = useState('');
  const [localVisitante, setLocalVisitante] = useState('local');
  const [sede, setSede] = useState('');
  const [competicionId, setCompeticionId] = useState('');
  const [temporadaVigente, setTemporadaVigente] = useState(null);
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);

  // Si es en casa, se sugiere "Nuevo Baztán" solo (se puede cambiar); si
  // es fuera, se deja en blanco porque no hay forma de saberlo solo por
  // el nombre del rival - lo rellena quien dé de alta el partido.
  useEffect(() => {
    if (localVisitante === 'local' && !sede) setSede('Nuevo Baztán');
    if (localVisitante === 'visitante' && sede === 'Nuevo Baztán') setSede('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [localVisitante]);

  useEffect(() => {
    if (!equipoInicialId) return;
    setEquipoId(equipoInicialId);
  }, [equipoInicialId]);

  useEffect(() => {
    if (!equipoId) return;
    api.get(`/equipos/${equipoId}`).then((eq) => setTemporadaVigente(eq.temporadaId)).catch(() => {});
  }, [equipoId]);

  async function manejarEnvio(evento) {
    evento.preventDefault();
    if (!equipoId || !fecha || !rival) return;
    setError('');
    setEnviando(true);
    try {
      await onCrear(equipoId, { fecha, rival, localVisitante, sede: sede || null, competicionId: competicionId || undefined });
      setRival('');
    } catch (err) {
      setError(err.message);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <form className="tarjeta formulario-usuario" onSubmit={manejarEnvio} style={{ maxWidth: 620, marginBottom: 16 }}>
      <label>
        Equipo
        <select value={equipoId} onChange={(e) => setEquipoId(e.target.value)} required>
          <option value="">Selecciona un equipo…</option>
          {equipos.map((eq) => <option key={eq.id} value={eq.id}>{eq.nombre} — {eq.deporteNombre}</option>)}
        </select>
      </label>
      <div className="barra-filtros">
        <input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} required />
        <input placeholder="Rival" value={rival} onChange={(e) => setRival(e.target.value)} required />
        <select value={localVisitante} onChange={(e) => setLocalVisitante(e.target.value)}>
          <option value="local">Local</option>
          <option value="visitante">Visitante</option>
        </select>
      </div>
      <div className="barra-filtros" style={{ alignItems: 'flex-start' }}>
        <div style={{ flex: 1 }}>
          <SelectorCompeticion
            equipoId={equipoId}
            temporadaId={temporadaVigente}
            value={competicionId}
            onChange={setCompeticionId}
          />
        </div>
        <input placeholder="Lugar y dirección (opcional)" value={sede} onChange={(e) => setSede(e.target.value)} style={{ flex: 1 }} />
      </div>
      <button type="submit" disabled={enviando || !equipoId}>{enviando ? 'Creando…' : 'Crear partido'}</button>
      {error && <p className="error">{error}</p>}
    </form>
  );
}

function ImportarCalendarioRFFM({ equipos, equipoInicialId, temporadaId, onImportado }) {
  const [equipoId, setEquipoId] = useState(equipoInicialId || equipos[0]?.id || '');
  const [equipo, setEquipo] = useState(null);
  const [nombreClub, setNombreClub] = useState('');
  const [url, setUrl] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');
  const [resultado, setResultado] = useState(null);

  useEffect(() => {
    if (equipoInicialId) setEquipoId(equipoInicialId);
  }, [equipoInicialId]);

  useEffect(() => {
    if (!equipoId) { setEquipo(null); return; }
    api.get(`/equipos/${equipoId}`).then((eq) => {
      setEquipo(eq);
      setNombreClub(eq.nombreClubCompeticion || '');
      setUrl(eq.calendarioExternoUrl || '');
    }).catch(() => {});
  }, [equipoId]);

  async function manejarEnvio(evento) {
    evento.preventDefault();
    if (!equipoId || !url.trim()) return;
    setError('');
    setResultado(null);
    setEnviando(true);
    try {
      if (nombreClub.trim() !== (equipo?.nombreClubCompeticion || '')) {
        await api.put(`/equipos/${equipoId}`, { nombreClubCompeticion: nombreClub.trim() });
      }
      const equipoTemporadaId = equipo?.temporadaId || temporadaId;
      const r = await api.post('/partidos/importar-calendario', { equipoId, temporadaId: equipoTemporadaId, url: url.trim() });
      setResultado(r);
      onImportado?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <form className="tarjeta formulario-usuario" onSubmit={manejarEnvio} style={{ maxWidth: 620, marginBottom: 16 }}>
      <p className="nota">
        Pega el enlace del calendario de un equipo en la web de la RFFM (competicion/calendario?...) y se
        crearán/actualizarán automáticamente sus partidos, con fecha, rival y escudo si la RFFM lo trae.
        Importante: en rffm.es, dentro de "Calendario", primero elige Temporada, Tipo de juego, Competición
        y Grupo y pulsa "BUSCAR" — solo entonces la URL de la barra de direcciones lleva los partidos (termina
        en algo como "?temporada=...&amp;tipojuego=...&amp;competicion=...&amp;grupo=..."). El enlace genérico de
        "Calendario" sin esos datos rellenados no sirve.
      </p>
      <label>
        Equipo
        <select value={equipoId} onChange={(e) => setEquipoId(e.target.value)} required>
          <option value="">Selecciona un equipo…</option>
          {equipos.map((eq) => <option key={eq.id} value={eq.id}>{eq.nombre} — {eq.deporteNombre}</option>)}
        </select>
      </label>
      <label>
        Nombre del club en la RFFM
        <input
          value={nombreClub}
          onChange={(e) => setNombreClub(e.target.value)}
          placeholder='Ej: "AD Nuevo Baztán" (tal y como aparece en la RFFM)'
          required
        />
      </label>
      <label>
        Enlace del calendario (rffm.es)
        <input
          type="url"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="https://www.rffm.es/competicion/calendario?..."
          required
        />
      </label>
      {error && <p className="error">{error}</p>}
      {resultado && (
        <div className="nota" style={{ background: 'var(--color-superficie-alt)', padding: 10, borderRadius: 8 }}>
          <p style={{ margin: 0 }}>
            {resultado.totalEncontrados} partidos encontrados · {resultado.partidosCreados} nuevos
            {' '}· {resultado.partidosActualizados} actualizados
            {resultado.partidosIgnorados > 0 && ` · ${resultado.partidosIgnorados} no se han podido interpretar`}
            {resultado.partidosEliminados > 0 && ` · ${resultado.partidosEliminados} eliminados (sobraban de una importación anterior)`}
          </p>
          {resultado.rivalesSinReconocer?.length > 0 && (
            <p style={{ margin: '6px 0 0' }} className="texto-peligro">
              No se ha podido identificar quién es el rival en: {resultado.rivalesSinReconocer.join(', ')}.
              Revisa que "Nombre del club en la RFFM" esté escrito tal cual aparece allí.
            </p>
          )}
          <p style={{ margin: '6px 0 0' }}>
            {resultado.clasificacionActualizada
              ? `✓ Clasificación actualizada también (${resultado.clasificacionFilas} equipos) — se puede ver en Clasificación.`
              : `La clasificación no se ha podido actualizar: ${resultado.clasificacionError}`}
          </p>
        </div>
      )}
      <button type="submit" disabled={enviando || !equipoId}>{enviando ? 'Importando…' : 'Importar calendario'}</button>
    </form>
  );
}
