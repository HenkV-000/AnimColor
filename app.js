import { getArticleMotion } from './article.js';
import { DEFAULT_LANGUAGE, formatTemplate, translations } from './i18n.js';
import {
  CART_TYPES,
  EXIT_POINT,
  ROUTE,
  SERVICE_POINTS,
  START_POINT,
  TIMING,
  VLM_POSITIONS,
  createSimulation,
  getDisplayTask,
  updateSimulation,
  vlmLabel
} from './simulation.js';

const elements = {
  vlmLayer: document.querySelector('#vlm-layer'),
  operatorLayer: document.querySelector('#operator-layer'),
  articleLayer: document.querySelector('#article-layer'),
  routePath: document.querySelector('#route-path'),
  activeCount: document.querySelector('#active-count'),
  pickCount: document.querySelector('#pick-count'),
  cartCount: document.querySelector('#cart-count'),
  nextSpawn: document.querySelector('#next-spawn'),
  playButton: document.querySelector('#play-button'),
  playLabel: document.querySelector('#play-label'),
  restartButton: document.querySelector('#restart-button'),
  speedSelect: document.querySelector('#speed-select'),
  languageSelect: document.querySelector('#language-select'),
  liveBadge: document.querySelector('#live-badge'),
  liveLabel: document.querySelector('#live-label'),
  eventList: document.querySelector('#event-list'),
  legendList: document.querySelector('#legend-list')
};

let simulation = createSimulation();
let currentLanguage = DEFAULT_LANGUAGE;
let playing = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
let speed = 1;
let previousFrame = performance.now();
let lastEventSequence = -1;
const vlmElements = new Map();
const operatorElements = new Map();
const articleElements = new Map();

function staticText(key, values = {}) {
  return formatTemplate(translations[currentLanguage].static[key], values);
}

function cartText(cartId) {
  return translations[currentLanguage].carts[cartId];
}

function eventText(event) {
  const language = translations[currentLanguage];
  const { cartId, vlmId, count } = event.params;
  return formatTemplate(language.events[event.messageKey], {
    cart: language.carts[cartId]?.label ?? cartId,
    vlm: vlmId === undefined ? '' : vlmLabel(vlmId),
    count: count ?? ''
  });
}

function symbolSvg(symbol) {
  const shapes = {
    circle: '<circle cx="12" cy="12" r="7" fill="currentColor" />',
    triangle: '<path d="M12 4 21 20H3Z" fill="currentColor" />',
    square: '<rect x="5" y="5" width="14" height="14" rx="2" fill="currentColor" />',
    diamond: '<path d="m12 3 9 9-9 9-9-9Z" fill="currentColor" />',
    hexagon: '<path d="m12 2 8.7 5v10L12 22l-8.7-5V7Z" fill="currentColor" />'
  };
  return `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">${shapes[symbol]}</svg>`;
}

function formatTime(seconds) {
  const total = Math.floor(seconds);
  const minutes = String(Math.floor(total / 60)).padStart(2, '0');
  const remainder = String(total % 60).padStart(2, '0');
  return `${minutes}:${remainder}`;
}

