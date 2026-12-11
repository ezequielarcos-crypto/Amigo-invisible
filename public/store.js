// Acceso a datos: Firebase Firestore si hay configuración, si no localStorage (modo demo).
import { firebaseConfig } from './firebase-config.js';

const FB_VERSION = '10.12.2';

/**
 * Forma de un sorteo:
 * {
 *   nombre: string, presupuesto: string, creado: number,
 *   participantes: string[],
 *   asignaciones: { [indiceQueRegala]: indiceQueRecibe },   // claves y valores como string
 *   pins: { [indiceQueRegala]: hashDelPin }
 * }
 */

// ---------- Lógica del sorteo (compartida por ambos backends) ----------

/** Índices (string) de las personas que todavía están en la bolsa (nadie las sacó). */
export function bolsa(s) {
  const tomados = new Set(Object.values(s.asignaciones || {}));
  return s.participantes.map((_, i) => String(i)).filter((i) => !tomados.has(i));
}

/**
 * Candidatos válidos para `yo`: los que están en la bolsa, sin contarse a sí mismo
 * y sin dejar el sorteo trabado (que el último en sortear quede solo consigo mismo).
 */
export function candidatos(s, yo) {
  const asign = s.asignaciones || {};
  const libres = bolsa(s);
  const restanSortear = s.participantes.map((_, i) => String(i)).filter((i) => !(i in asign) && i !== yo);
  return libres
    .filter((r) => r !== yo)
    .filter((r) => {
      const restoBolsa = libres.filter((x) => x !== r);
      return !(restanSortear.length === 1 && restoBolsa.length === 1 && restanSortear[0] === restoBolsa[0]);
    });
}

function aplicarSorteo(s, yo, pinHash) {
  if (s.asignaciones && yo in s.asignaciones) throw new Error('YA_SORTEO');
  const c = candidatos(s, yo);
  if (!c.length) throw new Error('SIN_CANDIDATOS');
  const r = c[cryptoRandomInt(c.length)];
  return {
    asignaciones: { ...(s.asignaciones || {}), [yo]: r },
    pins: { ...(s.pins || {}), [yo]: pinHash },
    resultado: r,
  };
}

export function cryptoRandomInt(n) {
  const max = Math.floor(0xffffffff / n) * n;
  const buf = new Uint32Array(1);
  do crypto.getRandomValues(buf); while (buf[0] >= max);
  return buf[0] % n;
}

export async function hashPin(id, yo, pin) {
  const data = new TextEncoder().encode(`${id}|${yo}|${pin}`);
  const h = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function nuevoId() {
  const abc = 'abcdefghjkmnpqrstuvwxyz23456789';
  let id = '';
  for (let i = 0; i < 10; i++) id += abc[cryptoRandomInt(abc.length)];
  return id;
}

function nuevoSorteo({ nombre, presupuesto, participantes }) {
  return { nombre, presupuesto: presupuesto || '', creado: Date.now(), participantes, asignaciones: {}, pins: {} };
}

// ---------- Backend Firebase ----------

async function firebaseBackend(config) {
  const { initializeApp } = await import(`https://www.gstatic.com/firebasejs/${FB_VERSION}/firebase-app.js`);
  const fs = await import(`https://www.gstatic.com/firebasejs/${FB_VERSION}/firebase-firestore.js`);
  const db = fs.getFirestore(initializeApp(config));
  const ref = (id) => fs.doc(db, 'sorteos', id);

  return {
    demo: false,
    async crear(datos) {
      const id = nuevoId();
      await fs.setDoc(ref(id), nuevoSorteo(datos));
      return id;
    },
    suscribir(id, cb, onError) {
      return fs.onSnapshot(ref(id), (snap) => cb(snap.exists() ? snap.data() : null), onError);
    },
    async sortear(id, yo, pinHash) {
      return fs.runTransaction(db, async (tx) => {
        const snap = await tx.get(ref(id));
        if (!snap.exists()) throw new Error('NO_EXISTE');
        const { asignaciones, pins, resultado } = aplicarSorteo(snap.data(), yo, pinHash);
        tx.update(ref(id), { asignaciones, pins });
        return resultado;
      });
    },
  };
}

// ---------- Backend local (modo demo) ----------

function localBackend() {
  const key = (id) => `amigo-invisible:sorteo:${id}`;
  const leer = (id) => JSON.parse(localStorage.getItem(key(id)) || 'null');
  const escribir = (id, s) => {
    localStorage.setItem(key(id), JSON.stringify(s));
    window.dispatchEvent(new CustomEvent('sorteo-local', { detail: id }));
  };
  return {
    demo: true,
    async crear(datos) {
      const id = nuevoId();
      escribir(id, nuevoSorteo(datos));
      return id;
    },
    suscribir(id, cb) {
      const avisar = () => cb(leer(id));
      const onStorage = (e) => { if (e.key === key(id)) avisar(); };
      const onLocal = (e) => { if (e.detail === id) avisar(); };
      window.addEventListener('storage', onStorage);
      window.addEventListener('sorteo-local', onLocal);
      setTimeout(avisar, 0);
      return () => {
        window.removeEventListener('storage', onStorage);
        window.removeEventListener('sorteo-local', onLocal);
      };
    },
    async sortear(id, yo, pinHash) {
      const s = leer(id);
      if (!s) throw new Error('NO_EXISTE');
      const { asignaciones, pins, resultado } = aplicarSorteo(s, yo, pinHash);
      escribir(id, { ...s, asignaciones, pins });
      return resultado;
    },
  };
}

export async function crearBackend() {
  if (firebaseConfig && firebaseConfig.apiKey && firebaseConfig.projectId) {
    return firebaseBackend(firebaseConfig);
  }
  return localBackend();
}
