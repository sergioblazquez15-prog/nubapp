-- Planificación general › Crear sesión: una plantilla de sesión de
-- entrenamiento pensada para IMPRIMIR (ver components/Informe.jsx -
-- mismo "Generar informe PDF" con el diálogo de impresión del
-- navegador que ya se usa en el resto de la app). Una plantilla tiene
-- una lista ordenada de "huecos": cada uno o bien un ejercicio real del
-- banco (tipo 'banco', se imprime con su título/esquema/datos), o bien
-- un hueco en blanco (tipo 'blanco', se imprime con un campo de fútbol
-- vacío en blanco y negro y espacio para escribir a mano) - ver
-- CampoFutbolBlanco.jsx y pages/metodologia/CrearSesion.jsx.
CREATE TABLE plantillas_sesion (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  deporte_id      UUID NOT NULL REFERENCES deportes(id),
  titulo          VARCHAR(150) NOT NULL,
  creado_por      UUID REFERENCES usuarios(id),
  creado_en       TIMESTAMPTZ NOT NULL DEFAULT now(),
  actualizado_en  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_plantillas_sesion_deporte ON plantillas_sesion (deporte_id);

CREATE TABLE plantilla_sesion_items (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  plantilla_id    UUID NOT NULL REFERENCES plantillas_sesion(id) ON DELETE CASCADE,
  orden           SMALLINT NOT NULL,
  tipo            VARCHAR(10) NOT NULL CHECK (tipo IN ('banco', 'blanco')),
  -- Solo para tipo 'banco'. ON DELETE SET NULL: si se borra el
  -- ejercicio del banco más adelante, el hueco no desaparece de golpe
  -- de la plantilla (pasa a comportarse como uno en blanco con su
  -- último título guardado en notas, en vez de romper la plantilla).
  ejercicio_id    UUID REFERENCES ejercicios(id) ON DELETE SET NULL,
  -- Solo para tipo 'blanco' (título que escribe el propio entrenador).
  titulo_blanco   VARCHAR(150),
  notas           TEXT
);

CREATE INDEX IF NOT EXISTS idx_plantilla_sesion_items_plantilla ON plantilla_sesion_items (plantilla_id, orden);
