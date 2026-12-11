// Planificación general › Crear sesión: plantillas de sesión de
// entrenamiento pensadas para IMPRIMIR (ver components/Informe.jsx y el
// bloque @media print de global.css — se reutiliza el mismo "Generar
// informe PDF" con el diálogo de impresión del navegador que ya usa el
// resto de la app, sin ninguna librería de PDF nueva).
//
// Una plantilla es una lista ORDENADA de "huecos" (ver migración 36,
// plantilla_sesion_items):
//  - tipo 'banco': un ejercicio real del Banco de ejercicios — se
//    imprime con su título/esquema/vídeo-portada/datos (ver
//    frontend/src/pages/metodologia/CrearSesion.jsx).
//  - tipo 'blanco': un hueco en blanco con un título libre
//    (titulo_blanco) y notas — se imprime con un campo de fútbol en
//    blanco y negro (ver CampoFutbolBlanco.jsx) y espacio para que el
//    entrenador dibuje/escriba a mano.
//
// Mismo criterio de permisos que el banco de ejercicios y la
// metodología: cualquier rol técnico consulta/imprime, solo dirección
// deportiva/administrador/coordinador crea y edita plantillas.
const express = require('express');
const router = express.Router();
const pool = require('../config/db');
const { autenticar } = require('../middleware/auth');
const { requiereRol, GESTION_DEPORTIVA, PERSONAL_TECNICO } = require('../middleware/permisos');

function filaAPlantilla(fila) {
  return {
    id: fila.id,
    deporteId: fila.deporte_id,
    deporteNombre: fila.deporte_nombre,
    titulo: fila.titulo,
    creadoPor: fila.creado_por,
    creadoEn: fila.creado_en,
    actualizadoEn: fila.actualizado_en,
  };
}

// Convierte una fila de plantilla_sesion_items (+ el ejercicio enlazado,
// si lo hay, vía LEFT JOIN) en el objeto que consume el frontend.
function filaAItem(fila) {
  const base = {
    id: fila.id,
    orden: fila.orden,
    tipo: fila.tipo,
    notas: fila.notas,
  };
  if (fila.tipo === 'banco') {
    return {
      ...base,
      ejercicioId: fila.ejercicio_id,
      // Si el ejercicio original se ha borrado del banco desde que se
      // creó la plantilla, lo decimos en vez de romper la impresión.
      ejercicio: fila.ejercicio_id
        ? {
            id: fila.ejercicio_id,
            titulo: fila.ej_titulo,
            descripcion: fila.ej_descripcion,
            tipologia: fila.ej_tipologia,
            naturaleza: fila.ej_naturaleza,
            espacio: fila.ej_espacio,
            numJugadores: fila.ej_num_jugadores,
            duracionMin: fila.ej_duracion_min,
            imagenUrl: fila.ej_imagen_url,
            videoUrl: fila.ej_video_url,
            detalle: fila.ej_detalle || null,
          }
        : null,
    };
  }
  return { ...base, tituloBlanco: fila.titulo_blanco };
}

// GET /api/plantillas-sesion?deporteId= — lista de plantillas de ese deporte.
router.get('/', autenticar, requiereRol(...PERSONAL_TECNICO), async (req, res) => {
  const { deporteId } = req.query;
  if (!deporteId) return res.status(400).json({ error: 'deporteId es obligatorio' });
  try {
    const { rows } = await pool.query(
      `SELECT p.*, dep.nombre AS deporte_nombre
       FROM plantillas_sesion p JOIN deportes dep ON dep.id = p.deporte_id
       WHERE p.deporte_id = $1 ORDER BY p.actualizado_en DESC`,
      [deporteId]
    );
    res.json(rows.map(filaAPlantilla));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al consultar las plantillas de sesión' });
  }
});

