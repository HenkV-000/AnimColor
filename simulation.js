export const ROUTE = Object.freeze([0, 1, 2, 3, 7, 6, 5, 4]);

export const CART_TYPES = Object.freeze([
  Object.freeze({ id: 'blue-circle', mode: 'pick', symbol: 'circle', color: '#38bdf8', soft: '#0c4a6e' }),
  Object.freeze({ id: 'orange-triangle', mode: 'pick', symbol: 'triangle', color: '#fb923c', soft: '#7c2d12' }),
  Object.freeze({ id: 'green-square', mode: 'pick', symbol: 'square', color: '#34d399', soft: '#064e3b' }),
  Object.freeze({ id: 'purple-diamond', mode: 'pick', symbol: 'diamond', color: '#c084fc', soft: '#581c87' }),
  Object.freeze({ id: 'red-hexagon', mode: 'putaway', symbol: 'hexagon', color: '#f87171', soft: '#7f1d1d' })
]);

export const SERVICE_POINTS = Object.freeze([
  Object.freeze({ x: 17, y: 41 }),
  Object.freeze({ x: 34, y: 41 }),
  Object.freeze({ x: 51, y: 41 }),
  Object.freeze({ x: 68, y: 41 }),
  Object.freeze({ x: 17, y: 59 }),
  Object.freeze({ x: 34, y: 59 }),
  Object.freeze({ x: 51, y: 59 }),
  Object.freeze({ x: 68, y: 59 })
]);

export const VLM_POSITIONS = Object.freeze([
  Object.freeze({ x: 17, y: 19 }),
  Object.freeze({ x: 34, y: 19 }),
  Object.freeze({ x: 51, y: 19 }),
  Object.freeze({ x: 68, y: 19 }),
  Object.freeze({ x: 17, y: 81 }),
  Object.freeze({ x: 34, y: 81 }),
  Object.freeze({ x: 51, y: 81 }),
  Object.freeze({ x: 68, y: 81 })
]);

export const START_POINT = Object.freeze({ x: 5, y: 50 });
export const EXIT_POINT = Object.freeze({ x: -8, y: 50 });

export const TIMING = Object.freeze({
  walkSpeed: 13,
  pickDuration: 2.1,
  scanDuration: 0.65,
  spawnGap: 1.1,
  maxOperators: 5,
  picksBetweenStarts: 2
});

const TASK_PATTERNS = Object.freeze([
  Object.freeze([0, 1, 3, 6, 7]),
  Object.freeze([0, 2, 4, 6, 7]),
  Object.freeze([1, 2, 4, 5, 6]),
  Object.freeze([0, 3, 4, 5, 7]),
  Object.freeze([1, 3, 5, 6, 7]),
  Object.freeze([0, 2, 3, 4, 6])
]);

const ROUTE_ORDER = new Map(ROUTE.map((vlmId, index) => [vlmId, index]));

export function vlmLabel(vlmId) {
  return String(vlmId + 1).padStart(2, '0');
}

function addEvent(state, messageKey, params, type, operatorId = null, vlmId = null) {
  state.eventSequence += 1;
  state.events.unshift({
    id: state.eventSequence,
    time: state.time,
    messageKey,
    params,
    type,
    operatorId,
    vlmId
  });
  state.events.length = Math.min(state.events.length, 6);
}

function getLaneOffset(operatorId) {
  return ((operatorId % 5) - 2) * 1.8;
}

function getCurrentTask(operator) {
  while (operator.currentTaskIndex < operator.tasks.length && operator.tasks[operator.currentTaskIndex].status === 'done') {
    operator.currentTaskIndex += 1;
  }
  return operator.tasks[operator.currentTaskIndex] ?? null;
}

