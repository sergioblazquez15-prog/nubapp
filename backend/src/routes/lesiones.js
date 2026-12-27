// Histórico de lesiones (apartado "Datos médicos" + bloque en la ficha
// del deportista). Sustituye al viejo booleano deportistas.lesionado: una
// lesión es una fila con fecha_baja y, mientras sigue lesionado,
// fecha_alta a NULL. Dar de alta es, sencillamente, rellenar fecha_alta.
//
// Permisos (igual que marcar lesión en deportistas.js antes de este
// cambio): administrador y dirección deportiva ven y gestionan las
// lesiones de cualquier deportista; cualquier otro perfil con ficha de
// personal técnico (coordinador/entrenador/monitor) solo las de SUS
// deportistas (los de los equipos donde está en equipo_personal).
const express = require('express');
const router = express.Router();
const pool = require('../config/db');
const { autenticar } = require('../middleware/auth');
const { ACCESO_TOTAL_LECTURA } = require('../middleware/permisos');

async function tieneAccesoPorEquipo(usuarioId, deportistaId) {
  const { rows } = await pool.query(
    `SELECT 1
     FROM deportista_equipo_temporada det
     JOIN equipo_personal ep ON ep.equipo_id = det.equipo_id
     WHERE det.deportista_id = $1 AND ep.usuario_id = $2
     LIMIT 1`,
    [deportistaId, usuarioId]
  );
  return rows.length > 0;
}

function filaALesion(fila) {
  return {
    id: fila.id,
    deportistaId: fila.deportista_id,
    deportistaNombre: fila.deportista_nombre,
    deportistaApellidos: fila.deportista_apellidos,
    deportistaFotoUrl: fila.deportista_foto_url,
    equipoId: fila.equipo_id,
    equipoNombre: fila.equipo_nombre,
    deporteNombre: fila.deporte_nombre,
    fechaBaja: fila.fecha_baja,
    fechaAlta: fila.fecha_alta,
    creadoPor: fila.creado_por,
    notas: fila.notas || [],
  };
}

const SUBCONSULTA_NOTAS_LESION = `
  COALESCE((
    SELECT json_agg(jsonb_build_object('texto', n.texto, 'autor', n.autor, 'creadoEn', n.creado_en) ORDER BY n.creado_en DESC)
    FROM lesion_notas n
    WHERE n.lesion_id = l.id
  ), '[]') AS notas
`;

const CONSULTA_BASE = `
  SELECT l.id, l.deportista_id, l.equipo_id, l.fecha_baja, l.fecha_alta, l.creado_por,
    d.nombre AS deportista_nombre, d.apellidos AS deportista_apellidos, d.foto_url AS deportista_foto_url,
    e.nombre AS equipo_nombre, dep.nombre AS deporte_nombre,
    ${SUBCONSULTA_NOTAS_LESION}
  FROM lesiones l
  JOIN deportistas d ON d.id = l.deportista_id
  LEFT JOIN equipos e ON e.id = l.equipo_id
  LEFT JOIN deportes dep ON dep.id = e.deporte_id
`;

// Condición de alcance por rol, reutilizada en listado y detalle: si no
// tiene acceso total, solo lesiones de deportistas en sus equipos.
function condicionAlcance(roles, usuarioId, parametros) {
  if (roles.some((r) => ACCESO_TOTAL_LECTURA.includes(r))) return null;
  parametros.push(usuarioId);
  return `EXISTS (
    SELECT 1 FROM deportista_equipo_temporada det
    JOIN equipo_personal ep ON ep.equipo_id = det.equipo_id
    WHERE det.deportista_id = l.deportista_id AND ep.usuario_id = $${parametros.length}
  )`;
}

// GET /api/lesiones?equipoId=&deportistaId=&estado=activas|historico|todas
// estado por defecto: "activas" (fecha_alta IS NULL) - es lo que se ve
// nada más entrar a "Datos médicos", en rojizo. "historico" son las ya
// dadas de alta. "todas" no filtra por fecha_alta.
router.get('/', autenticar, async (req, res) => {
  const { roles, id: usuarioId } = req.usuario;
  const { equipoId, deportistaId, estado } = req.query;

  const condiciones = [];
  const parametros = [];
  const nuevoParametro = (valor) => {
    parametros.push(valor);
    return `$${parametros.length}`;
  };

  if (estado === 'historico') {
    condiciones.push('l.fecha_alta IS NOT NULL');
  } else if (estado !== 'todas') {
    condiciones.push('l.fecha_alta IS NULL'); // por defecto solo activas
  }

  if (equipoId) condiciones.push(`l.equipo_id = ${nuevoParametro(equipoId)}`);
  if (deportistaId) condiciones.push(`l.deportista_id = ${nuevoParametro(deportistaId)}`);

  const alcance = condicionAlcance(roles, usuarioId, parametros);
  if (alcance) condiciones.push(alcance);

  const clausulaWhere = condiciones.length ? `WHERE ${condiciones.join(' AND ')}` : '';
  const consulta = `${CONSULTA_BASE} ${clausulaWhere} ORDER BY l.fecha_baja DESC`;

  try {
    const { rows } = await pool.query(consulta, parametros);
    res.json(rows.map(filaALesion));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al consultar las lesiones' });
  }
});

