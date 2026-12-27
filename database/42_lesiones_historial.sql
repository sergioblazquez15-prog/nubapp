-- =====================================================================
-- Histórico de lesiones por deportista (pedido por Sergio el 2026-12-28).
-- =====================================================================
-- Hasta ahora "lesionado" era un simple booleano en deportistas
-- (lesionado / lesion_detalle / lesion_fecha_alta_prevista) sin
-- histórico: no quedaba constancia de lesiones pasadas, ni se podía
-- llevar la ficha médica desde un apartado propio con permisos (toda la
-- dirección deportiva viendo cualquier jugador, cada entrenador solo los
-- suyos). Esas tres columnas de deportistas se dejan tal cual (no se
-- borran, por si ya hay datos reales en producción) pero dejan de ser la
-- fuente de verdad: a partir de ahora "¿está lesionado?" se calcula como
-- "¿tiene una fila en lesiones con fecha_alta IS NULL?".
--
-- Las observaciones de una lesión, igual que fortalezas/mejora en el
-- informe de jugador (ver 37_informe_jugador.sql), son un historial que
-- se va sumando, no un campo que se sobrescribe: cada nota lleva su
-- autor y su fecha.
CREATE TABLE IF NOT EXISTS lesiones (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    deportista_id   UUID NOT NULL REFERENCES deportistas(id) ON DELETE CASCADE,
    -- Equipo en el que estaba cuando se lesionó, para poder filtrar por
    -- equipo en el listado de "Datos médicos". Opcional: si el día de
    -- mañana un deportista no tiene equipo fichado todavía no bloquea el
    -- registro de la lesión.
    equipo_id       UUID REFERENCES equipos(id) ON DELETE SET NULL,
    fecha_baja      DATE NOT NULL,
    -- NULL mientras sigue lesionado. Rellenarla es "dar de alta".
    fecha_alta      DATE,
    creado_por      VARCHAR(150),
    creado_en       TIMESTAMPTZ NOT NULL DEFAULT now(),
    actualizado_en  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_lesiones_deportista ON lesiones (deportista_id);
CREATE INDEX IF NOT EXISTS idx_lesiones_equipo ON lesiones (equipo_id);
-- Para encontrar rápido "quién está lesionado ahora mismo" (fecha_alta IS
-- NULL) sin recorrer toda la tabla.
CREATE INDEX IF NOT EXISTS idx_lesiones_activas ON lesiones (deportista_id) WHERE fecha_alta IS NULL;

CREATE TABLE IF NOT EXISTS lesion_notas (
    id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    lesion_id   UUID NOT NULL REFERENCES lesiones(id) ON DELETE CASCADE,
    texto       TEXT NOT NULL,
    autor       VARCHAR(150),
    creado_en   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_lesion_notas_lesion ON lesion_notas (lesion_id, creado_en);

-- Migración de datos: si algún deportista ya estaba marcado como
-- lesionado con el sistema viejo (el botón "Lesionado" del listado de
-- Deportistas), se le crea una lesión abierta equivalente para no perder
-- ese dato. Es segura de repetir (solo inserta si no existe ya una
-- lesión abierta para ese deportista).
INSERT INTO lesiones (deportista_id, fecha_baja, creado_por)
SELECT d.id, CURRENT_DATE, 'Migración automática'
FROM deportistas d
WHERE d.lesionado = TRUE
  AND NOT EXISTS (
    SELECT 1 FROM lesiones l WHERE l.deportista_id = d.id AND l.fecha_alta IS NULL
  );

INSERT INTO lesion_notas (lesion_id, texto, autor)
SELECT l.id, d.lesion_detalle, 'Migración automática'
FROM lesiones l
JOIN deportistas d ON d.id = l.deportista_id
WHERE l.creado_por = 'Migración automática'
  AND d.lesion_detalle IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM lesion_notas n WHERE n.lesion_id = l.id);
