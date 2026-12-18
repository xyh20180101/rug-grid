import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';

const out = 'artifacts/e2e-mobile';
await mkdir(out, { recursive: true });
const baseUrl = process.env.APP_URL ?? 'http://127.0.0.1:5173/';
const chromePath = process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const browser = await chromium.launch({
  executablePath: chromePath,
  headless: true,
});
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
  locale: 'zh-CN',
  acceptDownloads: true,
});
const page = await context.newPage();
const cdp = await context.newCDPSession(page);
const logs = [];
page.on('console', (msg) => {
  if (msg.type() === 'error' || msg.type() === 'warning') logs.push(`[${msg.type()}] ${msg.text()}`);
});
page.on('pageerror', (err) => logs.push(`[pageerror] ${err.message}`));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const undoSel = 'button[aria-label="撤销上一步"]';
const redoSel = 'button[aria-label="重做"]';

async function transform() {
  return page.evaluate(() => {
    const g = document.querySelector('.canvas-svg > g');
    const text = g?.getAttribute('transform') ?? '';
    const match = /translate\(([-\d.]+) ([-\d.]+)\) scale\(([-\d.]+)\)/.exec(text);
    const rect = document.querySelector('.canvas-svg')?.getBoundingClientRect();
    if (!match || !rect) return null;
    return {
      tx: Number(match[1]),
      ty: Number(match[2]),
      scale: Number(match[3]),
      left: rect.left,
      top: rect.top,
    };
  });
}

async function roomToClient(x, y) {
  const t = await transform();
  assert(t, 'canvas transform unavailable');
  return [t.left + t.tx + x * t.scale, t.top + t.ty + y * t.scale];
}

async function touch(type, points) {
  await cdp.send('Input.dispatchTouchEvent', {
    type,
    touchPoints: points.map(([x, y], index) => ({ x, y, id: index + 1, radiusX: 2, radiusY: 2 })),
  });
}

async function tapRoom(x, y) {
  const [clientX, clientY] = await roomToClient(x, y);
  await page.touchscreen.tap(clientX, clientY);
  await sleep(140);
}

async function dragTouch(from, to, steps = 10) {
  await touch('touchStart', [from]);
  for (let i = 1; i <= steps; i += 1) {
    const x = from[0] + ((to[0] - from[0]) * i) / steps;
    const y = from[1] + ((to[1] - from[1]) * i) / steps;
    await touch('touchMove', [[x, y]]);
    await sleep(18);
  }
  await touch('touchEnd', []);
  await sleep(180);
}

async function pinchAbout(mid, delta, steps = 8) {
  const a = [mid[0] - delta, mid[1]];
  const b = [mid[0] + delta, mid[1]];
  await touch('touchStart', [a, b]);
  for (let i = 1; i <= steps; i += 1) {
    const grow = delta * (1 + (i / steps) * 0.55);
    await touch('touchMove', [
      [mid[0] - grow, mid[1] - grow * 0.1],
      [mid[0] + grow, mid[1] + grow * 0.1],
    ]);
    await sleep(20);
  }
  await touch('touchEnd', []);
  await sleep(220);
}

async function pathCountWithFill(needle) {
  return page.evaluate(
    (value) =>
      [...document.querySelectorAll('.canvas-svg path')].filter((p) =>
        (p.getAttribute('fill') ?? '').includes(value),
      ).length,
    needle,
  );
}

async function closeSheet() {
  const close = page.locator('.bottom-sheet__head .icon-button');
  if (await close.count()) {
    await close.click();
    await sleep(240);
  }
}

async function tool(name) {
  await page.locator('.canvas-tool').filter({ hasText: name }).first().click();
  await sleep(180);
}

async function toastHas(text) {
  await page.locator('.toast__message').filter({ hasText: text }).last().waitFor({ timeout: 6000 });
}

await page.goto(baseUrl, { waitUntil: 'networkidle' });
await page.waitForTimeout(600);
await page.locator('.project-tile__preview').first().click();
await page.waitForSelector('.canvas-stage');
await page.waitForTimeout(700);
const initialTransform = await transform();
assert(initialTransform);
assert.equal(await page.locator(undoSel).isDisabled(), true, 'fresh design should have no undo');
const initialDeepTeal = await pathCountWithFill('deep-teal-weave-0');
assert(initialDeepTeal > 20, 'showcase should render teal woven edge fragments');

