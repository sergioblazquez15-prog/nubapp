// Catálogo de competiciones por equipo y temporada (ligas, copas, torneos,
// amistosos). Antes un partido solo tenía un campo de texto libre; esto
// permite gestionar la competición como una entidad propia y así agrupar
// partidos, o simplemente etiquetar tandas de amistosos.
const express = require('express');
const router = express.Router();
const pool = require('../config/db');
const { autenticar } = require('../middleware/auth');
const { requiereRol, GESTION_DEPORTIVA, ACCESO_TOTAL_LECTURA } = require('../middleware/permisos');
// Reaprovecha el importador de clasificación de la RFFM ya escrito en
// partidos.js (misma URL de calendario que el equipo ya tiene guardada,
// solo cambia la última parte de la ruta) - ver el comentario junto a
// importarClasificacionParaCompeticion en ese fichero.
const partidosRouter = require('./partidos');

function filaACompeticion(fila) {
  return {
    id: fila.id,
    equipoId: fila.equipo_id,
    temporadaId: fila.temporada_id,
    nombre: fila.nombre,
    tipo: fila.tipo,
    creadoEn: fila.creado_en,
  };
}

async function usuarioEsPersonalDelEquipo(usuarioId, equipoId) {
  const { rows } = await pool.query(
    'SELECT 1 FROM equipo_personal WHERE equipo_id = $1 AND usuario_id = $2',
    [equipoId, usuarioId]
  );
  return rows.length > 0;
}

// GET /api/competiciones?equipoId=&temporadaId=
router.get('/', autenticar, async (req, res) => {
  const { equipoId, temporadaId } = req.query;
  if (!equipoId) return res.status(400).json({ error: 'equipoId es obligatorio' });
  const condiciones = ['equipo_id = $1'];
  const parametros = [equipoId];
  if (temporadaId) {
    parametros.push(temporadaId);
    condiciones.push(`temporada_id = $${parametros.length}`);
  }
  try {
    const { rows } = await pool.query(
      `SELECT * FROM competiciones WHERE ${condiciones.join(' AND ')} ORDER BY creado_en DESC`,
      parametros
    );
    res.json(rows.map(filaACompeticion));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al consultar las competiciones' });
  }
});

// POST /api/competiciones - crear (dirección deportiva/admin/coordinador,
// o el propio personal técnico del equipo).
router.post('/', autenticar, async (req, res) => {
  const { roles, id: usuarioId } = req.usuario;
  const { equipoId, temporadaId, nombre, tipo } = req.body;
  if (!equipoId || !temporadaId || !nombre) {
    return res.status(400).json({ error: 'equipoId, temporadaId y nombre son obligatorios' });
  }
  const tiposValidos = ['liga', 'copa', 'torneo', 'amistoso'];
  if (!roles.some((r) => GESTION_DEPORTIVA.includes(r))) {
    const autorizado = await usuarioEsPersonalDelEquipo(usuarioId, equipoId);
    if (!autorizado) return res.status(403).json({ error: 'No tienes permiso para esto' });
  }
  try {
    const { rows } = await pool.query(
      `INSERT INTO competiciones (equipo_id, temporada_id, nombre, tipo, creado_por)
       VALUES ($1, $2, $3, $4, $5) RETURNING id`,
      [equipoId, temporadaId, nombre, tiposValidos.includes(tipo) ? tipo : 'liga', usuarioId]
    );
    res.status(201).json({ id: rows[0].id });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ error: 'Ya existe una competición con ese nombre para este equipo y temporada' });
    }
    console.error(err);
    res.status(500).json({ error: 'Error al crear la competición' });
  }
});

