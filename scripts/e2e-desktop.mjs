import assert from 'node:assert/strict';
import { mkdir, readFile, stat } from 'node:fs/promises';
import { chromium } from 'playwright-core';

const out = 'artifacts/e2e-desktop';
await mkdir(out, { recursive: true });
const baseUrl = process.env.APP_URL ?? 'http://127.0.0.1:5173/';
const chromePath = process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const browser = await chromium.launch({
  executablePath: chromePath,
  headless: true,
});
const context = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  deviceScaleFactor: 1,
  locale: 'zh-CN',
  acceptDownloads: true,
});
const page = await context.newPage();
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
    const match = /translate\(([-\d.]+) ([-\d.]+)\) scale\(([-\d.]+)\)/.exec(g?.getAttribute('transform') ?? '');
    const rect = document.querySelector('.canvas-svg')?.getBoundingClientRect();
    if (!match || !rect) return null;
    return { tx: Number(match[1]), ty: Number(match[2]), scale: Number(match[3]), left: rect.left, top: rect.top };
  });
}
async function roomToClient(x, y) {
  const t = await transform();
  assert(t);
  return [t.left + t.tx + x * t.scale, t.top + t.ty + y * t.scale];
}
async function clickRoom(x, y) {
  const [cx, cy] = await roomToClient(x, y);
  await page.mouse.click(cx, cy);
  await sleep(150);
}
async function sideTab(name) {
  await page.locator('.side-tab').filter({ hasText: name }).click();
  await sleep(180);
}
async function tool(name) {
  await page.locator('.canvas-tool').filter({ hasText: name }).first().click();
  await sleep(180);
}
async function pickColor(name) {
  await page.locator('.color-swatch[aria-label^="' + name + '"]').click();
}
async function texture(name) {
  await page.locator('.texture-card').filter({ hasText: name }).click();
}
async function fillSelected() {
  await page.locator('.active-material__fill').click();
  await sleep(200);
}
async function toastHas(text) {
  await page.locator('.toast__message').filter({ hasText: text }).last().waitFor({ timeout: 6000 });
}
async function pathCountWithFill(needle) {
  return page.evaluate(
    (v) => [...document.querySelectorAll('.canvas-svg :not(defs) > path, .canvas-svg g > g > path')].filter((p) => (p.getAttribute('fill') ?? '').includes(v)).length,
    needle,
  );
}
async function allCanvasFills(needle) {
  return page.evaluate((v) => [...document.querySelectorAll('.canvas-svg path')].filter((p) => (p.getAttribute('fill') ?? '').includes(v)).length, needle);
}

await page.goto(baseUrl, { waitUntil: 'networkidle' });
await page.waitForTimeout(500);
await page.locator('.project-tile__preview').first().click();
await page.waitForSelector('.canvas-stage');
await page.waitForTimeout(500);

// --- Select a full cell, cut it into diagonal triangles, rotate the cut, fill both halves independently.
await tool('选择区域');
await clickRoom(165, 122.5); // cell 3,2, ring full cell
await sideTab('裁切');
await page.locator('.pattern-card').filter({ hasText: '对角三角' }).click();
await toastHas('已改为「对角三角」');
await page.locator('.rotate-control').filter({ hasText: '裁切方向' }).locator('button').filter({ hasText: '+90°' }).click();
await sleep(200);
await page.screenshot({ path: `${out}/01-cut-selected.png` });
assert((await page.locator('.selected-cell-card__state').innerText()).includes('对角三角'));
assert((await page.locator('.selected-cell-card__state').innerText()).includes('90°'));
await sideTab('材质');
await pickColor('祖母绿');
await texture('细条纹');
await page.locator('.direction-button').filter({ hasText: /^90°$/ }).click();
await fillSelected();
await toastHas('已填入 祖母绿 · 细条纹 90°');
assert((await allCanvasFills('emerald-fineStripe-90')) >= 1, 'first triangle should show emerald pinstripe 90');
// Select the other triangle in the same cell; it should still carry the old sage material.
await tool('选择区域');
await clickRoom(153.7, 136); // bottom-left triangle
await sideTab('材质');
await pickColor('陶土');
await texture('短绒');
await fillSelected();
await toastHas('已填入 陶土 · 短绒');
assert((await allCanvasFills('terracotta-shortPile-0')) >= 1);
await page.screenshot({ path: `${out}/02-two-materials-one-cell.png` });
console.log('PASS desktop cut + rotation + two independent triangle materials');