// --- Gesture separation: two-finger pinch must zoom and roll back the first-finger mark.
const mid = await roomToClient(140, 120);
await pinchAbout(mid, 34);
const afterPinch = await transform();
assert(afterPinch);
assert(afterPinch.scale > initialTransform.scale * 1.18, `pinch should zoom: ${initialTransform.scale} -> ${afterPinch.scale}`);
assert.equal(await page.locator(undoSel).isDisabled(), true, 'pinch must not create an undo entry');
assert.equal(await pathCountWithFill('deep-teal-weave-0'), initialDeepTeal, 'pinch must not change materials');
await page.screenshot({ path: `${out}/01-pinched.png` });
await page.locator('.canvas-zoom__fit').click();
await sleep(220);
const resetTransform = await transform();
assert(Math.abs(resetTransform.scale - initialTransform.scale) < 0.02, 'fit button should reset scale');
assert(Math.abs(resetTransform.tx - initialTransform.tx) < 0.8, 'fit button should reset translation');
console.log('PASS pinch zoom + stroke rollback + reset');

// --- Select a triangle region without changing it, then fill it through the material sheet.
await tool('选择区域');
await tapRoom(43.5, 46);
assert((await page.locator('.canvas-svg path[stroke="#F5B63F"]').count()) >= 1, 'selection ring should appear');
await page.locator('.mobile-toolbar__button').nth(0).click();
await page.waitForSelector('.bottom-sheet');
assert.equal(await page.locator('.active-material__fill').isDisabled(), false, 'fill button should enable with selection');
await page.locator('.color-swatch[aria-label^="辣椒红"]').click();
await page.locator('.texture-card').filter({ hasText: '粗条纹' }).click();
await page.locator('.direction-button').filter({ hasText: /^90°$/ }).click();
await page.locator('.active-material__fill').click();
await toastHas('已填入 辣椒红 · 粗条纹 90°');
await closeSheet();
assert((await pathCountWithFill('paprika-thickStripe-90')) >= 1, 'filled triangle uses chosen material + direction');
await page.screenshot({ path: `${out}/02-filled-triangle.png` });
assert.equal(await page.locator(undoSel).isDisabled(), false, 'fill should be undoable');
await page.locator(undoSel).click();
await sleep(160);
assert.equal(await pathCountWithFill('paprika-thickStripe-90'), 0, 'undo should remove fill');
await page.locator(redoSel).click();
await sleep(160);
assert((await pathCountWithFill('paprika-thickStripe-90')) >= 1, 'redo should restore fill');
console.log('PASS select region, material + texture + direction, fill, undo/redo');

// --- Drag with the brush; all visited regions collapse into one undo step.
await tool('画笔');
const beforeDrag = await pathCountWithFill('paprika-thickStripe-90');
const dragFrom = await roomToClient(58, 32.5);
const dragTo = await roomToClient(132, 32.5);
await dragTouch(dragFrom, dragTo, 14);
const afterDrag = await pathCountWithFill('paprika-thickStripe-90');
assert(afterDrag > beforeDrag + 1, `brush drag should paint multiple regions: ${beforeDrag} -> ${afterDrag}`);
await page.screenshot({ path: `${out}/03-brush-drag.png` });
await page.locator(undoSel).click();
await sleep(180);
assert.equal(await pathCountWithFill('paprika-thickStripe-90'), beforeDrag, 'one undo should revert the whole drag stroke');
await page.locator(redoSel).click();
await sleep(160);
assert.equal(await pathCountWithFill('paprika-thickStripe-90'), afterDrag, 'redo restores drag stroke');
await page.locator(undoSel).click();
await sleep(160);
console.log('PASS touch drag brush, one-step undo/redo');

