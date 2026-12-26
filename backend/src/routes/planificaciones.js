// Planificación general: el calendario de conceptos/contenido por equipo
// (mes y semana) que Sergio pidió para "Planificación general" — cada
// equipo lleva el suyo (lo rellena su entrenador/coordinador), y
// dirección deportiva/administrador ven y pueden editar el de TODOS los
// equipos, no solo el suyo. Una fila por equipo/temporada/año/mes
// (`planificaciones_mensuales`) y otra por equipo/temporada/semana
// (`planificaciones_semanales`, el lunes de esa semana como clave) — ver
// database/03_schema_ejercicios.sql y database/40_planificacion_calendario_sesiones.sql.
const express = require('express');
const router = express.Router();
const pool = require('../config/db');
const { autenticar } = require('../middleware/auth');
const { ACCESO_TOTAL_LECTURA, GESTION_DEPORTIVA } = require('../middleware/permisos');

function filaAPlanificacion(fila) {
  return {
    id: fila.id,
    equipoId: fila.equipo_id,
    temporadaId: fila.temporada_id,
    anio: fila.anio,
    mes: fila.mes,
    contenido: fila.contenido,
  };
}

function filaAPlanificacionSemanal(fila) {
  return {
    id: fila.id,
    equipoId: fila.equipo_id,
    temporadaId: fila.temporada_id,
    semanaInicio: fila.semana_inicio,
    contenido: fila.contenido,
  };
}

async function usuarioEsPersonalDelEquipo(usuarioId, equipoId) {
  const { rows } = await pool.query(
    'SELECT 1 FROM equipo_personal WHERE equipo_id = $1 AND usuario_id = $2 LIMIT 1',
    [equipoId, usuarioId]
  );
  return rows.length > 0;
}

async function puedeVerEquipo(req, equipoId) {
  const { roles, id: usuarioId } = req.usuario;
  if (roles.some((r) => ACCESO_TOTAL_LECTURA.includes(r))) return true;
  return usuarioEsPersonalDelEquipo(usuarioId, equipoId);
}

// Quién puede FIJAR contenido: dirección deportiva/administrador/
// coordinador (cualquier equipo) o el propio personal técnico de ESE
// equipo (para que cada entrenador lleve el suyo, como pidió Sergio).
async function puedeEditarEquipo(req, equipoId) {
  const { roles, id: usuarioId } = req.usuario;
  if (roles.some((r) => GESTION_DEPORTIVA.includes(r))) return true;
  return usuarioEsPersonalDelEquipo(usuarioId, equipoId);
}

// GET /api/planificaciones?equipoId=&temporadaId= - los meses ya
// planificados de ese equipo/temporada.
router.get('/', autenticar, async (req, res) => {
  const { equipoId, temporadaId } = req.query;
  if (!equipoId || !temporadaId) return res.status(400).json({ error: 'equipoId y temporadaId son obligatorios' });
  if (!(await puedeVerEquipo(req, equipoId))) {
    return res.status(403).json({ error: 'No tienes permiso para esto' });
  }
  try {
    const { rows } = await pool.query(
      'SELECT * FROM planificaciones_mensuales WHERE equipo_id = $1 AND temporada_id = $2 ORDER BY anio, mes',
      [equipoId, temporadaId]
    );
    res.json(rows.map(filaAPlanificacion));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al consultar la planificación' });
  }
});

