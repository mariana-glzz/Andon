/* =========================================================
   Simulador Andon · dos líneas en paralelo
   El usuario provoca un problema y ocurre lo mismo, al mismo tiempo,
   en una línea con Andon y en otra sin Andon.
   - Con Andon: la torreta se enciende, la alerta llega al supervisor
     y el usuario (como supervisor) la atiende.
   - Sin Andon: nadie se entera hasta que el supervisor pasa en su ronda.
   Tiempo simulado: 1 segundo real = 1 minuto de planta.
   ========================================================= */
(() => {
  const sim = document.getElementById('sim');
  if (!sim) return;

  const CFG = {
    rate: 2,       // piezas por minuto de la línea
    travel: 1.5,   // min que tarda el supervisor en llegar a la estación
    detect: 12,    // min hasta que, sin Andon, el supervisor descubre el problema en su ronda
    buffer: 2,     // min que la estación aguanta con el material que le queda
    fast: 3,       // min por segundo cuando la línea con Andon ya terminó (acelera la espera)
    auto: 6,       // min: si nadie toca «Atender», el supervisor ya vio la alerta y va en camino
    clock: 9 * 60 + 40   // hora de planta al iniciar el problema (09:40), para el reloj
  };
  const STATIONS = [
    { key: 'E1', name: 'Estampado' },
    { key: 'E2', name: 'Soldadura' },
    { key: 'E3', name: 'Pintura' },
    { key: 'E4', name: 'Ensamble' }
  ];
  // Mismos colores que la sección «Qué es»: rojo calidad, ámbar material, azul máquina
  const TYPES = {
    calidad:  { label: 'Calidad',  c: 'red',   color: 'rojo',  what: 'Sale una pieza con defecto' },
    material: { label: 'Material', c: 'amber', color: 'ámbar', what: 'Se está acabando el material' },
    maquina:  { label: 'Máquina',  c: 'blue',  color: 'azul',  what: 'La máquina se detuvo' }
  };

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const $ = (id) => document.getElementById(id);
  const fmt = (m) => m.toFixed(1);
  const setText = (node, txt) => { if (node.textContent !== txt) node.textContent = txt; };
  const hhmm = (m) => { const v = Math.floor(CFG.clock + m); return `${String(Math.floor(v / 60) % 24).padStart(2, '0')}:${String(v % 60).padStart(2, '0')}`; };

  /* ----- Estado ----- */
  let inc = null;      // { type, station }
  let t = 0;           // minutos de planta desde que empezó el problema
  let speed = 1;       // minutos de planta por segundo real
  let shown = false;   // ya se mostró el resultado

  /* ----- Construcción de las dos líneas ----- */
  const lanesWrap = $('simLanes');
  const lanes = ['con', 'sin'].map((key) => {
    const root = document.createElement('div');
    root.className = 'lane';
    root.dataset.lane = key;
    root.innerHTML = `
      <div class="lane-head">
        <h3 class="lane-name"><svg class="i" aria-hidden="true"><use href="#${key === 'con' ? 'i-ok' : 'i-x'}"/></svg>${key === 'con' ? 'Con Andon' : 'Sin Andon'}</h3>
        <span class="lane-chip"><i></i><span>En marcha</span></span>
      </div>
      <div class="conveyor" aria-hidden="true">${'<span class="unit"></span>'.repeat(6)}</div>
      <ol class="stations">
        ${STATIONS.map((s) => `
        <li class="station">
          <span class="lamp-dot" aria-hidden="true"></span>
          <span class="st-key mono">${s.key}</span>
          <span class="st-name">${s.name}</span>
          <span class="st-state"></span>
        </li>`).join('')}
      </ol>
      <div class="lane-msg">
        ${key === 'con' ? `
        <figure class="watch" aria-hidden="true">
          <div class="w-face">
            <span class="w-time mono">09:40</span>
            <b class="w-title">Sin alertas</b>
            <span class="w-sub"></span>
          </div>
          <figcaption>Reloj del supervisor</figcaption>
        </figure>` : `
        <figure class="walker" aria-hidden="true">
          <div class="wk-face"><svg class="i"><use href="#i-user"/></svg></div>
          <figcaption>Supervisor en ronda</figcaption>
        </figure>`}
        <div class="msg-body">
          <p class="msg-t" aria-live="polite"></p>
          <button type="button" class="lane-act" hidden>Atender alerta</button>
          <span class="lane-prog" hidden><i></i></span>
        </div>
      </div>
      <dl class="lane-stats">
        <div><dt>Tiempo del problema</dt><dd class="v-time mono">—</dd></div>
        <div><dt>Piezas perdidas</dt><dd class="v-lost mono">0</dd></div>
      </dl>`;
    lanesWrap.appendChild(root);
    return {
      key, root,
      chip: root.querySelector('.lane-chip span'),
      stations: [...root.querySelectorAll('.station')].map((li) => ({ li, state: li.querySelector('.st-state') })),
      msg: root.querySelector('.msg-t'),
      act: root.querySelector('.lane-act'),
      prog: root.querySelector('.lane-prog'),
      progBar: root.querySelector('.lane-prog i'),
      vTime: root.querySelector('.v-time'),
      vLost: root.querySelector('.v-lost'),
      watch: root.querySelector('.watch'),
      walker: root.querySelector('.walker'),
      wTime: root.querySelector('.w-time'),
      wTitle: root.querySelector('.w-title'),
      wSub: root.querySelector('.w-sub'),
      phase: 'idle',   // con: idle → alert → travel → done · sin: idle → hidden → travel → done
      tAttend: null,
      tDone: null,
      byUser: false
    };
  });
  const [con, sin] = lanes;

  const typeBtns = [...sim.querySelectorAll('#simTypes [data-type]')];
  const result = $('simResult');

  /* ----- Modelo ----- */
  // Minutos que el problema lleva abierto en una línea
  const elapsed = (L) => (L.tDone != null ? L.tDone : t);

  // Qué le pasa a la línea mientras el problema sigue abierto
  const lineState = (L) => {
    if (!inc || L.phase === 'idle' || L.phase === 'done') return 'run';
    if (inc.type === 'maquina') return 'stop';
    if (inc.type === 'material') return t >= CFG.buffer ? 'stop' : 'run';
    return 'defect';
  };

  // Piezas perdidas: no producidas durante el paro o producidas con defecto
  const lostAt = (e) => {
    if (!inc) return 0;
    const m = inc.type === 'material' ? Math.max(0, e - CFG.buffer) : e;
    return Math.round(m * CFG.rate);
  };

  /* ----- Acciones ----- */
  function start(type) {
    reset();
    inc = { type, station: Math.floor(Math.random() * STATIONS.length) };
    con.phase = 'alert';
    sin.phase = 'hidden';
    typeBtns.forEach((b) => {
      b.setAttribute('aria-pressed', b.dataset.type === type);
      b.disabled = true;
    });
    sim.classList.add('running');
    render();
    con.act.focus({ preventScroll: true });
  }

  function attend() {
    if (con.phase !== 'alert') return;
    con.phase = 'travel';
    con.tAttend = t;
    con.byUser = true;
    render();
  }

  function reset() {
    inc = null; t = 0; speed = 1; shown = false;
    lanes.forEach((L) => { L.phase = 'idle'; L.tAttend = null; L.tDone = null; L.byUser = false; });
    typeBtns.forEach((b) => { b.setAttribute('aria-pressed', 'false'); b.disabled = false; });
    sim.classList.remove('running', 'finished');
    result.hidden = true;
    render();
  }

  con.act.addEventListener('click', attend);
  typeBtns.forEach((b) => b.addEventListener('click', () => start(b.dataset.type)));
  $('simAgain').addEventListener('click', () => {
    reset();
    typeBtns[0].focus({ preventScroll: true });
    sim.scrollIntoView({ block: 'start', behavior: reduceMotion ? 'auto' : 'smooth' });
  });

  /* ----- Simulación ----- */
  function step(dt) {
    if (!inc || shown) return;
    t += dt;
    // Con Andon la alerta ya llegó: si el usuario no la atiende, el supervisor sale por su cuenta
    if (con.phase === 'alert' && t >= CFG.auto) { con.phase = 'travel'; con.tAttend = CFG.auto; }
    if (sin.phase === 'hidden' && t >= CFG.detect) { sin.phase = 'travel'; sin.tAttend = CFG.detect; }
    lanes.forEach((L) => {
      if (L.phase === 'travel' && t >= L.tAttend + CFG.travel) {
        L.phase = 'done';
        L.tDone = L.tAttend + CFG.travel;
        if (L === con) revealSin();
      }
    });
    // Cuando la línea con Andon ya terminó, se acelera la espera de la otra
    speed = con.phase === 'done' && sin.phase !== 'done' ? CFG.fast : 1;
    if (con.phase === 'done' && sin.phase === 'done') showResult();
  }

  // En pantallas angostas las líneas van una debajo de otra: al resolver la de
  // Andon, se acerca la vista a la otra para que se vea que sigue esperando
  function revealSin() {
    const r = sin.root.getBoundingClientRect();
    if (r.top > innerHeight * 0.6) {
      sin.root.scrollIntoView({ block: 'nearest', behavior: reduceMotion ? 'auto' : 'smooth' });
    }
  }

  /* ----- Render ----- */
  const CHIP = { run: 'En marcha', stop: 'Paro', defect: 'Sale con defecto' };

  function message(L) {
    if (!inc) {
      return L.key === 'con'
        ? 'Cada estación tiene su torreta y un botón Andon.'
        : 'No hay torretas ni alertas: se avisa de palabra.';
    }
    const T = TYPES[inc.type];
    const st = STATIONS[inc.station];
    if (L.key === 'con') {
      if (L.phase === 'alert') return `La torreta de ${st.name} se encendió en ${T.color} y la alerta llegó al reloj del supervisor.`;
      if (L.phase === 'travel') return L.byUser ? `Vas en camino a ${st.name}…` : `El supervisor vio la alerta y va en camino a ${st.name}…`;
      return `Resuelto en ${fmt(L.tDone)} min. La torreta volvió a verde.`;
    }
    if (L.phase === 'hidden') return `${T.what} en ${st.name}, pero nadie se ha enterado. El supervisor sigue en su ronda.`;
    if (L.phase === 'travel') return `El supervisor lo descubrió en su ronda, ${CFG.detect} min después. Va en camino…`;
    return `Resuelto en ${fmt(L.tDone)} min.`;
  }

  function render() {
    lanes.forEach((L) => {
      const line = lineState(L);
      const e = elapsed(L);
      L.root.dataset.phase = L.phase;
      L.root.dataset.line = line;
      L.root.dataset.c = inc ? TYPES[inc.type].c : '';
      setText(L.chip, CHIP[line]);
      setText(L.vTime, inc ? `${fmt(e)} min` : '—');
      setText(L.vLost, String(lostAt(e)));

      L.stations.forEach((s, i) => {
        const hit = !!inc && i === inc.station && L.phase !== 'done';
        s.li.classList.toggle('hit', hit);
        s.li.dataset.c = L.key === 'con' ? (hit ? TYPES[inc.type].c : 'green') : '';
        let txt = '';
        if (hit) txt = L.key === 'con' ? TYPES[inc.type].label : (L.phase === 'hidden' ? 'Sin aviso' : 'Detectado');
        setText(s.state, txt);
      });

      setText(L.msg, message(L));

      if (L.watch) {
        // Con Andon: la alerta llega al reloj del supervisor
        let wt = 'Sin alertas', ws = '';
        if (inc) {
          const st = STATIONS[inc.station];
          if (L.phase === 'alert') { wt = `${st.key} · ${st.name}`; ws = TYPES[inc.type].label; }
          else if (L.phase === 'travel') { wt = 'En camino'; ws = `${st.key} · ${st.name}`; }
          else if (L.phase === 'done') { wt = 'Resuelto'; ws = `${st.key} · ${st.name}`; }
        }
        L.watch.dataset.state = L.phase;
        setText(L.wTime, hhmm(inc ? t : 0));
        setText(L.wTitle, wt);
        setText(L.wSub, ws);
      }
      if (L.walker) {
        // Sin Andon: no hay aviso; el supervisor solo se entera al pasar en su ronda
        L.walker.dataset.state = L.phase;
        setText(L.walker.querySelector('figcaption'),
          L.phase === 'travel' ? 'Lo vio en su ronda' : L.phase === 'done' ? 'Supervisor' : 'Supervisor en ronda');
      }
      L.act.hidden = !(L.key === 'con' && L.phase === 'alert');
      L.act.classList.toggle('cue', L.key === 'con' && L.phase === 'alert');

      // Barra de avance: ronda del supervisor (sin Andon) o trayecto a la estación
      let p = null;
      if (L.phase === 'hidden') p = t / CFG.detect;
      else if (L.phase === 'travel') p = (t - L.tAttend) / CFG.travel;
      L.prog.hidden = p == null;
      if (p != null) L.progBar.style.width = `${Math.min(100, p * 100)}%`;
    });

    sim.querySelector('.sim-types').classList.toggle('cue', !inc);
    setText($('simSpeed'), speed > 1 ? `Avance ×${CFG.fast} · esperando a la línea sin Andon` : '1 s = 1 min de planta');
  }

  function showResult() {
    if (shown) return;
    shown = true;
    render();   // primero el estado final de las líneas, para medir bien antes de desplazar
    const T = TYPES[inc.type];
    const st = STATIONS[inc.station];
    const tc = con.tDone, ts = sin.tDone;
    const lc = lostAt(tc), ls = lostAt(ts);
    const x = ts / Math.max(tc, 0.1);

    const saved = ls - lc;
    $('resHead').innerHTML = `Con Andon se resolvió <b>${x.toFixed(1)}× más rápido</b>` +
      (saved > 0 ? ` y se evitó perder <b>${saved} piezas</b>.` : '.');
    $('resNote').textContent = `Problema de ${T.label.toLowerCase()} en ${st.name}. Sin Andon, la estación esperó ${CFG.detect} min a que alguien se diera cuenta. ` +
      `En un turno con varios problemas así, la diferencia se multiplica.`;

    const bars = [
      ['TimeCon', tc, Math.max(tc, ts)], ['TimeSin', ts, Math.max(tc, ts)],
      ['LostCon', lc, Math.max(lc, ls, 1)], ['LostSin', ls, Math.max(lc, ls, 1)]
    ];
    bars.forEach(([k, v, max]) => {
      $('rv' + k).textContent = k.startsWith('Time') ? fmt(v) : String(v);
      $('rb' + k).style.width = '0';
    });

    sim.classList.add('finished');
    typeBtns.forEach((b) => { b.disabled = false; });
    result.hidden = false;
    // Las barras crecen después de mostrarse el panel
    requestAnimationFrame(() => requestAnimationFrame(() => {
      bars.forEach(([k, v, max]) => { $('rb' + k).style.width = `${Math.max(2, (v / max) * 100)}%`; });
    }));
    result.focus({ preventScroll: true });
    const r = result.getBoundingClientRect();
    if (r.bottom > innerHeight || r.top < 0) {
      result.scrollIntoView({ block: 'start', behavior: reduceMotion ? 'auto' : 'smooth' });
    }
  }

  /* ----- Bucle: solo corre cuando el simulador está visible ----- */
  let visible = true;
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      sim.classList.toggle('idle', !visible);
    }, { threshold: 0.1 }).observe(sim);
  }

  let last = performance.now();
  setInterval(() => {
    const now = performance.now();
    const dt = Math.min((now - last) / 1000, 0.25);
    last = now;
    if (!visible || document.hidden || !inc || shown) return;
    step(dt * speed);
    render();
  }, 100);

  render();
})();
