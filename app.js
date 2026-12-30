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
  routePath: document.querySelector('#route-path'),
  activeCount: document.querySelector('#active-count'),
  pickCount: document.querySelector('#pick-count'),
  cartCount: document.querySelector('#cart-count'),
  nextSpawn: document.querySelector('#next-spawn'),
  playButton: document.querySelector('#play-button'),
  playLabel: document.querySelector('#play-label'),
  restartButton: document.querySelector('#restart-button'),
  speedSelect: document.querySelector('#speed-select'),
  liveBadge: document.querySelector('#live-badge'),
  liveLabel: document.querySelector('#live-label'),
  eventList: document.querySelector('#event-list'),
  legendList: document.querySelector('#legend-list')
};

const statusLabels = {
  waiting: 'wacht op een vrije VLM',
  walking: 'onderweg naar de volgende VLM',
  picking: 'pikt en plaatst het label',
  scanning: 'scant de karpositie',
  exiting: 'brengt de volle kar naar rechts'
};

let simulation = createSimulation();
let playing = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
let speed = 1;
let previousFrame = performance.now();
let lastEventSequence = -1;
const vlmElements = new Map();
const operatorElements = new Map();

function symbolSvg(symbol) {
  const shapes = {
    circle: '<circle cx="12" cy="12" r="7" fill="currentColor" />',
    triangle: '<path d="M12 4 21 20H3Z" fill="currentColor" />',
    square: '<rect x="5" y="5" width="14" height="14" rx="2" fill="currentColor" />',
    diamond: '<path d="m12 3 9 9-9 9-9-9Z" fill="currentColor" />'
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
    item.style.setProperty('--cart-color', cart.color);
    item.innerHTML = `<span class="legend-symbol">${symbolSvg(cart.symbol)}</span><span><strong>${cart.shortLabel}</strong><small>${cart.symbolLabel}</small></span>`;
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
      <div class="vlm-header"><strong>VLM ${vlmLabel(vlmId)}</strong><span class="vlm-state">VRIJ</span></div>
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
  const displayKey = operator && task ? `${operator.id}-${task.id}` : 'idle';
  const monitor = element.querySelector('.smart-monitor');
  const content = element.querySelector('.monitor-content');

  if (element.dataset.displayKey !== displayKey) {
    element.dataset.displayKey = displayKey;
    if (operator && task) {
      monitor.style.setProperty('--monitor-color', operator.cart.color);
      content.innerHTML = `
        <div class="monitor-task">
          <div class="monitor-cart"><span class="monitor-symbol">${symbolSvg(operator.cart.symbol)}</span><span><strong>${operator.cart.shortLabel}</strong><small>${operator.cart.symbolLabel}</small></span></div>
          <div class="monitor-pick"><span>Qty <strong>${task.quantity}</strong></span><span>Pos <strong>${task.position}</strong></span></div>
        </div>
      `;
    } else {
      monitor.style.setProperty('--monitor-color', '#41556a');
      content.innerHTML = '<div class="monitor-idle"><span></span><strong>SMART MONITOR</strong><small>geen taak</small></div>';
    }
  }

  const isPicking = vlm.pickingOperatorId !== null;
  element.classList.toggle('has-task', Boolean(operator && task));
  element.classList.toggle('is-picking', isPicking);
  element.classList.toggle('is-scanning', isPicking && operator?.status === 'scanning');
  element.style.setProperty('--active-color', operator?.cart.color ?? '#41556a');
  element.querySelector('.vlm-state').textContent = isPicking ? (operator?.status === 'scanning' ? 'SCAN' : 'PICK') : (operator ? 'TAAK' : 'VRIJ');
  const queueBadge = element.querySelector('.queue-badge');
  queueBadge.hidden = vlm.queue.length === 0;
  queueBadge.textContent = `${vlm.queue.length} wachtend`;
}

function createOperatorElement(operator) {
  const element = document.createElement('div');
  element.className = 'operator';
  element.style.setProperty('--cart-color', operator.cart.color);
  element.style.setProperty('--cart-soft', operator.cart.soft);
  element.innerHTML = `
    <div class="operator-label"><strong>${operator.name}</strong><span class="operator-symbol">${symbolSvg(operator.cart.symbol)}</span><span class="operator-count">0/${operator.tasks.length}</span></div>
    <div class="operator-figure" aria-hidden="true"><span class="operator-head"></span><span class="operator-body"></span><span class="operator-arm"></span><span class="operator-leg leg-one"></span><span class="operator-leg leg-two"></span></div>
    <div class="operator-cart" aria-hidden="true">
      <div class="cart-load">${Array.from({ length: 5 }, () => '<span class="cart-box"></span>').join('')}</div>
      <div class="cart-frame"><span class="cart-symbol">${symbolSvg(operator.cart.symbol)}</span><i></i><i></i><i></i></div>
      <div class="cart-wheels"><span></span><span></span></div>
    </div>
  `;
  operatorElements.set(operator.id, element);
  return element;
}

function updateOperator(operator) {
  const element = operatorElements.get(operator.id) ?? createOperatorElement(operator);
  element.style.left = `${operator.x}%`;
  element.style.top = `${operator.y}%`;
  element.dataset.status = operator.status;
  const label = `Operator ${operator.name} · ${operator.cart.label} · ${statusLabels[operator.status]}`;
  element.title = label;
  element.setAttribute('role', 'img');
  element.setAttribute('aria-label', label);
  element.querySelector('.operator-count').textContent = `${operator.completedTasks}/${operator.tasks.length}`;
  element.querySelectorAll('.cart-box').forEach((box, index) => {
    box.classList.toggle('is-filled', index < operator.completedTasks);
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
    message.textContent = event.message;
    item.append(time, dot, message);
    return item;
  });
  elements.eventList.replaceChildren(...items);
}

function render() {
  elements.activeCount.textContent = simulation.operators.length;
  elements.pickCount.textContent = simulation.completedPicks;
  elements.cartCount.textContent = simulation.completedCarts;
  elements.nextSpawn.textContent = simulation.operators.length >= TIMING.maxOperators ? `Wachtrij vol · volgende start bij ${simulation.nextSpawnAtPick} picks` : `Volgende operator bij ${simulation.nextSpawnAtPick} bevestigde picks`;
  simulation.vlms.forEach(updateVlm);
  renderOperators();
  renderEvents();
}

function syncPlayControl() {
  elements.playLabel.textContent = playing ? 'Pauze' : 'Start';
  elements.playButton.setAttribute('aria-label', playing ? 'Animatie pauzeren' : 'Animatie starten');
  elements.playButton.classList.toggle('is-paused', !playing);
  elements.liveBadge.classList.toggle('is-paused', !playing);
  elements.liveLabel.textContent = playing ? 'LIVE SIMULATIE' : 'SIMULATIE PAUZE';
}

function restart() {
  simulation = createSimulation();
  operatorElements.clear();
  elements.operatorLayer.replaceChildren();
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
buildLegend();
buildVlms();
syncPlayControl();
render();
requestAnimationFrame(frame);