// --- Select a standard cell, quarter it, then give one quarter a different material.
await tool('选择区域');
await tapRoom(75, 32.5); // cell 1,0 — full checker cell
await page.locator('.mobile-toolbar__button').nth(1).click();
await page.waitForSelector('.pattern-grid');
await page.locator('.pattern-card').filter({ hasText: '四等分' }).click();
await toastHas('已改为「四等分」');
assert.equal(await page.locator('.pattern-card.is-active').innerText().then((t) => t.includes('四等分')), true);
await page.screenshot({ path: `${out}/04-cut-quarters.png` });
await page.locator('.mobile-toolbar__button').nth(0).click();
await page.locator('.color-swatch[aria-label^="钴蓝"]').click();
await page.locator('.texture-card').filter({ hasText: '颗粒纹' }).click();
await page.locator('.active-material__fill').click();
await toastHas('已填入 钴蓝 · 颗粒纹');
await closeSheet();
assert((await pathCountWithFill('cobalt-grain-0')) >= 1, 'selected quarter should use cobalt bouclé');
await page.screenshot({ path: `${out}/05-quarter-filled.png` });
console.log('PASS cut pattern, rotation partition, independent region material');

// --- Template + palette application and undo.
await page.locator('.mobile-toolbar__button').nth(2).click();
await page.waitForSelector('.bottom-sheet');
await page.locator('.palette-chip').filter({ hasText: '潮汐' }).click();
await page.locator('.template-card__main').filter({ hasText: '风车拼花' }).click();
await toastHas('已应用「风车拼花」');
await closeSheet();
await page.screenshot({ path: `${out}/06-template-pinwheel.png` });
await page.locator(undoSel).click();
await sleep(250);
assert((await pathCountWithFill('cobalt-grain-0')) >= 1, 'undo of template should restore edited design');
console.log('PASS template palette replacement + undo restores design');

// --- 3D preview: real WebGL, presets, wall toggle, touch orbit, screenshot export.
await page.locator('.view-switch__tab').nth(1).click();
await page.waitForSelector('.three-canvas');
await sleep(1700);
assert((await page.locator('.three-canvas').count()) === 1, '3D canvas should exist');
const threeSize = await page.locator('.three-canvas').evaluate((el) => ({ w: el.width, h: el.height }));
assert(threeSize.w > 300 && threeSize.h > 300, `3D canvas should be rendered at size: ${JSON.stringify(threeSize)}`);
await page.screenshot({ path: `${out}/07-3d-oblique.png` });
await page.locator('.three-tools .floor-toggle').tap();
const floorSlider = page.getByRole('slider', { name: '地板纹理尺寸' });
assert.equal(await floorSlider.inputValue(), '100');
const sliderBox = await floorSlider.boundingBox();
await dragTouch([sliderBox.x + sliderBox.width * 0.28, sliderBox.y + sliderBox.height / 2],
  [sliderBox.x + sliderBox.width * 0.75, sliderBox.y + sliderBox.height / 2]);
assert(Number(await floorSlider.inputValue()) > 200);
await page.screenshot({ path: `${out}/07-floor-settings.png` });
await page.locator('.floor-picker__head .icon-button').tap();
await page.locator(undoSel).tap();
await page.locator('.three-tools .floor-toggle').tap();
assert.equal(await floorSlider.inputValue(), '100', 'one undo restores scale after touch drag');
await page.locator('.floor-picker__head .icon-button').tap();
const shotA = await page.screenshot();
const canvasBox = await page.locator('.three-canvas').boundingBox();
assert(canvasBox);
const cx = canvasBox.x + canvasBox.width * 0.55;
const cy = canvasBox.y + canvasBox.height * 0.5;
await dragTouch([cx - 40, cy], [cx + 45, cy - 25], 12);
const shotB = await page.screenshot();
assert.notEqual(createHash('sha1').update(shotA).digest('hex'), createHash('sha1').update(shotB).digest('hex'), 'one-finger orbit should change 3D frame');
await page.locator('.three-tool').filter({ hasText: '顶视' }).click();
await sleep(450);
await page.screenshot({ path: `${out}/08-3d-top.png` });
await page.locator('.three-tool').filter({ hasText: '隐藏墙' }).click();
await sleep(400);
await page.screenshot({ path: `${out}/09-3d-top-nowalls.png` });
await page.locator('.three-tool').filter({ hasText: '重置' }).click();
await sleep(350);
const [shotDownload] = await Promise.all([
  page.waitForEvent('download', { timeout: 15000 }),
  page.locator('.three-tool--accent').click(),
]);
await shotDownload.saveAs(`${out}/3d-screenshot.png`);
console.log('PASS 3D orbit, top view, walls, reset, screenshot', shotDownload.suggestedFilename());

