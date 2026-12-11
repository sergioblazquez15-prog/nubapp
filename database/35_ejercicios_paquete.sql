-- Banco de ejercicios: soporte para paquetes de ejercicios con vídeo
-- propio (en vez de solo enlaces a Instagram/TikTok) y para marcar
-- "ejercicios tigre" (destacados). Ver backend/src/routes/ejercicios.js.
--
--  - origen_id: la clave del ejercicio en el paquete de origen (ej.
--    "ACT-01", "TEC-PAS-01"). Única, para poder reimportar un paquete sin
--    duplicar: si ya existe ese origen_id, se actualiza en vez de crear
--    uno nuevo.
--  - video_url / pdf_url: igual que imagen_url, rutas bajo /uploads
--    servidas como estático (ver server.js).
--  - destacado: "ejercicio tigre" - solo administrador/dirección
--    deportiva lo marcan; el resto del cuerpo técnico lo ve en un
--    apartado aparte, pero el ejercicio sigue saliendo también en su
--    bloque normal.
--  - detalle: JSONB con los campos ricos que no tenían columna propia
--    (enfoque, especificidad, momento, modalidad, sistema, parte de la
--    sesión, series, intensidad, objetivos/reglas/consignas/variantes/
--    material, autoría, duración del vídeo) - mismo criterio que la
--    ficha técnica de deportistas: flexible y sin tener que tocar el
--    esquema cada vez que se añade un campo nuevo.
ALTER TABLE ejercicios
  ADD COLUMN IF NOT EXISTS origen_id VARCHAR(30) UNIQUE,
  ADD COLUMN IF NOT EXISTS video_url VARCHAR(255),
  ADD COLUMN IF NOT EXISTS pdf_url VARCHAR(255),
  ADD COLUMN IF NOT EXISTS destacado BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS detalle JSONB;

CREATE INDEX IF NOT EXISTS idx_ejercicios_destacado ON ejercicios (deporte_id, destacado) WHERE destacado = true;