// GET /api/lesiones/activas-de/:deportistaId - atajo usado por la ficha
// del deportista y por el resto de la app (ficha técnica, listados...)
// para saber si está lesionado ahora mismo y con qué detalle, sin tener
// que exponer el resto del CRUD a quien solo necesita leer esto.
router.get('/activas-de/:deportistaId', autenticar, async (req, res) => {
  const { roles, id: usuarioId } = req.usuario;
  if (!roles.some((r) => ACCESO_TOTAL_LECTURA.includes(r))) {
    const autorizado = await tieneAccesoPorEquipo(usuarioId, req.params.deportistaId);
    if (!autorizado) return res.status(403).json({ error: 'No tienes permiso para esto' });
  }
  try {
    const { rows } = await pool.query(
      `${CONSULTA_BASE} WHERE l.deportista_id = $1 AND l.fecha_alta IS NULL ORDER BY l.fecha_baja DESC`,
      [req.params.deportistaId]
    );
    res.json(rows.map(filaALesion));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al consultar la lesión activa' });
  }
});

// GET /api/lesiones/historico-de/:deportistaId - para el bloque "Histórico
// de lesiones" de la ficha del deportista (incluye activas y cerradas).
router.get('/historico-de/:deportistaId', autenticar, async (req, res) => {
  const { roles, id: usuarioId } = req.usuario;
  if (!roles.some((r) => ACCESO_TOTAL_LECTURA.includes(r))) {
    const autorizado = (await tieneAccesoPorEquipo(usuarioId, req.params.deportistaId));
    if (!autorizado) return res.status(403).json({ error: 'No tienes permiso para esto' });
  }
  try {
    const { rows } = await pool.query(
      `${CONSULTA_BASE} WHERE l.deportista_id = $1 ORDER BY l.fecha_baja DESC`,
      [req.params.deportistaId]
    );
    res.json(rows.map(filaALesion));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al consultar el histórico de lesiones' });
  }
});

// GET /api/lesiones/:id - detalle de una lesión concreta
router.get('/:id', autenticar, async (req, res) => {
  const { roles, id: usuarioId } = req.usuario;
  try {
    const { rows } = await pool.query(`${CONSULTA_BASE} WHERE l.id = $1`, [req.params.id]);
    if (!rows[0]) return res.status(404).json({ error: 'Lesión no encontrada' });

    if (!roles.some((r) => ACCESO_TOTAL_LECTURA.includes(r))) {
      const autorizado = await tieneAccesoPorEquipo(usuarioId, rows[0].deportista_id);
      if (!autorizado) return res.status(403).json({ error: 'No tienes permiso para esto' });
    }
    res.json(filaALesion(rows[0]));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al consultar la lesión' });
  }
});

// POST /api/lesiones - registrar una lesión nueva. Si el deportista ya
// tenía una lesión abierta (sin fecha de alta), no se crea otra: hay que
// darla de alta primero (evita duplicados y listados confusos).
router.post('/', autenticar, async (req, res) => {
  const { roles, id: usuarioId, nombre_completo: nombreCompleto } = req.usuario;
  const { deportistaId, equipoId, fechaBaja, observacion } = req.body;

  if (!deportistaId || !fechaBaja) {
    return res.status(400).json({ error: 'Faltan el deportista y la fecha de baja' });
  }

  try {
    if (!roles.some((r) => ACCESO_TOTAL_LECTURA.includes(r))) {
      const autorizado = await tieneAccesoPorEquipo(usuarioId, deportistaId);
      if (!autorizado) return res.status(403).json({ error: 'No tienes permiso para esto' });
    }

    const { rows: abiertas } = await pool.query(
      'SELECT id FROM lesiones WHERE deportista_id = $1 AND fecha_alta IS NULL LIMIT 1',
      [deportistaId]
    );
    if (abiertas[0]) {
      return res.status(409).json({ error: 'Este deportista ya tiene una lesión activa sin dar de alta' });
    }

    const cliente = await pool.connect();
    try {
      await cliente.query('BEGIN');
      const { rows } = await cliente.query(
        `INSERT INTO lesiones (deportista_id, equipo_id, fecha_baja, creado_por)
         VALUES ($1, $2, $3, $4) RETURNING id`,
        [deportistaId, equipoId || null, fechaBaja, nombreCompleto || null]
      );
      const lesionId = rows[0].id;
      if (observacion && observacion.trim()) {
        await cliente.query(
          'INSERT INTO lesion_notas (lesion_id, texto, autor) VALUES ($1, $2, $3)',
          [lesionId, observacion.trim(), nombreCompleto || null]
        );
      }
      await cliente.query('COMMIT');
      res.status(201).json({ id: lesionId });
    } catch (err) {
      await cliente.query('ROLLBACK');
      throw err;
    } finally {
      cliente.release();
    }
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al registrar la lesión' });
  }
});