// --- Purchasing: totals, loss reserve, packing diagrams, CSV.
await page.locator('.view-switch__tab').nth(2).click();
await page.waitForSelector('.purchase-hero');
await page.waitForFunction(() => document.querySelectorAll('.purchase-group').length > 0 && !document.querySelector('.purchase-updating'));
await sleep(250);
const recommendedBefore = Number(await page.locator('.purchase-hero__count strong').innerText());
assert(recommendedBefore > 0, 'recommended purchase count should be positive');
const metricsText = await page.locator('.purchase-metrics').innerText();
assert(metricsText.includes('不考虑复用') && metricsText.includes('材料利用率'));
await page.screenshot({ path: `${out}/10-purchase.png` });
const firstGroup = page.locator('.purchase-group').first();
assert.equal(await firstGroup.locator('.purchase-group__toggle').getAttribute('aria-expanded'), 'false');
await firstGroup.locator('.purchase-group__toggle').click();
assert.equal(await firstGroup.locator('.purchase-group__toggle').getAttribute('aria-expanded'), 'true');
assert((await firstGroup.locator('.packing-tile').count()) >= 1, 'packing diagrams should be visible');
await firstGroup.scrollIntoViewIfNeeded();
await sleep(300);
await page.screenshot({ path: `${out}/11-packing.png` });
const [csvDownload] = await Promise.all([
  page.waitForEvent('download', { timeout: 15000 }),
  page.getByRole('button', { name: /导出采购清单 CSV/ }).click(),
]);
await csvDownload.saveAs(`${out}/purchase.csv`);
const csv = await readFile(`${out}/purchase.csv`, 'utf8');
assert(csv.includes('颜色,色值,纹理'), 'CSV should use BOM + Chinese headers');
assert(csv.includes('合计'));
assert.equal(csv.trim().split(/\r?\n/).length, (await page.locator('.purchase-group').count()) + 2);

await page.locator('.loss-control .stepper__button').last().click();
await sleep(220);
const recommendedAfter = Number(await page.locator('.purchase-hero__count strong').innerText());
assert(recommendedAfter >= recommendedBefore, 'raising loss reserve should not reduce suggested quantity');
assert((await page.locator('.loss-control .stepper__value').innerText()).includes('6%'));
console.log('PASS purchase summary, packing, CSV, loss stepper', { recommendedBefore, recommendedAfter });

// --- Rename, autosave, reload and reopen: IndexedDB persistence.
await page.locator('.view-switch__tab').nth(0).click();
await page.waitForSelector('.canvas-stage');
await sleep(250);
await page.locator('.topbar .icon-button[aria-label="更多操作"]').click();
await page.locator('.overflow-menu button').filter({ hasText: '重命名项目' }).click();
await page.locator('.modal input[data-autofocus]').fill('拱廊客厅 · 验收');
await page.locator('.modal button[type="submit"]').click();
await toastHas('项目已重命名');
await sleep(950);
assert.equal(await page.locator('.project-title__name').innerText(), '拱廊客厅 · 验收');
await page.reload({ waitUntil: 'networkidle' });
await sleep(600);
assert((await page.locator('.project-tile__title').first().innerText()).includes('拱廊客厅 · 验收'), 'renamed project should persist after reload');
await page.locator('.project-tile__preview').first().click();
await page.waitForSelector('.canvas-stage');
await sleep(600);
assert((await pathCountWithFill('cobalt-grain-0')) >= 1, 'edited quarter material should persist after refresh');
assert((await pathCountWithFill('paprika-thickStripe-90')) >= 1, 'painted triangle material should persist after refresh');
await page.screenshot({ path: `${out}/12-after-reload.png` });
console.log('PASS rename + autosave + IndexedDB reload');

assert.deepEqual(logs, [], `browser console should stay clean: ${logs.join('\n')}`);
console.log('ALL MOBILE E2E CHECKS PASSED');
await browser.close();
