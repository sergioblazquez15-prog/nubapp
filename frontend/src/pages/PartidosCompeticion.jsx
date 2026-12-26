// Partidos de competición — misma pantalla que Calendario total
// (Partidos.jsx), filtrada a liga/copa/torneo (todo lo que no sea
// amistoso). Ver Amistosos.jsx para el mismo criterio en sentido
// contrario.
import Partidos from './Partidos';

export default function PartidosCompeticion() {
  return <Partidos filtroTipo="competicion" />;
}
