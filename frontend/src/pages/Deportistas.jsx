// Fichas individuales de deportistas (Gestión deportiva). El alta/edición
// de la ficha general y de los deportes que practica es solo para
// administrador, dirección deportiva y coordinador; marcar lesión también
// lo puede hacer el entrenador de ese equipo (el backend ya filtra las
// filas según a qué equipos tiene acceso cada usuario).
//
// Dar de baja es siempre baja LÓGICA: no se borra ni se toca ningún dato
// (nº de socio incluido), solo se marca como inactivo. Por eso se puede
// "dar de alta" otra vez sin perder nada de su historial.
import { Fragment, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { BarraCuotaMini } from '../components/BarraCuota';
import { colorEtiqueta, iniciales } from '../utils/colorEtiqueta';
import { BotonInforme, CabeceraInforme } from '../components/Informe';
import { TarjetaInformeJugador, FormularioInformeJugador } from '../components/FichaInformeJugador';
import { CalendarioDeportista } from '../components/CalendarioDeportista';
import ImportarPlantillaExcel from '../components/ImportarPlantillaExcel';
import { BloqueLesiones } from '../components/Lesiones';

const GESTION_DEPORTIVA = ['administrador', 'direccion_deportiva', 'coordinador'];

export default function Deportistas() {
  const { tieneRol } = useAuth();
  const puedeGestionar = tieneRol(...GESTION_DEPORTIVA);
  const esAdministrador = tieneRol('administrador');

  // La ficha individual admite enlace directo (p.ej. desde Estadísticas de
  // jugadores: /deportistas/<id>) además de abrirse desde el listado; en
  // ambos casos es el mismo estado interno el que decide qué se muestra.
  const navigate = useNavigate();
  const { id: idDesdeUrl } = useParams();

  const [deportistas, setDeportistas] = useState([]);
  const [deportesDisponibles, setDeportesDisponibles] = useState([]);
  const [temporadas, setTemporadas] = useState([]);
  const [equiposDisponibles, setEquiposDisponibles] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');
  const [mostrarFormulario, setMostrarFormulario] = useState(false);
  const [mostrarImportar, setMostrarImportar] = useState(false);
  const [deportistaAbiertoId, setDeportistaAbiertoId] = useState(idDesdeUrl || null);

  useEffect(() => {
    if (idDesdeUrl) setDeportistaAbiertoId(idDesdeUrl);
  }, [idDesdeUrl]);

  const [filtros, setFiltros] = useState({ q: '', deporteId: '', equipoId: '', estado: 'activo' });

  async function cargarDeportistas(filtrosActuales = filtros) {
    setCargando(true);
    try {
      const parametros = new URLSearchParams();
      if (filtrosActuales.q) parametros.set('q', filtrosActuales.q);
      if (filtrosActuales.deporteId) parametros.set('deporteId', filtrosActuales.deporteId);
      if (filtrosActuales.equipoId) parametros.set('equipoId', filtrosActuales.equipoId);
      if (filtrosActuales.estado) parametros.set('estado', filtrosActuales.estado);
      setDeportistas(await api.get(`/deportistas?${parametros.toString()}`));
      setError('');
    } catch (err) {
      setError(err.message);
    } finally {
      setCargando(false);
    }
  }

  useEffect(() => {
    api.get('/deportes').then(setDeportesDisponibles).catch(() => {});
    api.get('/temporadas').then((lista) => {
      setTemporadas(lista);
      const principal = lista.find((t) => t.esPrincipal) || lista[0];
      if (principal) {
        api.get(`/equipos?temporadaId=${principal.id}&estado=activo`).then(setEquiposDisponibles).catch(() => {});
      }
    }).catch(() => {});
    cargarDeportistas();
  }, []);

  // Si se cambia el filtro de deporte y el equipo elegido no es de ese
  // deporte, se quita (si no, se quedaría filtrando por un equipo que ya
  // no aparece en el desplegable).
  function actualizarFiltroDeporte(deporteId) {
    setFiltros((actuales) => {
      const equipoSigueValiendo = !actuales.equipoId
        || equiposDisponibles.some((e) => e.id === actuales.equipoId && (!deporteId || e.deporteId === deporteId));
      return { ...actuales, deporteId, equipoId: equipoSigueValiendo ? actuales.equipoId : '' };
    });
  }

  const equiposDelFiltro = filtros.deporteId
    ? equiposDisponibles.filter((e) => e.deporteId === filtros.deporteId)
    : equiposDisponibles;

  async function importarExcel(archivo, temporadaId) {
    const formData = new FormData();
    formData.append('archivo', archivo);
    formData.append('temporadaId', temporadaId);
    const resultado = await api.postFile('/deportistas/importar', formData);
    cargarDeportistas();
    return resultado;
  }

  // Vuelve a pedir la lista cada vez que cambia algún filtro (con un
  // pequeño margen para no lanzar una petición por cada letra tecleada).
  useEffect(() => {
    const temporizador = setTimeout(() => cargarDeportistas(filtros), 300);
    return () => clearTimeout(temporizador);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filtros.q, filtros.deporteId, filtros.equipoId, filtros.estado]);

  function actualizarFiltro(campo, valor) {
    setFiltros((actuales) => ({ ...actuales, [campo]: valor }));
  }

  async function guardarDeportes(deportistaId, deporteIds) {
    await api.put(`/deportistas/${deportistaId}/deportes`, {
      deportes: deporteIds.map((deporteId) => ({ deporteId })),
    });
    cargarDeportistas();
  }

  async function darDeBaja(id) {
    if (!confirm('¿Dar de baja a este deportista? No se pierde ningún dato: se puede dar de alta otra vez cuando quieras.')) return;
    await api.delete(`/deportistas/${id}`);
    cargarDeportistas();
  }

  async function darDeAlta(id) {
    await api.put(`/deportistas/${id}`, { inactivo: false });
    cargarDeportistas();
  }

  if (deportistaAbiertoId) {
    return (
      <DeportistaDetalle
        deportistaId={deportistaAbiertoId}
        puedeGestionar={puedeGestionar}
        onVolver={() => {
          setDeportistaAbiertoId(null);
          cargarDeportistas();
          navigate('/deportistas');
        }}
      />
    );
  }

  return (
    <div className="pantalla-deportistas">
      <div className="cabecera">
        <h1>Fichas de deportistas</h1>
        <div className="acciones-fila">
          {puedeGestionar && (
            <button onClick={() => setMostrarFormulario((v) => !v)}>
              {mostrarFormulario ? 'Cancelar' : '+ Nuevo deportista'}
            </button>
          )}
          {esAdministrador && (
            <button onClick={() => setMostrarImportar((v) => !v)}>
              {mostrarImportar ? 'Cancelar' : '📊 Importar plantilla (Excel)'}
            </button>
          )}
        </div>
      </div>

      <div className="barra-filtros">
        <input
          type="search"
          placeholder="Buscar por nombre, apellidos o nº de socio…"
          value={filtros.q}
          onChange={(e) => actualizarFiltro('q', e.target.value)}
        />
        <select value={filtros.deporteId} onChange={(e) => actualizarFiltroDeporte(e.target.value)}>
          <option value="">Todos los deportes</option>
          {deportesDisponibles.map((d) => (
            <option key={d.id} value={d.id}>
              {d.nombre}
            </option>
          ))}
        </select>
        <select value={filtros.equipoId} onChange={(e) => actualizarFiltro('equipoId', e.target.value)}>
          <option value="">Todos los equipos</option>
          {equiposDelFiltro.map((e) => (
            <option key={e.id} value={e.id}>
              {e.nombre}
            </option>
          ))}
        </select>
        <select value={filtros.estado} onChange={(e) => actualizarFiltro('estado', e.target.value)}>
          <option value="activo">Activos</option>
          <option value="inactivo">Inactivos</option>
          <option value="todos">Todos los estados</option>
        </select>
      </div>

      {error && <p className="error">{error}</p>}

      {mostrarImportar && (
        <ImportarPlantillaExcel temporadas={temporadas} onImportar={importarExcel} />
      )}

      {mostrarFormulario && (
        <FormularioDeportista
          deportesDisponibles={deportesDisponibles}
          onCreado={() => {
            setMostrarFormulario(false);
            cargarDeportistas();
          }}
        />
      )}

      {cargando ? (
        <p className="cargando">Cargando…</p>
      ) : deportistas.length === 0 ? (
        <p className="nota">No hay deportistas que coincidan con estos filtros.</p>
      ) : (
        <div className="tarjetas-dashboard">
          {deportistas.map((d) => (
            <TarjetaDeportista
              key={d.id}
              deportista={d}
              puedeGestionar={puedeGestionar}
              deportesDisponibles={deportesDisponibles}
              onGuardarDeportes={(ids) => guardarDeportes(d.id, ids)}
              onDarDeBaja={() => darDeBaja(d.id)}
              onDarDeAlta={() => darDeAlta(d.id)}
              onVerFicha={() => navigate(`/deportistas/${d.id}`)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function TarjetaDeportista({ deportista: d, puedeGestionar, deportesDisponibles, onGuardarDeportes, onDarDeBaja, onDarDeAlta, onVerFicha }) {
  const [editandoDeportes, setEditandoDeportes] = useState(false);
  const [seleccionados, setSeleccionados] = useState(d.deportes.map((dep) => dep.id));

  function alternarDeporte(deporteId) {
    setSeleccionados((actuales) =>
      actuales.includes(deporteId) ? actuales.filter((id) => id !== deporteId) : [...actuales, deporteId]
    );
  }

  async function guardar() {
    await onGuardarDeportes(seleccionados);
    setEditandoDeportes(false);
  }

  return (
    <div className={`tarjeta tarjeta-dashboard tarjeta-persona${d.inactivo ? ' tarjeta-inactiva' : ''}`}>
      <div className="cabecera-persona">
        <span className={`avatar-circulo ${colorEtiqueta(d.nombre + d.apellidos)}`}>
          {iniciales(d.nombre, d.apellidos)}
        </span>
        <div className="datos-cabecera-persona">
          <button className="boton-enlace nombre-tarjeta-persona" onClick={onVerFicha}>
            {d.nombre} {d.apellidos}
          </button>
          {d.nombreDeportivo && <span className="nota" style={{ fontSize: 12.5 }}>«{d.nombreDeportivo}»</span>}
        </div>
        <span className={`badge-estado ${d.inactivo ? 'badge-inactivo' : 'badge-activo'}`}>
          {d.inactivo ? 'Inactivo' : 'Activo'}
        </span>
      </div>

      <div className="etiquetas-roles" style={{ margin: '4px 0' }}>
        {editandoDeportes ? (
          <div className="checkboxes-roles">
            {deportesDisponibles.map((dep) => (
              <label key={dep.id}>
                <input
                  type="checkbox"
                  checked={seleccionados.includes(dep.id)}
                  onChange={() => alternarDeporte(dep.id)}
                />
                {dep.nombre}
              </label>
            ))}
            <button onClick={guardar}>Guardar</button>
          </div>
        ) : (
          <>
            {d.deportes.length === 0
              ? <span className="nota">Sin deporte asignado</span>
              : d.deportes.map((dep) => (
                <span key={dep.id} className={`etiqueta-suave ${colorEtiqueta(dep.nombre)}`}>{dep.nombre}</span>
              ))}
            {puedeGestionar && (
              <button className="boton-enlace" onClick={() => setEditandoDeportes(true)}>editar</button>
            )}
          </>
        )}
      </div>

      <p className="nota" style={{ margin: 0, fontSize: 13 }}>
        {d.numeroSocio ? `Nº socio ${d.numeroSocio}` : 'Sin nº de socio'}
        {d.fechaNacimiento && ` · ${d.fechaNacimiento.slice(0, 10)}`}
      </p>

      <button
        className={`boton-lesion boton-ancho ${d.lesionado ? 'boton-lesion-activa' : ''}`}
        onClick={onVerFicha}
        title="Ver histórico de lesiones en su ficha"
      >
        {d.lesionado ? `🩹 Lesionado${d.lesionDetalle ? `: ${d.lesionDetalle}` : ''}` : 'Sin lesión'}
      </button>

      <div className="acciones-fila" style={{ marginTop: 4 }}>
        <button className="boton-lesion" onClick={onVerFicha}>Ver ficha</button>
        {puedeGestionar && (d.inactivo ? (
          <button onClick={onDarDeAlta}>Dar de alta</button>
        ) : (
          <button className="boton-peligro" onClick={onDarDeBaja}>Dar de baja</button>
        ))}
      </div>
    </div>
  );
}

function FormularioDeportista({ deportesDisponibles, onCreado }) {
  const [campos, setCampos] = useState({
    nombre: '',
    apellidos: '',
    fechaNacimiento: '',
    numeroSocio: '',
    nombreDeportivo: '',
    dni: '',
    telefonoDeportista: '',
    telefonoPadre: '',
    telefonoMadre: '',
    email: '',
  });
  const [deportesElegidos, setDeportesElegidos] = useState([]);
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);

  function actualizarCampo(campo, valor) {
    setCampos((actuales) => ({ ...actuales, [campo]: valor }));
  }

  function alternarDeporte(deporteId) {
    setDeportesElegidos((actuales) =>
      actuales.includes(deporteId) ? actuales.filter((id) => id !== deporteId) : [...actuales, deporteId]
    );
  }

  async function manejarEnvio(evento) {
    evento.preventDefault();
    setError('');
    setEnviando(true);
    try {
      await api.post('/deportistas', {
        ...campos,
        numeroSocio: campos.numeroSocio || undefined,
        nombreDeportivo: campos.nombreDeportivo || undefined,
        dni: campos.dni || undefined,
        telefonoDeportista: campos.telefonoDeportista || undefined,
        telefonoPadre: campos.telefonoPadre || undefined,
        telefonoMadre: campos.telefonoMadre || undefined,
        email: campos.email || undefined,
        deportes: deportesElegidos.map((deporteId) => ({ deporteId })),
      });
      onCreado();
    } catch (err) {
      setError(err.message);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <form className="tarjeta formulario-usuario" onSubmit={manejarEnvio}>
      <label>
        Nombre
        <input value={campos.nombre} onChange={(e) => actualizarCampo('nombre', e.target.value)} required />
      </label>
      <label>
        Apellidos
        <input value={campos.apellidos} onChange={(e) => actualizarCampo('apellidos', e.target.value)} required />
      </label>
      <label>
        Fecha de nacimiento
        <input
          type="date"
          value={campos.fechaNacimiento}
          onChange={(e) => actualizarCampo('fechaNacimiento', e.target.value)}
          required
        />
      </label>
      <label>
        Nombre deportivo (alias, opcional)
        <input value={campos.nombreDeportivo} onChange={(e) => actualizarCampo('nombreDeportivo', e.target.value)} />
      </label>
      <label>
        Nº de socio (opcional)
        <input value={campos.numeroSocio} onChange={(e) => actualizarCampo('numeroSocio', e.target.value)} />
      </label>
      <label>
        DNI (opcional)
        <input value={campos.dni} onChange={(e) => actualizarCampo('dni', e.target.value)} />
      </label>
      <label>
        Teléfono del deportista
        <input value={campos.telefonoDeportista} onChange={(e) => actualizarCampo('telefonoDeportista', e.target.value)} />
      </label>
      <label>
        Teléfono del padre/tutor 1
        <input value={campos.telefonoPadre} onChange={(e) => actualizarCampo('telefonoPadre', e.target.value)} />
      </label>
      <label>
        Teléfono de la madre/tutor 2
        <input value={campos.telefonoMadre} onChange={(e) => actualizarCampo('telefonoMadre', e.target.value)} />
      </label>
      <label>
        Email (opcional)
        <input type="email" value={campos.email} onChange={(e) => actualizarCampo('email', e.target.value)} />
      </label>

      <label>
        Deporte(s) que practica
        <div className="checkboxes-roles">
          {deportesDisponibles.map((dep) => (
            <label key={dep.id}>
              <input
                type="checkbox"
                checked={deportesElegidos.includes(dep.id)}
                onChange={() => alternarDeporte(dep.id)}
              />
              {dep.nombre}
            </label>
          ))}
        </div>
      </label>

      {error && <p className="error">{error}</p>}

      <button type="submit" disabled={enviando}>
        {enviando ? 'Creando…' : 'Crear ficha'}
      </button>
    </form>
  );
}

// ---------- accesos a "Mi app" (hasta 3 por deportista: propio, padre, madre) ----------
// (el formulario de importación de plantillas por Excel vive ahora en
// components/ImportarPlantillaExcel.jsx, compartido con Equipos y Usuarios)
//
// Un deportista puede tener hasta 3 accesos independientes a "Mi app":
// el suyo propio, el de su padre y el de su madre - pensado para cuando
// el jugador/a todavía no tiene móvil propio y quien confirma la
// asistencia a entrenamientos/partidos es uno de los padres. Los tres ven
// y gestionan exactamente lo mismo dentro de "Mi app". Si el padre/madre
// YA tiene acceso por otro hermano suyo en el club, basta con escribir el
// MISMO email (sin contraseña) para vincular esa misma cuenta en vez de
// crear otra - así entra una sola vez y ve a todos sus hijos. Cada ranura
// se crea/revoca por separado (backend: POST|DELETE
// /deportistas/:id/acceso con parentesco=titular|padre|madre).

const RANURAS_ACCESO = [
  { parentesco: 'titular', etiqueta: 'Acceso propio del deportista', placeholderEmail: 'Email del deportista', permiteReutilizar: false },
  { parentesco: 'padre', etiqueta: 'Acceso del padre', placeholderEmail: 'Email del padre', permiteReutilizar: true },
  { parentesco: 'madre', etiqueta: 'Acceso de la madre', placeholderEmail: 'Email de la madre', permiteReutilizar: true },
];

// El acceso "titular" vive directo en deportista.usuarioId (sin email
// aparte); los de padre/madre vienen en deportista.familiares (ver
// backend/routes/deportistas.js filaADeportista), con su email, porque
// esa cuenta puede estar compartida con un hermano y conviene verlo.
function accesoDeRanura(deportista, parentesco) {
  if (parentesco === 'titular') {
    return deportista.usuarioId ? { usuarioId: deportista.usuarioId, email: null } : null;
  }
  const familiar = (deportista.familiares || []).find((f) => f.parentesco === parentesco);
  return familiar ? { usuarioId: familiar.usuarioId, email: familiar.email } : null;
}

function AccesoSlot({ deportista, ranura, onCambio }) {
  const acceso = accesoDeRanura(deportista, ranura.parentesco);
  const [mostrarForm, setMostrarForm] = useState(false);
  const [mostrarReset, setMostrarReset] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [nuevaPassword, setNuevaPassword] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [mensaje, setMensaje] = useState('');
  const [error, setError] = useState('');

  async function crearAcceso(evento) {
    evento.preventDefault();
    setError('');
    setMensaje('');
    setEnviando(true);
    try {
      const resultado = await api.post(`/deportistas/${deportista.id}/acceso`, { email, password: password || undefined, parentesco: ranura.parentesco });
      setMensaje(resultado.vinculoExistente
        ? `Vinculado el acceso ya existente de ${email} (lo usa también para otro hermano).`
        : `Acceso creado: ${email}. Comunícalo junto con la contraseña.`);
      setEmail('');
      setPassword('');
      setMostrarForm(false);
      onCambio();
    } catch (err) {
      setError(err.message);
    } finally {
      setEnviando(false);
    }
  }

  async function resetearPassword(evento) {
    evento.preventDefault();
    setError('');
    setMensaje('');
    setEnviando(true);
    try {
      await api.put(`/usuarios/${acceso.usuarioId}/password`, { password: nuevaPassword });
      setMensaje('Contraseña actualizada. Comunícasela.');
      setNuevaPassword('');
      setMostrarReset(false);
    } catch (err) {
      setError(err.message);
    } finally {
      setEnviando(false);
    }
  }

  async function revocarAcceso() {
    const avisoHermanos = ranura.permiteReutilizar
      ? ' Si esta cuenta también se usa para un hermano, ese otro acceso no se toca.'
      : '';
    if (!confirm(`¿Quitar ${ranura.etiqueta.toLowerCase()}?${avisoHermanos} Se puede volver a dar de alta más adelante.`)) return;
    setError('');
    setMensaje('');
    try {
      await api.delete(`/deportistas/${deportista.id}/acceso?parentesco=${ranura.parentesco}`);
      setMensaje('Acceso revocado.');
      onCambio();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div style={{ padding: '10px 0', borderBottom: '1px solid var(--color-borde, #e2ddd0)' }}>
      <strong>{ranura.etiqueta}</strong>
      {acceso ? (
        <div style={{ marginTop: 6 }}>
          <p className="nota">
            Ya tiene acceso{acceso.email ? ` (${acceso.email})` : ''} — entra con su email y contraseña.
          </p>
          {mensaje && <p className="nota" style={{ color: '#1a7a3a' }}>{mensaje}</p>}
          {error && <p className="error">{error}</p>}
          {!mostrarReset ? (
            <div className="acciones-fila">
              <button type="button" className="boton-lesion" onClick={() => setMostrarReset(true)}>Cambiar contraseña</button>
              <button type="button" className="boton-lesion" onClick={revocarAcceso}>Quitar acceso</button>
            </div>
          ) : (
            <form onSubmit={resetearPassword} className="acciones-fila" style={{ alignItems: 'center', flexWrap: 'wrap' }}>
              <input
                type="password"
                placeholder="Nueva contraseña (mín. 8 caracteres)"
                value={nuevaPassword}
                onChange={(e) => setNuevaPassword(e.target.value)}
                required
                minLength={8}
              />
              <button type="submit" className="boton-ancho" disabled={enviando}>Guardar</button>
              <button type="button" className="boton-lesion" onClick={() => setMostrarReset(false)}>Cancelar</button>
            </form>
          )}
        </div>
      ) : (
        <div style={{ marginTop: 6 }}>
          <p className="nota">Todavía no tiene este acceso.</p>
          {mensaje && <p className="nota" style={{ color: '#1a7a3a' }}>{mensaje}</p>}
          {error && <p className="error">{error}</p>}
          {!mostrarForm ? (
            <button type="button" className="boton-lesion" onClick={() => setMostrarForm(true)}>Crear acceso</button>
          ) : (
            <form onSubmit={crearAcceso} className="acciones-fila" style={{ alignItems: 'center', flexWrap: 'wrap' }}>
              <input
                type="email"
                placeholder={ranura.placeholderEmail}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
              <input
                type="password"
                placeholder={ranura.permiteReutilizar ? 'Contraseña (deja en blanco si ya tiene acceso por un hermano)' : 'Contraseña (mín. 8 caracteres)'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required={!ranura.permiteReutilizar}
                minLength={8}
              />
              <button type="submit" className="boton-ancho" disabled={enviando}>Crear</button>
              <button type="button" className="boton-lesion" onClick={() => setMostrarForm(false)}>Cancelar</button>
            </form>
          )}
        </div>
      )}
    </div>
  );
}

function AccesoApp({ deportista, onCambio }) {
  return (
    <div>
      <p className="nota" style={{ marginBottom: 10 }}>
        Hasta 3 accesos independientes a "Mi app" para este deportista: el suyo propio, el de su padre y el
        de su madre — cualquiera de ellos puede confirmar la asistencia a entrenamientos y partidos. Si el
        padre o la madre ya tiene acceso por otro hermano, escribe aquí el mismo email (sin contraseña) para
        que vea también a este deportista con la misma cuenta.
      </p>
      {RANURAS_ACCESO.map((ranura) => (
        <AccesoSlot key={ranura.parentesco} deportista={deportista} ranura={ranura} onCambio={onCambio} />
      ))}
    </div>
  );
}

// ---------- ficha completa: datos editables + historial de deportes ----------

function DeportistaDetalle({ deportistaId, puedeGestionar, onVolver }) {
  const { usuario, tieneRol } = useAuth();
  const [deportista, setDeportista] = useState(null);
  const [historial, setHistorial] = useState([]);
  const [fichaTecnica, setFichaTecnica] = useState([]);
  const [lesiones, setLesiones] = useState([]);
  const [estadisticas, setEstadisticas] = useState([]);
  const [equipoEditandoId, setEquipoEditandoId] = useState(null);
  const [equipoImprimiendoId, setEquipoImprimiendoId] = useState(null);
  const [deportesDisponibles, setDeportesDisponibles] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');

  // Administración/dirección deportiva ven las cuotas de cualquiera; un
  // deportista que entra con su propio usuario ve las suyas (el backend
  // hace la misma comprobación, esto es solo para no mostrar la sección
  // a quien el servidor le va a devolver un 403 de todas formas).
  const puedeVerCuotas = tieneRol('administrador', 'direccion_deportiva')
    || (deportista && usuario && deportista.usuarioId === usuario.id);

  async function cargarTodo() {
    setCargando(true);
    try {
      const [datos, periodos, ficha, lesionesDatos, estadisticasDatos] = await Promise.all([
        api.get(`/deportistas/${deportistaId}`),
        api.get(`/deportistas/${deportistaId}/historial-deportes`),
        api.get(`/deportistas/${deportistaId}/ficha-tecnica`).catch(() => []),
        api.get(`/lesiones/historico-de/${deportistaId}`).catch(() => []),
        api.get(`/deportistas/${deportistaId}/estadisticas`).then((r) => r.porDeporte || []).catch(() => []),
      ]);
      setDeportista(datos);
      setHistorial(periodos);
      setFichaTecnica(ficha);
      setLesiones(lesionesDatos);
      setEstadisticas(estadisticasDatos);
      setError('');
    } catch (err) {
      setError(err.message);
    } finally {
      setCargando(false);
    }
  }

  useEffect(() => {
    cargarTodo();
    api.get('/deportes').then(setDeportesDisponibles).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deportistaId]);

  async function guardarDatos(campos) {
    await api.put(`/deportistas/${deportistaId}`, campos);
    cargarTodo();
  }

  async function anadirPeriodo(datos) {
    await api.post(`/deportistas/${deportistaId}/historial-deportes`, datos);
    cargarTodo();
  }

  async function guardarFechasPeriodo(historialId, fechaAlta, fechaBaja) {
    await api.put(`/deportistas/${deportistaId}/historial-deportes/${historialId}`, { fechaAlta, fechaBaja });
    cargarTodo();
  }

  async function eliminarPeriodo(historialId) {
    if (!confirm('¿Eliminar este periodo del historial? No se puede deshacer.')) return;
    await api.delete(`/deportistas/${deportistaId}/historial-deportes/${historialId}`);
    cargarTodo();
  }

  async function guardarFichaTecnica(equipoId, datos) {
    await api.put(`/equipos/${equipoId}/deportistas/${deportistaId}/ficha-tecnica`, datos);
    setEquipoEditandoId(null);
    cargarTodo();
  }

  async function crearLesion(datos) {
    await api.post('/lesiones', { ...datos, deportistaId });
    cargarTodo();
  }

  async function anadirNotaLesion(lesionId, texto) {
    await api.post(`/lesiones/${lesionId}/notas`, { texto });
    cargarTodo();
  }

  async function darAltaLesion(lesionId, fechaAlta) {
    await api.put(`/lesiones/${lesionId}/alta`, { fechaAlta });
    cargarTodo();
  }

  async function eliminarLesion(lesionId) {
    if (!confirm('¿Eliminar este registro de lesión? No se puede deshacer.')) return;
    await api.delete(`/lesiones/${lesionId}`);
    cargarTodo();
  }

  if (cargando) return <p className="cargando">Cargando…</p>;
  if (error) return <p className="error">{error}</p>;
  if (!deportista) return null;

  if (equipoImprimiendoId) {
    const ft = fichaTecnica.find((f) => f.equipoId === equipoImprimiendoId);
    return (
      <div className="pantalla-informe-individual">
        <button className="boton-enlace" onClick={() => setEquipoImprimiendoId(null)}>
          ‹ Volver a la ficha
        </button>
        <CabeceraInforme
          titulo="Informe de jugador"
          subtitulo={`${deportista.nombre} ${deportista.apellidos}${ft ? ` · ${ft.equipoNombre}` : ''}`}
        />
        <div className="acciones-fila" style={{ margin: '12px 0' }}>
          <BotonInforme titulo={`informe ${deportista.nombre} ${deportista.apellidos}`} />
        </div>
        {ft && (
          <TarjetaInformeJugador
            {...deportista}
            {...ft}
            dorsal={ft.dorsal}
            equipoNombre={ft.equipoNombre}
            categoria={ft.categoria}
            actualizadoEn={ft.fichaActualizadaEn}
          />
        )}
      </div>
    );
  }

  return (
    <div className="pantalla-deportista-detalle">
      <button className="boton-enlace" onClick={onVolver}>
        ‹ Volver a deportistas
      </button>

      <CabeceraInforme titulo="Ficha del deportista" subtitulo={`${deportista.nombre} ${deportista.apellidos}`} />

      <div className="cabecera cabecera-ficha-persona">
        <span className={`avatar-circulo avatar-circulo-grande ${colorEtiqueta(deportista.nombre + deportista.apellidos)}`}>
          {iniciales(deportista.nombre, deportista.apellidos)}
        </span>
        <div>
          <h1 style={{ marginBottom: 4 }}>
            {deportista.nombre} {deportista.apellidos}
            {deportista.nombreDeportivo && <span className="nota" style={{ fontSize: 16, fontWeight: 400 }}> «{deportista.nombreDeportivo}»</span>}
          </h1>
          <div className="etiquetas-roles" style={{ margin: 0 }}>
            <span className={`badge-estado ${deportista.inactivo ? 'badge-inactivo' : 'badge-activo'}`}>
              {deportista.inactivo ? 'Inactivo' : 'Activo'}
            </span>
            {deportista.deportes?.map((dep) => (
              <span key={dep.id} className={`etiqueta-suave ${colorEtiqueta(dep.nombre)}`}>{dep.nombre}</span>
            ))}
          </div>
        </div>
        <div className="acciones-fila" style={{ marginLeft: 'auto' }}>
          <BotonInforme titulo={`ficha ${deportista.nombre} ${deportista.apellidos}`} />
        </div>
      </div>

      <div className="bloque-ficha">
        <h2>📋 Datos generales</h2>
        {puedeGestionar ? (
          <FormularioDatosGenerales deportista={deportista} onGuardar={guardarDatos} />
        ) : (
          <DatosGeneralesSoloLectura deportista={deportista} />
        )}
      </div>

      <div className="bloque-ficha">
        <h2>🩹 Histórico de lesiones</h2>
        <BloqueLesiones
          lesiones={lesiones}
          equiposDisponibles={fichaTecnica.map((ft) => ({ id: ft.equipoId, nombre: ft.equipoNombre }))}
          puedeGestionar={puedeGestionar}
          onCrear={crearLesion}
          onAnadirNota={anadirNotaLesion}
          onDarAlta={darAltaLesion}
          onEliminar={eliminarLesion}
        />
      </div>

      {fichaTecnica.length > 0 && (
        <div className="bloque-ficha">
          <h2>📝 Informe de jugador</h2>
          <div className="infj-lista">
            {fichaTecnica.map((ft) => (
              <div key={ft.equipoId}>
                <p className="nota" style={{ marginBottom: 6 }}>
                  <strong>{ft.equipoNombre}</strong> · {ft.deporteNombre}{ft.dorsal ? ` · dorsal ${ft.dorsal}` : ''}{' '}
                  {ft.puedeEditar && (
                    <button
                      className="boton-enlace"
                      onClick={() => setEquipoEditandoId((actual) => (actual === ft.equipoId ? null : ft.equipoId))}
                    >
                      {equipoEditandoId === ft.equipoId ? 'cerrar' : 'editar informe'}
                    </button>
                  )}{' '}
                  <button className="boton-enlace" onClick={() => setEquipoImprimiendoId(ft.equipoId)}>
                    🖨️ imprimir esta ficha
                  </button>
                </p>
                {equipoEditandoId === ft.equipoId ? (
                  <FormularioInformeJugador
                    jugador={{ ...deportista, ...ft, dorsal: ft.dorsal }}
                    deporteNombre={ft.deporteNombre}
                    equipoNombre={ft.equipoNombre}
                    categoria={ft.categoria}
                    onGuardar={(datos) => guardarFichaTecnica(ft.equipoId, datos)}
                  />
                ) : (
                  <TarjetaInformeJugador
                    {...deportista}
                    {...ft}
                    dorsal={ft.dorsal}
                    equipoNombre={ft.equipoNombre}
                    categoria={ft.categoria}
                    actualizadoEn={ft.fichaActualizadaEn}
                  />
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {estadisticas.some((e) => e.partidos) && (
        <div className="bloque-ficha">
          <h2>🎯 Estadísticas de partidos</h2>
          {estadisticas.filter((e) => e.partidos).map((e) => (
            <div key={e.equipoId} style={{ marginBottom: 14 }}>
              <p className="nota" style={{ marginBottom: 8 }}><strong>{e.equipoNombre}</strong> · {e.deporteNombre}</p>
              <div className="estlg-tarjetas-grid">
                <div className="estlg-tarjeta"><div className="valor">{e.partidos.convocatorias}</div><div className="etiqueta">Convocado</div></div>
                <div className="estlg-tarjeta"><div className="valor">{e.partidos.jugados}</div><div className="etiqueta">Jugados</div></div>
                <div className="estlg-tarjeta"><div className="valor">{e.partidos.minutos > 0 ? e.partidos.minutos : '–'}</div><div className="etiqueta">Minutos</div></div>
                <div className={`estlg-tarjeta ${e.partidos.goles > 0 ? 'ok' : ''}`}><div className="valor">{e.partidos.goles}</div><div className="etiqueta">Goles</div></div>
                <div className="estlg-tarjeta"><div className="valor">🟨 {e.partidos.amarillas}</div><div className="etiqueta">Amarillas</div></div>
                <div className="estlg-tarjeta"><div className="valor">🟥 {e.partidos.rojas}</div><div className="etiqueta">Rojas</div></div>
              </div>
            </div>
          ))}
          <p className="nota">Se calcula solo a partir de los Informes de partido; se actualiza automáticamente.</p>
        </div>
      )}

      {tieneRol('administrador') && (
        <div className="bloque-ficha">
          <h2>🔑 Acceso a "Mi app"</h2>
          <AccesoApp deportista={deportista} onCambio={cargarTodo} />
        </div>
      )}

      <div className="bloque-ficha">
        <h2>🗓️ Mi calendario</h2>
        <CalendarioDeportista deportistaId={deportistaId} />
      </div>

      <div className="bloque-ficha">
        <h2>📅 Historial de deportes practicados</h2>
        {historial.length === 0 ? (
          <p className="nota">Todavía no hay ningún periodo registrado.</p>
        ) : (
          <div className="tabla-scroll" style={{ marginBottom: 16 }}>
            <table className="tabla-usuarios">
              <thead>
                <tr>
                  <th>Deporte</th>
                  <th>Desde</th>
                  <th>Hasta</th>
                  <th>Estado</th>
                  {puedeGestionar && <th></th>}
                </tr>
              </thead>
              <tbody>
                {historial.map((periodo) => (
                  <FilaHistorial
                    key={periodo.id}
                    periodo={periodo}
                    puedeGestionar={puedeGestionar}
                    onGuardarFechas={(fechaAlta, fechaBaja) => guardarFechasPeriodo(periodo.id, fechaAlta, fechaBaja)}
                    onEliminar={() => eliminarPeriodo(periodo.id)}
                  />
                ))}
              </tbody>
            </table>
          </div>
        )}
        {puedeGestionar && (
          <FormularioNuevoPeriodo deportesDisponibles={deportesDisponibles} onAnadir={anadirPeriodo} />
        )}
      </div>

      <div className="bloque-ficha">
        <h2>💶 Histórico de cuotas</h2>
        {puedeVerCuotas ? (
          <HistoricoCuotas deportistaId={deportistaId} />
        ) : (
          <p className="nota">No tienes acceso a la información económica de este deportista.</p>
        )}
      </div>
    </div>
  );
}

// Resumen de cuotas de este deportista (todas las temporadas). La gestión
// completa (crear cuota, registrar pagos, previsión mensual…) vive en la
// pantalla de Cuotas — aquí solo se consulta de un vistazo.
function HistoricoCuotas({ deportistaId }) {
  const [cuotas, setCuotas] = useState(null);
  const [error, setError] = useState('');
  const [abiertaId, setAbiertaId] = useState(null);

  useEffect(() => {
    api.get(`/cuotas/deportista/${deportistaId}`)
      .then(setCuotas)
      .catch((err) => setError(err.message));
  }, [deportistaId]);

  if (error) return <p className="nota">No se ha podido consultar el histórico de cuotas ({error}).</p>;
  if (cuotas === null) return <p className="cargando">Cargando…</p>;
  if (cuotas.length === 0) return <p className="nota">Todavía no tiene ninguna cuota dada de alta.</p>;

  return (
    <div className="tabla-scroll" style={{ marginBottom: 16 }}>
      <table className="tabla-usuarios">
        <thead>
          <tr>
            <th>Deporte</th>
            <th>Concepto</th>
            <th>Total a pagar</th>
            <th>Pagado</th>
            <th>Pendiente</th>
            <th>Progreso</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {cuotas.map((c) => (
            <Fragment key={c.id}>
              <tr>
                <td>{c.deporteNombre}</td>
                <td>{c.concepto}</td>
                <td>{c.totalAPagar.toFixed(2)} €</td>
                <td>{c.totalPagado.toFixed(2)} €</td>
                <td className={c.pendiente > 0.001 ? 'texto-peligro' : ''}>{c.pendiente.toFixed(2)} €</td>
                <td><BarraCuotaMini pagado={c.totalPagado} total={c.totalAPagar} /></td>
                <td>
                  <button className="boton-enlace" onClick={() => setAbiertaId(abiertaId === c.id ? null : c.id)}>
                    {abiertaId === c.id ? 'Cerrar' : 'Ver pagos'}
                  </button>
                </td>
              </tr>
              {abiertaId === c.id && (
                <tr>
                  <td colSpan={7}><PagosDeCuota cuotaId={c.id} /></td>
                </tr>
              )}
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function PagosDeCuota({ cuotaId }) {
  const [detalle, setDetalle] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api.get(`/cuotas/${cuotaId}`).then(setDetalle).catch((err) => setError(err.message));
  }, [cuotaId]);

  if (error) return <p className="nota">{error}</p>;
  if (!detalle) return <p className="cargando">Cargando…</p>;
  if (detalle.pagos.length === 0) return <p className="nota">Todavía no hay pagos registrados en esta cuota.</p>;

  const ETIQUETAS_FORMA_PAGO = { efectivo: 'Efectivo', domiciliado: 'Domiciliado', tpv: 'TPV', transferencia: 'Transferencia' };

  return (
    <div className="lista-dashboard" style={{ padding: '8px 0' }}>
      {detalle.pagos.map((p) => (
        <div key={p.id} className="fila-inicio">
          <span className="nota fila-inicio-extra">{p.fecha?.slice(0, 10)}</span>
          <span>{p.descripcion || 'Pago'}</span>
          <span className="etiqueta-suave">{ETIQUETAS_FORMA_PAGO[p.formaPago] || p.formaPago}</span>
          <span className="fila-inicio-extra" style={{ fontWeight: 700 }}>+{Number(p.importe).toFixed(2)} €</span>
        </div>
      ))}
    </div>
  );
}

function DatosGeneralesSoloLectura({ deportista: d }) {
  return (
    <div className="tarjeta formulario-usuario">
      <p><strong>Nombre:</strong> {d.nombre} {d.apellidos}</p>
      <p><strong>Fecha de nacimiento:</strong> {d.fechaNacimiento?.slice(0, 10) || '—'}</p>
      <p><strong>Nº de socio:</strong> {d.numeroSocio || '—'}</p>
      <p><strong>DNI:</strong> {d.dni || '—'}</p>
      <p><strong>Teléfono deportista:</strong> {d.telefonoDeportista || '—'}</p>
      <p><strong>Teléfono padre/tutor:</strong> {d.telefonoPadre || '—'}</p>
      <p><strong>Teléfono madre/tutor:</strong> {d.telefonoMadre || '—'}</p>
      <p><strong>Email:</strong> {d.email || '—'}</p>
      <p><strong>Nacionalidad:</strong> {d.nacionalidad || '—'}</p>
      <p><strong>Altura:</strong> {d.alturaCm ? `${d.alturaCm} cm` : '—'}</p>
      <p><strong>Peso:</strong> {d.pesoKg ? `${d.pesoKg} kg` : '—'}</p>
    </div>
  );
}

function FormularioDatosGenerales({ deportista, onGuardar }) {
  const [campos, setCampos] = useState({
    nombre: deportista.nombre || '',
    apellidos: deportista.apellidos || '',
    fechaNacimiento: deportista.fechaNacimiento?.slice(0, 10) || '',
    nombreDeportivo: deportista.nombreDeportivo || '',
    numeroSocio: deportista.numeroSocio || '',
    dni: deportista.dni || '',
    telefonoDeportista: deportista.telefonoDeportista || '',
    telefonoPadre: deportista.telefonoPadre || '',
    telefonoMadre: deportista.telefonoMadre || '',
    email: deportista.email || '',
    nacionalidad: deportista.nacionalidad || '',
    alturaCm: deportista.alturaCm ?? '',
    pesoKg: deportista.pesoKg ?? '',
  });
  const [guardando, setGuardando] = useState(false);
  const [guardado, setGuardado] = useState(false);
  const [error, setError] = useState('');

  function actualizarCampo(campo, valor) {
    setCampos((actuales) => ({ ...actuales, [campo]: valor }));
    setGuardado(false);
  }

  async function manejarEnvio(evento) {
    evento.preventDefault();
    setError('');
    setGuardando(true);
    try {
      await onGuardar({
        ...campos,
        numeroSocio: campos.numeroSocio || undefined,
        nombreDeportivo: campos.nombreDeportivo || undefined,
        dni: campos.dni || undefined,
        telefonoDeportista: campos.telefonoDeportista || undefined,
        telefonoPadre: campos.telefonoPadre || undefined,
        telefonoMadre: campos.telefonoMadre || undefined,
        email: campos.email || undefined,
        nacionalidad: campos.nacionalidad || undefined,
        alturaCm: campos.alturaCm === '' ? undefined : Number(campos.alturaCm),
        pesoKg: campos.pesoKg === '' ? undefined : Number(campos.pesoKg),
      });
      setGuardado(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setGuardando(false);
    }
  }

  return (
    <form className="tarjeta formulario-usuario" onSubmit={manejarEnvio}>
      <label>
        Nombre
        <input value={campos.nombre} onChange={(e) => actualizarCampo('nombre', e.target.value)} required />
      </label>
      <label>
        Apellidos
        <input value={campos.apellidos} onChange={(e) => actualizarCampo('apellidos', e.target.value)} required />
      </label>
      <label>
        Fecha de nacimiento
        <input type="date" value={campos.fechaNacimiento} onChange={(e) => actualizarCampo('fechaNacimiento', e.target.value)} required />
      </label>
      <label>
        Nombre deportivo (alias, opcional)
        <input value={campos.nombreDeportivo} onChange={(e) => actualizarCampo('nombreDeportivo', e.target.value)} />
      </label>
      <label>
        Nº de socio (opcional)
        <input value={campos.numeroSocio} onChange={(e) => actualizarCampo('numeroSocio', e.target.value)} />
      </label>
      <label>
        DNI (opcional)
        <input value={campos.dni} onChange={(e) => actualizarCampo('dni', e.target.value)} />
      </label>
      <label>
        Teléfono del deportista
        <input value={campos.telefonoDeportista} onChange={(e) => actualizarCampo('telefonoDeportista', e.target.value)} />
      </label>
      <label>
        Teléfono del padre/tutor 1
        <input value={campos.telefonoPadre} onChange={(e) => actualizarCampo('telefonoPadre', e.target.value)} />
      </label>
      <label>
        Teléfono de la madre/tutor 2
        <input value={campos.telefonoMadre} onChange={(e) => actualizarCampo('telefonoMadre', e.target.value)} />
      </label>
      <label>
        Email (opcional)
        <input type="email" value={campos.email} onChange={(e) => actualizarCampo('email', e.target.value)} />
      </label>
      <label>
        Nacionalidad (opcional)
        <input value={campos.nacionalidad} onChange={(e) => actualizarCampo('nacionalidad', e.target.value)} />
      </label>
      <label>
        Altura en cm (opcional)
        <input type="number" min="0" value={campos.alturaCm} onChange={(e) => actualizarCampo('alturaCm', e.target.value)} />
      </label>
      <label>
        Peso en kg (opcional)
        <input type="number" min="0" value={campos.pesoKg} onChange={(e) => actualizarCampo('pesoKg', e.target.value)} />
      </label>

      {error && <p className="error">{error}</p>}

      <button type="submit" disabled={guardando}>
        {guardando ? 'Guardando…' : 'Guardar cambios'}
      </button>
      {guardado && !guardando && <p className="nota">Guardado.</p>}
    </form>
  );
}

function FilaHistorial({ periodo, puedeGestionar, onGuardarFechas, onEliminar }) {
  const [fechaAlta, setFechaAlta] = useState(periodo.fechaAlta?.slice(0, 10) || '');
  const [fechaBaja, setFechaBaja] = useState(periodo.fechaBaja?.slice(0, 10) || '');

  function alGuardar() {
    if (!fechaAlta) return;
    onGuardarFechas(fechaAlta, fechaBaja || null);
  }

  return (
    <tr>
      <td>{periodo.deporteNombre}</td>
      <td>
        {puedeGestionar ? (
          <input type="date" value={fechaAlta} onChange={(e) => setFechaAlta(e.target.value)} onBlur={alGuardar} />
        ) : (
          fechaAlta || '—'
        )}
      </td>
      <td>
        {puedeGestionar ? (
          <input type="date" value={fechaBaja} onChange={(e) => setFechaBaja(e.target.value)} onBlur={alGuardar} />
        ) : (
          fechaBaja || 'Actual'
        )}
      </td>
      <td>
        <span className={`badge-estado ${fechaBaja ? 'badge-inactivo' : 'badge-activo'}`}>
          {fechaBaja ? 'Finalizado' : 'Actual'}
        </span>
      </td>
      {puedeGestionar && (
        <td className="acciones-fila">
          <button className="boton-peligro" onClick={onEliminar}>Eliminar</button>
        </td>
      )}
    </tr>
  );
}

function FormularioNuevoPeriodo({ deportesDisponibles, onAnadir }) {
  const [deporteId, setDeporteId] = useState('');
  const [fechaAlta, setFechaAlta] = useState(new Date().toISOString().slice(0, 10));
  const [fechaBaja, setFechaBaja] = useState('');
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);

  async function manejarEnvio(evento) {
    evento.preventDefault();
    if (!deporteId || !fechaAlta) return;
    setError('');
    setEnviando(true);
    try {
      await onAnadir({ deporteId, fechaAlta, fechaBaja: fechaBaja || undefined });
      setFechaBaja('');
    } catch (err) {
      setError(err.message);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <form className="barra-filtros" onSubmit={manejarEnvio}>
      <select value={deporteId} onChange={(e) => setDeporteId(e.target.value)} required>
        <option value="" disabled>
          Añadir periodo de…
        </option>
        {deportesDisponibles.map((d) => (
          <option key={d.id} value={d.id}>
            {d.nombre}
          </option>
        ))}
      </select>
      <input type="date" value={fechaAlta} onChange={(e) => setFechaAlta(e.target.value)} required title="Fecha de alta" />
      <input type="date" value={fechaBaja} onChange={(e) => setFechaBaja(e.target.value)} title="Fecha de baja (vacío = hasta ahora)" />
      <button type="submit" disabled={enviando}>
        Añadir periodo
      </button>
      {error && <p className="error">{error}</p>}
    </form>
  );
}

// ---------- histórico de lesiones ----------
// Una lesión es una fila con fecha de baja y, si sigue lesionado, sin
// fecha de alta todavía (ver database/42_lesiones_historial.sql y
// routes/lesiones.js). Mientras no se le dé el alta aquí (o desde "Datos
// médicos"), el jugador sale como lesionado en toda la app: su ficha
// técnica, la plantilla del equipo y el resumen de Inicio.