// GET /api/plantillas-sesion/:id — plantilla completa con sus huecos en orden.
router.get('/:id', autenticar, requiereRol(...PERSONAL_TECNICO), async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT p.*, dep.nombre AS deporte_nombre
       FROM plantillas_sesion p JOIN deportes dep ON dep.id = p.deporte_id WHERE p.id = $1`,
      [req.params.id]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Plantilla no encontrada' });

    const { rows: items } = await pool.query(
      `SELECT i.*,
              e.titulo AS ej_titulo, e.descripcion AS ej_descripcion,
              e.tipologia AS ej_tipologia, e.naturaleza AS ej_naturaleza,
              e.espacio AS ej_espacio, e.num_jugadores AS ej_num_jugadores,
              e.duracion_min AS ej_duracion_min, e.imagen_url AS ej_imagen_url,
              e.video_url AS ej_video_url, e.detalle AS ej_detalle
       FROM plantilla_sesion_items i
       LEFT JOIN ejercicios e ON e.id = i.ejercicio_id
       WHERE i.plantilla_id = $1 ORDER BY i.orden`,
      [req.params.id]
    );

    res.json({ ...filaAPlantilla(rows[0]), items: items.map(filaAItem) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al consultar la plantilla de sesión' });
  }
});

// Valida y vuelca la lista de huecos de una plantilla dentro de una
// transacción ya abierta (usado tanto al crear como al editar).
async function guardarItems(cliente, plantillaId, items) {
  await cliente.query('DELETE FROM plantilla_sesion_items WHERE plantilla_id = $1', [plantillaId]);
  if (!Array.isArray(items) || items.length === 0) return;
  for (let i = 0; i < items.length; i += 1) {
    const item = items[i];
    const tipo = item.tipo === 'banco' ? 'banco' : 'blanco';
    await cliente.query(
      `INSERT INTO plantilla_sesion_items (plantilla_id, orden, tipo, ejercicio_id, titulo_blanco, notas)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        plantillaId, i, tipo,
        tipo === 'banco' ? (item.ejercicioId || null) : null,
        tipo === 'blanco' ? (item.tituloBlanco || null) : null,
        item.notas || null,
      ]
    );
  }
}

// POST /api/plantillas-sesion — crea una plantilla con sus huecos de golpe.
// body: { deporteId, titulo, items: [{tipo, ejercicioId?, tituloBlanco?, notas?}] }
router.post('/', autenticar, requiereRol(...GESTION_DEPORTIVA), async (req, res) => {
  const { deporteId, titulo, items } = req.body;
  if (!deporteId || !titulo) {
    return res.status(400).json({ error: 'deporteId y titulo son obligatorios' });
  }
  const cliente = await pool.connect();
  try {
    await cliente.query('BEGIN');
    const { rows } = await cliente.query(
      `INSERT INTO plantillas_sesion (deporte_id, titulo, creado_por) VALUES ($1, $2, $3) RETURNING id`,
      [deporteId, titulo, req.usuario.id]
    );
    await guardarItems(cliente, rows[0].id, items);
    await cliente.query('COMMIT');
    res.status(201).json({ id: rows[0].id });
  } catch (err) {
    await cliente.query('ROLLBACK');
    console.error(err);
    res.status(500).json({ error: 'Error al crear la plantilla de sesión' });
  } finally {
    cliente.release();
  }
});

// PUT /api/plantillas-sesion/:id — edita título y/o sustituye los huecos.
router.put('/:id', autenticar, requiereRol(...GESTION_DEPORTIVA), async (req, res) => {
  const { titulo, items } = req.body;
  const cliente = await pool.connect();
  try {
    await cliente.query('BEGIN');
    const { rows } = await cliente.query(
      `UPDATE plantillas_sesion SET titulo = COALESCE($1, titulo), actualizado_en = now()
       WHERE id = $2 RETURNING id`,
      [titulo, req.params.id]
    );
    if (!rows[0]) {
      await cliente.query('ROLLBACK');
      return res.status(404).json({ error: 'Plantilla no encontrada' });
    }
    if (items !== undefined) await guardarItems(cliente, req.params.id, items);
    await cliente.query('COMMIT');
    res.json({ ok: true });
  } catch (err) {
    await cliente.query('ROLLBACK');
    console.error(err);
    res.status(500).json({ error: 'Error al actualizar la plantilla de sesión' });
  } finally {
    cliente.release();
  }
});

// DELETE /api/plantillas-sesion/:id (los huecos se borran solos, ON DELETE CASCADE)
router.delete('/:id', autenticar, requiereRol(...GESTION_DEPORTIVA), async (req, res) => {
  try {
    const { rows } = await pool.query('DELETE FROM plantillas_sesion WHERE id = $1 RETURNING id', [req.params.id]);
    if (!rows[0]) return res.status(404).json({ error: 'Plantilla no encontrada' });
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al eliminar la plantilla de sesión' });
  }
});

module.exports = router;
