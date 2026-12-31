import { TIMING, VLM_POSITIONS } from './simulation.js';

function getVlmArticlePoint(vlmId) {
  const position = VLM_POSITIONS[vlmId];
  return { x: position.x, y: position.y + 7 };
}

export function getArticleMotion(operator, task) {
  if (operator.status !== 'picking' || !task) {
    return null;
  }

  const progress = Math.min(Math.max(operator.pickTimer / TIMING.pickDuration, 0), 1);
  const eased = progress * progress * (3 - 2 * progress);
  const arc = Math.sin(Math.PI * eased);
  const vlmPoint = getVlmArticlePoint(task.vlmId);
  const cartPoint = { x: operator.x, y: operator.y };
  const fromVlm = operator.cart.mode !== 'putaway';
  const source = fromVlm ? vlmPoint : cartPoint;
  const target = fromVlm ? cartPoint : vlmPoint;

  return {
    x: source.x + (target.x - source.x) * eased,
    y: source.y + (target.y - source.y) * eased + arc * 3,
    opacity: Math.min(1, progress * 6, (1 - progress) * 6),
    rotation: arc * 12,
    color: operator.cart.color,
    mode: operator.cart.mode,
    progress
  };
}
