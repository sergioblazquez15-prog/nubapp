// Guarda para poder avisar ("¿seguro que quieres salir?") antes de
// navegar DENTRO de la propia app (menú, botón "Salir"...), no solo al
// cerrar la pestaña o recargar (eso ya lo cubre window.beforeunload,
// pero ese aviso del navegador NO salta cuando React Router cambia de
// ruta - es navegación interna, la página nunca llega a descargarse).
//
// Pensada para Análisis de vídeo (ver utils/analisisVideoMotor.js): si
// el entrenador tiene un vídeo cargado con cortes, o una descarga en
// marcha, y pulsa otro apartado del menú, hay que preguntar antes de
// perder ese trabajo. Se registra una única comprobación a la vez (no
// hay más de una pantalla así en la app); quien la registra es también
// quien debe quitarla al desmontarse.
let comprobar = null;

export function registrarGuardiaSalida(fn) {
  comprobar = fn;
}

export function quitarGuardiaSalida(fn) {
  if (comprobar === fn) comprobar = null;
}

// Layout.jsx llama a esto antes de cualquier navegación interna (enlace
// del menú, botón de salir). Si no hay guardia registrada, o el propio
// entrenador confirma que quiere salir pese al aviso, deja navegar.
export function puedeNavegar() {
  if (!comprobar) return true;
  return comprobar();
}