// PUT /api/competiciones/:id - editar nombre/tipo.
router.put('/:id', autenticar, requiereRol(...GESTION_DEPORTIVA), async (req, res) => {
  const { nombre, tipo } = req.body;
  const tiposValidos = ['liga', 'copa', 'torneo', 'amistoso'];
  try {
    const { rows } = await pool.query(
      `UPDATE competiciones SET
         nombre = COALESCE($1, nombre),
         tipo   = COALESCE($2, tipo)
       WHERE id = $3
       RETURNING id`,
      [nombre || null, tiposValidos.includes(tipo) ? tipo : null, req.params.id]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Competición no encontrada' });
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al actualizar la competición' });
  }
});

// DELETE /api/competiciones/:id - los partidos que la usaban se quedan
// sin competición (ON DELETE SET NULL), no se borran.
router.delete('/:id', autenticar, requiereRol(...GESTION_DEPORTIVA), async (req, res) => {
  try {
    const { rows } = await pool.query('DELETE FROM competiciones WHERE id = $1 RETURNING id', [req.params.id]);
    if (!rows[0]) return res.status(404).json({ error: 'Competición no encontrada' });
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al eliminar la competición' });
  }
});

// --- Clasificación (manual) --------------------------------------------

function filaAClasificacion(fila) {
  return {
    id: fila.id,
    posicion: fila.posicion,
    equipoNombre: fila.equipo_nombre,
    esNuestroEquipo: fila.es_nuestro_equipo,
    pj: fila.pj,
    pg: fila.pg,
    pe: fila.pe,
    pp: fila.pp,
    gf: fila.gf,
    gc: fila.gc,
    tarjetasAmarillas: fila.tarjetas_amarillas,
    tarjetasRojas: fila.tarjetas_rojas,
    puntos: fila.puntos,
    color: fila.color,
    actualizadoEn: fila.actualizado_en,
  };
}

// La leyenda ("ASCENSO DIRECTO" verde, "DESCENSOS" rojo...) la guarda
// importarClasificacionParaCompeticion en competiciones.clasificacion_leyenda
// tal cual la publica la RFFM - null si esa competición no tiene ninguna
// zona de ascenso/descenso definida (pasa en bastantes categorías a
// mitad de temporada).
function leyendaDeCompeticion(valorJsonb) {
  if (!valorJsonb) return [];
  return Array.isArray(valorJsonb) ? valorJsonb : [];
}

async function puedeVerCompeticion(req, competicionId) {
  const { rows } = await pool.query('SELECT equipo_id FROM competiciones WHERE id = $1', [competicionId]);
  if (!rows[0]) return null;
  const { roles, id: usuarioId } = req.usuario;
  if (roles.some((r) => ACCESO_TOTAL_LECTURA.includes(r))) return rows[0];
  if (await usuarioEsPersonalDelEquipo(usuarioId, rows[0].equipo_id)) return rows[0];
  return null;
}

// GET /api/competiciones/:id/clasificacion -> { filas: [...], leyenda: [...] }
// leyenda son las zonas de ascenso/descenso que publica la RFFM para esta
// competición en concreto ([{orden, nombre, color}, ...], vacío si la RFFM
// no tiene ninguna definida todavía para esta competición).
router.get('/:id/clasificacion', autenticar, async (req, res) => {
  try {
    const competicion = await puedeVerCompeticion(req, req.params.id);
    if (!competicion) return res.status(403).json({ error: 'No tienes permiso para esto' });
    const [{ rows: filas }, { rows: compRows }] = await Promise.all([
      pool.query('SELECT * FROM clasificacion_filas WHERE competicion_id = $1 ORDER BY posicion', [req.params.id]),
      pool.query('SELECT clasificacion_leyenda FROM competiciones WHERE id = $1', [req.params.id]),
    ]);
    res.json({
      filas: filas.map(filaAClasificacion),
      leyenda: leyendaDeCompeticion(compRows[0]?.clasificacion_leyenda),
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al consultar la clasificación' });
  }
});

// PUT /api/competiciones/:id/clasificacion - sustituye la tabla entera
// (así se pega de golpe la clasificación publicada por la RFFM).
// body: { filas: [{ posicion, equipoNombre, esNuestroEquipo, pj, pg, pe, pp, gf, gc, tarjetasAmarillas, tarjetasRojas, puntos }, ...] }
router.put('/:id/clasificacion', autenticar, async (req, res) => {
  const { roles, id: usuarioId } = req.usuario;
  const { filas } = req.body;
  if (!Array.isArray(filas)) return res.status(400).json({ error: 'filas debe ser una lista' });
  if (!roles.some((r) => GESTION_DEPORTIVA.includes(r))) {
    const competicion = await puedeVerCompeticion(req, req.params.id);
    if (!competicion || !(await usuarioEsPersonalDelEquipo(usuarioId, competicion.equipo_id))) {
      return res.status(403).json({ error: 'No tienes permiso para esto' });
    }
  }
  const cliente = await pool.connect();
  try {
    await cliente.query('BEGIN');
    await cliente.query('DELETE FROM clasificacion_filas WHERE competicion_id = $1', [req.params.id]);
    let i = 0;
    for (const f of filas) {
      i += 1;
      if (!f.equipoNombre) continue;
      await cliente.query(
        `INSERT INTO clasificacion_filas
           (competicion_id, posicion, equipo_nombre, es_nuestro_equipo, pj, pg, pe, pp, gf, gc, tarjetas_amarillas, tarjetas_rojas, puntos)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
        [
          req.params.id, f.posicion ?? i, f.equipoNombre, !!f.esNuestroEquipo,
          f.pj || 0, f.pg || 0, f.pe || 0, f.pp || 0, f.gf || 0, f.gc || 0,
          f.tarjetasAmarillas || 0, f.tarjetasRojas || 0, f.puntos || 0,
        ]
      );
    }
    await cliente.query('COMMIT');
    res.json({ ok: true });
  } catch (err) {
    await cliente.query('ROLLBACK');
    console.error(err);
    res.status(500).json({ error: 'Error al guardar la clasificación' });
  } finally {
    cliente.release();
  }
});

// POST /api/competiciones/:id/clasificacion/sincronizar - refresco manual
// (botón "🔄 Actualizar desde RFFM ahora") para esta competición en
// concreto: vuelve a traer su clasificación de la RFFM reaprovechando la
// URL de calendario que ya tiene guardada el equipo (la misma que usa
// "Partidos de competición" para los resultados). No hace falta guardar
// ninguna URL nueva aparte.
router.post('/:id/clasificacion/sincronizar', autenticar, async (req, res) => {
  const { roles, id: usuarioId } = req.usuario;
  try {
    const { rows } = await pool.query(
      `SELECT c.equipo_id, e.calendario_externo_url, e.nombre_club_competicion
         FROM competiciones c JOIN equipos e ON e.id = c.equipo_id
        WHERE c.id = $1`,
      [req.params.id]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Competición no encontrada' });
    const { equipo_id: equipoId, calendario_externo_url: url, nombre_club_competicion: nombreClub } = rows[0];
    if (!roles.some((r) => GESTION_DEPORTIVA.includes(r))) {
      if (!(await usuarioEsPersonalDelEquipo(usuarioId, equipoId))) {
        return res.status(403).json({ error: 'No tienes permiso para esto' });
      }
    }
    if (!url) {
      return res.status(400).json({
        error: 'Este equipo todavía no tiene guardada una URL de calendario de rffm.es '
          + '(se guarda sola la primera vez que se importa el calendario desde "Partidos de competición").',
      });
    }
    if (!nombreClub) {
      return res.status(400).json({ error: 'A este equipo le falta el "nombre del club en la competición" - rellénalo en su ficha.' });
    }
    const clavePropia = partidosRouter.clavesIdentificativas(nombreClub);
    const resultado = await partidosRouter.importarClasificacionParaCompeticion(req.params.id, url, clavePropia, nombreClub);
    if (!resultado.ok) return res.status(502).json({ error: resultado.motivo });
    res.json({ ok: true, filas: resultado.filas });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al sincronizar la clasificación con la RFFM' });
  }
});

module.exports = router;
