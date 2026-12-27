// Datos médicos: apartado de la dirección deportiva (y, para cada
// entrenador, solo de sus propios jugadores — el backend ya filtra las
// filas en routes/lesiones.js según a qué equipos tiene acceso cada
// usuario, igual que en el resto de la app) para ver de un vistazo quién
// está lesionado ahora mismo, registrar lesiones nuevas y dar de alta.
//
// Mientras un jugador está aquí (sin fecha de alta) sale en rojo en todo
// el club: su ficha técnica, la plantilla de su equipo, el listado de
// Deportistas y el resumen de Inicio. En cuanto se le da el alta, pasa al
// histórico (pestaña de abajo) y desaparece de esos sitios.
import { useEffect, useState } from 'react';
import { api } from '../api/client';
import { TarjetaLesion } from '../components/Lesiones';

export default function DatosMedicos() {
  const [equipos, setEquipos] = useState([]);
  const [filtros, setFiltros] = useState({ equipoId: '', deportistaId: '' });
  const [estado, setEstado] = useState('activas');
  const [lesiones, setLesiones] = useState(null);
  const [error, setError] = useState('');
  const [mostrarFormulario, setMostrarFormulario] = useState(false);

  useEffect(() => {
    api.get('/equipos').then(setEquipos).catch(() => {});
  }, []);

  async function cargar() {
    try {
      const params = new URLSearchParams({ estado });
      if (filtros.equipoId) params.set('equipoId', filtros.equipoId);
      if (filtros.deportistaId) params.set('deportistaId', filtros.deportistaId);
      const datos = await api.get(`/lesiones?${params.toString()}`);
      setLesiones(datos);
      setError('');
    } catch (err) {
      setError(err.message);
    }
  }

  useEffect(() => {
    cargar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [estado, filtros.equipoId, filtros.deportistaId]);

  async function anadirNota(lesionId, texto) {
    await api.post(`/lesiones/${lesionId}/notas`, { texto });
    cargar();
  }

  async function darAlta(lesionId, fechaAlta) {
    await api.put(`/lesiones/${lesionId}/alta`, { fechaAlta });
    cargar();
  }

  async function eliminar(lesionId) {
    if (!confirm('¿Eliminar este registro de lesión? No se puede deshacer.')) return;
    await api.delete(`/lesiones/${lesionId}`);
    cargar();
  }

  return (
    <div className="pantalla-datos-medicos">
      <div className="cabecera">
        <h1>🩹 Datos médicos</h1>
        <div className="acciones-fila">
          <button onClick={() => setMostrarFormulario((v) => !v)}>
            {mostrarFormulario ? 'Cancelar' : '+ Registrar lesión'}
          </button>
        </div>
      </div>

      {mostrarFormulario && (
        <FormularioNuevaLesionConSelector
          equipos={equipos}
          onCrear={async (datos) => {
            await api.post('/lesiones', datos);
            setMostrarFormulario(false);
            cargar();
          }}
          onCancelar={() => setMostrarFormulario(false)}
        />
      )}

      <div className="barra-filtros">
        <select value={filtros.equipoId} onChange={(e) => setFiltros((f) => ({ ...f, equipoId: e.target.value }))}>
          <option value="">Todos los equipos</option>
          {equipos.map((e) => (
            <option key={e.id} value={e.id}>{e.deporteNombre} · {e.nombre}</option>
          ))}
        </select>
        <select value={estado} onChange={(e) => setEstado(e.target.value)}>
          <option value="activas">Lesionados ahora mismo</option>
          <option value="historico">Histórico (ya dados de alta)</option>
          <option value="todas">Todas</option>
        </select>
      </div>

      {error && <p className="error">{error}</p>}

      {lesiones === null ? (
        <p className="cargando">Cargando…</p>
      ) : lesiones.length === 0 ? (
        <p className="nota">
          {estado === 'activas' ? 'Nadie lesionado ahora mismo.' : 'No hay registros con este filtro.'}
        </p>
      ) : (
        <div className="infj-lista">
          {lesiones.map((l) => (
            <TarjetaLesion
              key={l.id}
              lesion={l}
              puedeGestionar
              onAnadirNota={(texto) => anadirNota(l.id, texto)}
              onDarAlta={(fechaAlta) => darAlta(l.id, fechaAlta)}
              onEliminar={() => eliminar(l.id)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

// Registrar una lesión nueva eligiendo primero al deportista (por
// búsqueda de nombre, ya filtrada por el backend según el alcance de
// cada usuario — ver GET /api/deportistas). Al elegirlo, se cargan sus
// equipos fichados para poder indicar en cuál se lesionó.
function FormularioNuevaLesionConSelector({ equipos, onCrear, onCancelar }) {
  const [busqueda, setBusqueda] = useState('');
  const [candidatos, setCandidatos] = useState([]);
  const [deportista, setDeportista] = useState(null);
  const [equiposDelJugador, setEquiposDelJugador] = useState([]);
  const [equipoId, setEquipoId] = useState('');
  const [fechaBaja, setFechaBaja] = useState(new Date().toISOString().slice(0, 10));
  const [observacion, setObservacion] = useState('');
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    if (!busqueda.trim()) {
      setCandidatos([]);
      return;
    }
    const temporizador = setTimeout(() => {
      api.get(`/deportistas?q=${encodeURIComponent(busqueda)}`).then(setCandidatos).catch(() => {});
    }, 300);
    return () => clearTimeout(temporizador);
  }, [busqueda]);

  function elegir(d) {
    setDeportista(d);
    setCandidatos([]);
    setBusqueda(`${d.nombre} ${d.apellidos}`);
    api.get(`/deportistas/${d.id}/ficha-tecnica`).then(setEquiposDelJugador).catch(() => setEquiposDelJugador([]));
  }

  async function manejarEnvio(evento) {
    evento.preventDefault();
    if (!deportista || !fechaBaja) return;
    setError('');
    setEnviando(true);
    try {
      await onCrear({
        deportistaId: deportista.id,
        equipoId: equipoId || undefined,
        fechaBaja,
        observacion: observacion || undefined,
      });
    } catch (err) {
      setError(err.message);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <form className="tarjeta" onSubmit={manejarEnvio} style={{ maxWidth: 480, marginBottom: 16 }}>
      <label style={{ position: 'relative' }}>
        Deportista
        <input
          type="search"
          placeholder="Buscar por nombre…"
          value={busqueda}
          onChange={(e) => { setBusqueda(e.target.value); setDeportista(null); }}
          required
        />
        {candidatos.length > 0 && (
          <div className="tarjeta" style={{ position: 'absolute', top: '100%', left: 0, right: 0, zIndex: 5, maxHeight: 220, maxWidth: 'none', overflowY: 'auto', padding: 6 }}>
            {candidatos.map((d) => (
              <button type="button" key={d.id} className="boton-enlace boton-ancho" style={{ textAlign: 'left' }} onClick={() => elegir(d)}>
                {d.nombre} {d.apellidos}{d.numeroSocio ? ` · ${d.numeroSocio}` : ''}
              </button>
            ))}
          </div>
        )}
      </label>

      {deportista && equiposDelJugador.length > 0 && (
        <label>
          Equipo (opcional)
          <select value={equipoId} onChange={(e) => setEquipoId(e.target.value)}>
            <option value="">Sin indicar</option>
            {equiposDelJugador.map((ft) => (
              <option key={ft.equipoId} value={ft.equipoId}>{ft.equipoNombre}</option>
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
        <button type="submit" disabled={enviando || !deportista}>{enviando ? 'Guardando…' : 'Registrar lesión'}</button>
        <button type="button" className="boton-enlace" onClick={onCancelar}>Cancelar</button>
      </div>
      {error && <p className="error">{error}</p>}
    </form>
  );
}
