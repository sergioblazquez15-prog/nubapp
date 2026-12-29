import { Routes, Route, Navigate } from 'react-router-dom';
import Login from './pages/Login';
import Inicio from './pages/Inicio';
import DeportistaApp from './pages/DeportistaApp';
import Usuarios from './pages/Usuarios';
import Deportistas from './pages/Deportistas';
import DatosMedicos from './pages/DatosMedicos';
import EstadisticasJugadores from './pages/EstadisticasJugadores';
import Equipos from './pages/Equipos';
import Partidos from './pages/Partidos';
import Directo from './pages/Directo';
import Cuotas from './pages/Cuotas';
import Ejercicios from './pages/Ejercicios';
import Metodologia from './pages/Metodologia';
import Competiciones from './pages/Competiciones';
import Asistencia from './pages/Asistencia';
import Sesiones from './pages/Sesiones';
import DisenoSesion from './pages/metodologia/DisenoSesion';
import Amistosos from './pages/Amistosos';
import PartidosCompeticion from './pages/PartidosCompeticion';
import InformePartido from './pages/InformePartido';
import InformesPartido from './pages/InformesPartido';
import Clasificacion from './pages/Clasificacion';
import Estadisticas from './pages/Estadisticas';
import Scout from './pages/Scout';
import AnalisisVideo from './pages/scout/AnalisisVideo';
import JugadoresRivales from './pages/scout/JugadoresRivales';
import RedesSociales from './pages/RedesSociales';
import TraspasoTemporada from './pages/TraspasoTemporada';
import Festivos from './pages/Festivos';
import SolicitudesAlta from './pages/SolicitudesAlta';
import AltaPublica from './pages/AltaPublica';
import { Layout } from './components/Layout';
import { RutaProtegida } from './components/RutaProtegida';
import { useAuth } from './auth/AuthContext';

// Perfiles con acceso amplio a "Dirección deportiva" (banco de
// ejercicios, planificación, competición). El monitor queda fuera de
// este grupo a propósito: su perfil solo entra a Fichas individuales,
// Asistencia y Equipos (ver PERSONAL_TECNICO_Y_MONITOR más abajo) — en
// Equipos, solo para ver sus propios equipos asignados y gestionar su
// horario de entrenamiento; nunca para crear/editar equipos, fichar
// jugadores ni el banco de ejercicios (eso sigue gestionado dentro de
// Equipos.jsx con el rol real, no con el acceso a la ruta).
const PERSONAL_TECNICO = ['administrador', 'direccion_deportiva', 'coordinador', 'entrenador'];
const PERSONAL_TECNICO_Y_MONITOR = [...PERSONAL_TECNICO, 'monitor'];
const GESTION_DEPORTIVA = ['administrador', 'direccion_deportiva', 'coordinador'];
const ACCESO_TOTAL_LECTURA = ['administrador', 'direccion_deportiva'];
const PERSONAL_CLUB = ['administrador', 'direccion_deportiva', 'coordinador', 'entrenador', 'monitor'];

// Quién entra a "Redes sociales" (carteles de horarios e historias de
// Instagram) - mismo criterio que REDES_SOCIALES en el backend,
// middleware/permisos.js. El community_manager es un rol nuevo, solo
// para esto.
const REDES_SOCIALES = ['administrador', 'direccion_deportiva', 'community_manager'];

