// Cabecera + navegación, comunes a todas las pantallas ya logueadas.
// Los enlaces que se muestran dependen del rol del usuario.
//
// Estructura agrupada (Datos plantilla / Planificación deportiva /
// Competición / Scout / Redes sociales / Configuración), reorganizada a
// petición de Sergio para separar mejor "datos de jugadores" de
// "planificación del entrenador" y para que Competición tenga su propio
// grupo con calendario, amistosos, partidos de competición, clasificación
// y estadísticas por separado. El monitor es el perfil más limitado:
// solo ve Plantillas, Fichas individuales, Asistencia y Sesiones — nada
// de ejercicios, planificación, competición ni scout. Cuotas y Usuarios
// siguen reservados a administración/dirección deportiva (datos
// económicos y de cuentas).
import { NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import escudoAdnb from '../assets/escudo-adnb.png';
import { puedeNavegar } from '../utils/guardiaNavegacion';

const PERSONAL_TECNICO = ['administrador', 'direccion_deportiva', 'coordinador', 'entrenador'];
const GESTION_DEPORTIVA = ['administrador', 'direccion_deportiva', 'coordinador'];
const ACCESO_TOTAL_LECTURA = ['administrador', 'direccion_deportiva'];
// Mismo criterio que REDES_SOCIALES en App.jsx y en el backend
// (middleware/permisos.js): administración, dirección deportiva y el
// nuevo rol community_manager.
const REDES_SOCIALES = ['administrador', 'direccion_deportiva', 'community_manager'];

function EnlaceNav({ to, icono, children }) {
  return (
    <NavLink
      to={to}
      end={to === '/'}
      className={({ isActive }) => `enlace-nav${isActive ? ' activo' : ''}`}
      // Si hay un análisis de vídeo en marcha (ver utils/guardiaNavegacion),
      // pregunta antes de abandonar esta pantalla - cambiar de apartado
      // del menú no recarga la página, así que el aviso del navegador al
      // cerrar la pestaña no sirve aquí.
      onClick={(e) => { if (!puedeNavegar()) e.preventDefault(); }}
    >
      <span className="icono-nav">{icono}</span>
      {children}
    </NavLink>
  );
}

export function Layout() {
  const { usuario, cerrarSesion, tieneRol } = useAuth();

  const veDireccionDeportiva = tieneRol(...PERSONAL_TECNICO) || tieneRol('monitor');
  const veAmplioDireccionDeportiva = tieneRol(...PERSONAL_TECNICO); // todo menos monitor
  const veFichaYAsistencia = tieneRol(...PERSONAL_TECNICO) || tieneRol('monitor');
  const veConfiguracion = tieneRol(...ACCESO_TOTAL_LECTURA) || tieneRol(...GESTION_DEPORTIVA);

  return (
    <div className="app-shell">
      <header className="barra-navegacion">
        <div className="marca-club">
          <img src={escudoAdnb} alt="Escudo AD Nuevo Baztán" className="escudo-barra-navegacion" />
          <span className="marca">NUBAPP</span>
        </div>
        <nav>
          <EnlaceNav to="/" icono="🏠">Inicio</EnlaceNav>

          {veDireccionDeportiva && (
            <div className="grupo-nav">
              <div className="grupo-nav-titulo">Datos plantilla</div>
              {(veAmplioDireccionDeportiva || tieneRol('monitor')) && <EnlaceNav to="/equipos" icono="⚽">Plantillas</EnlaceNav>}
              {veFichaYAsistencia && <EnlaceNav to="/deportistas" icono="🧑‍🤝‍🧑">Fichas individuales</EnlaceNav>}
              {veFichaYAsistencia && <EnlaceNav to="/estadisticas-jugadores" icono="🎯">Estadísticas de jugadores</EnlaceNav>}
              {veAmplioDireccionDeportiva && <EnlaceNav to="/datos-medicos" icono="🩹">Datos médicos</EnlaceNav>}
              {tieneRol(...GESTION_DEPORTIVA) && <EnlaceNav to="/solicitudes-alta" icono="📨">Solicitudes de alta</EnlaceNav>}
            </div>
          )}

          {veDireccionDeportiva && (
            <div className="grupo-nav">
              <div className="grupo-nav-titulo">Planificación deportiva</div>
              {veAmplioDireccionDeportiva && <EnlaceNav to="/ejercicios" icono="📋">Base de ejercicios</EnlaceNav>}
              {veAmplioDireccionDeportiva && <EnlaceNav to="/metodologia" icono="🗓️">Planificación general</EnlaceNav>}
              {veFichaYAsistencia && <EnlaceNav to="/sesiones" icono="🗒️">Sesiones</EnlaceNav>}
              {veFichaYAsistencia && <EnlaceNav to="/asistencia" icono="✅">Asistencia</EnlaceNav>}
              {veAmplioDireccionDeportiva && <EnlaceNav to="/informes-partido" icono="📄">Informes de partido</EnlaceNav>}
              {tieneRol(...GESTION_DEPORTIVA) && <EnlaceNav to="/festivos" icono="📅">Días festivos</EnlaceNav>}
            </div>
          )}

          {veAmplioDireccionDeportiva && (
            <div className="grupo-nav">
              <div className="grupo-nav-titulo">Competición</div>
              <EnlaceNav to="/partidos" icono="🏟️">Calendario total</EnlaceNav>
              <EnlaceNav to="/amistosos" icono="🤝">Amistosos</EnlaceNav>
              <EnlaceNav to="/partidos-competicion" icono="🏆">Partidos de competición</EnlaceNav>
              <EnlaceNav to="/clasificacion" icono="📊">Clasificación</EnlaceNav>
              <EnlaceNav to="/estadisticas" icono="📈">Estadísticas</EnlaceNav>
            </div>
          )}

          {veAmplioDireccionDeportiva && (
            <div className="grupo-nav">
              <div className="grupo-nav-titulo">Scout</div>
              <EnlaceNav to="/scout/video" icono="🎥">Vídeo</EnlaceNav>
              <EnlaceNav to="/scout/jugadores-rivales" icono="🔎">Jugadores rivales</EnlaceNav>
            </div>
          )}

          {/* El community_manager no entra en "Dirección deportiva", así
              que aquí también se le da acceso de consulta al calendario
              de partidos (sin botones de gestión: Partidos.jsx ya se
              encarga de eso según el rol). Admin/dirección ya tienen ese
              enlace arriba, así que no se repite para ellos. */}
          {tieneRol(...REDES_SOCIALES) && (
            <div className="grupo-nav">
              <div className="grupo-nav-titulo">Redes sociales</div>
              {!veAmplioDireccionDeportiva && (
                <EnlaceNav to="/partidos" icono="🏟️">Calendario de partidos</EnlaceNav>
              )}
              <EnlaceNav to="/redes-sociales" icono="📱">Carteles y Stories</EnlaceNav>
            </div>
          )}

          {veConfiguracion && (
            <div className="grupo-nav">
              <div className="grupo-nav-titulo">Configuración</div>
              {tieneRol(...ACCESO_TOTAL_LECTURA) && <EnlaceNav to="/cuotas" icono="💶">Cuotas</EnlaceNav>}
              {tieneRol(...ACCESO_TOTAL_LECTURA) && <EnlaceNav to="/usuarios" icono="🔑">Usuarios</EnlaceNav>}
              {tieneRol(...GESTION_DEPORTIVA) && <EnlaceNav to="/traspaso-temporada" icono="➡️">Traspaso de temporada</EnlaceNav>}
            </div>
          )}
        </nav>
        <div className="usuario-actual">
          <span>{usuario?.nombreCompleto}</span>
          <button onClick={() => { if (puedeNavegar()) cerrarSesion(); }}>Salir</button>
        </div>
      </header>
      <main>
        <Outlet />
      </main>
    </div>
  );
}
