// Informe de partido — informe visual de un partido concreto, en el
// mismo estilo que la ficha de jugador: convocatoria (hasta 25, titular/
// suplente/no convocado + motivo), la estructura/formación usada con el
// campo visual, valoración 1-10 por jugador, goles y tarjetas (que son
// los mismos eventos que ya usa el Directo — entran aquí en las
// estadísticas del jugador sin nada nuevo) y el análisis del entrenador
// (puntos destacados, a mejorar y observaciones).
//
// Pensado para rellenarse DESPUÉS del partido (se haya usado el Directo
// o no): no depende de que el partido esté "en directo" ni de ningún
// cronómetro.
import { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { api } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { CabeceraInforme, BotonInforme } from '../components/Informe';

const GESTION_DEPORTIVA = ['administrador', 'direccion_deportiva', 'coordinador'];

const MOTIVOS = {
  lesion: 'Lesión',
  sancion: 'Sancionado',
  enfermo: 'Enfermo',
  decision_tecnica: 'Decisión técnica',
  otro: 'Otro motivo',
};

const FORMACIONES = {
  7: ['3-2-1', '2-3-1', '3-1-2', '2-2-2', '1-3-2', '3-3'],
  8: ['3-3-1', '3-2-2', '2-3-2', '3-1-3', '2-4-1', '4-2-1'],
  11: ['4-4-2', '4-3-3', '4-2-3-1', '4-5-1', '3-5-2', '3-4-3', '5-3-2', '5-4-1', '4-1-4-1', '3-4-1-2'],
};

function lineasDeFormacion(f) {
  return f.split('-').map(Number);
}

// Calcula la posición (en % del campo) de cada puesto de una formación,
// portero incluido como primera línea. No depende de qué jugador va en
// cada puesto — solo de la forma de la formación.
function posicionesSlots(formacion) {
  const lineas = [1, ...lineasDeFormacion(formacion)];
  const n = lineas.length;
  const posiciones = [];
  lineas.forEach((k, i) => {
    const y = n === 1 ? 90 : 90 - (i * (90 - 12)) / (n - 1);
    for (let j = 0; j < k; j++) {
      const x = k === 1 ? 50 : 16 + (j * (84 - 16)) / (k - 1);
      posiciones.push({ x, y });
    }
  });
  return posiciones;
}

function claseValoracion(v) {
  if (!v) return '';
  if (v >= 7) return 'alta';
  if (v >= 5) return 'media';
  return 'baja';
}

export default function InformePartido() {
  const { id } = useParams();
  const { tieneRol } = useAuth();
  const puedeGestionar = tieneRol(...GESTION_DEPORTIVA);

  const [partido, setPartido] = useState(null);
  const [roster, setRoster] = useState([]);
  const [alineacion, setAlineacion] = useState([]);
  const [noConvocados, setNoConvocados] = useState([]);
  const [eventos, setEventos] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');

  async function cargarTodo() {
    setCargando(true);
    try {
      const p = await api.get(`/partidos/${id}`);
      const [equipo, conv, noConv, evs] = await Promise.all([
        api.get(`/equipos/${p.equipoId}`),
        api.get(`/partidos/${id}/alineacion`),
        api.get(`/partidos/${id}/no-convocados`),
        api.get(`/partidos/${id}/eventos`),
      ]);
      setPartido(p);
      setRoster(equipo.deportistas || []);
      setAlineacion(conv);
      setNoConvocados(noConv);
      setEventos(evs);
      setError('');
    } catch (err) {
      setError(err.message);
    } finally {
      setCargando(false);
    }
  }

  useEffect(() => {
    cargarTodo();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  async function recargarPartidoYEventos() {
    const [p, evs] = await Promise.all([api.get(`/partidos/${id}`), api.get(`/partidos/${id}/eventos`)]);
    setPartido(p);
    setEventos(evs);
  }

  // --- Estado unificado por jugador (roster + convocatoria + no convocados) ---
  const jugadores = roster
    .filter((r) => !r.inactivo)
    .map((r) => {
      const conv = alineacion.find((a) => a.deportistaId === r.id);
      const noConv = noConvocados.find((n) => n.deportistaId === r.id);
      let estado = null;
      if (conv) estado = conv.titular ? 'titular' : 'suplente';
      else if (noConv) estado = 'no_convocado';
      return {
        deportistaId: r.id,
        dorsal: r.dorsal,
        nombre: r.nombre,
        apellidos: r.apellidos,
        estado,
        motivo: noConv?.motivo || 'decision_tecnica',
        motivoTexto: noConv?.motivoTexto || '',
        valoracion: conv?.valoracion ?? null,
        minutosJugados: conv?.minutosJugados ?? null,
        minutosManual: conv?.minutosManual ?? false,
        goles: eventos.filter((e) => e.deportistaId === r.id && e.tipo === 'gol_propio').length,
        amarillas: eventos.filter((e) => e.deportistaId === r.id && e.tipo === 'tarjeta_amarilla_propio').length,
        rojas: eventos.filter((e) => e.deportistaId === r.id && e.tipo === 'tarjeta_roja_propio').length,
      };
    })
    .sort((a, b) => (a.dorsal ?? 999) - (b.dorsal ?? 999));

  const titulares = jugadores.filter((j) => j.estado === 'titular');
  const suplentes = jugadores.filter((j) => j.estado === 'suplente');
  const noConvocadosLista = jugadores.filter((j) => j.estado === 'no_convocado');
  const formato = partido?.formatoJugadores || 11;
  const formacion = partido?.formacion || FORMACIONES[formato][0];

  // --- Guardar convocatoria (estado T/S/N) --------------------------------
  async function cambiarEstado(deportistaId, nuevoEstado) {
    const actual = jugadores.find((j) => j.deportistaId === deportistaId);
    const dorsal = roster.find((r) => r.id === deportistaId)?.dorsal || null;

    // Recalcula las dos listas completas a partir del nuevo estado
    // deseado (los endpoints de convocatoria/no-convocados sustituyen la
    // lista entera cada vez).
    const convocadosNuevos = jugadores
      .map((j) => (j.deportistaId === deportistaId ? { ...j, estado: nuevoEstado } : j))
      .filter((j) => j.estado === 'titular' || j.estado === 'suplente')
      .map((j) => ({ deportistaId: j.deportistaId, dorsal: roster.find((r) => r.id === j.deportistaId)?.dorsal || null, titular: j.estado === 'titular' }));

    const noConvocadosNuevos = jugadores
      .map((j) => (j.deportistaId === deportistaId ? { ...j, estado: nuevoEstado, motivo: actual?.motivo || 'decision_tecnica' } : j))
      .filter((j) => j.estado === 'no_convocado')
      .map((j) => ({ deportistaId: j.deportistaId, motivo: j.motivo, motivoTexto: j.motivoTexto }));

    try {
      await Promise.all([
        api.put(`/partidos/${id}/alineacion`, { convocados: convocadosNuevos }),
        api.put(`/partidos/${id}/no-convocados`, { noConvocados: noConvocadosNuevos }),
      ]);
      const [conv, noConv] = await Promise.all([
        api.get(`/partidos/${id}/alineacion`),
        api.get(`/partidos/${id}/no-convocados`),
      ]);
      setAlineacion(conv);
      setNoConvocados(noConv);
    } catch (err) {
      setError(err.message);
    }
  }

  async function cambiarMotivo(deportistaId, motivo) {
    const noConvocadosNuevos = noConvocadosLista
      .map((j) => (j.deportistaId === deportistaId ? { ...j, motivo } : j))
      .map((j) => ({ deportistaId: j.deportistaId, motivo: j.motivo, motivoTexto: j.motivoTexto }));
    try {
      await api.put(`/partidos/${id}/no-convocados`, { noConvocados: noConvocadosNuevos });
      setNoConvocados(await api.get(`/partidos/${id}/no-convocados`));
    } catch (err) {
      setError(err.message);
    }
  }

  // --- Formación y campo ---------------------------------------------------
  async function guardarFormacion(nuevoFormato, nuevaFormacion, nuevosSlots) {
    try {
      await api.put(`/partidos/${id}/formacion`, {
        formatoJugadores: nuevoFormato,
        formacion: nuevaFormacion,
        alineacionSlots: nuevosSlots,
      });
      setPartido(await api.get(`/partidos/${id}`));
    } catch (err) {
      setError(err.message);
    }
  }

  function slotsActuales() {
    const guardados = Array.isArray(partido?.alineacionSlots) ? partido.alineacionSlots : [];
    const numSlots = posicionesSlots(formacion).length;
    if (guardados.length === numSlots) return guardados;
    // Si no hay slots guardados (o la formación cambió de tamaño), se
    // genera un reparto inicial con los titulares actuales, por dorsal.
    const nuevos = titulares.slice(0, numSlots).map((j) => j.deportistaId);
    while (nuevos.length < numSlots) nuevos.push(null);
    return nuevos;
  }

  function cambiarFormato(nuevoFormato) {
    guardarFormacion(nuevoFormato, FORMACIONES[nuevoFormato][0], []);
  }

  function cambiarFormacion(nuevaFormacion) {
    guardarFormacion(formato, nuevaFormacion, []);
  }

  function asignarSlot(indice, deportistaId) {
    const slots = [...slotsActuales()];
    const otroIndice = slots.indexOf(deportistaId);
    if (otroIndice !== -1 && otroIndice !== indice) slots[otroIndice] = slots[indice];
    slots[indice] = deportistaId;
    guardarFormacion(formato, formacion, slots);
  }

  // --- Valoración ------------------------------------------------------
  async function guardarValoracion(deportistaId, valoracion) {
    try {
      await api.put(`/partidos/${id}/valoraciones`, { valoraciones: [{ deportistaId, valoracion }] });
      setAlineacion(await api.get(`/partidos/${id}/alineacion`));
    } catch (err) {
      setError(err.message);
    }
  }

  // --- Minutos jugados (se sugieren solos según sea titular/suplente; se
  // corrigen aquí a mano si alguien entró o salió a mitad de partido) -----
  async function guardarMinutos(deportistaId, valoracionActual, minutosJugados) {
    try {
      await api.put(`/partidos/${id}/valoraciones`, { valoraciones: [{ deportistaId, valoracion: valoracionActual, minutosJugados }] });
      setAlineacion(await api.get(`/partidos/${id}/alineacion`));
    } catch (err) {
      setError(err.message);
    }
  }

  // --- Goles y tarjetas (reutiliza los eventos del Directo) ------------
  async function agregarEvento(tipo, deportistaId) {
    try {
      await api.post(`/partidos/${id}/eventos`, { tipo, deportistaId });
      await recargarPartidoYEventos();
    } catch (err) {
      setError(err.message);
    }
  }

  async function quitarEvento(tipo, deportistaId) {
    const evento = eventos.find((e) => e.deportistaId === deportistaId && e.tipo === tipo);
    if (!evento) return;
    try {
      await api.delete(`/partidos/eventos/${evento.id}`);
      await recargarPartidoYEventos();
    } catch (err) {
      setError(err.message);
    }
  }

  // --- Análisis del partido ---------------------------------------------
  async function guardarAnalisis(campo, valor) {
    try {
      await api.put(`/partidos/${id}/analisis`, {
        puntosDestacados: campo === 'puntosDestacados' ? valor : partido.puntosDestacados,
        puntosMejorar: campo === 'puntosMejorar' ? valor : partido.puntosMejorar,
        observacionesEntrenador: campo === 'observacionesEntrenador' ? valor : partido.observacionesEntrenador,
      });
    } catch (err) {
      setError(err.message);
    }
  }

  if (cargando) return <p className="cargando">Cargando…</p>;
  if (error && !partido) return <p className="error">{error}</p>;
  if (!partido) return null;

  const slots = slotsActuales();
  const posiciones = posicionesSlots(formacion);

  return (
    <div className="pantalla-informe-partido infp-shell">
      <CabeceraInforme titulo={`Informe de partido vs ${partido.rival}`} />
      <div className="barra-migas">
        <Link to="/partidos-competicion">Competición</Link> / Informe de partido
      </div>
      {error && <p className="error">{error}</p>}

      <div className="infp-cabecera-partido">
        <div>
          <small style={{ color: 'var(--color-primario)', fontWeight: 700, fontSize: 11, textTransform: 'uppercase' }}>
            {partido.competicionNombre || partido.competicion || 'Amistoso'}{partido.jornada ? ` · Jornada ${partido.jornada}` : ''}
          </small>
          <div className="equipo-vs">{partido.equipoNombre || 'Nuestro equipo'} <span className="gold">vs</span> {partido.rival}</div>
        </div>
        <div className="infp-resultado">
          {partido.jugado || partido.enDirecto ? `${partido.resultadoPropio ?? 0} – ${partido.resultadoRival ?? 0}` : '—'}
        </div>
        <div className="meta">
          <b>{partido.fecha?.slice(0, 10)}{partido.hora ? ` · ${partido.hora.slice(0, 5)}` : ''}</b>
          {partido.localVisitante === 'visitante' ? 'Visitante' : 'Local'}
        </div>
      </div>

      <div className="infp-seccion">
        <h2>1. Convocatoria <span className="conteo">{titulares.length + suplentes.length} convocados (de hasta 25) · {titulares.length}/{formato} titulares · {noConvocadosLista.length} no convocados</span></h2>
        {puedeGestionar && (
          <div className="infp-formato-row">
            <label>Formato del equipo</label>
            <select value={formato} onChange={(e) => cambiarFormato(Number(e.target.value))}>
              <option value={7}>Fútbol 7</option>
              <option value={8}>Fútbol 8</option>
              <option value={11}>Fútbol 11</option>
            </select>
          </div>
        )}
        {roster.length === 0 ? (
          <p className="nota">Este equipo todavía no tiene deportistas fichados.</p>
        ) : (
          <div className="infp-convocatoria-grid">
            {jugadores.map((j) => (
              <div key={j.deportistaId} className="infp-jugador-fila">
                <div className="dorsal-mini">{j.dorsal ?? '–'}</div>
                <div className="nombre-mini">{j.nombre} {j.apellidos}</div>
                <div className="infp-seg-estado">
                  <button
                    type="button" disabled={!puedeGestionar}
                    className={j.estado === 'titular' ? 'on titular' : ''}
                    onClick={() => cambiarEstado(j.deportistaId, 'titular')}
                    title="Titular"
                  >T</button>
                  <button
                    type="button" disabled={!puedeGestionar}
                    className={j.estado === 'suplente' ? 'on suplente' : ''}
                    onClick={() => cambiarEstado(j.deportistaId, 'suplente')}
                    title="Suplente"
                  >S</button>
                  <button
                    type="button" disabled={!puedeGestionar}
                    className={j.estado === 'no_convocado' ? 'on no_convocado' : ''}
                    onClick={() => cambiarEstado(j.deportistaId, 'no_convocado')}
                    title="No convocado"
                  >N</button>
                </div>
                {j.estado === 'no_convocado' && (
                  <select
                    className="infp-motivo-select" disabled={!puedeGestionar}
                    value={j.motivo}
                    onChange={(e) => cambiarMotivo(j.deportistaId, e.target.value)}
                  >
                    {Object.entries(MOTIVOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="infp-seccion">
        <h2>2. Estructura utilizada <span className="conteo">{formato} jugadores en el campo</span></h2>
        {puedeGestionar && (
          <div className="infp-formato-row">
            <label>Formación</label>
            <select value={formacion} onChange={(e) => cambiarFormacion(e.target.value)}>
              {FORMACIONES[formato].map((f) => <option key={f} value={f}>1-{f}</option>)}
            </select>
          </div>
        )}
        {titulares.length === 0 ? (
          <p className="nota">Marca primero quién es titular en la convocatoria de arriba para poder colocarlos en el campo.</p>
        ) : (
          <div className="infp-pitch-wrap">
            <div className="infp-pitch">
              <div className="infp-area-arriba" />
              <div className="infp-area-abajo" />
              {posiciones.map((pos, i) => (
                <div key={i} className="infp-slot" style={{ left: `${pos.x}%`, top: `${pos.y}%` }}>
                  <select
                    disabled={!puedeGestionar}
                    value={slots[i] || ''}
                    onChange={(e) => asignarSlot(i, e.target.value || null)}
                  >
                    <option value="">—</option>
                    {titulares.map((j) => (
                      <option key={j.deportistaId} value={j.deportistaId}>{j.dorsal}. {j.apellidos}</option>
                    ))}
                  </select>
                </div>
              ))}
            </div>
            <div className="infp-leyenda-formacion">
              <b>1-{formacion}</b>
              Elige quién ocupa cada puesto; solo aparecen aquí los marcados como titulares.
            </div>
          </div>
        )}
      </div>

      <div className="infp-seccion">
        <h2>3. Valoración, minutos, goles y tarjetas <span className="conteo">del 1 al 10</span></h2>
        {titulares.length === 0 && suplentes.length === 0 ? (
          <p className="nota">Todavía no hay nadie convocado.</p>
        ) : (
          <>
            <p className="nota" style={{ marginTop: -6 }}>
              Los minutos salen solos: titular = partido completo, suplente = 0. Si alguien entró o salió a mitad de partido, corrige aquí su número de minutos.
            </p>
            <table className="infp-tabla-valoracion">
            <thead>
              <tr><th>Jugador</th><th className="centro">Valoración</th><th className="centro">Min.</th><th className="centro">Goles</th><th className="centro">🟨</th><th className="centro">🟥</th></tr>
            </thead>
            <tbody>
              {[...titulares, ...suplentes].map((j) => (
                <tr key={j.deportistaId}>
                  <td>{j.dorsal ?? '–'}. {j.nombre} {j.apellidos}</td>
                  <td className="centro">
                    <input
                      type="number" min="1" max="10" disabled={!puedeGestionar}
                      className={`infp-valoracion-input ${claseValoracion(j.valoracion)}`}
                      defaultValue={j.valoracion ?? ''}
                      onBlur={(e) => {
                        const v = e.target.value === '' ? null : Math.max(1, Math.min(10, Number(e.target.value) || 0));
                        guardarValoracion(j.deportistaId, v);
                      }}
                    />
                  </td>
                  <td className="centro">
                    <input
                      type="number" min="0" disabled={!puedeGestionar}
                      className="infp-minutos-input"
                      title={j.minutosManual ? 'Minutos corregidos a mano' : 'Minutos calculados automáticamente'}
                      defaultValue={j.minutosJugados ?? ''}
                      placeholder="–"
                      onBlur={(e) => {
                        const v = e.target.value === '' ? null : Math.max(0, Number(e.target.value) || 0);
                        guardarMinutos(j.deportistaId, j.valoracion, v);
                      }}
                    />
                  </td>
                  <td className="centro">
                    <span className="infp-stepper">
                      <button type="button" disabled={!puedeGestionar || j.goles === 0} onClick={() => quitarEvento('gol_propio', j.deportistaId)}>−</button>
                      <span>{j.goles}</span>
                      <button type="button" disabled={!puedeGestionar} onClick={() => agregarEvento('gol_propio', j.deportistaId)}>+</button>
                    </span>
                  </td>
                  <td className="centro">
                    <span
                      className={`infp-tarjeta-toggle amarilla ${j.amarillas > 0 ? 'on' : ''}`}
                      onClick={() => puedeGestionar && (j.amarillas > 0 ? quitarEvento('tarjeta_amarilla_propio', j.deportistaId) : agregarEvento('tarjeta_amarilla_propio', j.deportistaId))}
                    />
                  </td>
                  <td className="centro">
                    <span
                      className={`infp-tarjeta-toggle roja ${j.rojas > 0 ? 'on' : ''}`}
                      onClick={() => puedeGestionar && (j.rojas > 0 ? quitarEvento('tarjeta_roja_propio', j.deportistaId) : agregarEvento('tarjeta_roja_propio', j.deportistaId))}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
            </table>
          </>
        )}
      </div>

      <div className="infp-seccion">
        <h2>4. Análisis del partido</h2>
        <div className="infp-textareas">
          <div className="infp-destacado">
            <label>Puntos destacados</label>
            <textarea
              disabled={!puedeGestionar}
              defaultValue={partido.puntosDestacados || ''}
              placeholder="Ej: Buena presión tras pérdida, generamos muchas ocasiones por banda…"
              onBlur={(e) => guardarAnalisis('puntosDestacados', e.target.value)}
            />
          </div>
          <div className="infp-mejorar">
            <label>Puntos a mejorar</label>
            <textarea
              disabled={!puedeGestionar}
              defaultValue={partido.puntosMejorar || ''}
              placeholder="Ej: Nos han hecho daño en las transiciones…"
              onBlur={(e) => guardarAnalisis('puntosMejorar', e.target.value)}
            />
          </div>
        </div>
        <div style={{ marginTop: 16 }}>
          <span className="infp-obs-label">Observaciones del entrenador</span>
          <textarea
            disabled={!puedeGestionar}
            defaultValue={partido.observacionesEntrenador || ''}
            placeholder="Sensaciones generales, qué trabajar esta semana…"
            onBlur={(e) => guardarAnalisis('observacionesEntrenador', e.target.value)}
          />
        </div>
        <div className="infp-acciones-pie">
          <BotonInforme titulo={`informe de partido vs ${partido.rival}`} />
        </div>
      </div>
    </div>
  );
}
