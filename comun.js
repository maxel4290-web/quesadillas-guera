/* Quesadillas de la Güera · núcleo compartido (cliente + cocina)
   Doble L Digital · demo
   Enlace en tiempo real:
   1) ntfy.sh (gratis, sin cuenta) para enlazar celulares y tablet distintos.
   2) BroadcastChannel / ventana madre para pestañas del mismo equipo y la vista demo.
*/
(function () {
  const MENU = [
    { id: 'queso',      nombre: 'Queso',            tipo: 'Quesadilla', emoji: '🧀' },
    { id: 'picadillo',  nombre: 'Picadillo',        tipo: 'Quesadilla', emoji: '🥩' },
    { id: 'panza',      nombre: 'Panza',            tipo: 'Quesadilla', emoji: '🍲' },
    { id: 'chicharron', nombre: 'Chicharrón',       tipo: 'Quesadilla', emoji: '🥓' },
    { id: 'tinga',      nombre: 'Tinga',            tipo: 'Quesadilla', emoji: '🍗' },
    { id: 'hongos',     nombre: 'Hongos',           tipo: 'Quesadilla', emoji: '🍄' },
    { id: 'sesos',      nombre: 'Sesos',            tipo: 'Quesadilla', emoji: '🧠' },
    { id: 'tpata',      nombre: 'Tostada de pata',  tipo: 'Tostada',    emoji: '🫓' },
    { id: 'ttinga',     nombre: 'Tostada de tinga', tipo: 'Tostada',    emoji: '🌶️' },
  ];

  const qs = new URLSearchParams(location.search);
  const SALA = (qs.get('sala') || 'guera-demo-7k2q').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40);
  const TOPIC = 'dl-' + SALA;
  const NTFY = 'https://ntfy.sh/' + TOPIC;
  const SIN_RED = qs.get('red') === '0';

  const vistos = new Set();
  const oyentes = [];
  let estadoRed = 'conectando';
  const oyentesRed = [];

  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

  function entregar(msg) {
    if (!msg || !msg.uid || vistos.has(msg.uid)) return;
    vistos.add(msg.uid);
    oyentes.forEach(fn => { try { fn(msg); } catch (e) { console.error(e); } });
  }

  // --- canal local (mismo navegador) ---
  let bc = null;
  try { bc = new BroadcastChannel(TOPIC); bc.onmessage = e => entregar(e.data); } catch (e) {}
  // --- ventana madre (demo.html con dos marcos) ---
  window.addEventListener('message', e => {
    if (e.data && e.data.__guera) entregar(e.data.msg);
  });

  function setRed(s) { estadoRed = s; oyentesRed.forEach(f => f(s)); }

  function enviar(msg) {
    msg.uid = msg.uid || uid();
    msg.ts = msg.ts || Date.now();
    entregar(msg);
    try { bc && bc.postMessage(msg); } catch (e) {}
    if (window.parent !== window) window.parent.postMessage({ __guera: 1, msg }, '*');
    if (!SIN_RED) {
      fetch(NTFY, { method: 'POST', body: JSON.stringify(msg) })
        .then(r => { if (!r.ok) throw new Error(r.status); setRed('enlazado'); })
        .catch(() => setRed('local'));
    }
    return msg;
  }

  function parsear(txt) { try { const m = JSON.parse(txt); return m && m.t ? m : null; } catch (e) { return null; } }

  // Historial del día (ntfy guarda 12 h) y escucha en vivo
  async function iniciar() {
    if (SIN_RED) { setRed('local'); return; }
    try {
      // since=12h: primero entrega lo guardado del día y luego sigue en vivo, sin huecos
      const es = new EventSource(NTFY + '/sse?since=12h');
      es.onopen = () => setRed('enlazado');
      es.onmessage = e => { try { const d = JSON.parse(e.data); if (d.event === 'message') { const m = parsear(d.message); if (m) entregar(m); } } catch (x) {} };
      es.onerror = () => setRed('reconectando');
    } catch (e) { setRed('local'); }
  }

  // --- estado reconstruido a partir de los mensajes ---
  function estadoNuevo() {
    const disp = {}; MENU.forEach(m => disp[m.id] = true);
    return { pedidos: [], porId: {}, disp, dia: 0 };
  }
  const E = estadoNuevo();
  function aplicar(m) {
    if (m.t === 'reinicio') {
      const d = E.disp; Object.assign(E, estadoNuevo()); E.disp = d; E.dia = m.ts; return;
    }
    if (m.ts < E.dia) return;
    if (m.t === 'menu') { Object.assign(E.disp, m.disp); return; }
    if (m.t === 'pedido') {
      if (E.porId[m.id]) return;
      const p = Object.assign({ estado: 'enviado', hist: { enviado: m.ts } }, m);
      p.num = E.pedidos.length + 1; // número por orden de llegada
      E.pedidos.push(p); E.porId[m.id] = p; return;
    }
    if (m.t === 'estado') {
      const p = E.porId[m.id]; if (!p) return;
      const orden = ['enviado', 'visto', 'listo', 'entregado'];
      if (orden.indexOf(m.estado) > orden.indexOf(p.estado)) { p.estado = m.estado; p.hist[m.estado] = m.ts; }
    }
  }
  oyentes.push(aplicar);

  function alCambiar(fn) { oyentes.push(fn); }
  function alRed(fn) { oyentesRed.push(fn); fn(estadoRed); }

  function totalPiezas(items) { return Object.values(items || {}).reduce((a, b) => a + b, 0); }
  // Combinadas: la clave junta los guisados con "+", p. ej. "queso+chicharron"
  const COMBINA = 2; // guisados por quesadilla combinada
  const porId = {}; MENU.forEach(m => porId[m.id] = m);
  const esCombo = k => k.indexOf('+') > 0;
  const partes = k => k.split('+');
  function claveCombo(ids) { return ids.slice().sort((a, b) => MENU.indexOf(porId[a]) - MENU.indexOf(porId[b])).join('+'); }
  function nombreItem(k) { return esCombo(k) ? partes(k).map(i => porId[i] ? porId[i].nombre : i).join(' + ') : (porId[k] ? porId[k].nombre : k); }
  function emojiItem(k) { return esCombo(k) ? '🔀' : (porId[k] ? porId[k].emoji : '•'); }
  function hayItem(k) { return partes(k).every(i => E.disp[i] !== false); }
  // orden: sencillas en el orden del menú y luego combinadas
  function clavesOrden(items) {
    const ks = Object.keys(items || {}).filter(k => items[k]);
    return MENU.map(m => m.id).filter(id => ks.includes(id)).concat(ks.filter(esCombo));
  }
  function textoItems(items) {
    return clavesOrden(items).map(k => items[k] + ' ' + (esCombo(k) ? (items[k] === 1 ? 'combinada' : 'combinadas') + ' de ' + partes(k).map(i => porId[i].nombre.toLowerCase()).join(' con ') : nombreItem(k).toLowerCase())).join(', ');
  }
  function hora(ts) { return new Date(ts).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' }); }
  function hace(ts) {
    const s = Math.max(0, Math.round((Date.now() - ts) / 1000));
    if (s < 60) return 'hace ' + s + ' s';
    return 'hace ' + Math.round(s / 60) + ' min';
  }

  // Sonidos sin archivos
  let ac = null;
  function sonar(tipo) {
    try {
      ac = ac || new (window.AudioContext || window.webkitAudioContext)();
      const notas = tipo === 'listo' ? [660, 880, 1175] : [880, 1320];
      notas.forEach((f, i) => {
        const o = ac.createOscillator(), g = ac.createGain();
        o.type = 'sine'; o.frequency.value = f;
        const t = ac.currentTime + i * 0.16;
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.25, t + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
        o.connect(g).connect(ac.destination); o.start(t); o.stop(t + 0.4);
      });
    } catch (e) {}
  }

  window.Guera = { MENU, SALA, E, enviar, iniciar, alCambiar, alRed, uid, totalPiezas, textoItems, hora, hace, sonar,
    COMBINA, esCombo, partes, claveCombo, nombreItem, emojiItem, hayItem, clavesOrden };
})();
