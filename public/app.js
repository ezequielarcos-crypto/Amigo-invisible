import { crearBackend, bolsa, hashPin } from './store.js';

const app = document.getElementById('app');
let backend;
let desuscribir = null;
let mostrarLista = false; // true: al volver del resultado, mostrar la lista de participantes
let pantallaActiva = 0; // se incrementa al cambiar de ruta, para ignorar callbacks viejos

// ---------- Utilidades de DOM ----------

function h(tag, attrs = {}, ...hijos) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const hijo of hijos.flat()) {
    if (hijo == null || hijo === false) continue;
    el.append(hijo instanceof Node ? hijo : document.createTextNode(String(hijo)));
  }
  return el;
}

function montar(...nodos) {
  app.replaceChildren(...nodos.filter((n) => n != null && n !== false));
  window.scrollTo(0, 0);
}

function aviso(texto) {
  const t = h('div', { class: 'toast' }, texto);
  document.body.append(t);
  setTimeout(() => t.remove(), 2600);
}

const misSorteos = {
  get(id) { return JSON.parse(localStorage.getItem(`amigo-invisible:yo:${id}`) || 'null'); },
  set(id, v) { localStorage.setItem(`amigo-invisible:yo:${id}`, JSON.stringify(v)); },
};

function linkSorteo(id) {
  return `${location.origin}${location.pathname}#/s/${id}`;
}

async function compartir(id, nombre) {
  const url = linkSorteo(id);
  if (navigator.share) {
    try { await navigator.share({ title: nombre, text: `¡Entrá a sortear tu amigo invisible "${nombre}"!`, url }); return; }
    catch { /* cancelado: probamos copiar */ }
  }
  try { await navigator.clipboard.writeText(url); aviso('Link copiado 📋'); }
  catch { prompt('Copiá este link:', url); }
}

function bannerDemo() {
  return backend.demo
    ? h('div', { class: 'demo' }, '⚠️ Modo demo: los datos se guardan solo en este navegador. Configurá Firebase (ver README) para jugar desde varios celulares.')
    : null;
}

// ---------- Rutas ----------

