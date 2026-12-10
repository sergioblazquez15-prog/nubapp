-- Scout: ocultar fichas "solo para mí" (ver backend/src/routes/scout.js).
--
-- Un entrenador o coordinador nunca borra de verdad una ficha de la
-- libreta de scouting - eso lo reservamos a administración y dirección
-- deportiva, que sí pueden eliminarla para todo el club. Cuando un
-- entrenador/coordinador pulsa "Borrar", simplemente se apunta aquí que
-- ESE usuario ya no la quiere ver: la ficha sigue intacta para el resto
-- del cuerpo técnico (y para administración/dirección deportiva, que ven
-- siempre todas, estén ocultas para quien sea o no).
CREATE TABLE scout_jugadores_ocultos (
  usuario_id UUID NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  jugador_id UUID NOT NULL REFERENCES scout_jugadores_rivales(id) ON DELETE CASCADE,
  ocultado_en TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (usuario_id, jugador_id)
);