// --- Rotate texture of selected directional region and cut rotate with undo.
await tool('选择区域');
await clickRoom(176.5, 111); // top-right triangle (emerald pinstripe)
await sideTab('裁切');
await page.locator('.rotate-control').filter({ hasText: '纹理方向' }).locator('button').filter({ hasText: '纹理 +90°' }).click();
await sleep(220);
assert((await allCanvasFills('emerald-fineStripe-180')) >= 1, 'texture rotation should move 90° -> 180°');
await page.locator(undoSel).click();
await sleep(180);
assert((await allCanvasFills('emerald-fineStripe-90')) >= 1, 'undo texture rotation');
const stateBeforeCutRotate = await page.locator('.selected-cell-card__state').innerText();
await page.locator('.rotate-control').filter({ hasText: '裁切方向' }).locator('button').filter({ hasText: '+90°' }).click();
await sleep(180);
const stateAfterCutRotate = await page.locator('.selected-cell-card__state').innerText();
assert.notEqual(stateAfterCutRotate, stateBeforeCutRotate, 'cut rotation should change layout angle');
await page.locator(undoSel).click();
await sleep(180);
console.log('PASS rotate selected texture + rotate cut with undo');

// --- Build and modify a new blank project via templates; test fill, replace, eyedropper, eraser on full cells.
await page.locator('.topbar__back').click();
await page.waitForSelector('.project-grid');
await sleep(450);
await page.locator('.hub-header__actions .button--primary').click();
await page.waitForSelector('.canvas-stage');
await sleep(500);
assert((await page.locator('.project-title__name').innerText()).includes('未命名项目 1'));
assert.equal(await allCanvasFills('-empty'), 48, 'blank project starts empty');
await tool('选择区域');
await clickRoom(140, 100);
await sideTab('裁切');
await page.locator('.pattern-card').filter({ hasText: '四分之一圆' }).click();
assert.equal(await allCanvasFills('-empty'), 49);
await sideTab('材质');
await fillSelected();
assert.equal(await allCanvasFills('linen-shortPile-0'), 1);
assert.equal(await allCanvasFills('-empty'), 48);
const sector = page.locator('.canvas-svg path[fill*="linen-shortPile-0"]');
assert.equal(await sector.getAttribute('d'), 'M120 80 L160 80 A40 40 0 0 1 120 120 Z');
await page.screenshot({ path: `${out}/02-arc.png` });
await pickColor('祖母绿');
await tool('平移画布');
async function shortcut(key, message) {
  await page.keyboard.press(key);
  await toastHas(message);
  assert.equal(await page.locator('.canvas-tool.is-active').getAttribute('data-tool'), 'pan');
}
await shortcut('Control+c', '已复制 亚麻白');
assert.equal(await page.locator('.active-material__name').innerText(), '亚麻白');
await shortcut('Control+x', '已剪切');
assert.equal(await allCanvasFills('-empty'), 49);
await shortcut('Control+v', '已粘贴');
assert.equal(await sector.count(), 1);
await shortcut('Delete', '已删除所选材质');
assert.equal(await sector.count(), 0);
await page.keyboard.press('Control+z');
assert.equal(await sector.count(), 1);
await shortcut('Control+a', '已全选 49');
await shortcut('Control+x', '已剪切 全图');
assert.equal(await allCanvasFills('-empty'), 49);
await shortcut('Control+v', '已粘贴');
assert.equal(await sector.count(), 1);
await shortcut('Delete', '已删除所选材质');
assert.equal(await allCanvasFills('-empty'), 49);
await page.keyboard.press('Control+z');
await shortcut('Escape', '已取消选择');
assert.equal(await sector.count(), 1);
await tool('区域填充');
await pickColor('祖母绿');
await texture('细条纹');
await page.locator('.direction-button').filter({ hasText: /^90°$/ }).click();
await clickRoom(157, 117);
assert.equal(await sector.count(), 1);
assert.equal(await allCanvasFills('emerald-fineStripe-90'), 1);
await pickColor('陶土');
await page.keyboard.press('Control+c');
await toastHas('已复制 祖母绿 · 细条纹 90°');
await page.keyboard.press('Control+a');
await page.keyboard.press('Control+v');
assert.equal(await allCanvasFills('emerald-fineStripe-90'), 49);
await page.keyboard.press('Control+z');
await page.keyboard.press('Control+z');
await page.keyboard.press('Escape');
assert.equal(await sector.count(), 1);
assert.equal(await allCanvasFills('-empty'), 48);
assert.equal(await page.locator('.canvas-tool.is-active').getAttribute('data-tool'), 'fill');
console.log('PASS blank project, arc geometry, selection, clipboard and tool preservation');