// PUT /api/planificaciones - fija (crea o actualiza) el contenido de un
// mes concreto. Dirección deportiva/administrador/coordinador (de
// cualquier equipo) o el propio entrenador/personal de ese equipo.
router.put('/', autenticar, async (req, res) => {
  const { id: usuarioId } = req.usuario;
  const { equipoId, temporadaId, anio, mes, contenido } = req.body;
  if (!equipoId || !temporadaId || !anio || !mes) {
    return res.status(400).json({ error: 'equipoId, temporadaId, anio y mes son obligatorios' });
  }
  if (mes < 1 || mes > 12) return res.status(400).json({ error: 'mes debe estar entre 1 y 12' });
  if (!(await puedeEditarEquipo(req, equipoId))) {
    return res.status(403).json({ error: 'No tienes permiso para esto' });
  }
  try {
    const { rows } = await pool.query(
      `INSERT INTO planificaciones_mensuales (equipo_id, temporada_id, anio, mes, contenido, creado_por)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (equipo_id, temporada_id, anio, mes) DO UPDATE SET
         contenido = EXCLUDED.contenido
       RETURNING id`,
      [equipoId, temporadaId, anio, mes, contenido || '', usuarioId]
    );
    res.json({ id: rows[0].id, ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al guardar la planificación' });
  }
});

// DELETE /api/planificaciones/:id - borrar el contenido de un mes.
router.delete('/:id', autenticar, async (req, res) => {
  try {
    const { rows: actual } = await pool.query('SELECT equipo_id FROM planificaciones_mensuales WHERE id = $1', [req.params.id]);
    if (!actual[0]) return res.status(404).json({ error: 'No encontrada' });
    if (!(await puedeEditarEquipo(req, actual[0].equipo_id))) {
      return res.status(403).json({ error: 'No tienes permiso para esto' });
    }
    const { rows } = await pool.query('DELETE FROM planificaciones_mensuales WHERE id = $1 RETURNING id', [req.params.id]);
    if (!rows[0]) return res.status(404).json({ error: 'No encontrada' });
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al eliminar la planificación' });
  }
});

// --- Planificación semanal (mismo patrón, pero por semana) --------------

// GET /api/planificaciones/semanales?equipoId=&temporadaId=
router.get('/semanales', autenticar, async (req, res) => {
  const { equipoId, temporadaId } = req.query;
  if (!equipoId || !temporadaId) return res.status(400).json({ error: 'equipoId y temporadaId son obligatorios' });
  if (!(await puedeVerEquipo(req, equipoId))) {
    return res.status(403).json({ error: 'No tienes permiso para esto' });
  }
  try {
    const { rows } = await pool.query(
      'SELECT * FROM planificaciones_semanales WHERE equipo_id = $1 AND temporada_id = $2 ORDER BY semana_inicio',
      [equipoId, temporadaId]
    );
    res.json(rows.map(filaAPlanificacionSemanal));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al consultar la planificación semanal' });
  }
});

// PUT /api/planificaciones/semanales - fija (crea o actualiza) el
// contenido de una semana concreta (semanaInicio: el lunes, AAAA-MM-DD).
router.put('/semanales', autenticar, async (req, res) => {
  const { id: usuarioId } = req.usuario;
  const { equipoId, temporadaId, semanaInicio, contenido } = req.body;
  if (!equipoId || !temporadaId || !semanaInicio) {
    return res.status(400).json({ error: 'equipoId, temporadaId y semanaInicio son obligatorios' });
  }
  if (!(await puedeEditarEquipo(req, equipoId))) {
    return res.status(403).json({ error: 'No tienes permiso para esto' });
  }
  try {
    const { rows } = await pool.query(
      `INSERT INTO planificaciones_semanales (equipo_id, temporada_id, semana_inicio, contenido, creado_por)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (equipo_id, temporada_id, semana_inicio) DO UPDATE SET
         contenido = EXCLUDED.contenido
       RETURNING id`,
      [equipoId, temporadaId, semanaInicio, contenido || '', usuarioId]
    );
    res.json({ id: rows[0].id, ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al guardar la planificación semanal' });
  }
});

// DELETE /api/planificaciones/semanales/:id
router.delete('/semanales/:id', autenticar, async (req, res) => {
  try {
    const { rows: actual } = await pool.query('SELECT equipo_id FROM planificaciones_semanales WHERE id = $1', [req.params.id]);
    if (!actual[0]) return res.status(404).json({ error: 'No encontrada' });
    if (!(await puedeEditarEquipo(req, actual[0].equipo_id))) {
      return res.status(403).json({ error: 'No tienes permiso para esto' });
    }
    const { rows } = await pool.query('DELETE FROM planificaciones_semanales WHERE id = $1 RETURNING id', [req.params.id]);
    if (!rows[0]) return res.status(404).json({ error: 'No encontrada' });
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al eliminar la planificación semanal' });
  }
});

module.exports = router;
