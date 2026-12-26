-- =====================================================================
-- NUBAPP - Informe de partido y clasificación manual
-- =====================================================================
-- Añade lo que hace falta para el informe visual de partido que pidió
-- Sergio (igual que la ficha de jugador, pero para partidos):
--   - Quién NO fue convocado y por qué (partidos_no_convocados, tabla
--     nueva e independiente de partidos_alineacion a propósito: esa
--     tabla la usa también Directo.jsx para su propia convocatoria de
--     seguimiento en vivo, y allí SOLO deben aparecer los convocados de
--     verdad — mezclar ahí también los no convocados habría confundido
--     el recuento de Directo).
--   - Valoración 1-10 por jugador convocado (en partidos_alineacion, que
--     ya es "un jugador convocado a este partido" — encaja ahí sin
--     tocar nada de lo que ya usa Directo).
--   - Estructura/formación utilizada y quién ocupa cada puesto
--     (alineacion_slots: array ordenado de deportista_id, portero
--     primero), en "partidos".
--   - Puntos destacados / a mejorar / observaciones del entrenador, en
--     "partidos" (distinto de "notas", que son previas al partido, y de
--     "comentario_cierre", el cierre rápido de Directo).
-- Los goles y tarjetas del informe NO necesitan tabla nueva: reutilizan
-- partidos_eventos, que ya alimenta la ficha de estadísticas del
-- jugador (ver GET /api/deportistas/:id/estadisticas) sin tocar nada.
-- =====================================================================

ALTER TABLE partidos_alineacion ADD COLUMN IF NOT EXISTS valoracion SMALLINT CHECK (valoracion BETWEEN 1 AND 10);

CREATE TABLE IF NOT EXISTS partidos_no_convocados (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    partido_id      UUID NOT NULL REFERENCES partidos(id) ON DELETE CASCADE,
    deportista_id   UUID NOT NULL REFERENCES deportistas(id),
    motivo          VARCHAR(20) NOT NULL DEFAULT 'decision_tecnica'
                    CHECK (motivo IN ('lesion', 'sancion', 'enfermo', 'decision_tecnica', 'otro')),
    motivo_texto    TEXT,
    creado_en       TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (partido_id, deportista_id)
);

CREATE INDEX IF NOT EXISTS idx_partidos_no_convocados_partido ON partidos_no_convocados (partido_id);

ALTER TABLE partidos ADD COLUMN IF NOT EXISTS formato_jugadores SMALLINT CHECK (formato_jugadores IN (7, 8, 11));
ALTER TABLE partidos ADD COLUMN IF NOT EXISTS formacion VARCHAR(20);
ALTER TABLE partidos ADD COLUMN IF NOT EXISTS alineacion_slots JSONB;
ALTER TABLE partidos ADD COLUMN IF NOT EXISTS puntos_destacados TEXT;
ALTER TABLE partidos ADD COLUMN IF NOT EXISTS puntos_mejorar TEXT;
ALTER TABLE partidos ADD COLUMN IF NOT EXISTS observaciones_entrenador TEXT;

-- =====================================================================
-- Clasificación (manual) de una competición: no hay ninguna fuente
-- automática fiable con los datos de TODOS los equipos de la liga (el
-- importador de la RFFM que ya existe solo trae los partidos del propio
-- club), así que dirección deportiva pega/edita la tabla a mano cada vez
-- que la RFFM publica una actualización. Una fila por equipo de la
-- competición (el nuestro incluido, como uno más).
-- =====================================================================
CREATE TABLE IF NOT EXISTS clasificacion_filas (
    id                  UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    competicion_id      UUID NOT NULL REFERENCES competiciones(id) ON DELETE CASCADE,
    posicion            SMALLINT NOT NULL,
    equipo_nombre       VARCHAR(120) NOT NULL,
    es_nuestro_equipo   BOOLEAN NOT NULL DEFAULT FALSE,
    pj                  SMALLINT DEFAULT 0,
    pg                  SMALLINT DEFAULT 0,
    pe                  SMALLINT DEFAULT 0,
    pp                  SMALLINT DEFAULT 0,
    gf                  SMALLINT DEFAULT 0,
    gc                  SMALLINT DEFAULT 0,
    tarjetas_amarillas  SMALLINT DEFAULT 0,
    tarjetas_rojas      SMALLINT DEFAULT 0,
    puntos              SMALLINT DEFAULT 0,
    actualizado_en      TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (competicion_id, posicion)
);

CREATE INDEX IF NOT EXISTS idx_clasificacion_filas_competicion ON clasificacion_filas (competicion_id);
