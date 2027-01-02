import { test } from 'node:test';
import assert from 'node:assert/strict';
import { start, visit, umbrella, advance } from './walk.mjs';

function frames(state, count) {
  for (let i = 0; i < count; i++) {
    advance(state, 1 / 60, 6, 25 / 24, 40 / 24);
    assert.ok(state.point >= 1 && state.point <= 10);
    assert.ok(state.shade >= 0 && state.shade <= 2);
  }
}

test('六秒走完全程，經過草叢，可以中途轉向', () => {
  const state = start();
  visit(state, 10);
  frames(state, 240);
  assert.ok(Math.abs(state.point - 7) < 1e-8);
  frames(state, 121);
  assert.equal(state.point, 10);
  visit(state, 1);
  frames(state, 180);
  assert.ok(Math.abs(state.point - 5.5) < 1e-8);
  visit(state, 6);
  frames(state, 21);
  assert.equal(state.point, 6);
});

test('收進傘筒和重新裝回都不打斷休息', () => {
  const state = start();
  visit(state, 10);
  frames(state, 370);
  for (const target of [2, 1, 0, 2, 0]) {
    umbrella(state, target);
    for (let i = 0; i < 180; i++) {
      frames(state, 1);
      assert.equal(state.point, 10);
      assert.equal(state.destination, 10);
    }
    assert.equal(state.shade, target);
  }
});

test('傘留在筒內，仍可往返、撥草和上台', () => {
  const state = start();
  umbrella(state, 2);
  frames(state, 180);
  for (const destination of [7, 10, 1, 10]) {
    visit(state, destination);
    frames(state, 370);
    assert.deepEqual(state, { point: destination, destination, shade: 2, target: 2 });
  }
});

test('同時上台和入筒，中途裝回再反向操作', () => {
  const state = start();
  visit(state, 10);
  frames(state, 245);
  umbrella(state, 2);
  frames(state, 95);
  assert.ok(state.shade > 1 && state.shade < 2);
  assert.ok(state.point > 9);
  const current = state.shade;
  umbrella(state, 0);
  assert.equal(state.shade, current);
  frames(state, 20);
  assert.ok(state.shade < current);
  umbrella(state, 2);
  frames(state, 120);
  assert.deepEqual(state, { point: 10, destination: 10, shade: 2, target: 2 });
});
