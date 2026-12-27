// Histórico de lesiones (tabla lesiones + lesion_notas, ver
// database/42_lesiones_historial.sql y routes/lesiones.js). Compartido
// entre la ficha del deportista (Deportistas.jsx, ya centrado en UN
// deportista) y "Datos médicos" (DatosMedicos.jsx, con selector de
// deportista por filtros).
//
// Una lesión es una fila con fecha de baja y, mientras sigue lesionado,
// sin fecha de alta. Mientras no se le dé el alta (desde aquí o desde
// Datos médicos), el jugador sale como lesionado en toda la app: su
// ficha técnica, la plantilla del equipo, el listado de Deportistas y el
// resumen de Inicio.
import { useState } from 'react';

export function fechaEs(valor) {
  if (!valor) return '—';
  return new Date(valor).toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

// Lista de lesiones de UN deportista ya conocido (la ficha individual),
// con el formulario para registrar una nueva si no tiene ninguna abierta.
export function BloqueLesiones({ lesiones, equiposDisponibles, puedeGestionar, onCrear, onAnadirNota, onDarAlta, onEliminar }) {
  const [mostrarFormulario, setMostrarFormulario] = useState(false);
  const activa = lesiones.find((l) => !l.fechaAlta);

  return (
    <div>
      {lesiones.length === 0 ? (
        <p className="nota">Sin lesiones registradas.</p>
      ) : (
        <div className="infj-lista" style={{ marginBottom: 12 }}>
          {lesiones.map((l) => (
            <TarjetaLesion
              key={l.id}
              lesion={l}
              puedeGestionar={puedeGestionar}
              onAnadirNota={(texto) => onAnadirNota(l.id, texto)}
              onDarAlta={(fechaAlta) => onDarAlta(l.id, fechaAlta)}
              onEliminar={() => onEliminar(l.id)}
            />
          ))}
        </div>
      )}

      {puedeGestionar && !activa && (
        mostrarFormulario ? (
          <FormularioNuevaLesion
            equiposDisponibles={equiposDisponibles}
            onCrear={async (datos) => {
              await onCrear(datos);
              setMostrarFormulario(false);
            }}
            onCancelar={() => setMostrarFormulario(false)}
          />
        ) : (
          <button onClick={() => setMostrarFormulario(true)}>+ Registrar lesión</button>
        )
      )}
      {puedeGestionar && activa && (
        <p className="nota">Ya tiene una lesión activa (debajo) — dale de alta antes de registrar una nueva.</p>
      )}
    </div>
  );
}

// Una lesión concreta: cabecera (estado, equipo, fechas), historial de
// observaciones (se suman, no se sobrescriben, igual que fortalezas en
// el informe de jugador) y, si sigue abierta, el control para añadir
// observaciones nuevas y para dar de alta.
export function TarjetaLesion({ lesion, puedeGestionar, onAnadirNota, onDarAlta, onEliminar }) {
  const [nuevaNota, setNuevaNota] = useState('');
  const [fechaAlta, setFechaAlta] = useState(new Date().toISOString().slice(0, 10));
  const [enviandoNota, setEnviandoNota] = useState(false);
  const [dandoAlta, setDandoAlta] = useState(false);
  const activa = !lesion.fechaAlta;

  async function enviarNota() {
    if (!nuevaNota.trim()) return;
    setEnviandoNota(true);
    try {
      await onAnadirNota(nuevaNota.trim());
      setNuevaNota('');
    } finally {
      setEnviandoNota(false);
    }
  }

  async function darAlta() {
    setDandoAlta(true);
    try {
      await onDarAlta(fechaAlta);
    } finally {
      setDandoAlta(false);
    }
  }

  return (
    <div className={`tarjeta tarjeta-lesion ${activa ? 'tarjeta-lesion-activa' : ''}`} style={{ marginBottom: 10 }}>
      <div className="cabecera-persona" style={{ marginBottom: 6 }}>
        <span className={`badge-estado ${activa ? 'badge-inactivo texto-peligro' : 'badge-activo'}`}>
          {activa ? '🩹 Lesionado' : 'De alta'}
        </span>
        <span className="nota" style={{ margin: 0 }}>
          {lesion.deportistaNombre && `${lesion.deportistaNombre} ${lesion.deportistaApellidos} · `}
          {lesion.equipoNombre && `${lesion.equipoNombre} · `}Baja: {fechaEs(lesion.fechaBaja)}
          {lesion.fechaAlta && ` · Alta: ${fechaEs(lesion.fechaAlta)}`}
        </span>
        {puedeGestionar && (
          <button className="boton-enlace" style={{ marginLeft: 'auto' }} onClick={onEliminar}>eliminar</button>
        )}
      </div>

      {lesion.notas.length > 0 ? (
        <div className="infj-notas" style={{ marginBottom: activa ? 8 : 0 }}>
          {lesion.notas.map((n, i) => (
            <div key={i} className="infj-nota">
              <p>{n.texto}</p>
              <span>{n.autor || '—'} · {fechaEs(n.creadoEn)}</span>
            </div>
          ))}
        </div>
      ) : (
        <p className="infj-nota-vacia">Sin observaciones todavía.</p>
      )}

      {puedeGestionar && activa && (
        <div style={{ marginTop: 8 }}>
          <label>
            Añadir observación
            <textarea
              rows={2}
              placeholder="Evolución, pruebas médicas, diagnóstico…"
              value={nuevaNota}
              onChange={(e) => setNuevaNota(e.target.value)}
            />
          </label>
          <div className="acciones-fila" style={{ marginTop: 6 }}>
            <button type="button" disabled={enviandoNota || !nuevaNota.trim()} onClick={enviarNota}>
              {enviandoNota ? 'Guardando…' : 'Añadir observación'}
            </button>
            <input type="date" value={fechaAlta} onChange={(e) => setFechaAlta(e.target.value)} title="Fecha de alta" />
            <button type="button" className="boton-peligro" disabled={dandoAlta} onClick={darAlta}>
              {dandoAlta ? 'Guardando…' : 'Dar de alta'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// Registrar una lesión nueva para un deportista YA conocido (la ficha
// individual, donde no hace falta elegirlo: ver DatosMedicos.jsx para el
// formulario con selector de deportista por filtros).
export function FormularioNuevaLesion({ equiposDisponibles, onCrear, onCancelar }) {
  const [equipoId, setEquipoId] = useState('');
  const [fechaBaja, setFechaBaja] = useState(new Date().toISOString().slice(0, 10));
  const [observacion, setObservacion] = useState('');
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);

  async function manejarEnvio(evento) {
    evento.preventDefault();
    if (!fechaBaja) return;
    setError('');
    setEnviando(true);
    try {
      await onCrear({ equipoId: equipoId || undefined, fechaBaja, observacion: observacion || undefined });
    } catch (err) {
      setError(err.message);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <form className="tarjeta" onSubmit={manejarEnvio} style={{ maxWidth: 480 }}>
      {equiposDisponibles.length > 0 && (
        <label>
          Equipo (opcional)
          <select value={equipoId} onChange={(e) => setEquipoId(e.target.value)}>
            <option value="">Sin indicar</option>
            {equiposDisponibles.map((e) => (
              <option key={e.id} value={e.id}>{e.nombre}</option>
            ))}
          </select>
        </label>
      )}
      <label>
        Fecha de baja
        <input type="date" value={fechaBaja} onChange={(e) => setFechaBaja(e.target.value)} required />
      </label>
      <label>
        Observación inicial (opcional)
        <textarea rows={2} placeholder="Diagnóstico, circunstancias…" value={observacion} onChange={(e) => setObservacion(e.target.value)} />
      </label>
      <div className="acciones-fila">
        <button type="submit" disabled={enviando}>{enviando ? 'Guardando…' : 'Registrar lesión'}</button>
        <button type="button" className="boton-enlace" onClick={onCancelar}>Cancelar</button>
      </div>
      {error && <p className="error">{error}</p>}
    </form>
  );
}
