/* =========================================================
   Sistema Andon · Propuesta 7 — interacciones de la página
   (el simulador vive en simulador.js y no se modifica)
   ========================================================= */
(() => {
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];

  /* ----- Video de portada: pausa / reproducir ----- */
  const video = $('#heroVideo');
  const toggle = $('#videoToggle');
  const setPaused = (paused) => {
    toggle.classList.toggle('paused', paused);
    toggle.setAttribute('aria-label', paused ? 'Reproducir video' : 'Pausar video');
  };
  if (reduceMotion) { video.removeAttribute('autoplay'); video.pause(); setPaused(true); }

  /* ----- Intro: el video ocupa la pantalla durante el primer bucle ----- */
  const root = document.documentElement;
  const stage = $('#stage');
  const heroMedia = $('#heroMedia');
  const bar = $('#introBar');
  const skipBtn = $('#introSkip');

  if (root.classList.contains('intro')) {
    window.scrollTo(0, 0);
    video.loop = false;
    let finished = false;
    let safety = null;

    const finishIntro = () => {
      if (finished) return;
      finished = true;
      clearTimeout(safety);
      root.classList.add('leaving');
      video.loop = true;
      if (video.ended || video.paused) { video.currentTime = 0; video.play().catch(() => {}); }

      const to = heroMedia.getBoundingClientRect();
      const anim = stage.animate([
        { top: '0px', left: '0px', width: innerWidth + 'px', height: innerHeight + 'px' },
        { top: to.top + 'px', left: to.left + 'px', width: to.width + 'px', height: to.height + 'px' }
      ], { duration: 900, easing: 'cubic-bezier(.7,0,.2,1)', fill: 'forwards' });

      anim.onfinish = () => {
        root.classList.remove('intro', 'leaving');
        anim.cancel();
        skipBtn.remove();
      };
    };

    const tick = () => {
      if (finished) return;
      if (video.duration) bar.style.width = (video.currentTime / video.duration) * 100 + '%';
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);

    video.addEventListener('ended', finishIntro, { once: true });
    video.addEventListener('error', finishIntro, { once: true });
    skipBtn.addEventListener('click', finishIntro);
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') finishIntro(); });
    window.addEventListener('wheel', finishIntro, { once: true, passive: true });
    window.addEventListener('touchmove', finishIntro, { once: true, passive: true });

    try { video.currentTime = 0; } catch (e) {}
    video.play().catch(finishIntro);
    safety = setTimeout(finishIntro, 12000);
  }
  toggle.addEventListener('click', () => {
    if (video.paused) { video.play().catch(() => {}); setPaused(false); }
    else { video.pause(); setPaused(true); }
  });
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([e]) => {
      if (toggle.classList.contains('paused')) return;
      e.isIntersecting ? video.play().catch(() => {}) : video.pause();
    }, { threshold: 0.1 }).observe(video);
  }

  /* ----- Aparición al hacer scroll ----- */
  const items = $$('.reveal');
  if ('IntersectionObserver' in window && !reduceMotion) {
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
      });
    }, { threshold: 0.15, rootMargin: '0px 0px -40px 0px' });
    items.forEach((el) => {
      // escalonado solo entre hermanos (tarjetas de una misma fila)
      const sibs = [...el.parentElement.children].filter((n) => n.classList.contains('reveal'));
      el.style.transitionDelay = `${Math.min(sibs.indexOf(el), 3) * 80}ms`;
      io.observe(el);
    });
  } else {
    items.forEach((el) => el.classList.add('in'));
  }

  /* ----- Clientes: duplica la lista para un bucle continuo ----- */
  const track = $('#marqueeTrack');
  if (track) {
    $$('.client', track).forEach((li) => {
      const c = li.cloneNode(true);
      c.setAttribute('aria-hidden', 'true');
      track.appendChild(c);
    });
  }

  /* ----- Torreta: cuatro estados ----- */
  const STATES = {
    green: {
      tag: 'Verde', title: 'Operación estable', words: 'La línea opera al ritmo esperado, sin incidencias.',
      img: 'assets/img/linea-produccion-andon.webp',
      alt: 'Estado verde: operación estable, la línea de producción trabaja bajo el tablero Andon'
    },
    amber: {
      tag: 'Ámbar', title: 'Falta de material', words: 'El operador pide material sin dejar su estación.',
      img: 'assets/img/torreta-andon-activacion.webp',
      alt: 'Estado ámbar: el operador activa la torreta Andon para pedir material'
    },
    red: {
      tag: 'Rojo', title: 'Problema de calidad', words: 'Una pieza salió mal: se detiene antes de avanzar.',
      img: 'assets/img/tablero-andon-alerta.webp',
      alt: 'Estado rojo: el tablero Andon marca un problema de calidad en la estación'
    },
    blue: {
      tag: 'Azul', title: 'Problema de máquina', words: 'Un equipo falló: mantenimiento acude de inmediato.',
      img: 'assets/img/estado-azul-maquina.webp',
      alt: 'Estado azul: luz azul sobre la estructura de la línea por una falla de máquina'
    }
  };
  const order = ['red', 'amber', 'blue', 'green'];   // recorrido en orden: rojo, ámbar, azul y verde
  const lamps = $$('.lamp');
  const panel = $('#panel-state');
  const sImg = $('#stateImg');
  const sTag = $('#stateTag');
  const sTitle = $('#stateTitle');
  const sWords = $('#stateWords');
  order.forEach((k) => { const i = new Image(); i.src = STATES[k].img; });

  let current = 'green';
  const setState = (key) => {
    if (key === current) return;
    current = key;
    const s = STATES[key];
    lamps.forEach((l) => {
      const on = l.dataset.state === key;
      l.setAttribute('aria-selected', on);
      l.tabIndex = on ? 0 : -1;
    });
    panel.dataset.state = key;
    panel.setAttribute('aria-labelledby', `tab-${key}`);
    sTag.textContent = s.tag;
    sTitle.textContent = s.title;
    sWords.textContent = s.words;
    sImg.classList.add('fade');
    setTimeout(() => { sImg.src = s.img; sImg.alt = s.alt; sImg.classList.remove('fade'); }, reduceMotion ? 0 : 250);
  };
  lamps.forEach((l) => { l.tabIndex = l.getAttribute('aria-selected') === 'true' ? 0 : -1; });

  // Recorre los estados solo hasta que el usuario toque la torreta
  let auto = null, touched = false;
  const stopAuto = () => { clearInterval(auto); auto = null; };
  const startAuto = () => {
    if (reduceMotion || auto || touched) return;
    auto = setInterval(() => setState(order[(order.indexOf(current) + 1) % order.length]), 2800);
  };
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([e]) => { e.isIntersecting ? startAuto() : stopAuto(); }, { threshold: 0.4 }).observe(panel);
  }
  lamps.forEach((l, idx) => {
    l.addEventListener('click', () => { touched = true; stopAuto(); setState(l.dataset.state); });
    l.addEventListener('keydown', (e) => {
      let next = null;
      if (['ArrowDown', 'ArrowRight'].includes(e.key)) next = lamps[(idx + 1) % lamps.length];
      if (['ArrowUp', 'ArrowLeft'].includes(e.key)) next = lamps[(idx - 1 + lamps.length) % lamps.length];
      if (next) { e.preventDefault(); touched = true; stopAuto(); next.focus(); setState(next.dataset.state); }
    });
  });

  /* ----- Pasos con indicador vertical que sigue al scroll ----- */
  // Se usa en "Cómo funciona" (01) y en "Dispositivos" (06)
  $$('.steps-scroll').forEach((wrap) => {
    const steps = $$('.steps > .step', wrap);
    const railItems = $$('.rail-item', wrap);
    const railFill = $('.rail-track i', wrap);
    if (!steps.length || !railItems.length) return;
    let current = -1, ticking = false;
    const update = () => {
      ticking = false;
      const line = window.innerHeight * 0.55;   // un paso se activa cuando su imagen cruza el centro de la pantalla
      let i = 0;
      steps.forEach((st, k) => { if ($('.media', st).getBoundingClientRect().top < line) i = k; });
      if (i === current) return;
      current = i;
      steps.forEach((st, k) => st.classList.toggle('active', k === i));
      railItems.forEach((it, k) => {
        it.classList.toggle('is-active', k === i);
        it.classList.toggle('is-done', k < i);
      });
      if (railFill) railFill.style.setProperty('--p', i / (steps.length - 1));
    };
    const onScroll = () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } };
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    update();
  });

  /* ----- Dispositivos: pasos en horizontal que avanzan con el scroll vertical ----- */
  // La sección se queda fija mientras bajas y las tarjetas se desplazan de lado.
  // Usa el scroll normal de la página: no intercepta la rueda ni el dedo.
  const hs = $('#devScroll');
  if (hs) {
    const pin = $('.hscroll-pin', hs), view = $('.hscroll-view', hs), track = $('.hscroll-track', hs);
    const hcards = $$('.hcard', hs), hItems = $$('.rail-item', hs), hFill = $('.hrail-track i', hs);
    let hTick = false, hCur = -1;
    const hNarrow = window.matchMedia('(max-width: 900px)');
    // En celular la parte fija mide lo que su contenido (sin hueco debajo)
    const hSize = () => { hs.style.setProperty('--pin-h', pin.scrollHeight + 'px'); };
    const hUpdate = () => {
      hTick = false;
      const total = hs.offsetHeight - pin.offsetHeight;
      // avance de 0 a 1: cuánto ha recorrido la parte fija dentro de su contenedor
      const prog = total > 0 ? Math.min(1, Math.max(0, (pin.getBoundingClientRect().top - hs.getBoundingClientRect().top) / total)) : 0;
      const max = track.scrollWidth - view.clientWidth;
      // Cada tarjeta se detiene un momento en su lugar antes de dar paso a la siguiente
      const seg = prog * (hcards.length - 1), k = Math.min(Math.floor(seg), hcards.length - 2);
      const t = Math.min(1, Math.max(0, (seg - k - 0.25) / 0.5));
      const e = t * t * (3 - 2 * t);
      let x;
      if (hNarrow.matches) {
        // Celular y tablet: cada tarjeta se detiene alineada con el borde, completa dentro de la pantalla
        const lim = track.scrollWidth - track.clientWidth;
        const off = (n) => Math.min(lim, hcards[n].offsetLeft - hcards[0].offsetLeft);
        x = off(k) + (off(k + 1) - off(k)) * e;
      } else {
        x = ((k + e) / (hcards.length - 1)) * max;
      }
      track.style.transform = 'translate3d(' + (-x).toFixed(1) + 'px,0,0)';
      if (hFill) hFill.style.setProperty('--p', prog);
      const i = Math.round(prog * (hcards.length - 1));
      if (i === hCur) return;
      hCur = i;
      hcards.forEach((c, k) => c.classList.toggle('active', k === i));
      hItems.forEach((it, k) => { it.classList.toggle('is-active', k === i); it.classList.toggle('is-done', k < i); });
    };
    const hOnScroll = () => { if (!hTick) { hTick = true; requestAnimationFrame(hUpdate); } };
    window.addEventListener('scroll', hOnScroll, { passive: true });
    window.addEventListener('resize', () => { hSize(); hOnScroll(); });
    hSize();
    hUpdate();
  }

  /* ----- Contadores OEE ----- */
  const counts = $$('.count');
  if (counts.length && 'IntersectionObserver' in window && !reduceMotion) {
    counts.forEach((c) => { c.textContent = '0'; });
    const run = (c) => {
      const to = parseFloat(c.dataset.to), dec = +(c.dataset.dec || 0), t0 = performance.now(), D = 1600;
      const step = (now) => {
        const p = Math.min(1, (now - t0) / D), e = 1 - Math.pow(1 - p, 3);
        c.textContent = (to * e).toFixed(dec);
        if (p < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    };
    const io = new IntersectionObserver((entries) => {
      entries.forEach((en) => {
        if (!en.isIntersecting) return;
        $$('.count', en.target).forEach(run);
        io.unobserve(en.target);
      });
    }, { threshold: 0.4 });
    $$('#oee').forEach((el) => io.observe(el));
  }

  /* ----- Industrias: imágenes que cambian solas (Verde, Ámbar, Rojo, Azul) ----- */
  const indShow = $('#ind-show');
  if (indShow) {
    const IND = {
      auto:   ['La carrocería avanza a su ritmo.', 'Falta un tornillo en la estación.', 'La pintura salió con un defecto.', 'Falla un robot de soldadura.'],
      elec:   ['Las tarjetas salen sin errores.', 'Se acaba un carrete de componentes.', 'Una soldadura salió fría.', 'La máquina de montaje se detiene.'],
      food:   ['El empaque fluye sin pausas.', 'Se acaban las etiquetas.', 'Un sello quedó mal cerrado.', 'La envasadora se atasca.'],
      pharma: ['El lote avanza dentro de norma.', 'Faltan frascos para el lote.', 'Una etiqueta no se puede leer.', 'La blistera se detiene.'],
      metal:  ['Las piezas salen a medida.', 'Falta lámina en la prensa.', 'Una pieza salió fuera de medida.', 'El torno CNC marca error.'],
      log:    ['Los pedidos salen a tiempo.', 'Se acaban las cajas o tarimas.', 'Un pedido lleva la pieza equivocada.', 'La banda transportadora se detiene.'],
    };
    const ST = [
      { key: 'green', tag: 'Verde', file: 'verde' },
      { key: 'amber', tag: 'Ámbar', file: 'ambar' },
      { key: 'red',   tag: 'Rojo',  file: 'rojo' },
      { key: 'blue',  tag: 'Azul',  file: 'azul' },
    ];
    const DELAY = 3500;
    const tabs = $$('.ind-tabs [role="tab"]');
    const tabStrip = $('.ind-tabs');
    const keys = tabs.map((t) => t.id.replace('it-', ''));
    const media = $('#indMedia'), img = $('#indImg'), missing = $('#indMissing');
    const section = $('#industrias');
    let ind = 0, st = 0, timer = null, swapT = null;
    const src = (i, s) => 'assets/img/industrias/' + keys[i] + '-' + ST[s].file + '.webp';

    // Si una imagen todavía no existe, se muestra un espacio con su nombre
    img.addEventListener('error', () => media.classList.add('is-missing'));
    img.addEventListener('load', () => media.classList.remove('is-missing'));
    // si la imagen falló antes de que cargara este script
    if (img.complete && !img.naturalWidth) media.classList.add('is-missing');

    const render = () => {
      const s = ST[st], key = keys[ind], name = tabs[ind].textContent.trim(), text = IND[key][st];
      // la pestaña activa se mantiene visible en la tira (celular) sin mover la página
      if (tabStrip.scrollWidth > tabStrip.clientWidth) {
        tabStrip.scrollTo({ left: tabs[ind].offsetLeft - tabStrip.offsetLeft - 16, behavior: reduceMotion ? 'auto' : 'smooth' });
      }
      const apply = () => {
        tabs.forEach((t, k) => { t.setAttribute('aria-selected', k === ind); t.tabIndex = k === ind ? 0 : -1; });
        indShow.setAttribute('aria-labelledby', tabs[ind].id);
        indShow.dataset.state = s.key;          // pestaña, color e imagen cambian juntos
        img.src = src(ind, st);
        img.alt = name + ', estado ' + s.tag.toLowerCase() + ': ' + text;
        missing.textContent = 'Imagen pendiente: ' + keys[ind] + '-' + s.file + '.webp';
        indShow.classList.remove('fade');
        // precarga la siguiente imagen
        const ns = (st + 1) % 4, ni = ns === 0 ? (ind + 1) % keys.length : ind;
        new Image().src = src(ni, ns);
      };
      clearTimeout(swapT);
      if (reduceMotion) { apply(); return; }
      indShow.classList.add('fade');
      swapT = setTimeout(apply, 250);
    };

    // Recorrido automático: 4 colores por industria y luego la siguiente
    const advance = () => {
      st += 1;
      if (st > 3) { st = 0; ind = (ind + 1) % keys.length; }
      render();
    };
    let visible = false, hover = false, focused = false;
    const run = () => {
      clearInterval(timer); timer = null;
      if (reduceMotion || !visible || hover || focused) return;
      timer = setInterval(advance, DELAY);
    };
    section.addEventListener('mouseenter', () => { hover = true; run(); });
    section.addEventListener('mouseleave', () => { hover = false; run(); });
    // solo pausa con teclado: un clic con el mouse no deja la sección en pausa
    section.addEventListener('focusin', (e) => { focused = e.target.matches(':focus-visible'); run(); });
    section.addEventListener('focusout', (e) => { if (!section.contains(e.relatedTarget)) { focused = false; run(); } });
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(([e]) => { visible = e.isIntersecting; run(); }, { threshold: 0.35 }).observe(indShow);
    }

    // Pestañas: continúa desde ahí
    const pick = (i, s, focus) => { ind = i; st = s; render(); if (focus) tabs[i].focus(); run(); };
    tabs.forEach((t, i) => {
      t.addEventListener('click', () => pick(i, 0));
      t.addEventListener('keydown', (e) => {
        let n = null;
        if (['ArrowRight', 'ArrowDown'].includes(e.key)) n = (i + 1) % tabs.length;
        if (['ArrowLeft', 'ArrowUp'].includes(e.key)) n = (i - 1 + tabs.length) % tabs.length;
        if (e.key === 'Home') n = 0;
        if (e.key === 'End') n = tabs.length - 1;
        if (n !== null) { e.preventDefault(); pick(n, 0, true); }
      });
    });
  }

  /* ----- Glosario: tarjetas que se voltean ----- */
  const flips = $$('.flip');
  flips.forEach((b) => b.addEventListener('click', () => {
    b.setAttribute('aria-pressed', b.getAttribute('aria-pressed') !== 'true');
  }));

  /* ----- Tooltips: leen la definición del glosario (fuente única) ----- */
  const defs = {};
  flips.forEach((b) => { defs[b.dataset.term] = { name: $('.flip-front', b).textContent, text: $('.flip-back', b).textContent }; });
  const tip = $('#tip');
  let tipFor = null;
  const hideTip = () => {
    if (!tipFor) return;
    tipFor.removeAttribute('aria-describedby');
    tip.hidden = true; tipFor = null;
  };
  const showTip = (el) => {
    const d = defs[el.dataset.term];
    if (!d) return;
    tip.innerHTML = '';
    const b = document.createElement('b'); b.textContent = d.name;
    tip.append(b, d.text);
    tip.hidden = false;
    el.setAttribute('aria-describedby', 'tip');
    tipFor = el;
    const r = el.getBoundingClientRect();
    const w = tip.offsetWidth, h = tip.offsetHeight;
    const left = Math.max(10, Math.min(r.left + r.width / 2 - w / 2, innerWidth - w - 10));
    let top = r.top - h - 10;
    if (top < 74) top = r.bottom + 10;
    tip.style.left = left + 'px';
    tip.style.top = top + 'px';
  };
  $$('.term').forEach((el) => {
    if (!defs[el.dataset.term]) return;
    el.tabIndex = 0;
    el.addEventListener('mouseenter', () => showTip(el));
    el.addEventListener('mouseleave', hideTip);
    el.addEventListener('focus', () => showTip(el));
    el.addEventListener('blur', hideTip);
    el.addEventListener('click', (e) => { e.stopPropagation(); tipFor === el ? hideTip() : showTip(el); });
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') hideTip(); });
  document.addEventListener('click', hideTip);
  window.addEventListener('scroll', hideTip, { passive: true });

})();

/* =========================================================
   05 Dashboard: pérdidas vs. recuperación de producción
   IIFE propia, sin variables globales. No toca .reveal.
   ========================================================= */
(() => {
  const form = document.getElementById('cstForm');
  if (!form) return;
  const DIAS = 250, HORAS_TURNO = 8, CELDAS = 250, ESTACIONES = 30;
  const REDUCCION = 0.40;                    // supuesto fijo: 40 % menos tiempo de paro
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  const fmt = new Intl.NumberFormat('es-MX', { maximumFractionDigits: 0 });
  const el = (id) => document.getElementById(id);
  const inputs = ['cstParos', 'cstMin', 'cstEst', 'cstTurnos'].map(el);

  // Cuadrículas: 250 cuadros, 1 cuadro = 1 día laboral
  const makeGrid = (box, n = CELDAS) => {
    const frag = document.createDocumentFragment();
    for (let i = 0; i < n; i++) frag.appendChild(document.createElement('i'));
    box.appendChild(frag);
    return { cells: [...box.children], on: 0 };
  };
  const grids = { loss: makeGrid(el('cstGridLoss')), gain: makeGrid(el('cstGridGain')), chain: makeGrid(el('cstChain'), ESTACIONES) };

  // Enciende o apaga cuadros con animación escalonada desde el borde que cambia
  // stepMs fija el ritmo (la fila de estaciones va más lenta, como reacción en cadena)
  const fillGrid = (g, target, stepMs) => {
    const to = Math.max(0, Math.min(g.cells.length, target));
    if (to === g.on) return;
    const from = g.on, n = Math.abs(to - from);
    const step = reduce.matches ? 0 : (stepMs || Math.min(8, 360 / n));
    for (let i = Math.min(from, to); i < Math.max(from, to); i++) {
      const order = to > from ? i - from : from - 1 - i;
      const c = g.cells[i];
      c.style.transitionDelay = (order * step).toFixed(0) + 'ms';
      c.classList.toggle('on', to > from);
    }
    g.on = to;
  };

  // Números que cuentan hacia el nuevo valor
  const counters = new Map();
  const countTo = (node, value) => {
    const prev = counters.get(node) || { shown: 0, raf: 0 };
    cancelAnimationFrame(prev.raf);
    if (reduce.matches) { node.textContent = fmt.format(value); counters.set(node, { shown: value, raf: 0 }); return; }
    const start = prev.shown, t0 = performance.now(), D = 450;
    const state = { shown: start, raf: 0 };
    const tick = (now) => {
      const p = Math.min(1, (now - t0) / D), e = 1 - Math.pow(1 - p, 3);
      state.shown = start + (value - start) * e;
      node.textContent = fmt.format(state.shown);
      if (p < 1) state.raf = requestAnimationFrame(tick);
    };
    state.raf = requestAnimationFrame(tick);
    counters.set(node, state);
  };

  // Barra llena del slider y valor en vivo
  const paint = (inp) => {
    const pct = ((inp.value - inp.min) / (inp.max - inp.min)) * 100;
    inp.style.setProperty('--cst-fill', pct + '%');
    const unit = inp.value === '1' && inp.dataset.one ? inp.dataset.one : inp.dataset.unit;
    el(inp.id + 'Out').textContent = inp.value + ' ' + unit;
  };

  const update = () => {
    const [paros, minutos, estaciones, turnos] = inputs.map((i) => +i.value);
    const horas = paros * minutos / 60 * turnos * DIAS;          // horas con la línea detenida al año
    const diasPerdidos = horas / (HORAS_TURNO * turnos);
    const diasRecuperados = diasPerdidos * REDUCCION;
    const horasRecuperadas = horas * REDUCCION;
    const dL = Math.round(diasPerdidos), dG = Math.round(diasRecuperados);
    countTo(el('cstDaysLost'), dL);
    countTo(el('cstDaysGain'), dG);
    countTo(el('cstHoursLost'), Math.round(horas));
    countTo(el('cstHoursGain'), Math.round(horasRecuperadas));
    fillGrid(grids.loss, dL);
    fillGrid(grids.gain, dG);
    // Estaciones: solo visual, no entra en ninguna fórmula
    fillGrid(grids.chain, estaciones, 45);
    el('cstChainN').textContent = estaciones;
    el('cstMidLoss').textContent = fmt.format(dL) + ' d';
    el('cstMidGain').textContent = fmt.format(dG) + ' d';
  };

  inputs.forEach((inp) => {
    paint(inp);
    inp.addEventListener('input', () => { paint(inp); update(); });
  });
  update();
})();
