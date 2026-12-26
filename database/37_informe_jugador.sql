-- =====================================================================
-- Migración idempotente: informe de jugador completo (ficha visual
-- estilo A4, negro/dorado) sobre la ficha técnica que ya existía.
-- =====================================================================
-- La ficha técnica (fichas_tecnicas) ya tenía posición y las 5
-- valoraciones. Para el informe de jugador (foto + campo/pista + barras
-- de valoración + notas de fortalezas/mejora/observaciones) hacen falta
-- unos campos más:
--   - nota_global: por si el entrenador quiere forzar una nota final en
--     vez de que se calcule como media de las 5 valoraciones.
--   - elaborado_por: nombre de quien guardó por última vez la posición y
--     las valoraciones, para que se vea en el pie de la ficha impresa (se
--     rellena solo, no se escribe a mano).
--
-- Las notas (fortalezas / áreas de mejora / observaciones) NO son un
-- campo de texto que se sobrescribe: cada vez que alguien escribe una,
-- se guarda como una entrada nueva con su autor y su fecha, y las
-- anteriores se quedan (lo pidió Sergio explícitamente: si dirección
-- deportiva escribe algo y más tarde escribe el entrenador, se suman las
-- dos, no se pierde la primera). Por eso van en su propia tabla en vez de
-- ser una columna más de fichas_tecnicas.
-- =====================================================================

ALTER TABLE fichas_tecnicas ADD COLUMN IF NOT EXISTS nota_global NUMERIC(4,2);
ALTER TABLE fichas_tecnicas ADD COLUMN IF NOT EXISTS elaborado_por VARCHAR(150);

-- Altura, peso y nacionalidad son datos físicos del deportista, no de su
-- ficha técnica por equipo/temporada (no cambian si cambia de equipo), así
-- que van en la ficha general.
ALTER TABLE deportistas ADD COLUMN IF NOT EXISTS altura_cm SMALLINT;
ALTER TABLE deportistas ADD COLUMN IF NOT EXISTS peso_kg SMALLINT;
ALTER TABLE deportistas ADD COLUMN IF NOT EXISTS nacionalidad VARCHAR(60);

CREATE TABLE IF NOT EXISTS informe_jugador_notas (
    id                  UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    ficha_tecnica_id    UUID NOT NULL REFERENCES fichas_tecnicas(id) ON DELETE CASCADE,
    tipo                VARCHAR(20) NOT NULL CHECK (tipo IN ('fortaleza', 'mejora', 'observacion')),
    texto               TEXT NOT NULL,
    autor               VARCHAR(150),
    creado_en           TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_informe_jugador_notas_ficha
    ON informe_jugador_notas (ficha_tecnica_id, tipo, creado_en);
