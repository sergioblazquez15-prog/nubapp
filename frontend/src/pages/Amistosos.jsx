// Amistosos — misma pantalla que Calendario total (Partidos.jsx), pero
// ya filtrada a los partidos amistosos. No es una pantalla distinta de
// verdad: es la reorganización del menú pedida por Sergio, donde
// Competición pasa a tener un enlace propio solo para amistosos en vez
// de tener que filtrar a mano cada vez.
import Partidos from './Partidos';

export default function Amistosos() {
  return <Partidos filtroTipo="amistoso" />;
}