function buildRoute() {
  const points = [START_POINT, ...ROUTE.map((vlmId) => SERVICE_POINTS[vlmId]), EXIT_POINT];
  elements.routePath.setAttribute('d', points.map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x} ${point.y}`).join(' '));
}

function buildLegend() {
  const items = CART_TYPES.map((cart) => {
    const item = document.createElement('li');
    const translatedCart = cartText(cart.id);
    item.style.setProperty('--cart-color', cart.color);
    item.innerHTML = `<span class="legend-symbol">${symbolSvg(cart.symbol)}</span><span><strong>${translatedCart.shortLabel}</strong><small>${translatedCart.symbolLabel} · ${staticText(cart.mode === 'putaway' ? 'modePutaway' : 'modePick')}</small></span>`;
    return item;
  });
  elements.legendList.replaceChildren(...items);
}

function buildVlms() {
  const vlmNodes = VLM_POSITIONS.map((position, vlmId) => {
    const element = document.createElement('article');
    element.className = `vlm ${vlmId < 4 ? 'vlm-top' : 'vlm-bottom'}`;
    element.style.left = `${position.x}%`;
    element.style.top = `${position.y}%`;
    element.setAttribute('aria-label', `VLM ${vlmLabel(vlmId)}`);
    element.innerHTML = `
      <div class="vlm-header"><strong>VLM ${vlmLabel(vlmId)}</strong><span class="vlm-state">${staticText('vlmFree')}</span></div>
      <div class="vlm-cabinet" aria-hidden="true"><span></span><span></span><span></span><span></span><i></i></div>
      <div class="smart-monitor"><div class="monitor-content"></div></div>
      <div class="queue-badge" hidden></div>
    `;
    vlmElements.set(vlmId, element);
    return element;
  });
  elements.vlmLayer.replaceChildren(...vlmNodes);
}

function updateVlm(vlm) {
  const element = vlmElements.get(vlm.id);
  const { operator, task } = getDisplayTask(simulation, vlm.id);
  const displayKey = `${currentLanguage}-${operator && task ? `${operator.id}-${task.id}` : 'idle'}`;
  const monitor = element.querySelector('.smart-monitor');
  const content = element.querySelector('.monitor-content');

  if (element.dataset.displayKey !== displayKey) {
    element.dataset.displayKey = displayKey;
    if (operator && task) {
      const translatedCart = cartText(operator.cart.id);
      monitor.style.setProperty('--monitor-color', operator.cart.color);
      content.innerHTML = `
        <div class="monitor-task">
          <div class="monitor-cart"><span class="monitor-symbol">${symbolSvg(operator.cart.symbol)}</span><span><strong>${translatedCart.shortLabel}</strong><small>${translatedCart.symbolLabel} · ${staticText(operator.cart.mode === 'putaway' ? 'modePutaway' : 'modePick')}</small></span></div>
          <div class="monitor-pick"><span>${staticText('monitorQty')} <strong>${task.quantity}</strong></span><span>${staticText('monitorPos')} <strong>${task.position}</strong></span></div>
        </div>
      `;
    } else {
      monitor.style.setProperty('--monitor-color', '#41556a');
      content.innerHTML = `<div class="monitor-idle"><span></span><strong>SMART MONITOR</strong><small>${staticText('monitorIdle')}</small></div>`;
    }
  }

  const isPicking = vlm.pickingOperatorId !== null;
  const stateKey = isPicking ? (operator?.status === 'scanning' ? 'vlmScan' : 'vlmPick') : (operator ? 'vlmTask' : 'vlmFree');
  element.classList.toggle('has-task', Boolean(operator && task));
  element.classList.toggle('is-picking', isPicking);
  element.classList.toggle('is-scanning', isPicking && operator?.status === 'scanning');
  element.setAttribute('aria-label', `VLM ${vlmLabel(vlm.id)}`);
  element.querySelector('.vlm-state').textContent = staticText(stateKey);
  const queueBadge = element.querySelector('.queue-badge');
  queueBadge.hidden = vlm.queue.length === 0;
  queueBadge.textContent = `${vlm.queue.length} ${staticText('queueWaiting')}`;
}

function createOperatorElement(operator) {
  const element = document.createElement('div');
  element.className = 'operator';
  element.style.setProperty('--cart-color', operator.cart.color);
  element.style.setProperty('--cart-soft', operator.cart.soft);
  element.innerHTML = `
    <div class="operator-label"><strong>${operator.name}</strong><span class="operator-symbol">${symbolSvg(operator.cart.symbol)}</span><span class="operator-count">${operator.load}/${operator.tasks.length}</span></div>
    <div class="operator-cart" aria-hidden="true">
      <div class="cart-load">${Array.from({ length: 5 }, () => '<span class="cart-box"></span>').join('')}</div>
      <div class="cart-frame"><span class="cart-symbol">${symbolSvg(operator.cart.symbol)}</span><i></i><i></i><i></i></div>
      <div class="cart-wheels"><span></span><span></span></div>
    </div>
  `;
  operatorElements.set(operator.id, element);
  return element;
}

function operatorStatusKey(operator) {
  if (operator.cart.mode === 'putaway' && operator.status === 'picking') {
    return 'putawayPicking';
  }
  if (operator.cart.mode === 'putaway' && operator.status === 'scanning') {
    return 'putawayScanning';
  }
  return operator.status;
}

function updateOperator(operator) {
  const element = operatorElements.get(operator.id) ?? createOperatorElement(operator);
  element.style.left = `${operator.x}%`;
  element.style.top = `${operator.y}%`;
  element.dataset.status = operator.status;
  const label = staticText('operatorAria', {
    name: operator.name,
    cart: cartText(operator.cart.id).label,
    status: translations[currentLanguage].status[operatorStatusKey(operator)]
  });
  element.title = label;
  element.setAttribute('role', 'img');
  element.setAttribute('aria-label', label);
  const progress = operator.cart.mode === 'putaway' ? operator.load : operator.completedTasks;
  element.querySelector('.operator-count').textContent = `${progress}/${operator.tasks.length}`;
  element.querySelectorAll('.cart-box').forEach((box, index) => {
    box.classList.toggle('is-filled', index < operator.load);
  });
  if (element.parentNode !== elements.operatorLayer) {
    elements.operatorLayer.append(element);
  }
}

function renderOperators() {
  const activeIds = new Set(simulation.operators.map((operator) => operator.id));
  for (const [id, element] of operatorElements) {
    if (!activeIds.has(id)) {
      element.remove();
      operatorElements.delete(id);
    }
  }
  for (const operator of simulation.operators) {
    updateOperator(operator);
  }
}

function renderArticles() {
  const activeIds = new Set();
  for (const operator of simulation.operators) {
    const motion = getArticleMotion(operator, operator.tasks[operator.currentTaskIndex]);
    if (!motion) {
      continue;
    }
    activeIds.add(operator.id);
    let element = articleElements.get(operator.id);
    if (!element) {
      element = document.createElement('div');
      element.className = 'flight-article';
      element.setAttribute('aria-hidden', 'true');
      articleElements.set(operator.id, element);
      elements.articleLayer.append(element);
    }
    element.style.setProperty('--article-color', motion.color);
    element.style.left = `${motion.x}%`;
    element.style.top = `${motion.y}%`;
    element.style.opacity = String(motion.opacity);
    element.style.transform = `translate(-50%, -50%) rotate(${motion.rotation}deg)`;
    element.classList.toggle('is-putaway', motion.mode === 'putaway');
  }
  for (const [id, element] of articleElements) {
    if (!activeIds.has(id)) {
      element.remove();
      articleElements.delete(id);
    }
  }
}

function renderEvents() {
  if (lastEventSequence === simulation.eventSequence) {
    return;
  }
  lastEventSequence = simulation.eventSequence;
  const items = simulation.events.map((event) => {
    const item = document.createElement('li');
    item.className = `event event-${event.type}`;
    const time = document.createElement('time');
    time.textContent = formatTime(event.time);
    const dot = document.createElement('span');
    dot.className = 'event-dot';
    const message = document.createElement('span');
    message.textContent = eventText(event);
    item.append(time, dot, message);
    return item;
  });
  elements.eventList.replaceChildren(...items);
}

function render() {
  elements.activeCount.textContent = simulation.operators.length;
  elements.pickCount.textContent = simulation.completedPicks;
  elements.cartCount.textContent = simulation.completedCarts;
  const nextSpawnKey = simulation.operators.length >= TIMING.maxOperators ? 'queueFullNext' : 'nextOperator';
  elements.nextSpawn.textContent = staticText(nextSpawnKey, { count: simulation.nextSpawnAtPick });
  simulation.vlms.forEach(updateVlm);
  renderOperators();
  renderArticles();
  renderEvents();
}

function syncPlayControl() {
  elements.playLabel.textContent = staticText(playing ? 'pause' : 'start');
  elements.playButton.setAttribute('aria-label', staticText(playing ? 'pauseAnimation' : 'startAnimation'));
  elements.playButton.classList.toggle('is-paused', !playing);
  elements.liveBadge.classList.toggle('is-paused', !playing);
  elements.liveLabel.textContent = staticText(playing ? 'liveSimulation' : 'simulationPaused');
}

function applyStaticTranslations() {
  const strings = translations[currentLanguage].static;
  document.documentElement.lang = currentLanguage;
  document.querySelectorAll('[data-i18n]').forEach((element) => {
    const value = strings[element.dataset.i18n];
    if (value !== undefined) {
      element.textContent = value;
    }
  });
  document.querySelectorAll('[data-i18n-aria-label]').forEach((element) => {
    const value = strings[element.dataset.i18nAriaLabel];
    if (value !== undefined) {
      element.setAttribute('aria-label', value);
    }
  });
  document.querySelectorAll('[data-i18n-content]').forEach((element) => {
    const value = strings[element.dataset.i18nContent];
    if (value !== undefined) {
      element.setAttribute('content', value);
    }
  });
}

function applyLanguage() {
  elements.languageSelect.value = currentLanguage;
  applyStaticTranslations();
  buildLegend();
  syncPlayControl();
  lastEventSequence = -1;
}

function restart() {
  simulation = createSimulation();
  operatorElements.clear();
  articleElements.clear();
  elements.operatorLayer.replaceChildren();
  elements.articleLayer.replaceChildren();
  lastEventSequence = -1;
  previousFrame = performance.now();
  render();
}

elements.playButton.addEventListener('click', () => {
  playing = !playing;
  previousFrame = performance.now();
  syncPlayControl();
});

elements.restartButton.addEventListener('click', restart);
elements.speedSelect.addEventListener('change', () => {
  speed = Number(elements.speedSelect.value);
});
elements.languageSelect.addEventListener('change', () => {
  currentLanguage = elements.languageSelect.value;
  previousFrame = performance.now();
  applyLanguage();
  render();
});

document.addEventListener('visibilitychange', () => {
  previousFrame = performance.now();
});

function frame(now) {
  const elapsed = Math.min((now - previousFrame) / 1000, 0.08);
  previousFrame = now;
  if (playing) {
    updateSimulation(simulation, elapsed * speed);
  }
  render();
  requestAnimationFrame(frame);
}

buildRoute();
buildVlms();
applyLanguage();
render();
requestAnimationFrame(frame);