function router() {
  pantallaActiva++;
  if (desuscribir) { desuscribir(); desuscribir = null; }
  const partes = location.hash.replace(/^#\/?/, '').split('/');
  if (partes[0] === 's' && partes[1]) {
    if (partes[2] === 'admin') return vistaAdmin(partes[1]);
    return vistaSorteo(partes[1]);
  }
  vistaInicio();
}

function escuchar(id, cb) {
  const mia = pantallaActiva;
  desuscribir = backend.suscribir(
    id,
    (s) => { if (mia === pantallaActiva) cb(s); },
    (err) => { console.error(err); if (mia === pantallaActiva) montar(error('No se pudo conectar con la base de datos.')); }
  );
}

function error(texto) {
  return h('div', { class: 'card' },
    h('h2', {}, '😕 Ups'),
    h('p', {}, texto),
    h('a', { class: 'btn', href: '#/' }, 'Ir al inicio'));
}

// ---------- Inicio: crear sorteo ----------

function vistaInicio() {
  const nombre = h('input', { id: 'nombre', placeholder: 'Ej: Navidad familia 2026', maxlength: 60, required: true });
  const presupuesto = h('input', { id: 'presupuesto', placeholder: 'Ej: $20.000 (opcional)', maxlength: 40 });
  const lista = h('textarea', { id: 'participantes', rows: 8, placeholder: 'Un nombre por línea\nAna\nBruno\nCarla\n…', required: true });
  const msg = h('p', { class: 'error', role: 'alert' });

  const form = h('form', {
    class: 'card',
    async onsubmit(e) {
      e.preventDefault();
      msg.textContent = '';
      const participantes = lista.value.split('\n').map((x) => x.trim().replace(/\s+/g, ' ')).filter(Boolean);
      const repetidos = participantes.filter((p, i) => participantes.findIndex((q) => q.toLowerCase() === p.toLowerCase()) !== i);
      if (participantes.length < 3) return (msg.textContent = 'Necesitás al menos 3 participantes.');
      if (participantes.length > 100) return (msg.textContent = 'Máximo 100 participantes.');
      if (repetidos.length) return (msg.textContent = `Hay nombres repetidos: ${[...new Set(repetidos)].join(', ')}`);
      const boton = form.querySelector('button');
      boton.disabled = true;
      boton.textContent = 'Creando…';
      try {
        const id = await backend.crear({ nombre: nombre.value.trim(), presupuesto: presupuesto.value.trim(), participantes });
        location.hash = `#/s/${id}/admin`;
      } catch (err) {
        console.error(err);
        msg.textContent = 'No se pudo crear el sorteo. Probá de nuevo.';
        boton.disabled = false;
        boton.textContent = 'Crear sorteo 🎁';
      }
    },
  },
    h('h2', {}, 'Nuevo sorteo'),
    h('label', { for: 'nombre' }, 'Nombre del sorteo'), nombre,
    h('label', { for: 'presupuesto' }, 'Presupuesto'), presupuesto,
    h('label', { for: 'participantes' }, 'Participantes'), lista,
    msg,
    h('button', { class: 'btn', type: 'submit' }, 'Crear sorteo 🎁'));

  montar(
    h('header', { class: 'hero' }, h('div', { class: 'logo' }, '🎁'), h('h1', {}, 'Amigo Invisible'),
      h('p', {}, 'Creá el sorteo, compartí el link y que cada uno gire su ruleta desde el celular.')),
    bannerDemo(),
    form);
}

// ---------- Admin: compartir y ver progreso ----------

function vistaAdmin(id) {
  montar(h('div', { class: 'card center' }, h('div', { class: 'spinner' }), 'Cargando…'));
  escuchar(id, (s) => {
    if (!s) return montar(error('Ese sorteo no existe.'));
    const hechos = Object.keys(s.asignaciones || {}).length;
    const total = s.participantes.length;
    const url = linkSorteo(id);
    montar(
      h('header', { class: 'hero small' }, h('h1', {}, s.nombre || 'Amigo Invisible'),
        s.presupuesto ? h('p', {}, `Presupuesto: ${s.presupuesto}`) : null),
      bannerDemo(),
      h('div', { class: 'card' },
        h('h2', {}, '📲 Compartí este link'),
        h('p', {}, 'Mandáselo a todos (por ejemplo, al grupo de WhatsApp). Cada uno elige quién es y gira su ruleta.'),
        h('div', { class: 'link' }, url),
        h('div', { class: 'row' },
          h('button', { class: 'btn', onclick: () => compartir(id, s.nombre) }, 'Compartir link'),
          h('a', { class: 'btn ghost', href: `#/s/${id}` }, 'Ir a sortear'))),
      h('div', { class: 'card' },
        h('h2', {}, `Progreso: ${hechos} / ${total}`),
        h('div', { class: 'progress' }, h('div', { style: `width:${(hechos / total) * 100}%` })),
        h('ul', { class: 'estado' }, s.participantes.map((p, i) =>
          h('li', {}, h('span', {}, p), String(i) in (s.asignaciones || {}) ? h('span', { class: 'ok' }, '✅ ya sorteó') : h('span', { class: 'pend' }, '⏳ pendiente')))),
        hechos === total ? h('p', { class: 'center' }, '🎉 ¡Todos sortearon!') : null,
        h('p', { class: 'muted' }, 'Guardá esta página: es tu panel de organizador. Acá no se muestra a quién le tocó cada uno.')));
  });
}

// ---------- Sorteo: elegir quién sos ----------

function vistaSorteo(id) {
  montar(h('div', { class: 'card center' }, h('div', { class: 'spinner' }), 'Cargando…'));
  let primera = true;
  let enJuego = false; // una vez que arranca la ruleta, no re-renderizamos esta pantalla
  escuchar(id, (s) => {
    if (!s) return montar(error('Ese sorteo no existe.'));
    if (enJuego) return;
    const guardado = misSorteos.get(id);
    if (primera && !mostrarLista && guardado && guardado.resultado != null) {
      primera = false;
      enJuego = true;
      return vistaResultado(id, s, guardado.yo, guardado.resultado);
    }
    primera = false;
    mostrarLista = false;
    const miResultado = guardado && guardado.resultado != null ? guardado : null;
    const asign = s.asignaciones || {};
    montar(
      h('header', { class: 'hero small' }, h('h1', {}, s.nombre || 'Amigo Invisible'),
        s.presupuesto ? h('p', {}, `Presupuesto: ${s.presupuesto}`) : null),
      bannerDemo(),
      miResultado ? h('button', {
        class: 'btn',
        onclick: () => { enJuego = true; vistaResultado(id, s, miResultado.yo, miResultado.resultado); },
      }, '🎁 Ver mi resultado') : null,
      h('div', { class: 'card' },
        h('h2', {}, '¿Quién sos?'),
        h('p', { class: 'muted' }, 'Tocá tu nombre.'),
        h('div', { class: 'nombres' }, s.participantes.map((p, i) => {
          const yo = String(i);
          const ya = yo in asign;
          return h('button', {
            class: `nombre${ya ? ' hecho' : ''}`,
            onclick: () => {
              enJuego = true;
              if (ya && miResultado && miResultado.yo === yo) vistaResultado(id, s, yo, miResultado.resultado);
              else if (ya) vistaVerConPin(id, s, yo, () => { enJuego = false; router(); });
              else vistaConfirmar(id, s, yo, () => { enJuego = false; router(); });
            },
          }, p, ya ? h('small', {}, '🔒 ya sorteó') : null);
        }))));
  });
}

function inputPin(id) {
  return h('input', { id, class: 'pin', type: 'password', inputmode: 'numeric', pattern: '[0-9]{4}', maxlength: 4, autocomplete: 'off', placeholder: '••••', required: true });
}

function vistaConfirmar(id, s, yo, volver) {
  const nombre = s.participantes[yo];
  const pin = inputPin('pin');
  const msg = h('p', { class: 'error', role: 'alert' });
  montar(
    h('form', {
      class: 'card',
      async onsubmit(e) {
        e.preventDefault();
        if (!/^\d{4}$/.test(pin.value)) return (msg.textContent = 'El PIN tiene que tener 4 números.');
        const pinHash = await hashPin(id, yo, pin.value);
        vistaBolsa(id, s, yo, pinHash);
      },
    },
      h('h2', {}, `Hola, ${nombre} 👋`),
      h('p', {}, 'Elegí un PIN de 4 números. Lo vas a necesitar si querés volver a ver a quién le regalás desde otro celular.'),
      h('label', { for: 'pin' }, 'Tu PIN'), pin, msg,
      h('button', { class: 'btn', type: 'submit' }, '¡Soy yo, a sortear! 🎲'),
      h('button', { class: 'btn ghost', type: 'button', onclick: volver }, `No soy ${nombre}`)));
  pin.focus();
}

function vistaVerConPin(id, s, yo, volver) {
  const nombre = s.participantes[yo];
  const pin = inputPin('pin');
  const msg = h('p', { class: 'error', role: 'alert' });
  montar(
    h('form', {
      class: 'card',
      async onsubmit(e) {
        e.preventDefault();
        const ok = (await hashPin(id, yo, pin.value)) === (s.pins || {})[yo];
        if (!ok) return (msg.textContent = 'PIN incorrecto.');
        const resultado = s.asignaciones[yo];
        misSorteos.set(id, { yo, resultado });
        vistaResultado(id, s, yo, resultado);
      },
    },
      h('h2', {}, `${nombre} ya sorteó 🔒`),
      h('p', {}, 'Si sos vos, ingresá tu PIN para volver a ver a quién le regalás.'),
      h('label', { for: 'pin' }, 'PIN'), pin, msg,
      h('button', { class: 'btn', type: 'submit' }, 'Ver mi resultado'),
      h('button', { class: 'btn ghost', type: 'button', onclick: volver }, 'Volver')));
  pin.focus();
}

// ---------- La bolsa: mezclar los nombres ----------

function vistaBolsa(id, s, yo, pinHash) {
  const enBolsa = bolsa(s).filter((i) => i !== yo);
  const chips = enBolsa.map((i, k) => h('span', { class: 'chip', style: `--d:${k * 0.12}s;--x:${(k % 5) * 18 - 36}px` }, s.participantes[i]));
  montar(
    h('div', { class: 'card center' },
      h('h2', {}, 'Mezclando la bolsa… 🛍️'),
      h('p', { class: 'muted' }, `${enBolsa.length} ${enBolsa.length === 1 ? 'nombre queda' : 'nombres quedan'} en la bolsa`),
      h('div', { class: 'chips' }, chips),
      h('div', { class: 'bolsa' }, '🛍️')));
  const espera = Math.min(3200, 1400 + enBolsa.length * 120);
  setTimeout(() => vistaRuleta(id, s, yo, pinHash, enBolsa), espera);
}

// ---------- La ruleta ----------

const COLORES = ['#e63946', '#2a9d8f', '#f4a261', '#457b9d', '#e9c46a', '#8e44ad', '#43aa8b', '#f3722c', '#277da1', '#c9184a'];

function vistaRuleta(id, s, yo, pinHash, enBolsa) {
  const mia = pantallaActiva;
  const canvas = h('canvas', { class: 'ruleta', width: 640, height: 640, 'aria-label': 'Ruleta girando' });
  const boton = h('button', { class: 'btn grande' }, '✋ ¡FRENAR!');
  const msg = h('p', { class: 'error', role: 'alert' });
  montar(
    h('div', { class: 'card center' },
      h('h2', {}, `${s.participantes[yo]}, ¡frená la ruleta!`),
      h('div', { class: 'ruleta-wrap' }, h('div', { class: 'puntero' }), canvas),
      boton, msg));

  const ctx = canvas.getContext('2d');
  let slices = enBolsa.slice();
  let rot = Math.random() * Math.PI * 2;
  const VEL = 11; // rad/s
  let estado = 'girando';
  let anim = null; // { desde, hasta, t0, dur }
  let ultimo = performance.now();

  function dibujar() {
    const W = canvas.width, R = W / 2 - 8, c = W / 2;
    const a = (Math.PI * 2) / slices.length;
    ctx.clearRect(0, 0, W, W);
    slices.forEach((idx, i) => {
      ctx.beginPath();
      ctx.moveTo(c, c);
      ctx.arc(c, c, R, rot + i * a, rot + (i + 1) * a);
      ctx.closePath();
      ctx.fillStyle = COLORES[i % COLORES.length];
      if (slices.length > 1 && slices.length % COLORES.length === 1 && i === slices.length - 1) ctx.fillStyle = COLORES[3];
      ctx.fill();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.save();
      ctx.translate(c, c);
      ctx.rotate(rot + (i + 0.5) * a);
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#fff';
      const tam = Math.max(16, Math.min(34, 380 / Math.max(slices.length, 4)));
      ctx.font = `700 ${tam}px system-ui, sans-serif`;
      let texto = s.participantes[idx];
      while (ctx.measureText(texto).width > R - 70 && texto.length > 3) texto = texto.slice(0, -2) + '…';
      ctx.fillText(texto, R - 22, 0);
      ctx.restore();
    });
    ctx.beginPath();
    ctx.arc(c, c, 42, 0, Math.PI * 2);
    ctx.fillStyle = '#fff';
    ctx.fill();
    ctx.font = '44px system-ui';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('🎁', c, c + 3);
  }

  const easeOut = (t) => 1 - Math.pow(1 - t, 3);

  function frame(ahora) {
    if (mia !== pantallaActiva) return;
    const dt = Math.min(0.05, (ahora - ultimo) / 1000);
    ultimo = ahora;
    if (estado === 'girando' || estado === 'esperando') {
      rot += VEL * dt;
    } else if (estado === 'frenando') {
      const t = Math.min(1, (ahora - anim.t0) / anim.dur);
      rot = anim.desde + (anim.hasta - anim.desde) * easeOut(t);
      if (t >= 1) { estado = 'listo'; dibujar(); return anim.fin(); }
    }
    dibujar();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  function frenarEn(resultado, fin) {
    if (!slices.includes(resultado)) {
      // Alguien sacó un nombre mientras girábamos: actualizamos la ruleta.
      slices = [resultado, ...slices.filter((x) => x !== resultado)];
    }
    const n = slices.length, a = (Math.PI * 2) / n, i = slices.indexOf(resultado);
    const dur = 3800;
    const jitter = (Math.random() - 0.5) * a * 0.6;
    // Queremos que el centro de la porción i quede bajo el puntero (arriba, -π/2).
    const base = -Math.PI / 2 - (i + 0.5) * a + jitter;
    const minimo = rot + (VEL * dur) / 1000 / 3; // así la velocidad inicial coincide con la actual
    const k = Math.ceil((minimo - base) / (Math.PI * 2));
    anim = { desde: rot, hasta: base + k * Math.PI * 2, t0: performance.now(), dur, fin };
    estado = 'frenando';
  }

  boton.addEventListener('click', async () => {
    if (estado !== 'girando') return;
    estado = 'esperando';
    boton.disabled = true;
    boton.textContent = 'Frenando…';
    try {
      const resultado = await backend.sortear(id, yo, pinHash);
      misSorteos.set(id, { yo, resultado });
      frenarEn(resultado, () => setTimeout(() => vistaResultado(id, s, yo, resultado, true), 600));
    } catch (err) {
      console.error(err);
      estado = 'listo';
      const textos = {
        YA_SORTEO: `${s.participantes[yo]} ya sorteó desde otro dispositivo.`,
        SIN_CANDIDATOS: 'No quedan nombres disponibles en la bolsa.',
        NO_EXISTE: 'Ese sorteo ya no existe.',
      };
      msg.textContent = textos[err.message] || 'No se pudo guardar el sorteo. Revisá tu conexión y probá de nuevo.';
      boton.disabled = false;
      boton.textContent = 'Volver';
      boton.onclick = () => router();
    }
  });
}

// ---------- Resultado ----------

function vistaResultado(id, s, yo, resultado, conFestejo = false) {
  montar(
    h('div', { class: 'card center resultado' },
      h('p', {}, `${s.participantes[yo]}, te tocó regalarle a:`),
      h('div', { class: 'ganador' }, s.participantes[resultado]),
      s.presupuesto ? h('p', {}, `Presupuesto: ${s.presupuesto}`) : null,
      h('p', { class: 'muted' }, '🤫 ¡No se lo cuentes a nadie! Si volvés a abrir el link en este celular vas a ver este resultado.'),
      h('button', { class: 'btn', onclick: () => { mostrarLista = true; router(); } }, '← Volver al sorteo'),
      h('a', { class: 'btn ghost', href: '#/' }, 'Crear otro sorteo')));
  if (conFestejo) confeti();
}

function confeti() {
  const emojis = ['🎉', '🎁', '✨', '🎄', '⭐'];
  for (let i = 0; i < 40; i++) {
    const e = h('span', { class: 'confeti', style: `left:${Math.random() * 100}vw;animation-delay:${Math.random() * 0.8}s;font-size:${18 + Math.random() * 18}px` }, emojis[i % emojis.length]);
    document.body.append(e);
    setTimeout(() => e.remove(), 3500);
  }
}

// ---------- Arranque ----------

(async () => {
  try {
    backend = await crearBackend();
  } catch (err) {
    console.error(err);
    return montar(error('No se pudo cargar Firebase. Revisá la configuración en firebase-config.js.'));
  }
  window.addEventListener('hashchange', router);
  router();
})();
