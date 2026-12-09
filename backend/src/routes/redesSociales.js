// Redes sociales: datos para los carteles de horarios/resultados y las
// historias de Instagram que genera el apartado "Redes sociales"
// (pensado para el nuevo rol community_manager, que no tiene acceso a
// nada más de la app). La generación de la imagen en sí (dibujar sobre
// un <canvas>) se hace en el frontend - aquí solo se entrega, para un
// rango de fechas, qué partidos hay (jugados o no, con su resultado si
// lo tienen) y qué equipos descansan esa semana. El mismo endpoint sirve
// tanto para el cartel de horarios (partidos próximos) como para el de
// resultados (partidos ya jugados, filtrando por "jugado" en el
// frontend) - los datos de origen son los mismos partidos de siempre,
// así que cualquier equipo cuyo calendario se actualice solo mediante el
// enlace de la RFFM entra aquí automáticamente en cuanto ese partido se
// sincroniza, sin nada que hacer aparte.
const express = require('express');
const router = express.Router();
const pool = require('../config/db');
const { autenticar } = require('../middleware/auth');
const { requiereRol, REDES_SOCIALES } = require('../middleware/permisos');

// GET /api/redes-sociales/semana?fechaInicio=YYYY-MM-DD&fechaFin=YYYY-MM-DD
//
// Devuelve dos cosas:
//  - partidos: los partidos de deportes de equipo (fútbol, baloncesto...)
//    de cualquier equipo activo, en ese rango de fechas (ambos incluidos).
//  - equiposSinPartido: los equipos activos que, en ese mismo rango, NO
//    tienen ningún partido - para poder marcarlos como "descansa" en el
//    cartel, igual que se hace a mano en los carteles actuales.
//
// Solo se tienen en cuenta equipos de la temporada activa (si hay varias
// marcadas como activa a la vez, entran todas - no debería darse en el
// uso normal del club).
router.get('/semana', autenticar, requiereRol(...REDES_SOCIALES), async (req, res) => {
  const { fechaInicio, fechaFin } = req.query;
  if (!fechaInicio || !fechaFin) {
    return res.status(400).json({ error: 'fechaInicio y fechaFin son obligatorios (YYYY-MM-DD)' });
  }
  try {
    const { rows: equipos } = await pool.query(
      `SELECT e.id, e.nombre, e.categoria, dep.nombre AS deporte_nombre
       FROM equipos e
       JOIN deportes dep ON dep.id = e.deporte_id
       JOIN temporadas t ON t.id = e.temporada_id
       WHERE dep.tipo = 'equipo' AND e.inactivo = FALSE AND t.activa = TRUE
       ORDER BY dep.nombre, e.nombre`
    );

    const { rows: partidosFilas } = await pool.query(
      `SELECT p.id, p.equipo_id, p.fecha, p.hora, p.rival, p.local_visitante, p.sede,
              p.resultado_propio, p.resultado_rival, p.jugado,
              e.nombre AS equipo_nombre, e.categoria, dep.nombre AS deporte_nombre
       FROM partidos p
       JOIN equipos e ON e.id = p.equipo_id
       JOIN deportes dep ON dep.id = e.deporte_id
       JOIN temporadas t ON t.id = e.temporada_id
       WHERE dep.tipo = 'equipo' AND e.inactivo = FALSE AND t.activa = TRUE
             AND p.fecha BETWEEN $1 AND $2
       ORDER BY p.fecha ASC, p.hora ASC NULLS LAST`,
      [fechaInicio, fechaFin]
    );

    const partidos = partidosFilas.map((f) => ({
      id: f.id,
      equipoId: f.equipo_id,
      equipoNombre: f.equipo_nombre,
      categoria: f.categoria,
      deporteNombre: f.deporte_nombre,
      fecha: f.fecha,
      hora: f.hora,
      rival: f.rival,
      localVisitante: f.local_visitante,
      sede: f.sede,
      resultadoPropio: f.resultado_propio,
      resultadoRival: f.resultado_rival,
      jugado: f.jugado,
    }));

    const equiposConPartido = new Set(partidos.map((p) => p.equipoId));
    const equiposSinPartido = equipos
      .filter((e) => !equiposConPartido.has(e.id))
      .map((e) => ({
        id: e.id,
        equipoNombre: e.nombre,
        categoria: e.categoria,
        deporteNombre: e.deporte_nombre,
      }));

    res.json({ partidos, equiposSinPartido });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al consultar los partidos de la semana' });
  }
});

module.exports = router;