function reserveTask(state, operator, task) {
  const vlm = state.vlms[task.vlmId];
  if (vlm.ownerId === null) {
    vlm.ownerId = operator.id;
    task.status = 'reserved';
    return;
  }
  if (!vlm.queue.some((item) => item.operatorId === operator.id && item.taskId === task.id)) {
    vlm.queue.push({ operatorId: operator.id, taskId: task.id });
  }
}

function releaseVlm(state, vlmId) {
  const vlm = state.vlms[vlmId];
  vlm.ownerId = null;
  vlm.pickingOperatorId = null;

  while (vlm.queue.length > 0 && vlm.ownerId === null) {
    const next = vlm.queue.shift();
    const operator = state.operators.find((item) => item.id === next.operatorId);
    const task = operator?.tasks.find((item) => item.id === next.taskId);
    if (!operator || !task || task.status !== 'pending' || operator.status === 'done') {
      continue;
    }
    task.status = 'reserved';
    vlm.ownerId = operator.id;
    addEvent(state, 'monitor', { cartId: operator.cart.id, vlmId }, 'monitor', operator.id, vlmId);
  }
}

export function getDisplayTask(state, vlmId) {
  const operator = state.operators.find((item) => item.id === state.vlms[vlmId].ownerId) ?? null;
  const task = operator?.tasks.find((item) => item.vlmId === vlmId && item.status === 'reserved') ?? null;
  return { operator, task };
}

export function spawnOperator(state) {
  const id = state.nextOperatorId;
  const cartIndex = state.nextCartIndex;
  const cart = CART_TYPES[cartIndex % CART_TYPES.length];
  const pattern = TASK_PATTERNS[cartIndex % TASK_PATTERNS.length];
  const laneOffset = getLaneOffset(id);
  const tasks = pattern
    .map((vlmId) => ({
      id: `${id}-${vlmId}`,
      vlmId,
      quantity: ((cartIndex * 2 + vlmId) % 4) + 1,
      position: ((cartIndex + vlmId * 2) % 6) + 1,
      status: 'pending'
    }))
    .sort((a, b) => ROUTE_ORDER.get(a.vlmId) - ROUTE_ORDER.get(b.vlmId));

  const operator = {
    id,
    name: String.fromCharCode(65 + ((id - 1) % 26)),
    cart,
    tasks,
    currentTaskIndex: 0,
    completedTasks: 0,
    load: cart.mode === 'putaway' ? tasks.length : 0,
    status: 'waiting',
    x: START_POINT.x,
    y: START_POINT.y + laneOffset,
    targetX: START_POINT.x,
    targetY: START_POINT.y + laneOffset,
    laneOffset,
    pickTimer: 0,
    scanTimer: 0
  };

  state.nextOperatorId += 1;
  state.nextCartIndex += 1;
  state.lastSpawnAt = state.time;
  state.operators.push(operator);
  for (const task of tasks) {
    reserveTask(state, operator, task);
  }
  addEvent(state, cart.mode === 'putaway' ? 'putawayStart' : 'start', { cartId: cart.id, count: tasks.length }, 'start', operator.id);
  return operator;
}

export function createSimulation() {
  const state = {
    time: 0,
    operators: [],
    vlms: Array.from({ length: 8 }, (_, id) => ({ id, ownerId: null, pickingOperatorId: null, queue: [] })),
    nextOperatorId: 1,
    nextCartIndex: 0,
    nextSpawnAtPick: TIMING.picksBetweenStarts,
    lastSpawnAt: 0,
    completedCarts: 0,
    completedPicks: 0,
    events: [],
    eventSequence: 0
  };
  spawnOperator(state);
  return state;
}

function setTaskTarget(operator, task) {
  const point = SERVICE_POINTS[task.vlmId];
  operator.targetX = point.x;
  operator.targetY = point.y + operator.laneOffset;
}

function beginExit(operator) {
  operator.status = 'exiting';
  operator.targetX = EXIT_POINT.x;
  operator.targetY = EXIT_POINT.y + operator.laneOffset;
}

