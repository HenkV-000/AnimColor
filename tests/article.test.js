import test from 'node:test';
import assert from 'node:assert/strict';
import { getArticleMotion } from '../article.js';
import { TIMING } from '../simulation.js';

function createOperator(mode, pickTimer, y = 41) {
  return {
    status: 'picking',
    pickTimer,
    x: 17,
    y,
    cart: { mode, color: '#ffffff' }
  };
}

function assertClose(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} is niet ${expected}`);
}

test('een artikel is alleen zichtbaar tijdens de pickactie', () => {
  const operator = createOperator('pick', 0);
  operator.status = 'walking';
  assert.equal(getArticleMotion(operator, { vlmId: 0 }), null);
  assert.equal(getArticleMotion(createOperator('pick', 0), null), null);
});

test('een pickartikel beweegt van de werkopening naar de kar', () => {
  const task = { vlmId: 0 };
  const start = getArticleMotion(createOperator('pick', 0), task);
  const middle = getArticleMotion(createOperator('pick', TIMING.pickDuration / 2), task);
  const end = getArticleMotion(createOperator('pick', TIMING.pickDuration), task);

  assertClose(start.x, 17);
  assertClose(start.y, 26);
  assertClose(middle.x, 17);
  assertClose(middle.y, 36.5);
  assertClose(middle.opacity, 1);
  assertClose(end.x, 17);
  assertClose(end.y, 41);
  assertClose(end.opacity, 0);
});

test('een putaway-artikel beweegt van de kar naar de werkopening', () => {
  const task = { vlmId: 0 };
  const start = getArticleMotion(createOperator('putaway', 0), task);
  const end = getArticleMotion(createOperator('putaway', TIMING.pickDuration), task);

  assertClose(start.x, 17);
  assertClose(start.y, 41);
  assertClose(end.x, 17);
  assertClose(end.y, 26);
  assert.equal(start.mode, 'putaway');
});

test('ook bij de onderrij komt het artikel uit het onderste werkvak', () => {
  const task = { vlmId: 4 };
  const pickStart = getArticleMotion(createOperator('pick', 0, 59), task);
  const putawayEnd = getArticleMotion(createOperator('putaway', TIMING.pickDuration, 59), task);

  assertClose(pickStart.y, 88);
  assertClose(putawayEnd.y, 88);
});
