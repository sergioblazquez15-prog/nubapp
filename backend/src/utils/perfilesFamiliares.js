// A qué deportistas puede "entrar a ver" un usuario desde "Mi app": el
// suyo propio (si él mismo es deportista, deportistas.usuario_id) y el de
// cada hijo/a del que sea padre o madre (deportista_familiares, ver
// database/32_accesos_padre_madre.sql). Un mismo padre/madre puede tener
// aquí varios perfiles (un hermano en fútbol, otro en baloncesto...) y
// los ve todos con el mismo login.
//
// Se usa tanto en el middleware de autenticación (para resolver en cada
// petición cuál es el perfil "activo") como en /auth/login y /auth/yo
// (para que el frontend sepa qué perfiles puede ofrecer para cambiar).
const pool = require('../config/db');

async function perfilesDeUsuario(usuarioId) {
  const { rows } = await pool.query(
    `SELECT deportista_id AS "deportistaId", nombre, apellidos, parentesco
       FROM (
         SELECT d.id AS deportista_id, d.nombre, d.apellidos, 'titular' AS parentesco
           FROM deportistas d
          WHERE d.usuario_id = $1
         UNION ALL
         SELECT d.id, d.nombre, d.apellidos, df.parentesco
           FROM deportista_familiares df
           JOIN deportistas d ON d.id = df.deportista_id
          WHERE df.usuario_id = $1
       ) perfiles
      ORDER BY (parentesco = 'titular') DESC, nombre`,
    [usuarioId]
  );
  return rows;
}

module.exports = { perfilesDeUsuario };