await page.locator('.view-switch__tab').nth(1).click();
await page.waitForSelector('.three-canvas');
const floorSlider = page.locator('.side-panel input[type=range]');
assert.equal(await floorSlider.inputValue(), '100');
assert.equal(await page.locator('.floor-toggle').isVisible(), false);
const floorBefore = await page.locator('.three-canvas').screenshot();
const sliderBox = await floorSlider.boundingBox();
await page.mouse.move(sliderBox.x + sliderBox.width * 0.28, sliderBox.y + sliderBox.height / 2);
await page.mouse.down();
await page.mouse.move(sliderBox.x + sliderBox.width * 0.8, sliderBox.y + sliderBox.height / 2, { steps: 8 });
await page.mouse.up();
assert(Number(await floorSlider.inputValue()) > 200);
await sleep(350);
assert(!floorBefore.equals(await page.locator('.three-canvas').screenshot()));
await page.screenshot({ path: `${out}/02-floor.png` });
await page.locator(undoSel).click();
assert.equal(await floorSlider.inputValue(), '100');
await floorSlider.press('ArrowRight');
assert.equal(await floorSlider.inputValue(), '105');
await page.locator('.floor-texture-card').filter({ hasText: '方砖' }).click();
await page.locator('.floor-color-swatch[aria-label^="浅橡"]').click();
assert.equal(await floorSlider.inputValue(), '105');
await sideTab('预览信息');
await sideTab('地板');
assert.equal(await floorSlider.inputValue(), '105');
await page.locator('.view-switch__tab').nth(0).click();
await page.waitForSelector('.canvas-stage');
console.log('PASS desktop floor panel, live texture scaling and single undo');

// Eyedropper picks a material and returns to the brush.
await tool('吸管');
await clickRoom(140, 100);
await toastHas('已取色');
await sideTab('材质');
assert((await page.locator('.active-material__name').innerText()).includes('亚麻白'));
assert((await page.locator('.canvas-stage__surface').getAttribute('class'))?.includes('is-draw'), 'eyedropper switches back to brush');

// Custom colour.
await page.locator('.text-button').filter({ hasText: '自定义颜色' }).click();
const hexInput = page.locator('.custom-color__inputs input').first();
await hexInput.press('Control+a');
await hexInput.press('Delete');
assert.equal(await hexInput.inputValue(), '', 'keyboard shortcuts stay native in text inputs');
assert.equal(await sector.count(), 1);
await page.locator('.custom-color__inputs input').nth(0).fill('#A6BEC8');
await page.locator('.custom-color__inputs input').nth(1).fill('旧墙蓝');
await page.getByRole('button', { name: '加入色库并选中' }).click();
await toastHas('已加入色库');
assert((await page.locator('.active-material__name').innerText()).includes('旧墙蓝'));
assert((await page.locator('.color-swatch').count()) >= 61, 'custom colour appears in the palette');

// Apply a solid template with the current palette, then drag-paint a few cells with the custom colour.
await sideTab('图案');
await page.locator('.template-card__main').filter({ hasText: '纯色铺设' }).click();
await toastHas('已应用「纯色铺设」');
assert((await allCanvasFills('deep-teal-shortPile-0')) > 30, 'solid template should fill the room with palette primary');
await sideTab('材质');
// Template clears selection, so paint with the still-active brush + custom colour.
const pBefore = await allCanvasFills(`custom-a6bec8-shortPile-0`);
const f1 = await roomToClient(58, 100);
const f2 = await roomToClient(100, 121);
await page.mouse.move(f1[0], f1[1]);
await page.mouse.down();
await page.mouse.move(f2[0], f2[1], { steps: 18 });
await page.mouse.up();
await sleep(220);
const pAfterPaint = await allCanvasFills(`custom-a6bec8-shortPile-0`);
assert(pAfterPaint > pBefore + 2, 'mouse drag should paint several cells with custom colour');
await page.screenshot({ path: `${out}/03-custom-colour-drag.png` });

