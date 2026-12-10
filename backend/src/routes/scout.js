// Scout: jugadores destacados de equipos rivales. Es una libreta de
// scouting compartida por el cuerpo técnico - igual que el banco de
// ejercicios o la planificación (ver middleware/permisos.js,
// PERSONAL_TECNICO), cualquier entrenador o coordinador puede consultar
// y aportar fichas, no hace falta ser quien la creó para editarla o
// borrarla.
const express = require('express');
const router = express.Router();
const pool = require('../config/db');
const { autenticar } = require('../middleware/auth');
const { requiereRol, PERSONAL_TECNICO } = require('../middleware/permisos');

function filaAJugador(fila) {
  return {
    id: fila.id,
    nombre: fila.nombre,
    dorsal: fila.dorsal,
    equipoRival: fila.equipo_rival,
    categoria: fila.categoria,
    posicion: fila.posicion,
    pieDominante: fila.pie_dominante,
    valoracion: fila.valoracion,
    fortalezas: fila.fortalezas,
    aTenerEnCuenta: fila.a_tener_en_cuenta,
    notas: fila.notas,
    videoUrl: fila.video_url,
    vistoEnPartidoId: fila.visto_en_partido_id,
    vistoEnPartido: fila.partido_rival
      ? { rival: fila.partido_rival, fecha: fila.partido_fecha, equipoNombre: fila.partido_equipo_nombre }
      : null,
    creadoPor: fila.creado_por_nombre,
    creadoEn: fila.creado_en,
    actualizadoEn: fila.actualizado_en,
  };
}

// GET /api/scout/jugadores-rivales?q= - todas las fichas (la propia
// pantalla las agrupa por equipo rival), con el nombre de quien la
// apuntó y, si está enlazada, un resumen del partido donde se vio.
// "q" filtra por nombre del jugador o del equipo rival (para el buscador
// de la pantalla); se hace aquí y no solo en el frontend para no tener
// que traer de golpe años de fichas según vaya creciendo la libreta.
router.get('/jugadores-rivales', autenticar, requiereRol(...PERSONAL_TECNICO), async (req, res) => {
  const { q } = req.query;
  const condiciones = [];
  const parametros = [];
  if (q && q.trim()) {
    parametros.push(`%${q.trim()}%`);
    condiciones.push(`(j.nombre ILIKE $${parametros.length} OR j.equipo_rival ILIKE $${parametros.length})`);
  }
  try {
    const { rows } = await pool.query(
      `SELECT j.*, u.nombre_completo AS creado_por_nombre,
              p.rival AS partido_rival, p.fecha AS partido_fecha, e.nombre AS partido_equipo_nombre
       FROM scout_jugadores_rivales j
       JOIN usuarios u ON u.id = j.creado_por
       LEFT JOIN partidos p ON p.id = j.visto_en_partido_id
       LEFT JOIN equipos e ON e.id = p.equipo_id
       ${condiciones.length ? `WHERE ${condiciones.join(' AND ')}` : ''}
       ORDER BY j.equipo_rival, j.nombre`,
      parametros
    );
    res.json(rows.map(filaAJugador));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al consultar la libreta de scout' });
  }
});

// POST /api/scout/jugadores-rivales
router.post('/jugadores-rivales', autenticar, requiereRol(...PERSONAL_TECNICO), async (req, res) => {
  const {
    nombre, dorsal, equipoRival, categoria, posicion, pieDominante, valoracion,
    fortalezas, aTenerEnCuenta, notas, videoUrl, vistoEnPartidoId,
  } = req.body;
  if (!nombre || !nombre.trim() || !equipoRival || !equipoRival.trim()) {
    return res.status(400).json({ error: 'El nombre del jugador y el equipo rival son obligatorios' });
  }
  try {
    const { rows } = await pool.query(
      `INSERT INTO scout_jugadores_rivales
         (nombre, dorsal, equipo_rival, categoria, posicion, pie_dominante, valoracion,
          fortalezas, a_tener_en_cuenta, notas, video_url, visto_en_partido_id, creado_por)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
       RETURNING id`,
      [
        nombre.trim(), dorsal || null, equipoRival.trim(), categoria || null, posicion || null,
        pieDominante || null, valoracion || null, fortalezas || null, aTenerEnCuenta || null,
        notas || null, videoUrl || null, vistoEnPartidoId || null, req.usuario.id,
      ]
    );
    res.status(201).json({ id: rows[0].id });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al guardar la ficha' });
  }
});

// PUT /api/scout/jugadores-rivales/:id - mismos campos que el POST,
// todos opcionales salvo que ya lleguen vacíos de antes.
router.put('/jugadores-rivales/:id', autenticar, requiereRol(...PERSONAL_TECNICO), async (req, res) => {
  const {
    nombre, dorsal, equipoRival, categoria, posicion, pieDominante, valoracion,
    fortalezas, aTenerEnCuenta, notas, videoUrl, vistoEnPartidoId,
  } = req.body;
  if (!nombre || !nombre.trim() || !equipoRival || !equipoRival.trim()) {
    return res.status(400).json({ error: 'El nombre del jugador y el equipo rival son obligatorios' });
  }
  try {
    const { rows } = await pool.query(
      `UPDATE scout_jugadores_rivales SET
         nombre = $1, dorsal = $2, equipo_rival = $3, categoria = $4, posicion = $5,
         pie_dominante = $6, valoracion = $7, fortalezas = $8, a_tener_en_cuenta = $9,
         notas = $10, video_url = $11, visto_en_partido_id = $12, actualizado_en = now()
       WHERE id = $13
       RETURNING id`,
      [
        nombre.trim(), dorsal || null, equipoRival.trim(), categoria || null, posicion || null,
        pieDominante || null, valoracion || null, fortalezas || null, aTenerEnCuenta || null,
        notas || null, videoUrl || null, vistoEnPartidoId || null, req.params.id,
      ]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Ficha no encontrada' });
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al actualizar la ficha' });
  }
});

// DELETE /api/scout/jugadores-rivales/:id
router.delete('/jugadores-rivales/:id', autenticar, requiereRol(...PERSONAL_TECNICO), async (req, res) => {
  try {
    const { rows } = await pool.query(
      'DELETE FROM scout_jugadores_rivales WHERE id = $1 RETURNING id',
      [req.params.id]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Ficha no encontrada' });
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al borrar la ficha' });
  }
});

module.exports = router;
