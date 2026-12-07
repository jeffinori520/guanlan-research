import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { patchVelaSource } from '../build/vela-patches.mjs';
import { zoomCoefficient } from '../prototype/interaction-settings.js';

const chunk = new URL('../node_modules/@luxalgo/vela/dist/chunk-TE7NAILP.js', import.meta.url);
const patched = patchVelaSource(await readFile(chunk, 'utf8'));
const K = Math.log1p(0.116) / 100;

// Evaluate the patched InputController wheel handler with simple stand-ins for its helpers.
function wheelHarness({ animated = true, zoomK = K } = {}) {
  const start = patched.indexOf('    this.onWheel = (e) => {');
  const end = patched.indexOf('\n    };', start);
  const body = patched.slice(start, end).replace('this.onWheel = (e) => {', '');
  const make = new Function('WHEEL_PRICE_DRAG_PX', 'WHEEL_ZOOM_K', 'wheelPanDelta', 'wheelPanRightOffset', 'wheelZoomAnchor', 'clampBarSpacing', `return function(e){${body}}`);
  const chart = { barSpacing: 10, target: 10, rightOffset: 5, zooms: [], pans: [] };
  const input = {
    guanlanWheelZoomK: zoomK, rightEdgeZoom: false,
    local: e => ({ x: e.x ?? 100, y: 50 }), regionAt: () => 'data',
    deps: {
      drawingsClearTransient() {},
      getCoords: () => ({ getViewport: () => ({ barSpacing: chart.barSpacing, rightOffset: chart.rightOffset }), pxPerBar: () => chart.barSpacing }),
      zoomTarget: () => chart.target,
      apply: vp => chart.pans.push(vp),
      // With smooth zoom the visible spacing lags behind the target until the animation settles.
      zoomTo: target => { chart.zooms.push(target); chart.target = Math.min(48, target); if (!animated) chart.barSpacing = chart.target; },
    },
  };
  const onWheel = make(0.2, 4e-3, (dx, dy, shift) => Math.abs(dx) > Math.abs(dy) ? dx : shift ? dy : null, (ro, d, bs) => ro + d / bs, (c, x) => ({ logical: x, x }), s => Math.max(0.5, Math.min(1000, s))).bind(input);
  const wheel = e => onWheel({ preventDefault() {}, deltaX: 0, deltaMode: 0, shiftKey: false, ctrlKey: false, metaKey: false, ...e });
  return { chart, wheel };
}

test('rapid wheel notches during smooth zoom accumulate like separate notches', () => {
  const { chart, wheel } = wheelHarness();
  for (let i = 0; i < 5; i++) wheel({ deltaY: -100 });
  assert.ok(Math.abs(chart.target - 10 * Math.pow(1.116, 5)) < 1e-9, `got ${chart.target}`);
});

test('line-mode wheels (Firefox) zoom by the same notch amount as pixel-mode wheels', () => {
  const { chart, wheel } = wheelHarness({ animated: false });
  wheel({ deltaY: -3, deltaMode: 1 });
  assert.ok(Math.abs(chart.barSpacing - 10 * Math.exp(96 * K)) < 1e-9, `got ${chart.barSpacing}`);
});

test('one wheel event never zooms more than one standard notch', () => {
  const { chart, wheel } = wheelHarness({ animated: false });
  wheel({ deltaY: -360 });
  assert.ok(Math.abs(chart.barSpacing - 11.16) < 1e-9, `got ${chart.barSpacing}`);
  wheel({ deltaY: 360 });
  assert.ok(Math.abs(chart.barSpacing - 10) < 1e-9, `got ${chart.barSpacing}`);
});

test('zoom-out after hitting the maximum spacing responds on the first notch', () => {
  const { chart, wheel } = wheelHarness({ animated: false });
  for (let i = 0; i < 30; i++) wheel({ deltaY: -100 });
  assert.equal(chart.barSpacing, 48);
  wheel({ deltaY: 100 });
  assert.ok(chart.barSpacing < 48, `still ${chart.barSpacing}`);
});

test('horizontal trackpad swipes pan instead of zooming', () => {
  const { chart, wheel } = wheelHarness();
  wheel({ deltaX: 40, deltaY: 3 });
  assert.equal(chart.zooms.length, 0);
  assert.equal(chart.pans.length, 1);
});

test('the zoom-step setting (5%–25%) still sets how far each wheel notch zooms', () => {
  for (const step of [5, 11.6, 25]) {
    const { chart, wheel } = wheelHarness({ animated: false, zoomK: zoomCoefficient(step) });
    wheel({ deltaY: -100 });
    assert.ok(Math.abs(chart.barSpacing - 10 * (1 + step / 100)) < 1e-9, `step ${step}: got ${chart.barSpacing}`);
    wheel({ deltaY: 100 });
    assert.ok(Math.abs(chart.barSpacing - 10) < 1e-9, `step ${step}: zoom-out did not return, got ${chart.barSpacing}`);
  }
});