// Fill tool: only connected cells carrying the start material change. All remaining primary cells are connected.
await sideTab('材质');
await pickColor('万寿菊');
await texture('颗粒纹');
await tool('区域填充');
await clickRoom(80, 200);
await toastHas('已填充');
const marigoldCount = await allCanvasFills('marigold-grain-0');
assert(marigoldCount > 30, 'flood fill should replace the large connected primary field');
assert((await allCanvasFills('deep-teal-shortPile-0')) < 10, 'flood fill should not touch disconnected painted region');
await page.locator(undoSel).click();
await sleep(200);
assert((await allCanvasFills('deep-teal-shortPile-0')) > 30, 'undo flood fill');

// Replace tool: globally replace all deep-teal shortPile with raspberry woven.
await sideTab('材质');
await pickColor('莓果红');
await texture('编织纹');
await tool('相同材质替换');
await clickRoom(80, 200);
await toastHas('已全局替换');
assert((await allCanvasFills('berry-weave-0')) > 30, 'replace should hit all matching cells globally');
assert((await allCanvasFills('deep-teal-shortPile-0')) === 0);
await page.locator(undoSel).click();
await sleep(180);
assert((await allCanvasFills('deep-teal-shortPile-0')) > 30);

// Eraser: click one full cell, verify an empty hatch appears, undo.
await tool('橡皮擦');
const emptyBefore = await allCanvasFills('-empty');
await clickRoom(40, 40);
const emptyAfter = await allCanvasFills('-empty');
assert(emptyAfter > emptyBefore, 'eraser should turn one region into an empty hatch');
await page.screenshot({ path: `${out}/04-erased-cell.png` });
await page.locator(undoSel).click();
await sleep(180);
assert.equal(await allCanvasFills('-empty'), emptyBefore, 'undo erase');
console.log('PASS eyedropper, custom colour, drag paint, fill, replace, eraser, undo');

// --- Room: width/length, tile remap, centring, keep-out add/remove.
await sideTab('房间');
const widthInput = page.locator('.room-panel .field').filter({ hasText: '宽度（左右）' }).locator('input');
await widthInput.fill('360');
await widthInput.press('Enter');
await sleep(350);
assert((await page.locator('.canvas-svg text').allTextContents()).some((t) => t.includes('360 cm')), 'room width annotation should update');
await page.locator('.tile-chip--custom').click();
const tileInput = page.locator('.custom-tile-row input');
await tileInput.fill('35');
await tileInput.press('Enter');
await toastHas('规格已改为 35 cm');
await sleep(350);
assert((await page.locator('.room-stats').innerText()).includes('网格'));
assert((await page.locator('.canvas-svg text').allTextContents()).some((t) => t.includes('360 cm')));
await page.locator('.room-panel .text-button').filter({ hasText: '一键居中' }).click();
await toastHas('网格已居中');
await page.screenshot({ path: `${out}/05-room-adjusted.png` });
const zonesBefore = await page.locator('.keepout-card').count();
await page.locator('.room-panel .section-heading').filter({ hasText: '矩形禁铺区' }).locator('button').click();
await sleep(280);
assert.equal(await page.locator('.keepout-card').count(), zonesBefore + 1, 'keep-out card should be added');
assert((await page.locator('.canvas-svg rect[stroke-dasharray="4 4"]').count()) >= 1, 'keep-out overlay should appear on canvas');
await page.screenshot({ path: `${out}/06-keepout.png` });
const zoneWidth = page.locator('.keepout-card .field').filter({ hasText: /^宽/ }).locator('input');
await zoneWidth.fill('50');
await zoneWidth.press('Enter');
await sleep(220);
await page.locator('button[aria-label^="删除禁铺区"]').click();
await sleep(220);
assert.equal(await page.locator('.keepout-card').count(), zonesBefore);
await page.locator('.canvas-zoom__fit').click();
await sleep(220);
console.log('PASS room resize, custom tile remap, centring, keep-out add/edit/remove');

