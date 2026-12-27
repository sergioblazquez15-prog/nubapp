-- =====================================================================
-- NUBAPP - Colores reales de ascenso/descenso en la clasificación
-- =====================================================================
-- La RFFM publica, para cada equipo de la clasificación, un color propio
-- ("color": "#41FF1A"...) y una leyenda aparte ("promociones": [{orden,
-- nombre_promocion, color_promocion}, ...]) que dice qué significa cada
-- color (ascenso directo, play-off, descenso...). Antes el frontend se
-- lo inventaba (el primero de la tabla "sube", los dos últimos "bajan"),
-- que es lo que Sergio vio mal: ni todas las competiciones reparten los
-- ascensos/descensos así, ni muchas categorías (comprobado en
-- PRIMERA DIVISIÓN AUTONÓMICA AFICIONADO - Grupo 1, entre otras) tienen
-- ninguna zona definida todavía a mitad de temporada. Se guarda tal cual
-- lo publica la RFFM: color por fila y la leyenda de la competición
-- entera, para pintar solo lo que la RFFM diga de verdad (y nada cuando
-- no diga nada).
-- =====================================================================

ALTER TABLE clasificacion_filas ADD COLUMN IF NOT EXISTS color VARCHAR(9);
ALTER TABLE competiciones ADD COLUMN IF NOT EXISTS clasificacion_leyenda JSONB;