// POST /api/lesiones/:id/notas - añadir una observación nueva al
// historial (no sobrescribe las anteriores, igual que en el informe de
// jugador).
router.post('/:id/notas', autenticar, async (req, res) => {
  const { roles, id: usuarioId, nombre_completo: nombreCompleto } = req.usuario;
  const { texto } = req.body;
  if (!texto || !texto.trim()) return res.status(400).json({ error: 'Falta el texto de la observación' });

  try {
    const { rows: lesion } = await pool.query('SELECT deportista_id FROM lesiones WHERE id = $1', [req.params.id]);
    if (!lesion[0]) return res.status(404).json({ error: 'Lesión no encontrada' });

    if (!roles.some((r) => ACCESO_TOTAL_LECTURA.includes(r))) {
      const autorizado = await tieneAccesoPorEquipo(usuarioId, lesion[0].deportista_id);
      if (!autorizado) return res.status(403).json({ error: 'No tienes permiso para esto' });
    }

    await pool.query(
      'INSERT INTO lesion_notas (lesion_id, texto, autor) VALUES ($1, $2, $3)',
      [req.params.id, texto.trim(), nombreCompleto || null]
    );
    await pool.query('UPDATE lesiones SET actualizado_en = now() WHERE id = $1', [req.params.id]);
    res.status(201).json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al añadir la observación' });
  }
});

// PUT /api/lesiones/:id/alta - dar de alta (fecha_alta por defecto hoy).
// A partir de aquí el deportista deja de aparecer como lesionado en toda
// la app y esta lesión pasa a su histórico.
router.put('/:id/alta', autenticar, async (req, res) => {
  const { roles, id: usuarioId } = req.usuario;
  const { fechaAlta } = req.body;

  try {
    const { rows: lesion } = await pool.query('SELECT deportista_id FROM lesiones WHERE id = $1', [req.params.id]);
    if (!lesion[0]) return res.status(404).json({ error: 'Lesión no encontrada' });

    if (!roles.some((r) => ACCESO_TOTAL_LECTURA.includes(r))) {
      const autorizado = await tieneAccesoPorEquipo(usuarioId, lesion[0].deportista_id);
      if (!autorizado) return res.status(403).json({ error: 'No tienes permiso para esto' });
    }

    const { rows } = await pool.query(
      'UPDATE lesiones SET fecha_alta = $1, actualizado_en = now() WHERE id = $2 RETURNING id',
      [fechaAlta || new Date().toISOString().slice(0, 10), req.params.id]
    );
    res.json({ id: rows[0].id, ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al dar de alta la lesión' });
  }
});

// PUT /api/lesiones/:id - corregir fecha de baja/alta o equipo de un
// registro ya creado (p. ej. si se metió mal la fecha).
router.put('/:id', autenticar, async (req, res) => {
  const { roles, id: usuarioId } = req.usuario;
  const { fechaBaja, fechaAlta, equipoId } = req.body;

  try {
    const { rows: lesion } = await pool.query('SELECT deportista_id FROM lesiones WHERE id = $1', [req.params.id]);
    if (!lesion[0]) return res.status(404).json({ error: 'Lesión no encontrada' });

    if (!roles.some((r) => ACCESO_TOTAL_LECTURA.includes(r))) {
      const autorizado = await tieneAccesoPorEquipo(usuarioId, lesion[0].deportista_id);
      if (!autorizado) return res.status(403).json({ error: 'No tienes permiso para esto' });
    }

    const { rows } = await pool.query(
      `UPDATE lesiones SET
         fecha_baja = COALESCE($1, fecha_baja),
         fecha_alta = CASE WHEN $2::boolean THEN $3 ELSE fecha_alta END,
         equipo_id = COALESCE($4, equipo_id),
         actualizado_en = now()
       WHERE id = $5 RETURNING id`,
      [fechaBaja || null, 'fechaAlta' in req.body, fechaAlta || null, equipoId || null, req.params.id]
    );
    res.json({ id: rows[0].id, ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al corregir la lesión' });
  }
});

// DELETE /api/lesiones/:id - borrar un registro metido por error.
router.delete('/:id', autenticar, async (req, res) => {
  const { roles, id: usuarioId } = req.usuario;
  try {
    const { rows: lesion } = await pool.query('SELECT deportista_id FROM lesiones WHERE id = $1', [req.params.id]);
    if (!lesion[0]) return res.status(404).json({ error: 'Lesión no encontrada' });

    if (!roles.some((r) => ACCESO_TOTAL_LECTURA.includes(r))) {
      const autorizado = await tieneAccesoPorEquipo(usuarioId, lesion[0].deportista_id);
      if (!autorizado) return res.status(403).json({ error: 'No tienes permiso para esto' });
    }

    await pool.query('DELETE FROM lesiones WHERE id = $1', [req.params.id]);
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al eliminar la lesión' });
  }
});

module.exports = router;