// --- Mouse wheel zoom and pan tool movement, then reset and export 2D PNG.
const t0 = await transform();
const canvasBox = await page.locator('.canvas-stage').boundingBox();
assert(canvasBox);
await page.mouse.move(canvasBox.x + canvasBox.width * 0.5, canvasBox.y + canvasBox.height * 0.5);
await page.mouse.wheel(0, -500);
await sleep(220);
const t1 = await transform();
assert(t1.scale > t0.scale * 1.2, 'wheel up should zoom in');
await tool('平移画布');
const cX = canvasBox.x + canvasBox.width * 0.52;
const cY = canvasBox.y + canvasBox.height * 0.52;
await page.mouse.move(cX, cY);
await page.mouse.down();
await page.mouse.move(cX + 80, cY + 35, { steps: 8 });
await page.mouse.up();
await sleep(150);
const t2 = await transform();
assert(Math.abs(t2.tx - t1.tx - 80) < 4 && Math.abs(t2.ty - t1.ty - 35) < 4, 'pan tool should move canvas by drag delta');
await page.locator('.canvas-zoom__fit').click();
await sleep(220);
const [pngDownload] = await Promise.all([
  page.waitForEvent('download', { timeout: 30000 }),
  page.getByRole('button', { name: /导出 2D 高清效果图/ }).click(),
]);
await pngDownload.saveAs(`${out}/design-2d.png`);
const pngStat = await stat(`${out}/design-2d.png`);
assert(pngStat.size > 20_000, `2D export should be a real high-res PNG (${pngStat.size} bytes)`);
const pngBytes = await readFile(`${out}/design-2d.png`);
assert.deepEqual([...pngBytes.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10], 'export should have PNG signature');
console.log('PASS wheel zoom, pan tool, fit, high-resolution PNG export', pngStat.size);

// --- Back to hub, create/rename/duplicate/export/delete/import.
await page.locator('.topbar__back').click();
await page.waitForSelector('.project-grid');
await sleep(600);
assert.equal(await page.locator('.project-tile').count(), 2, 'two projects should exist before hub management');
await page.locator('.project-tile').filter({ hasText: '未命名项目 1' }).locator('button[aria-label^="重命名"]').click();
await page.locator('.modal input[data-autofocus]').fill('水磨石书房');
await page.locator('.modal button[type="submit"]').click();
await toastHas('项目名称已更新');
await sleep(450);
let targetTile = page.locator('.project-tile').filter({ hasText: '水磨石书房' });
assert.equal(await targetTile.count(), 1);
await targetTile.locator('button[aria-label^="复制"]').click();
await toastHas('已复制');
await sleep(550);
assert.equal(await page.locator('.project-tile').count(), 3);
assert((await page.locator('.project-tile__title').first().innerText()).includes('水磨石书房 副本'));
const copyTile = page.locator('.project-tile').filter({ hasText: '水磨石书房 副本' });
await copyTile.locator('button[aria-label^="删除"]').click();
await page.locator('.modal button').filter({ hasText: '删除项目' }).click();
await toastHas('已删除');
await sleep(550);
assert.equal(await page.locator('.project-tile').count(), 2);

targetTile = page.locator('.project-tile').filter({ hasText: '水磨石书房' });
const [jsonDownload] = await Promise.all([
  page.waitForEvent('download', { timeout: 15000 }),
  targetTile.locator('button[aria-label^="导出"]').click(),
]);
await jsonDownload.saveAs(`${out}/project-export.json`);
const exported = JSON.parse(await readFile(`${out}/project-export.json`, 'utf8'));
assert.equal(exported.app, 'zhige-rug-grid');
assert.equal(exported.version, 1);
assert.equal(exported.project.name, '水磨石书房');
assert.equal(exported.project.room.widthCm, 360);
assert.equal(exported.project.room.tileSizeCm, 35);
assert.equal(exported.project.floor.scalePercent, 105);
assert.equal(exported.project.floor.textureId, 'tile');
await page.screenshot({ path: `${out}/07-hub-managed.png` });

await page.locator('input[type="file"]').setInputFiles(`${out}/project-export.json`);
await page.waitForSelector('.canvas-stage', { timeout: 10000 });
await toastHas('已导入');
await sleep(400);
assert.equal(await page.locator('.project-title__name').innerText(), '水磨石书房');
assert((await page.locator('.canvas-svg text').allTextContents()).some((t) => t.includes('360 cm')));
await page.locator('.topbar__back').click();
await page.waitForSelector('.project-grid');
await sleep(550);
assert.equal(await page.locator('.project-tile').count(), 3, 'import should create a third project');
console.log('PASS hub rename, duplicate, delete, JSON export, JSON import');

assert.deepEqual(logs, [], `browser console should stay clean: ${logs.join('\n')}`);
console.log('ALL DESKTOP E2E CHECKS PASSED');
await browser.close();