function moveTowards(operator, distance) {
  const dx = operator.targetX - operator.x;
  const dy = operator.targetY - operator.y;
  const remaining = Math.hypot(dx, dy);
  if (remaining <= distance || remaining === 0) {
    operator.x = operator.targetX;
    operator.y = operator.targetY;
    return true;
  }
  operator.x += (dx / remaining) * distance;
  operator.y += (dy / remaining) * distance;
  return false;
}

function finishTask(state, operator) {
  const task = getCurrentTask(operator);
  if (!task || task.status !== 'reserved') {
    operator.status = 'waiting';
    return;
  }

  task.status = 'done';
  operator.completedTasks += 1;
  operator.load += operator.cart.mode === 'putaway' ? -1 : 1;
  operator.currentTaskIndex += 1;
  state.completedPicks += 1;
  addEvent(state, operator.cart.mode === 'putaway' ? 'putawayConfirm' : 'confirm', { cartId: operator.cart.id, vlmId: task.vlmId }, 'confirm', operator.id, task.vlmId);
  releaseVlm(state, task.vlmId);
  operator.pickTimer = 0;
  operator.scanTimer = 0;

  if (getCurrentTask(operator)) {
    operator.status = 'waiting';
  } else {
    beginExit(operator);
    addEvent(state, operator.cart.mode === 'putaway' ? 'putawayExit' : 'exit', { cartId: operator.cart.id }, 'exit', operator.id);
  }
}

function updateOperator(state, operator, dt) {
  const task = getCurrentTask(operator);

  if (operator.status === 'waiting') {
    if (!task) {
      beginExit(operator);
    } else if (task.status === 'reserved') {
      operator.status = 'walking';
      setTaskTarget(operator, task);
    }
    return;
  }

  if (operator.status === 'walking') {
    if (!task || task.status !== 'reserved') {
      operator.status = 'waiting';
      return;
    }
    if (moveTowards(operator, TIMING.walkSpeed * dt)) {
      operator.status = 'picking';
      operator.pickTimer = 0;
      state.vlms[task.vlmId].pickingOperatorId = operator.id;
      addEvent(state, operator.cart.mode === 'putaway' ? 'putawayPick' : 'pick', { cartId: operator.cart.id, vlmId: task.vlmId }, 'pick', operator.id, task.vlmId);
    }
    return;
  }

  if (operator.status === 'picking') {
    operator.pickTimer += dt;
    if (operator.pickTimer >= TIMING.pickDuration) {
      operator.status = 'scanning';
      operator.scanTimer = 0;
    }
    return;
  }

  if (operator.status === 'scanning') {
    operator.scanTimer += dt;
    if (operator.scanTimer >= TIMING.scanDuration) {
      finishTask(state, operator);
    }
    return;
  }

  if (operator.status === 'exiting' && moveTowards(operator, TIMING.walkSpeed * dt)) {
    operator.status = 'done';
    state.completedCarts += 1;
    addEvent(state, 'done', { cartId: operator.cart.id }, 'done', operator.id);
  }
}

function updateStep(state, dt) {
  state.time += dt;
  for (const operator of [...state.operators]) {
    updateOperator(state, operator, dt);
  }
  state.operators = state.operators.filter((operator) => operator.status !== 'done');

  if (
    state.completedPicks >= state.nextSpawnAtPick &&
    state.operators.length < TIMING.maxOperators &&
    state.time - state.lastSpawnAt >= TIMING.spawnGap
  ) {
    spawnOperator(state);
    state.nextSpawnAtPick += TIMING.picksBetweenStarts;
  }
}

export function updateSimulation(state, dt) {
  if (!Number.isFinite(dt) || dt <= 0) {
    return state;
  }
  const total = Math.min(dt, 0.5);
  const steps = Math.max(1, Math.ceil(total / 0.05));
  for (let index = 0; index < steps; index += 1) {
    updateStep(state, total / steps);
  }
  return state;
}
