import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CART_TYPES,
  EXIT_POINT,
  ROUTE,
  START_POINT,
  TIMING,
  createSimulation,
  getDisplayTask,
  spawnOperator,
  updateSimulation,
  vlmLabel
} from '../simulation.js';

function assertInvariants(state) {
  assert.ok(state.operators.length <= TIMING.maxOperators);
  for (const vlm of state.vlms) {
    if (vlm.ownerId === null) {
      assert.equal(vlm.pickingOperatorId, null);
      continue;
    }
    const { operator, task } = getDisplayTask(state, vlm.id);
    assert.ok(operator, `VLM ${vlmLabel(vlm.id)} heeft een geldige owner`);
    assert.ok(task, `VLM ${vlmLabel(vlm.id)} heeft een gereserveerde taak`);
    assert.equal(task.status, 'reserved');
    if (vlm.pickingOperatorId !== null) {
      assert.equal(vlm.pickingOperatorId, operator.id);
    }
  }
  for (const operator of state.operators) {
    assert.ok(Number.isFinite(operator.x));
    assert.ok(Number.isFinite(operator.y));
    assert.equal(operator.tasks.filter((task) => task.status === 'done').length, operator.completedTasks);
    const expectedLoad = operator.cart.mode === 'putaway' ? operator.tasks.length - operator.completedTasks : operator.completedTasks;
    assert.equal(operator.load, expectedLoad);
    if (operator.status === 'exiting') {
      assert.equal(operator.targetX, EXIT_POINT.x);
      assert.ok(operator.targetX < START_POINT.x);
    }
  }
}

test('de start reserveert alleen VLMs met een pick voor de eerste kar', () => {
  const state = createSimulation();
  const operator = state.operators[0];

  assert.equal(state.vlms.length, 8);
  assert.equal(state.operators.length, 1);
  assert.equal(operator.cart.id, CART_TYPES[0].id);
  assert.equal(operator.tasks.length, 5);
  assert.deepEqual(operator.tasks.map((task) => task.vlmId), [...operator.tasks.map((task) => task.vlmId)].sort((a, b) => ROUTE.indexOf(a) - ROUTE.indexOf(b)));

  for (const vlm of state.vlms) {
    const hasTask = operator.tasks.some((task) => task.vlmId === vlm.id);
    assert.equal(vlm.ownerId === operator.id, hasTask);
  }
  assertInvariants(state);
});

test('een bezette VLM houdt de taak van een volgende kar tegen tot bevestiging', () => {
  const state = createSimulation();
  const first = state.operators[0];
  const second = spawnOperator(state);
  const sharedVlmId = first.tasks[0].vlmId;
  const waitingTask = second.tasks.find((task) => task.vlmId === sharedVlmId);

  assert.ok(waitingTask);
  assert.equal(waitingTask.status, 'pending');
  assert.equal(state.vlms[sharedVlmId].ownerId, first.id);
  assert.equal(state.vlms[sharedVlmId].queue.length, 1);

  for (let index = 0; index < 200 && first.completedTasks === 0; index += 1) {
    updateSimulation(state, 0.05);
  }
  assert.ok(first.completedTasks >= 1);
  assert.equal(waitingTask.status, 'reserved');
  assert.equal(state.vlms[sharedVlmId].ownerId, second.id);
  assertInvariants(state);
});

test('operators starten gespreid en vijf karkleuren zijn tegelijk zichtbaar', () => {
  const state = createSimulation();
  let maximumOperators = 0;
  let maximumColors = 0;

  for (let index = 0; index < 1600; index += 1) {
    updateSimulation(state, 0.05);
    maximumOperators = Math.max(maximumOperators, state.operators.length);
    maximumColors = Math.max(maximumColors, new Set(state.operators.map((operator) => operator.cart.id)).size);
    assertInvariants(state);
  }

  assert.ok(maximumOperators >= 5);
  assert.ok(maximumColors >= 5);
  assert.ok(state.nextOperatorId > 5);
});

test('de vijfde putawaykar start volgeladen en wordt per taak leger', () => {
  const state = createSimulation();
  let sawPutaway = false;
  let sawFullPutaway = false;
  let sawEmptyPutawayExit = false;
  let sawPutawayEvent = false;

  assert.equal(CART_TYPES.length, 5);
  assert.equal(CART_TYPES.filter((cart) => cart.mode === 'pick').length, 4);
  assert.equal(CART_TYPES.filter((cart) => cart.mode === 'putaway').length, 1);

  for (let index = 0; index < 4000; index += 1) {
    updateSimulation(state, 0.05);
    for (const operator of state.operators) {
      if (operator.cart.mode !== 'putaway') {
        continue;
      }
      sawPutaway = true;
      sawFullPutaway ||= operator.completedTasks === 0 && operator.load === operator.tasks.length;
      sawEmptyPutawayExit ||= operator.status === 'exiting' && operator.load === 0;
    }
    sawPutawayEvent ||= state.events.some((event) => event.messageKey === 'putawayPick');
    assertInvariants(state);
  }

  assert.ok(sawPutaway);
  assert.ok(sawFullPutaway);
  assert.ok(sawEmptyPutawayExit);
  assert.ok(sawPutawayEvent);
});

test('de simulatie blijft oneindig nieuwe karren aanvoeren en links afvoeren', () => {
  const state = createSimulation();
  let sawExit = false;

  assert.ok(EXIT_POINT.x < 0);
  assert.ok(EXIT_POINT.x < START_POINT.x);

  for (let index = 0; index < 3600; index += 1) {
    updateSimulation(state, 0.05);
    sawExit ||= state.events.some((event) => event.type === 'exit');
    assertInvariants(state);
  }

  assert.ok(state.completedPicks > 20);
  assert.ok(state.completedCarts >= 4);
  assert.ok(state.nextOperatorId > 6);
  assert.ok(state.operators.length > 0);
  assert.ok(sawExit);
  assertInvariants(state);
});

test('ongeldige tijdstappen veranderen de simulatie niet', () => {
  const state = createSimulation();
  const before = structuredClone(state);
  updateSimulation(state, 0);
  updateSimulation(state, -1);
  updateSimulation(state, Number.NaN);
  assert.deepEqual(state, before);
});
