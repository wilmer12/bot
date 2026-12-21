/** Estado en memoria de cada tarea periódica, para mostrarlo en el panel. */

export interface SaludTarea {
  ultimoExito: string | null;
  ultimoError: { mensaje: string; en: string } | null;
  duracionMs: number | null;
}

const tareas = new Map<string, SaludTarea>();
export const iniciadoEn = new Date().toISOString();

function obtener(nombre: string): SaludTarea {
  let t = tareas.get(nombre);
  if (!t) {
    t = { ultimoExito: null, ultimoError: null, duracionMs: null };
    tareas.set(nombre, t);
  }
  return t;
}

export function registrarExito(nombre: string, duracionMs: number) {
  const t = obtener(nombre);
  t.ultimoExito = new Date().toISOString();
  t.duracionMs = duracionMs;
}

export function registrarError(nombre: string, mensaje: string) {
  obtener(nombre).ultimoError = { mensaje, en: new Date().toISOString() };
}

export function registrarTarea(nombre: string) {
  obtener(nombre);
}

export function saludActual(): Record<string, SaludTarea> {
  return Object.fromEntries(tareas);
}
