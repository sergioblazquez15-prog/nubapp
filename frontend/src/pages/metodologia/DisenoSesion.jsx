// Diseño de sesión — pantalla completa para montar el contenido de UNA
// sesión de entrenamiento: datos generales (objetivos/materiales/
// observaciones) y las tareas de la sesión (ejercicios del banco, con
// sus minutos), con el concepto de planificación (mes y semana) de esa
// fecha como contexto arriba. Basada en la referencia visual que pasó
// Sergio (tarjetas de tarea con minutos + descripción + esquema al lado).
import { useEffect, useRef, useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { api, urlMedia } from '../../api/client';
import { CabeceraInforme } from '../../components/Informe';
import CrearEjercicioPizarra from '../../components/CrearEjercicioPizarra';

export default function DisenoSesion() {
  const { id } = useParams();
  const navigate = useNavigate();

  const [sesion, setSesion] = useState(null);
  const [equipo, setEquipo] = useState(null);
  const [tareas, setTareas] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');
  const [guardandoGenerales, setGuardandoGenerales] = useState(false);

  const [mostrarBuscador, setMostrarBuscador] = useState(false);
  const [mostrarPizarra, setMostrarPizarra] = useState(false);

  async function cargar() {
    setCargando(true);
    try {
      const s = await api.get(`/sesiones/${id}`);
      const [eq, listaTareas] = await Promise.all([
        api.get(`/equipos/${s.equipoId}`),
        api.get(`/sesiones/${id}/tareas`),
      ]);
      setSesion(s);
      setEquipo(eq);
      setTareas(listaTareas);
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
  }, [id]);

  async function guardarGenerales(campos) {
    setGuardandoGenerales(true);
    try {
      await api.put(`/sesiones/${id}`, {
        objetivos: sesion.objetivos || '',
        materiales: sesion.materiales || '',
        observaciones: sesion.observaciones || '',
        ...campos,
      });
      setSesion((s) => ({ ...s, ...campos }));
    } catch (err) {
      setError(err.message);
    } finally {
      setGuardandoGenerales(false);
    }
  }

  async function guardarTareas(nuevasTareas) {
    setTareas(nuevasTareas);
    try {
      await api.put(`/sesiones/${id}/tareas`, {
        tareas: nuevasTareas.map((t) => ({ ejercicioId: t.ejercicioId, duracionMin: t.duracionMin, notas: t.notas })),
      });
    } catch (err) {
      setError(err.message);
      cargar();
    }
  }

  function anadirTarea(ejercicio) {
    guardarTareas([...tareas, {
      ejercicioId: ejercicio.id, duracionMin: ejercicio.duracionMin || null, notas: '',
      titulo: ejercicio.titulo, descripcion: ejercicio.descripcion, imagenUrl: ejercicio.imagenUrl,
      pdfUrl: ejercicio.pdfUrl, naturaleza: ejercicio.naturaleza, tipologia: ejercicio.tipologia,
      detalle: ejercicio.detalle || null,
    }]);
    setMostrarBuscador(false);
    setMostrarPizarra(false);
  }

  function quitarTarea(indice) {
    guardarTareas(tareas.filter((_, i) => i !== indice));
  }

  function moverTarea(indice, delta) {
    const nuevas = [...tareas];
    const destino = indice + delta;
    if (destino < 0 || destino >= nuevas.length) return;
    [nuevas[indice], nuevas[destino]] = [nuevas[destino], nuevas[indice]];
    guardarTareas(nuevas);
  }

  function cambiarMinutos(indice, minutos) {
    const nuevas = tareas.map((t, i) => (i === indice ? { ...t, duracionMin: minutos } : t));
    guardarTareas(nuevas);
  }

  function obtenerMaterialesDeEjercicios() {
    const materiales = new Set();
    tareas.forEach((t) => (t.detalle?.material || []).forEach((m) => materiales.add(m)));
    if (materiales.size === 0) return;
    const texto = [...materiales].join(', ');
    guardarGenerales({ materiales: sesion.materiales ? `${sesion.materiales}\n${texto}` : texto });
  }

  const totalMinutos = tareas.reduce((acc, t) => acc + (Number(t.duracionMin) || 0), 0);

  if (cargando) return <p className="cargando">Cargando…</p>;
  if (error && !sesion) return <p className="error">{error}</p>;
  if (!sesion) return null;

  return (
    <div className="pantalla-diseno-sesion">
      <button type="button" className="boton-enlace" onClick={() => navigate(-1)}>‹ Volver</button>
      <CabeceraInforme
        titulo="Diseño de sesión"
        subtitulo={`${sesion.equipoNombre} · ${sesion.fecha?.slice(0, 10)}${sesion.horaInicio ? ` · ${sesion.horaInicio.slice(0, 5)}` : ''}`}
      />
      {error && <p className="error">{error}</p>}

      {(sesion.conceptoMes || sesion.conceptoSemana) && (
        <div className="dsn-conceptos">
          {sesion.conceptoMes && <div><b>Concepto del mes:</b> {sesion.conceptoMes}</div>}
          {sesion.conceptoSemana && <div><b>Concepto de la semana:</b> {sesion.conceptoSemana}</div>}
        </div>
      )}

      <div className="dsn-datos-generales">
        <h2>Datos generales de la sesión</h2>
        <div className="dsn-grid-generales">
          <label>
            Objetivos
            <textarea
              defaultValue={sesion.objetivos || ''}
              onBlur={(e) => guardarGenerales({ objetivos: e.target.value })}
              placeholder="Técnicos, tácticos, físicos…"
            />
          </label>
          <label>
            Materiales
            <textarea
              defaultValue={sesion.materiales || ''}
              onBlur={(e) => guardarGenerales({ materiales: e.target.value })}
              placeholder="Balones, conos, petos…"
            />
            <button type="button" className="boton-enlace" onClick={obtenerMaterialesDeEjercicios}>
              ⬇ Obtener materiales de los ejercicios
            </button>
          </label>
          <label>
            Observaciones
            <textarea
              defaultValue={sesion.observaciones || ''}
              onBlur={(e) => guardarGenerales({ observaciones: e.target.value })}
              placeholder="Adaptar carga según categoría…"
            />
          </label>
        </div>
        {guardandoGenerales && <p className="nota">Guardando…</p>}
      </div>

      <div className="dsn-tareas">
        <div className="dsn-cabecera-tareas">
          <h2>Tareas</h2>
          <span className="dsn-total-minutos">Total minutos: {totalMinutos}</span>
        </div>

        {tareas.length === 0 && <p className="nota">Todavía no hay tareas en esta sesión.</p>}

        {tareas.map((t, i) => (
          <div key={i} className="dsn-tarea">
            <div className="dsn-tarea-orden">
              <button type="button" onClick={() => moverTarea(i, -1)} disabled={i === 0}>▲</button>
              <button type="button" onClick={() => moverTarea(i, 1)} disabled={i === tareas.length - 1}>▼</button>
            </div>
            <div className="dsn-tarea-datos">
              <div className="dsn-tarea-cabecera">
                <input
                  type="number" min="0" className="dsn-minutos-input"
                  value={t.duracionMin ?? ''} placeholder="min"
                  onChange={(e) => cambiarMinutos(i, e.target.value ? Number(e.target.value) : null)}
                />
                <span className="dsn-tarea-titulo">{t.titulo}</span>
                {(t.naturaleza || t.tipologia) && (
                  <span className="nota">{[t.naturaleza, t.tipologia].filter(Boolean).join(' · ')}</span>
                )}
                <button type="button" className="boton-peligro" onClick={() => quitarTarea(i)}>✕</button>
              </div>
              {t.descripcion && <p className="nota dsn-tarea-descripcion">{t.descripcion}</p>}
            </div>
            {t.imagenUrl && (
              <img src={urlMedia(t.imagenUrl)} alt="" className="dsn-tarea-imagen" />
            )}
          </div>
        ))}

        <div className="acciones-fila" style={{ marginTop: 14 }}>
          <button type="button" onClick={() => { setMostrarBuscador((v) => !v); setMostrarPizarra(false); }}>
            {mostrarBuscador ? 'Cancelar' : '+ Añadir ejercicio del banco'}
          </button>
          <button type="button" className="boton-outline-dorado" onClick={() => { setMostrarPizarra((v) => !v); setMostrarBuscador(false); }}>
            {mostrarPizarra ? 'Cancelar' : '✏️ Dibujar ejercicio nuevo'}
          </button>
        </div>

        {mostrarBuscador && equipo && (
          <BuscadorEjercicios deporteId={equipo.deporteId} onElegir={anadirTarea} />
        )}
        {mostrarPizarra && equipo && (
          <CrearEjercicioPizarra
            deporteId={equipo.deporteId}
            onCreado={anadirTarea}
            onCancelar={() => setMostrarPizarra(false)}
          />
        )}
      </div>
    </div>
  );
}

function BuscadorEjercicios({ deporteId, onElegir }) {
  const [q, setQ] = useState('');
  const [resultados, setResultados] = useState([]);
  const [cargando, setCargando] = useState(false);

  useEffect(() => {
    const temporizador = setTimeout(async () => {
      setCargando(true);
      try {
        const parametros = new URLSearchParams({ deporteId });
        if (q) parametros.set('q', q);
        setResultados(await api.get(`/ejercicios?${parametros.toString()}`));
      } catch {
        setResultados([]);
      } finally {
        setCargando(false);
      }
    }, 250);
    return () => clearTimeout(temporizador);
  }, [deporteId, q]);

  return (
    <div className="tarjeta" style={{ marginTop: 12 }}>
      <input
        type="search" placeholder="Buscar en el banco de ejercicios…" value={q}
        onChange={(e) => setQ(e.target.value)} autoFocus
      />
      {cargando ? (
        <p className="cargando">Buscando…</p>
      ) : resultados.length === 0 ? (
        <p className="nota">Sin resultados.</p>
      ) : (
        <ul className="lista-dashboard">
          {resultados.map((ej) => (
            <li key={ej.id} className="dsn-resultado-buscador">
              <span>{ej.titulo} {ej.tipologia && <span className="nota">· {ej.tipologia}</span>}</span>
              <button type="button" onClick={() => onElegir(ej)}>+ Añadir</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