// Un usuario que SOLO tiene el rol "deportista" (sin ningún rol de
// personal del club) no tiene nada que hacer en el panel de Inicio de
// dirección deportiva - "/" le manda directo a su propia app.
function InicioOMiApp() {
  const { tieneRol } = useAuth();
  if (tieneRol('deportista') && !tieneRol(...PERSONAL_CLUB)) {
    return <Navigate to="/mi-app" replace />;
  }
  return <Inicio />;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />

      {/* Enlace público de alta de un equipo (ver botón "Enlace de alta"
          en la ficha de cada equipo): sin login, fuera del layout con
          menú, como Login. */}
      <Route path="/alta/:token" element={<AltaPublica />} />

      {/* Directo a pantalla completa: fuera del layout con menú a
          propósito (como Login), para que ocupe toda la pantalla sin la
          cabecera de navegación por encima. */}
      <Route
        path="/partidos/:id/directo"
        element={
          <RutaProtegida roles={PERSONAL_TECNICO}>
            <Directo />
          </RutaProtegida>
        }
      />

      {/* App del deportista: fuera del layout con menú de dirección
          deportiva (como Directo y Login), con su propia cabecera y
          navegación inferior pensadas para el móvil. */}
      <Route
        path="/mi-app"
        element={
          <RutaProtegida roles={['deportista']}>
            <DeportistaApp />
          </RutaProtegida>
        }
      />

      <Route
        element={
          <RutaProtegida>
            <Layout />
          </RutaProtegida>
        }
      >
        <Route path="/" element={<InicioOMiApp />} />
        <Route
          path="/deportistas"
          element={
            <RutaProtegida roles={PERSONAL_TECNICO_Y_MONITOR}>
              <Deportistas />
            </RutaProtegida>
          }
        />
        <Route
          path="/deportistas/:id"
          element={
            <RutaProtegida roles={PERSONAL_TECNICO_Y_MONITOR}>
              <Deportistas />
            </RutaProtegida>
          }
        />
        <Route
          path="/datos-medicos"
          element={
            <RutaProtegida roles={PERSONAL_TECNICO}>
              <DatosMedicos />
            </RutaProtegida>
          }
        />
        <Route
          path="/estadisticas-jugadores"
          element={
            <RutaProtegida roles={PERSONAL_TECNICO_Y_MONITOR}>
              <EstadisticasJugadores />
            </RutaProtegida>
          }
        />
        <Route
          path="/asistencia"
          element={
            <RutaProtegida roles={PERSONAL_TECNICO_Y_MONITOR}>
              <Asistencia />
            </RutaProtegida>
          }
        />
        <Route
          path="/sesiones"
          element={
            <RutaProtegida roles={PERSONAL_TECNICO_Y_MONITOR}>
              <Sesiones />
            </RutaProtegida>
          }
        />
        <Route
          path="/sesiones/:id/diseno"
          element={
            <RutaProtegida roles={PERSONAL_TECNICO_Y_MONITOR}>
              <DisenoSesion />
            </RutaProtegida>
          }
        />
        <Route
          path="/equipos"
          element={
            <RutaProtegida roles={PERSONAL_TECNICO_Y_MONITOR}>
              <Equipos />
            </RutaProtegida>
          }
        />
        <Route
          path="/partidos"
          element={
            // community_manager entra aquí solo en consulta: no está en
            // GESTION_DEPORTIVA, así que dentro de Partidos.jsx
            // "puedeGestionar" ya le sale false solo y no ve ningún
            // botón de crear/editar/eliminar/directo.
            <RutaProtegida roles={[...PERSONAL_TECNICO, 'community_manager']}>
              <Partidos />
            </RutaProtegida>
          }
        />
        <Route
          path="/amistosos"
          element={
            <RutaProtegida roles={[...PERSONAL_TECNICO, 'community_manager']}>
              <Amistosos />
            </RutaProtegida>
          }
        />
        <Route
          path="/partidos-competicion"
          element={
            <RutaProtegida roles={[...PERSONAL_TECNICO, 'community_manager']}>
              <PartidosCompeticion />
            </RutaProtegida>
          }
        />
        <Route
          path="/informes-partido"
          element={
            <RutaProtegida roles={PERSONAL_TECNICO}>
              <InformesPartido />
            </RutaProtegida>
          }
        />
        <Route
          path="/partidos/:id/informe"
          element={
            <RutaProtegida roles={PERSONAL_TECNICO}>
              <InformePartido />
            </RutaProtegida>
          }
        />
        <Route
          path="/clasificacion"
          element={
            <RutaProtegida roles={PERSONAL_TECNICO}>
              <Clasificacion />
            </RutaProtegida>
          }
        />
        <Route
          path="/estadisticas"
          element={
            <RutaProtegida roles={PERSONAL_TECNICO}>
              <Estadisticas />
            </RutaProtegida>
          }
        />
        <Route
          path="/usuarios"
          element={
            <RutaProtegida roles={ACCESO_TOTAL_LECTURA}>
              <Usuarios />
            </RutaProtegida>
          }
        />
        <Route
          path="/cuotas"
          element={
            <RutaProtegida roles={ACCESO_TOTAL_LECTURA}>
              <Cuotas />
            </RutaProtegida>
          }
        />
        <Route
          path="/ejercicios"
          element={
            <RutaProtegida roles={PERSONAL_TECNICO}>
              <Ejercicios />
            </RutaProtegida>
          }
        />
        <Route
          path="/metodologia"
          element={
            <RutaProtegida roles={PERSONAL_TECNICO}>
              <Metodologia />
            </RutaProtegida>
          }
        />
        <Route
          path="/competiciones"
          element={
            <RutaProtegida roles={PERSONAL_TECNICO}>
              <Competiciones />
            </RutaProtegida>
          }
        />
        <Route
          path="/scout"
          element={
            <RutaProtegida roles={PERSONAL_TECNICO}>
              <Scout />
            </RutaProtegida>
          }
        />
        <Route
          path="/scout/video"
          element={
            <RutaProtegida roles={PERSONAL_TECNICO}>
              <AnalisisVideo />
            </RutaProtegida>
          }
        />
        <Route
          path="/scout/jugadores-rivales"
          element={
            <RutaProtegida roles={PERSONAL_TECNICO}>
              <JugadoresRivales />
            </RutaProtegida>
          }
        />
        <Route
          path="/redes-sociales"
          element={
            <RutaProtegida roles={REDES_SOCIALES}>
              <RedesSociales />
            </RutaProtegida>
          }
        />
        <Route
          path="/traspaso-temporada"
          element={
            <RutaProtegida roles={GESTION_DEPORTIVA}>
              <TraspasoTemporada />
            </RutaProtegida>
          }
        />
        <Route
          path="/festivos"
          element={
            <RutaProtegida roles={GESTION_DEPORTIVA}>
              <Festivos />
            </RutaProtegida>
          }
        />
        <Route
          path="/solicitudes-alta"
          element={
            <RutaProtegida roles={GESTION_DEPORTIVA}>
              <SolicitudesAlta />
            </RutaProtegida>
          }
        />
      </Route>
    </Routes>
  );
}
