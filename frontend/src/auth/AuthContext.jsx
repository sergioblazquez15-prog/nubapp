// Estado global de sesión: guarda el token en localStorage, carga el
// usuario autenticado al arrancar (GET /auth/yo) y expone login/logout.
//
// Perfiles de deportista (ver "Mi app"): un usuario puede tener acceso a
// varios perfiles a la vez (el suyo propio y/o el de cada hijo/a del que
// sea padre o madre - ver backend/utils/perfilesFamiliares.js). Cuál es
// el "activo" en cada petición lo decide el backend según la cabecera
// X-Deportista-Id (ver api/client.js); aquí solo se guarda qué perfil se
// ha elegido (en localStorage, para que sobreviva a recargar la página) y
// se ofrece cambiarPerfil() para cambiarlo sin tener que volver a entrar.
import { createContext, useContext, useEffect, useState } from 'react';
import { api } from '../api/client';

const ContextoAuth = createContext(null);

export function ProveedorAuth({ children }) {
  const [usuario, setUsuario] = useState(null);
  const [cargando, setCargando] = useState(true);

  useEffect(() => {
    const token = localStorage.getItem('nubapp_token');
    if (!token) {
      setCargando(false);
      return;
    }

    api
      .get('/auth/yo')
      .then(setUsuario)
      .catch(() => localStorage.removeItem('nubapp_token'))
      .finally(() => setCargando(false));
  }, []);

  async function iniciarSesion(email, password) {
    // Se limpia el perfil activo de una sesión anterior (podría ser de
    // otro usuario, sin acceso a ese deportista) para que esta sesión
    // empiece siempre con el perfil por defecto que decida el backend.
    localStorage.removeItem('nubapp_perfil_activo');
    const { token, usuario: datosUsuario } = await api.post('/auth/login', { email, password });
    localStorage.setItem('nubapp_token', token);
    setUsuario(datosUsuario);
  }

  function cerrarSesion() {
    localStorage.removeItem('nubapp_token');
    localStorage.removeItem('nubapp_perfil_activo');
    setUsuario(null);
  }

  function tieneRol(...roles) {
    return Boolean(usuario) && roles.some((r) => usuario.roles.includes(r));
  }

  // Cambia qué perfil de deportista se ve en "Mi app" (el propio, o el de
  // uno de los hijos vinculados) sin cerrar sesión. Vuelve a pedir
  // /auth/yo con la nueva cabecera para que el resto de la app (que lee
  // usuario.deportistaId/parentesco) se refresque sola.
  async function cambiarPerfil(deportistaId) {
    localStorage.setItem('nubapp_perfil_activo', deportistaId);
    const datosUsuario = await api.get('/auth/yo');
    setUsuario(datosUsuario);
  }

  // Tras cambiar la contraseña obligatoria (ver CambiarContrasenaObligatoria):
  // ya no hace falta volver a pedírsela, sin tener que recargar toda la
  // sesión.
  function marcarContrasenaCambiada() {
    setUsuario((actual) => (actual ? { ...actual, debeCambiarContrasena: false } : actual));
  }

  return (
    <ContextoAuth.Provider
      value={{ usuario, cargando, iniciarSesion, cerrarSesion, tieneRol, cambiarPerfil, marcarContrasenaCambiada }}
    >
      {children}
    </ContextoAuth.Provider>
  );
}

export function useAuth() {
  const contexto = useContext(ContextoAuth);
  if (!contexto) throw new Error('useAuth debe usarse dentro de <ProveedorAuth>');
  return contexto;
}
