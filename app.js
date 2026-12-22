/* Royal Garden — portail, visite au défilement, carte, lieux, réservation */
(() => {
  'use strict';

  const FPS = 24;
  const WHATSAPP = 'https://wa.me/22666763299';

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

  const visit = $('#visite');
  const stage = $('.stage', visit);
  const video = $('#visite-video');
  const header = $('#haut');
  const badge = $('.badge');
  const overlays = $$('.overlay', visit);
  const railButtons = $$('.rail button', visit);
  const progressBar = $('.progress span', visit);

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const small = window.matchMedia('(max-width: 820px)').matches;
  const src = small ? 'media/visite_720p.mp4' : 'media/visite_1080p.mp4';

  let duration = 30.04;   // durée connue, remplacée par la vraie durée au chargement
  let ready = false;
  let current = 0;        // temps affiché (lissé)

  /* ---------- Musique d'ambiance ----------
     Le fichier contient la boucle avec 1 s de marge de chaque côté : on boucle au milieu
     du fichier (Web Audio), ce qui donne un raccord sans coupure. La musique ne démarre
     qu'après un clic du visiteur. */
  const MUSIC = { src: 'media/ambiance.mp3', loopStart: 1.0, loopLength: 76.8, volume: 0.6 };
  const soundBtn = $('.sound-btn');
  let audioCtx = null, musicGain = null, musicSource = null, musicBuffer = null, musicLoading = null;
  let soundOn = false;

  function showSound(on) {
    soundBtn.setAttribute('aria-pressed', String(on));
    soundBtn.title = on ? 'Couper la musique' : 'Lancer la musique';
  }

  async function prepareMusic() {
    if (!audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) throw new Error('audio');
      audioCtx = new Ctx();
      musicGain = audioCtx.createGain();
      musicGain.gain.value = 0;
      musicGain.connect(audioCtx.destination);
    }
    if (audioCtx.state === 'suspended') audioCtx.resume();   // doit partir dans le clic lui-même
    if (!musicBuffer) {
      musicLoading = musicLoading || fetch(MUSIC.src)
        .then((res) => { if (!res.ok) throw new Error('audio'); return res.arrayBuffer(); })
        .then((data) => new Promise((ok, ko) => audioCtx.decodeAudioData(data, ok, ko)));
      musicBuffer = await musicLoading;
    }
  }

  function fadeMusic(to, seconds) {
    const now = audioCtx.currentTime;
    musicGain.gain.cancelScheduledValues(now);
    musicGain.gain.setValueAtTime(musicGain.gain.value, now);
    musicGain.gain.linearRampToValueAtTime(to, now + seconds);
  }

  async function setSound(on) {
    soundOn = on;
    showSound(on);
    if (!on) {
      if (!audioCtx) return;
      fadeMusic(0, 0.6);
      setTimeout(() => { if (!soundOn && audioCtx.state === 'running') audioCtx.suspend(); }, 750);
      return;
    }
    try {
      await prepareMusic();
    } catch (err) {
      musicLoading = null;
      soundOn = false;
      showSound(false);
      return;
    }
    if (!soundOn) return;                         // coupée pendant le chargement
    if (!musicSource) {
      musicSource = audioCtx.createBufferSource();
      musicSource.buffer = musicBuffer;
      musicSource.loop = true;
      if (musicBuffer.duration >= MUSIC.loopStart + MUSIC.loopLength) {
        musicSource.loopStart = MUSIC.loopStart;
        musicSource.loopEnd = MUSIC.loopStart + MUSIC.loopLength;
      }
      musicSource.connect(musicGain);
      musicSource.start(0, Math.min(MUSIC.loopStart, musicBuffer.duration / 2));
    }
    if (audioCtx.state === 'suspended') await audioCtx.resume();
    fadeMusic(MUSIC.volume, 2.5);
  }

  soundBtn.addEventListener('click', () => setSound(!soundOn));
  document.addEventListener('visibilitychange', () => {
    if (!audioCtx) return;
    if (document.hidden) audioCtx.suspend();
    else if (soundOn) audioCtx.resume();
  });
  showSound(false);

  /* ---------- Le portail ---------- */
  const gate = $('#porte');
  const gateLoad = $('.gate-load', gate);
  const behindGate = [$('.skip-link'), header, $('main'), $('.footer'), badge];
  const enterButtons = $$('.gate-enter', gate);

  function openGate() {
    if (gate.classList.contains('open')) return;
    gate.classList.add('open');
    document.body.classList.remove('locked');
    for (const el of behindGate) el.inert = false;
    setTimeout(() => { gate.hidden = true; }, reduceMotion ? 0 : 1600);
  }

  if (location.hash && location.hash !== '#visite') {
    gate.hidden = true;                         // lien direct vers une rubrique : pas de portail
    document.body.classList.remove('locked');
  } else {
    for (const el of behindGate) el.inert = true;
    for (const b of enterButtons) {
      b.addEventListener('click', () => {
        if (b.dataset.sound === 'on') setSound(true);
        openGate();
      });
    }
    gate.addEventListener('keydown', (e) => { if (e.key === 'Escape') openGate(); });   // Échap : entrer sans le son
    enterButtons[0].focus({ preventScroll: true });
  }

  /* ---------- Menu mobile ---------- */
  const menuBtn = $('.menu-btn');
  const nav = $('#nav');
  function setMenu(open) {
    nav.classList.toggle('open', open);
    menuBtn.setAttribute('aria-expanded', String(open));
    $('.menu-label', menuBtn).textContent = open ? 'Fermer' : 'Menu';
    document.body.classList.toggle('locked', open);
  }
  menuBtn.addEventListener('click', () => setMenu(!nav.classList.contains('open')));
  nav.addEventListener('click', (e) => { if (e.target.closest('a')) setMenu(false); });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && nav.classList.contains('open')) { setMenu(false); menuBtn.focus(); }
  });

  /* ---------- Lien actif, en-tête, cartouche ---------- */
  const navLinks = $$('a[data-section]', nav);
  const sections = navLinks.map((a) => document.getElementById(a.dataset.section))
    .sort((a, b) => a.offsetTop - b.offsetTop);
  const reservation = $('#reservation');

  function updateChrome() {
    const mid = window.innerHeight * 0.4;
    let active = null;
    for (const s of sections) { if (s.getBoundingClientRect().top <= mid) active = s; }
    for (const a of navLinks) {
      if (active && a.dataset.section === active.id) a.setAttribute('aria-current', 'location');
      else a.removeAttribute('aria-current');
    }
    const visitEnd = visit.offsetTop + visit.offsetHeight;
    header.classList.toggle('solid', window.scrollY >= visitEnd - header.offsetHeight - 8);
    const pastVisit = window.scrollY > visitEnd - window.innerHeight * 0.5;
    const beforeResa = reservation.getBoundingClientRect().top > window.innerHeight * 0.75;
    badge.classList.toggle('show', pastVisit && beforeResa);
  }

  /* ---------- La carte : onglets ---------- */
  const tabs = $$('[role="tab"]');
  function selectTab(tab, focus) {
    for (const t of tabs) {
      const on = t === tab;
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
      document.getElementById(t.getAttribute('aria-controls')).hidden = !on;
    }
    if (focus) tab.focus();
    if (tab.scrollIntoView) tab.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  tabs.forEach((tab, i) => {
    tab.addEventListener('click', () => selectTab(tab, false));
    tab.addEventListener('keydown', (e) => {
      let next = null;
      if (e.key === 'ArrowRight') next = tabs[(i + 1) % tabs.length];
      else if (e.key === 'ArrowLeft') next = tabs[(i - 1 + tabs.length) % tabs.length];
      else if (e.key === 'Home') next = tabs[0];
      else if (e.key === 'End') next = tabs[tabs.length - 1];
      if (next) { e.preventDefault(); selectTab(next, true); }
    });
  });

  /* ---------- Apparitions au défilement ---------- */
  const revealEls = $$('.reveal, .reveal-img');
  if ('IntersectionObserver' in window && !reduceMotion) {
    const io = new IntersectionObserver((entries) => {
      for (const en of entries) {
        if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); }
      }
    }, { rootMargin: '0px 0px -12% 0px', threshold: 0.08 });
    revealEls.forEach((el) => io.observe(el));
  } else {
    revealEls.forEach((el) => el.classList.add('in'));
  }

  /* ---------- Les lieux : défilement horizontal ---------- */
  const lieux = $('#lieux');
  const track = $('.lieux-track', lieux);
  const lieuxCurrent = $('.lieux-current', lieux);
  const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];
  const lieuCount = track.children.length;
  let lieuxShift = 0;      // distance horizontale à parcourir quand la section est épinglée

  function setLieuIndex(i) {
    const label = ROMAN[Math.min(lieuCount - 1, Math.max(0, i))];
    if (lieuxCurrent.textContent !== label) lieuxCurrent.textContent = label;
  }

  function layoutLieux() {
    const pin = !reduceMotion && window.innerWidth > 980 && window.innerHeight >= 620;
    lieux.classList.toggle('pinned', pin);
    if (pin) {
      lieuxShift = Math.max(0, track.offsetWidth - window.innerWidth);
      lieux.style.height = (window.innerHeight + lieuxShift) + 'px';
    } else {
      lieuxShift = 0;
      lieux.style.height = '';
      track.style.transform = '';
    }
  }

  track.addEventListener('scroll', () => {
    if (lieux.classList.contains('pinned')) return;
    const max = track.scrollWidth - track.clientWidth;
    setLieuIndex(max > 0 ? Math.round((track.scrollLeft / max) * (lieuCount - 1)) : 0);
  }, { passive: true });

  function updateLieux() {
    if (!lieuxShift) return;
    const range = lieux.offsetHeight - window.innerHeight;
    const p = Math.min(1, Math.max(0, (window.scrollY - lieux.offsetTop) / Math.max(1, range)));
    track.style.transform = 'translate3d(' + (-p * lieuxShift).toFixed(1) + 'px,0,0)';
    setLieuIndex(Math.round(p * (lieuCount - 1)));
  }

  /* ---------- Petits mouvements liés au défilement ---------- */
  const plate = $('.plate');
  const plateImg = $('.plate img');
  const collage = $('.collage');
  const collageSmall = $('.collage-small');

  function updateParallax() {
    const vh = window.innerHeight;
    let r = plate.getBoundingClientRect();
    if (r.bottom > 0 && r.top < vh) {
      plateImg.style.transform = 'rotate(' + ((r.top + r.height / 2 - vh / 2) * -0.035).toFixed(2) + 'deg)';
    }
    r = collage.getBoundingClientRect();
    if (r.bottom > 0 && r.top < vh) {
      collageSmall.style.transform = 'translate3d(0,' + ((r.top + r.height / 2 - vh / 2) * 0.1).toFixed(1) + 'px,0)';
    }
  }

  /* ---------- Réservation ---------- */
  initReservation();

  /* ---------- Mouvement réduit : vidéo classique avec commandes ---------- */
  if (reduceMotion) {
    visit.classList.add('static');
    video.removeAttribute('aria-hidden');
    video.removeAttribute('tabindex');
    video.controls = true;
    video.preload = 'metadata';
    video.src = src;
    video.setAttribute('aria-label', 'Visite du restaurant en vidéo, 30 secondes, sans son');
    gateLoad.textContent = '';
    layoutLieux();
    window.addEventListener('scroll', updateChrome, { passive: true });
    window.addEventListener('resize', () => { layoutLieux(); updateChrome(); });
    updateChrome();
    return;
  }

  /* ---------- Chargement de la vidéo (en mémoire, pour un défilement fluide) ---------- */
  const stageLoad = document.createElement('p');
  stageLoad.className = 'stage-load';
  stageLoad.setAttribute('role', 'status');
  stage.appendChild(stageLoad);

  function setLoader(text) { gateLoad.textContent = text; stageLoad.textContent = text; }

  async function loadVideo() {
    try {
      const res = await fetch(src);
      if (!res.ok || !res.body) throw new Error('fetch');
      const total = Number(res.headers.get('content-length')) || 0;
      const reader = res.body.getReader();
      const chunks = [];
      let got = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        got += value.length;
        if (total) setLoader('Préparation de la visite… ' + Math.round((got / total) * 100) + ' %');
      }
      video.src = URL.createObjectURL(new Blob(chunks, { type: 'video/mp4' }));
    } catch (err) {
      video.src = src;            // repli : lecture directe du fichier
      video.preload = 'auto';
    }
    video.load();
  }

  video.addEventListener('loadedmetadata', () => {
    if (isFinite(video.duration) && video.duration > 0) duration = video.duration;
  });
  video.addEventListener('canplay', () => {
    ready = true;
    gateLoad.textContent = 'La visite est prête.';
    stageLoad.textContent = '';
    stageLoad.classList.add('done');
  }, { once: true });
  video.addEventListener('error', () => setLoader('La vidéo n\u2019a pas pu être chargée.'));

  // iOS : un premier contact autorise l'affichage des images au déplacement
  window.addEventListener('touchstart', () => {
    if (!ready) return;
    const p = video.play();
    if (p && p.then) p.then(() => video.pause()).catch(() => {});
  }, { once: true, passive: true });

  /* ---------- Défilement → temps de la vidéo ---------- */
  function scrollRange() { return Math.max(1, visit.offsetHeight - window.innerHeight); }

  function targetTime() {
    const y = window.scrollY - visit.offsetTop;
    const ratio = Math.min(1, Math.max(0, y / scrollRange()));
    return ratio * (duration - 1 / FPS);
  }

  function updateOverlays(t) {
    for (const el of overlays) {
      const on = t >= Number(el.dataset.from) && t < Number(el.dataset.to);
      if (el.classList.contains('on') !== on) { el.classList.toggle('on', on); el.inert = !on; }
    }
    for (const b of railButtons) {
      const on = t >= Number(b.dataset.from) && t < Number(b.dataset.to);
      if (on) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current');
    }
    progressBar.style.transform = 'scaleX(' + Math.min(1, t / (duration - 1 / FPS)).toFixed(4) + ')';
  }

  let lastTick = performance.now();

  function tick(now) {
    // Lissage basé sur le temps écoulé : reste juste même si l'affichage ralentit
    const dt = Math.min(1000, Math.max(0, (now || performance.now()) - lastTick));
    lastTick = now || performance.now();
    const target = targetTime();
    current += (target - current) * (1 - Math.exp(-dt / 110));
    if (Math.abs(target - current) < 0.004) current = target;

    if (ready && !video.seeking) {
      const frameTime = Math.round(current * FPS) / FPS + 0.001;
      if (Math.abs(video.currentTime - frameTime) > 0.5 / FPS) video.currentTime = frameTime;
    }
    updateOverlays(current);
    updateLieux();
    updateParallax();
    requestAnimationFrame(tick);
  }

  for (const b of railButtons) {
    b.addEventListener('click', () => {
      const top = visit.offsetTop + (Number(b.dataset.t) / duration) * scrollRange();
      window.scrollTo({ top, behavior: 'smooth' });
    });
  }

  window.addEventListener('scroll', updateChrome, { passive: true });
  window.addEventListener('resize', () => { layoutLieux(); updateChrome(); });
  window.addEventListener('load', layoutLieux);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(layoutLieux);

  for (const el of overlays) el.inert = true;
  layoutLieux();
  updateChrome();
  current = targetTime();
  updateOverlays(current);
  requestAnimationFrame(tick);
  loadVideo();

  /* =====================================================================
     Réservation : jour, heure, convives, nom → message WhatsApp prérempli
     ===================================================================== */
  function initReservation() {
    const form = $('#resa-form');
    const daysBox = $('#resa-days');
    const slotsBox = $('#resa-slots');
    const periodButtons = $$('.period button', form);
    const guestsOut = $('#guests-value');
    const guestsUnit = $('.guests-value span', form);
    const minus = $('#guests-minus');
    const plus = $('#guests-plus');
    const nameField = $('#resa-name');
    const errName = $('#err-name');
    const errTime = $('#err-time');
    const summary = $('#resa-summary');

    const fmtWeekday = new Intl.DateTimeFormat('fr-FR', { weekday: 'short' });
    const fmtFull = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });

    const now = new Date();
    const nowMinutes = now.getHours() * 60 + now.getMinutes();
    const isToday = (d) => d.toDateString() === now.toDateString();

    function range(from, to) { const out = []; for (let m = from; m <= to; m += 30) out.push(m); return out; }

    // Créneaux à l'intérieur des horaires d'ouverture (lundi : soir seulement)
    function slotsFor(date, period) {
      const monday = date.getDay() === 1;
      let list;
      if (period === 'midi') list = monday ? [] : range(11 * 60, 14 * 60);
      else list = monday ? range(18 * 60, 21 * 60) : range(17 * 60 + 30, 21 * 60 + 30);
      if (isToday(date)) list = list.filter((m) => m > nowMinutes + 60);
      return list;
    }
    const clock = (m) => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
    const spoken = (m) => Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + String(m % 60).padStart(2, '0') : '');

    const days = [];
    for (let i = 0; days.length < 14 && i < 16; i++) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i);
      if (slotsFor(d, 'midi').length || slotsFor(d, 'soir').length) days.push(d);
    }

    const state = { day: days[0], period: 'soir', time: null, guests: 2 };

    days.forEach((d) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('aria-label', fmtFull.format(d));
      const wd = document.createElement('span');
      wd.textContent = isToday(d) ? 'auj.' : fmtWeekday.format(d).replace('.', '');
      const num = document.createElement('b');
      num.textContent = String(d.getDate());
      b.append(wd, num);
      b.addEventListener('click', () => { state.day = d; render(); });
      daysBox.appendChild(b);
    });

    periodButtons.forEach((b) => b.addEventListener('click', () => {
      state.period = b.dataset.period; state.time = null; render();
    }));

    minus.addEventListener('click', () => { state.guests = Math.max(1, state.guests - 1); render(); });
    plus.addEventListener('click', () => { state.guests = Math.min(20, state.guests + 1); render(); });

    function render() {
      [...daysBox.children].forEach((b, i) => b.setAttribute('aria-pressed', String(days[i] === state.day)));

      if (!slotsFor(state.day, state.period).length) {
        state.period = state.period === 'soir' ? 'midi' : 'soir';
        state.time = null;
      }
      const list = slotsFor(state.day, state.period);
      if (!list.includes(state.time)) {
        const preferred = state.period === 'soir' ? 19 * 60 + 30 : 12 * 60 + 30;
        state.time = list.includes(preferred) ? preferred : list[0];
      }

      periodButtons.forEach((b) => {
        b.disabled = !slotsFor(state.day, b.dataset.period).length;
        b.setAttribute('aria-pressed', String(b.dataset.period === state.period));
      });

      slotsBox.textContent = '';
      for (const m of list) {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = clock(m);
        b.setAttribute('aria-pressed', String(m === state.time));
        b.addEventListener('click', () => { state.time = m; errTime.hidden = true; render(); });
        slotsBox.appendChild(b);
      }

      guestsOut.textContent = String(state.guests);
      guestsUnit.textContent = state.guests > 1 ? 'couverts' : 'couvert';
      minus.disabled = state.guests <= 1;
      plus.disabled = state.guests >= 20;

      const date = fmtFull.format(state.day);
      summary.textContent = date.charAt(0).toUpperCase() + date.slice(1) + ' · ' + spoken(state.time) +
        ' · ' + state.guests + (state.guests > 1 ? ' couverts' : ' couvert');
    }

    nameField.addEventListener('input', () => {
      if (nameField.value.trim().length >= 2) { errName.hidden = true; nameField.removeAttribute('aria-invalid'); }
    });

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const name = nameField.value.trim();
      if (state.time == null) { errTime.hidden = false; return; }
      if (name.length < 2) {
        errName.hidden = false;
        nameField.setAttribute('aria-invalid', 'true');
        nameField.focus();
        return;
      }
      const message = [
        'Bonjour, je souhaite réserver une table au Royal Garden.',
        'Date : ' + fmtFull.format(state.day),
        'Heure : ' + spoken(state.time),
        'Couverts : ' + state.guests,
        'Nom : ' + name,
        'Merci de me confirmer la réservation.'
      ].join('\n');
      window.open(WHATSAPP + '?text=' + encodeURIComponent(message), '_blank', 'noopener,noreferrer');
    });

    render();
  }
})();
