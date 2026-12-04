(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const API = (window.__API_BASE__ || '').replace(/\/$/, '');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  };

  const clientId = store.get('lev_client_id', '') || (Math.random().toString(36).slice(2) + Date.now().toString(36));
  store.set('lev_client_id', clientId);

  const state = {
    clicks: store.get('lev_clicks', 0),
    flies: store.get('lev_flies', 0),
    unlocked: new Set(store.get('lev_achievements', [])),
    shop: store.get('lev_shop', []),
    skin: store.get('lev_skin', ''),
    hat: store.get('lev_hat', ''),
    name: store.get('lev_name', 'Гость')
  };
  const saveState = () => {
    store.set('lev_clicks', state.clicks);
    store.set('lev_flies', state.flies);
    store.set('lev_achievements', [...state.unlocked]);
    store.set('lev_shop', state.shop);
    store.set('lev_skin', state.skin);
    store.set('lev_hat', state.hat);
    store.set('lev_name', state.name);
  };

  let audio = null;
  function ac() {
    if (!audio) {
      try { audio = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return null; }
    }
    if (audio.state === 'suspended') audio.resume();
    return audio;
  }
  function tone(freq, dur, type, vol, delay) {
    const a = ac(); if (!a) return;
    const t = a.currentTime + (delay || 0);
    const o = a.createOscillator(), g = a.createGain();
    o.type = type || 'square'; o.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol || 0.035, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(a.destination); o.start(t); o.stop(t + dur + 0.02);
  }
  function sfx(kind) {
    if (kind === 'click') { tone(520, .06, 'square', .03); tone(780, .05, 'square', .02, .05); }
    if (kind === 'yes') { [523, 659, 784, 1047].forEach((f, i) => tone(f, .11, 'square', .04, i * .07)); }
    if (kind === 'no') { [330, 247, 165].forEach((f, i) => tone(f, .16, 'triangle', .035, i * .1)); }
    if (kind === 'win') { [659, 784, 988, 1319, 1568].forEach((f, i) => tone(f, .13, 'square', .045, i * .08)); }
    if (kind === 'boss') { [110, 92, 73, 55].forEach((f, i) => tone(f, .28, 'sawtooth', .04, i * .16)); }
    if (kind === 'magic') { [880, 1175, 1568, 2093].forEach((f, i) => tone(f, .08, 'sine', .035, i * .05)); }
  }

  let musicOn = false, musicTimer = null, musicStep = 0;
  const bass = [131, 131, 165, 196, 131, 165, 196, 247];
  const lead = [523, 659, 784, 659, 587, 698, 880, 698];
  function musicTick() {
    if (!musicOn) return;
    const b = bass[musicStep % bass.length], l = lead[musicStep % lead.length];
    tone(b, .24, 'triangle', .022);
    tone(l, .12, 'square', .014, .04);
    if (musicStep % 4 === 0) tone(65, .18, 'sine', .04);
    musicStep++;
    musicTimer = setTimeout(musicTick, 300);
  }
  function toggleMusic() {
    musicOn = !musicOn;
    const btn = $('bgm');
    if (btn) btn.classList.toggle('on', musicOn);
    if (musicOn) { ac(); musicTick(); sfx('magic'); }
    else { clearTimeout(musicTimer); }
  }

  const fx = document.createElement('canvas');
  fx.className = 'fx-canvas';
  document.body.appendChild(fx);
  const ctx = fx.getContext('2d');
  let parts = [];
  let dpr = 1;
  function sizeFx() {
    dpr = Math.min(devicePixelRatio || 1, 2);
    fx.width = innerWidth * dpr; fx.height = innerHeight * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = false;
  }
  sizeFx(); addEventListener('resize', sizeFx);

  const HEART = ['0110110','1111111','1111111','0111110','0011100','0001000'];
  function drawHeart(x, y, s, color) {
    ctx.fillStyle = color;
    HEART.forEach((row, ry) => [...row].forEach((c, rx) => {
      if (c === '1') ctx.fillRect(Math.round(x + rx * s), Math.round(y + ry * s), s, s);
    }));
  }
  function hearts(n) {
    if (reduced) return;
    for (let i = 0; i < (n || 18); i++) {
      parts.push({ kind: 'heart', x: Math.random() * innerWidth, y: innerHeight * (.55 + Math.random() * .4),
        vx: (Math.random() - .5) * 1.4, vy: -1.2 - Math.random() * 2.2, s: 2 + Math.floor(Math.random() * 3),
        c: ['#ff5ea8','#ff8a3d','#ffd23e','#a6e22e'][Math.floor(Math.random() * 4)], life: 150 });
    }
  }
  function rain(n, color) {
    if (reduced) return;
    for (let i = 0; i < (n || 30); i++) {
      parts.push({ kind: 'rain', x: Math.random() * innerWidth, y: -Math.random() * innerHeight,
        vx: -0.5, vy: 5 + Math.random() * 6, s: 2 + Math.floor(Math.random() * 2),
        c: color || '#6aa8ff', life: 110 });
    }
  }
  function tacos(n) {
    if (reduced) return;
    for (let i = 0; i < (n || 24); i++) {
      parts.push({ kind: 'taco', x: Math.random() * innerWidth, y: -20 - Math.random() * 300,
        vx: (Math.random() - .5) * .8, vy: 1.5 + Math.random() * 2.2, s: 5,
        c: ['#ffd23e','#e8a13c','#9bd15a'][Math.floor(Math.random() * 3)], life: 210 });
    }
  }
  function loop() {
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    parts.forEach((p) => {
      p.x += p.vx; p.y += p.vy; p.life--;
      if (p.kind === 'heart') drawHeart(p.x, p.y, p.s, p.c);
      if (p.kind === 'rain') { ctx.fillStyle = p.c; ctx.fillRect(Math.round(p.x), Math.round(p.y), p.s, p.s * 4); }
      if (p.kind === 'taco') { ctx.fillStyle = p.c; ctx.fillRect(Math.round(p.x), Math.round(p.y), p.s * 2, p.s); }
    });
    parts = parts.filter((p) => p.life > 0 && p.y < innerHeight + 30);
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);

  function storm() { rain(70); document.body.classList.add('storm'); setTimeout(() => document.body.classList.remove('storm'), 4200); }
  function blackHole() { document.body.classList.add('blackhole'); setTimeout(() => document.body.classList.remove('blackhole'), 5200); }

  const hud = document.createElement('div');
  hud.className = 'frog-hud';
  hud.innerHTML = 'КЛИКИ <span id="clickCount">0</span> · МУХИ <span id="flyCount">0</span>';
  document.body.appendChild(hud);

  const bgm = document.createElement('button');
  bgm.id = 'bgm'; bgm.className = 'bgm-toggle'; bgm.type = 'button';
  bgm.title = 'Фоновая музыка'; bgm.textContent = '♪';
  document.body.appendChild(bgm);
  bgm.addEventListener('click', toggleMusic);

  const openBtn = document.createElement('button');
  openBtn.id = 'gameOpen'; openBtn.className = 'game-open'; openBtn.type = 'button';
  openBtn.textContent = '🎮 МИНИ-ИГРА';
  document.body.appendChild(openBtn);

  function toast(text) {
    const t = document.createElement('div');
    t.className = 'toast'; t.textContent = text;
    document.body.appendChild(t); setTimeout(() => t.remove(), 2300);
  }
  function refreshHud() {
    if ($('clickCount')) $('clickCount').textContent = state.clicks;
    if ($('flyCount')) $('flyCount').textContent = state.flies;
    const btn = $('gameOpen'); if (btn) btn.disabled = state.clicks < 30;
  }

  const ACH = [
    { id: 'first', icon: '🐸', title: 'ПЕРВЫЙ КВАК', desc: 'Нажать на лягушку' },
    { id: 'ten', icon: '✋', title: 'ДРУГ ЖАБЫ', desc: '10 нажатий' },
    { id: 'minecraft', icon: '⛏', title: 'БЛОКЧЕЙН', desc: '18 нажатий — фон Minecraft' },
    { id: 'clicker', icon: '🪰', title: 'ФЕРМА МУХ', desc: 'Открыть мини-игру' },
    { id: 'hundred', icon: '💯', title: 'СТО КВАКОВ', desc: '100 нажатий' },
    { id: 'boss', icon: '👑', title: 'УСПОКОИТЕЛЬ', desc: 'Победить босса' },
    { id: 'blackhole', icon: '🌌', title: 'ГОРИЗОНТ', desc: 'Открыть чёрную дыру' },
    { id: 'storm', icon: '⛈', title: 'ГРОЗОВОЙ', desc: 'Вызвать грозу' },
    { id: 'waffle', icon: '🧇', title: 'ВАФЕЛЬНЫЙ', desc: 'Секретное слово' },
    { id: 'rsvp', icon: '💌', title: 'ОТВЕТИЛ', desc: 'Отправить ответ на приглашение' }
  ];

  const achPanel = document.createElement('section');
  achPanel.className = 'panel';
  achPanel.innerHTML = '<h2 class="h2">ДОСТИЖЕНИЯ</h2><div class="ach-grid" id="achGrid"></div>' +
    '<p class="note">Кто уже прошёл:</p><div class="ach-feed" id="achFeed"><span>Пока пусто</span></div>';
  document.querySelector('main').appendChild(achPanel);

  function renderAch() {
    const grid = $('achGrid'); if (!grid) return;
    grid.innerHTML = ACH.map((a) => `<div class="ach-card ${state.unlocked.has(a.id) ? 'on' : ''}">
      <div class="ach-icon">${a.icon}</div><div class="ach-title">${a.title}</div>
      <div class="ach-desc">${state.unlocked.has(a.id) ? 'ПОЛУЧЕНО' : a.desc}</div></div>`).join('');
  }
  function refreshFeed() {
    if (!API) return;
    fetch(API + '/api/achievements').then((r) => r.json()).then((d) => {
      const feed = $('achFeed'); if (!feed) return;
      if (!d.items || !d.items.length) { feed.innerHTML = '<span>Пока пусто</span>'; return; }
      feed.innerHTML = d.items.slice(0, 10).map((a) =>
        `<div><b>${escapeHtml(a.name)}</b> — ${escapeHtml(a.title)} <span style="opacity:.65">${fmt(a.at)}</span></div>`).join('');
    }).catch(() => {});
  }
  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function fmt(iso) {
    try { return new Date(iso).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }); }
    catch (e) { return ''; }
  }
  function unlock(id) {
    if (state.unlocked.has(id)) return;
    const a = ACH.find((x) => x.id === id); if (!a) return;
    state.unlocked.add(id); saveState(); renderAch(); sfx('win'); toast('ДОСТИЖЕНИЕ: ' + a.title);
    if (API) {
      fetch(API + '/api/achievements', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ client_id: clientId, name: state.name, id, title: a.title })
      }).then(refreshFeed).catch(() => {});
    }
  }
  renderAch(); refreshFeed(); setInterval(refreshFeed, 30000);

  let guestData = null, painting = false;
  function paintGuests() {
    if (!guestData || painting) return;
    painting = true;
    const lists = [
      { el: $('goingList'), data: guestData.going_details || [], showLast: guestData.last && guestData.last.going },
      { el: $('notList'), data: guestData.not_going_details || [], showLast: guestData.last && !guestData.last.going }
    ];
    lists.forEach(({ el, data, showLast }) => {
      if (!el) return;
      [...el.children].forEach((li, i) => {
        li.querySelectorAll('.guest-meta,.guest-badge').forEach((n) => n.remove());
        if (li.classList.contains('empty') || !data[i]) return;
        const meta = document.createElement('span');
        meta.className = 'guest-meta';
        meta.textContent = (data[i].place ? '#' + data[i].place + ' · ' : '') + fmt(data[i].at);
        li.appendChild(meta);
        if (showLast && i === data.length - 1) {
          const b = document.createElement('span');
          b.className = 'guest-badge last'; b.textContent = 'ПОСЛЕДНИЙ';
          li.appendChild(b);
        }
      });
    });
    painting = false;
  }
  async function loadGuests() {
    if (!API) return;
    try {
      const r = await fetch(API + '/api/rsvp?client_id=' + encodeURIComponent(clientId));
      const d = await r.json();
      const items = Array.isArray(d) ? d : (Array.isArray(d.items) ? d.items : null);
      if (items) {
        const norm = items.map((x) => ({
          name: x.name || x.guest_name || 'Гость',
          going: x.going === true || x.going === 1 || x.going === '1' || x.going === 'yes',
          place: x.place || null,
          at: x.at || x.created_at || null
        }));
        guestData = {
          going_details: norm.filter((x) => x.going),
          not_going_details: norm.filter((x) => !x.going),
          last: null
        };
      } else {
        guestData = d;
      }
      paintGuests();
    } catch (e) {}
  }
  loadGuests();
  const gl = $('goingList'), nl = $('notList');
  if (gl) new MutationObserver(() => setTimeout(paintGuests, 0)).observe(gl, { childList: true });
  if (nl) new MutationObserver(() => setTimeout(paintGuests, 0)).observe(nl, { childList: true });

  const form = $('rsvpForm');
  if (form) {
    form.addEventListener('submit', (ev) => {
      const going = ev.submitter ? ev.submitter.dataset.going === '1' : true;
      const name = ($('guestName') && $('guestName').value.trim()) || state.name;
      state.name = name; saveState();
      if (/вафл/i.test(name)) { unlock('waffle'); tacos(30); }
      setTimeout(() => {
        if (going) { hearts(26); sfx('yes'); } else { rain(34); sfx('no'); }
        unlock('rsvp'); loadGuests();
      }, 500);
    }, true);
  }

  const frog = $('frog');
  const svg = $('frogSvg');
  const acc = document.createElement('div');
  acc.className = 'frog-acc'; acc.id = 'frogAcc';
  if (frog) frog.appendChild(acc);

  function applyLook() {
    if (svg) {
      const filters = { watermelon: 'hue-rotate(285deg) saturate(1.6)', night: 'brightness(.68) saturate(.7)', gold: 'sepia(1) saturate(2.4) hue-rotate(8deg)' };
      svg.style.filter = filters[state.skin] || '';
    }
    if (acc) { acc.className = 'frog-acc ' + (state.hat || ''); acc.hidden = !state.hat; }
  }
  applyLook();

  const DAY = {
    morning: ['КВА!', 'ДОБРОЕ УТРО!', '13.12!', 'ГОТОВ?'],
    day: ['КВА!', 'ЖДУ!', '13.12!', 'КВА-КВА', 'ОБУВЬ!'],
    evening: ['КВА!', 'СКОРО!', 'ТОРТ?', 'КВА-КВА'],
    night: ['ТССС...', 'СПЛЮ', 'КВА...', 'ДО 13.12']
  };
  function dayPart() {
    const h = new Date().getHours();
    return h < 6 ? 'night' : h < 12 ? 'morning' : h < 18 ? 'day' : 'evening';
  }
  document.body.classList.add('time-' + dayPart());
  if (frog) {
    frog.addEventListener('click', () => {
      const part = dayPart();
      setTimeout(() => {
        const b = $('bubble');
        if (b) b.textContent = DAY[part][Math.floor(Math.random() * DAY[part].length)];
      }, 0);

      state.clicks++; state.flies++; saveState(); refreshHud(); sfx('click');
      if (state.clicks === 1) unlock('first');
      if (state.clicks === 10) unlock('ten');
      if (state.clicks === 18) {
        document.body.classList.add('minecraft'); unlock('minecraft');
        toast('ФОН ИЗМЕНЁН: MINECRAFT'); sfx('magic');
      }
      if (state.clicks === 30) { unlock('clicker'); toast('МИНИ-ИГРА ОТКРЫТА'); }
      if (state.clicks >= 100 && !state.unlocked.has('hundred')) { unlock('hundred'); }
      if (state.clicks >= 100 && !state.unlocked.has('blackhole')) { blackHole(); unlock('blackhole'); }
    });
  }

  const SHOP = [
    { id: 'cap', label: 'КЕПКА', cost: 25, type: 'hat' },
    { id: 'crown', label: 'КОРОНА', cost: 40, type: 'hat' }
  ];
  const modal = document.createElement('div');
  modal.className = 'modal'; modal.id = 'gameModal'; modal.hidden = true;
  modal.innerHTML = `<div class="modal-card">
    <div class="modal-head"><div class="modal-title">СКИНЫ</div><button class="modal-close" data-close="gameModal">X</button></div>
    <button class="game-tap" id="gameTap">ЛОВИ МУХУ +1</button>
    <div class="game-balance">МУХИ: <span id="gameFlies">0</span></div>
    <div class="shop" id="shop"></div>
    <p class="note">Только шапки для лягушки. Мухи падают за клики и победу над боссом.</p>
  </div>`;
  document.body.appendChild(modal);

  function renderShop() {
    const box = $('shop'); if (!box) return;
    box.innerHTML = SHOP.map((it) => {
      const owned = state.shop.includes(it.id);
      return `<button class="shop-item ${owned ? 'owned' : ''}" data-buy="${it.id}">
        <b>${it.label}</b>${owned ? 'НАДЕТО' : it.cost + ' МУХ'}<small>шапка</small></button>`;
    }).join('');
    if ($('gameFlies')) $('gameFlies').textContent = state.flies;
  }
  function openGame() {
    if (state.clicks < 30) { toast('МИНИ-ИГРА ОТКРОЕТСЯ НА 30 КЛИКАХ'); return; }
    modal.hidden = false; renderShop(); refreshHud(); sfx('magic');
  }
  openBtn.addEventListener('click', openGame);
  $('gameTap').addEventListener('click', () => { state.flies++; saveState(); renderShop(); refreshHud(); sfx('click'); });
  modal.addEventListener('click', (e) => {
    if (e.target.dataset.close) modal.hidden = true;
    const id = e.target.closest('[data-buy]') && e.target.closest('[data-buy]').dataset.buy;
    if (!id) return;
    const item = SHOP.find((x) => x.id === id);
    if (state.shop.includes(id)) {
      if (item.type === 'skin') state.skin = state.skin === id ? '' : id;
      if (item.type === 'hat') state.hat = state.hat === id ? '' : id;
      saveState(); applyLook(); renderShop(); return;
    }
    if (state.flies < item.cost) { toast('НЕ ХВАТАЕТ МУХ'); sfx('no'); return; }
    state.flies -= item.cost; state.shop.push(id);
    if (item.type === 'skin') state.skin = id;
    if (item.type === 'hat') state.hat = id;
    saveState(); applyLook(); renderShop(); refreshHud(); sfx('win'); toast('КУПЛЕНО: ' + item.label);
  });

  let bossOn = false, bossAnger = 35, bossTimer = null;
  const boss = document.createElement('div');
  boss.className = 'modal'; boss.id = 'bossModal'; boss.hidden = true;
  boss.innerHTML = `<div class="modal-card">
    <div class="modal-head"><div class="modal-title">ЛЯГУШКА-БОСС</div></div>
    <div class="boss-face">🐸</div>
    <p class="boss-text" id="bossText">БОСС В ЯРОСТИ. КЛИКАЙ, ЧТОБЫ УСПОКОИТЬ.</p>
    <div class="boss-bar"><div class="boss-fill" id="bossFill"></div></div>
    <button class="game-tap" id="calmBtn">УСПОКОИТЬ</button>
    <p class="note">Успей до 100% ярости. Награда: 50 мух и достижение.</p>
  </div>`;
  document.body.appendChild(boss);

  function drawBoss() {
    const fill = $('bossFill'); if (fill) fill.style.width = bossAnger + '%';
    const txt = $('bossText');
    if (txt) txt.textContent = bossAnger > 70 ? 'БОСС ОЧЕНЬ ЗОЛ!' : bossAnger > 40 ? 'БОСС ВОРЧИТ...' : 'БОСС ПОЧТИ СПОКОЕН';
  }
  function startBoss() {
    if (bossOn) return;
    bossOn = true; bossAnger = 78; boss.hidden = false; drawBoss(); sfx('boss');
    bossTimer = setInterval(() => {
      bossAnger += 2.4; drawBoss();
      if (bossAnger >= 100) endBoss(false);
    }, 400);
  }
  function endBoss(win) {
    if (!bossOn) return;
    bossOn = false; clearInterval(bossTimer); boss.hidden = true;
    document.dispatchEvent(new CustomEvent('lev:bossend', { detail: { win } }));
    if (win) {
      state.flies += 50; saveState(); refreshHud();
      unlock('boss'); sfx('win'); hearts(30); toast('БОСС УСПОКОЕН! +50 МУХ');
    } else {
      sfx('no'); toast('БОСС УБЕЖАЛ. ПОПРОБУЙ ЕЩЁ РАЗ');
    }
  }
  document.addEventListener('lev:bossstart', () => { if (!bossOn) startBoss(); });
  $('calmBtn').addEventListener('click', () => {
    bossAnger = Math.max(0, bossAnger - (1.1 + Math.random() * 1.1));
    drawBoss(); sfx('click');
    if (bossAnger <= 0) endBoss(true);
  });

  let typed = '';
  const konami = ['ArrowUp','ArrowUp','ArrowDown','ArrowDown','ArrowLeft','ArrowRight','ArrowLeft','ArrowRight','b','a'];
  let seq = [];
  addEventListener('keydown', (e) => {
    seq.push(e.key); seq = seq.slice(-10);
    if (seq.join(',') === konami.join(',')) { storm(); unlock('storm'); toast('ГРОЗА!'); seq = []; }
    typed = (typed + e.key).slice(-8).toUpperCase();
    if (typed.endsWith('WAFFLE')) { tacos(30); unlock('waffle'); toast('ВАФЕЛЬНЫЕ ТАКОСЫ!'); typed = ''; }
  });

  let pressTimer = null;
  frog.addEventListener('pointerdown', () => {
    pressTimer = setTimeout(() => { storm(); unlock('storm'); toast('ГРОЗА!'); }, 850);
  });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach((ev) => frog.addEventListener(ev, () => clearTimeout(pressTimer)));

  let hudTaps = 0, hudTimer = null;
  hud.addEventListener('click', () => {
    hudTaps++; clearTimeout(hudTimer);
    hudTimer = setTimeout(() => (hudTaps = 0), 1200);
    if (hudTaps >= 5) { hudTaps = 0; tacos(30); unlock('waffle'); toast('ВАФЕЛЬНЫЕ ТАКОСЫ!'); }
  });

  refreshHud(); renderShop();
})();
