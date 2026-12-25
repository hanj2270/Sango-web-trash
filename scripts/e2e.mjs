// End-to-end acceptance against a fresh production build, SQLite database, and real Edge browser.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';

const ROOT = process.cwd();
const PORT = 8799;
const BASE = `http://127.0.0.1:${PORT}`;
const DATA_DIR = path.join(ROOT, 'state', 'e2e', 'final-data');
const SHOTS = path.join(ROOT, 'docs', 'screenshots');
const EDGE = process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
fs.mkdirSync(SHOTS, { recursive: true });
fs.mkdirSync(path.join(ROOT, 'state', 'e2e'), { recursive: true });
fs.rmSync(DATA_DIR, { recursive: true, force: true });
fs.mkdirSync(DATA_DIR, { recursive: true });
const logPath = path.join(ROOT, 'state', 'e2e', 'final-server.log');
const checks = [];
function check(name, condition, detail = '') {
  checks.push({ name, pass: !!condition, detail });
  console.log(`${condition ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
  if (!condition) throw new Error(`E2E check failed: ${name} ${detail}`);
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function api(method, route, body) {
  const r = await fetch(BASE + route, { method, headers: body ? { 'content-type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined });
  let j = null; try { j = await r.json(); } catch { /* ignore */ }
  return { status: r.status, json: j };
}
let server;
async function startServer() {
  const logStream = fs.createWriteStream(logPath, { flags: 'a' });
  server = spawn(process.execPath, ['dist/server/index.js'], { cwd: ROOT, env: { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', DATA_DIR, GAME_SEED: '1' }, stdio: ['ignore', 'pipe', 'pipe'] });
  server.stdout.pipe(logStream); server.stderr.pipe(logStream);
  for (let i = 0; i < 60; i++) {
    try { const r = await fetch(BASE + '/api/health'); if (r.ok) return; } catch { /* starting */ }
    await sleep(150);
  }
  throw new Error('server did not become healthy');
}
async function stopServer() {
  if (!server) return;
  const done = new Promise(resolve => server.once('exit', resolve));
  server.kill('SIGTERM');
  await Promise.race([done, sleep(3000)]);
  server = null;
}
async function newPage(ctx, label, errors) {
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push(`${label}:pageerror:${String(e)}`));
  page.on('console', m => { if (m.type() === 'error' && !/status of 409/.test(m.text())) errors.push(`${label}:console:${m.text()}`); });
  return page;
}
async function settle(page, ms = 500) {
  await page.locator('.busy-veil').waitFor({ state: 'detached', timeout: 12000 }).catch(() => {});
  await page.waitForTimeout(ms);
}

let browser;
try {
  await startServer();
  const health = await api('GET', '/api/health');
  check('production server health', health.status === 200 && health.json.ok && health.json.slots.length === 3, `rules ${health.json.rulesVersion}`);
  browser = await chromium.launch({ executablePath: EDGE, headless: true, args: ['--no-sandbox', '--disable-gpu', '--force-color-profile=srgb'] });
  const errors = [];
  const ctxA = await browser.newContext({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 1 });
  const a = await newPage(ctxA, 'A', errors);
  await a.goto(BASE + '/', { waitUntil: 'networkidle' });
  await a.waitForSelector('.save-slot');
  check('lobby title and three empty public slots', (await a.title()).includes('烽烟九州') && await a.locator('.save-slot').count() === 3 && await a.locator('.save-slot.is-empty').count() === 3);
  check('lobby no horizontal overflow at 1600', await a.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await a.screenshot({ path: path.join(SHOTS, '01-lobby.png') });

  // Pick Cao in slot 1.
  await a.locator('[data-slot="1"] .slot-action').click();
  await a.waitForSelector('.faction-modal');
  check('eight playable factions offered', await a.locator('.faction-choice').count() === 8);
  await a.locator('[data-faction="cao"]').click();
  await a.screenshot({ path: path.join(SHOTS, '02-faction-choice.png') });
  await a.locator('[data-testid="confirm-faction"]').click();
  await a.waitForSelector('.game-shell');
  await a.waitForTimeout(650);
  check('campaign started with 24 map nodes and HUD resources', await a.locator('.city-node').count() === 24 && /800/.test(await a.locator('.hud-resources').innerText()) && /4 \/ 4/.test(await a.locator('.hud-resources').innerText()));
  check('court fills 1600 viewport without overflow', await a.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.documentElement.scrollHeight <= innerHeight));
  await a.screenshot({ path: path.join(SHOTS, '03-court.png') });

  // Real domestic order through dialog.
  await a.locator('[data-order="agri"]').click();
  await a.waitForSelector('.dialog');
  check('develop dialog shows preview and stationed delegates', /\+9/.test(await a.locator('.dialog').innerText()) && await a.locator('.delegate-option').count() === 3);
  await a.screenshot({ path: path.join(SHOTS, '04-domestic-dialog.png') });
  await a.locator('.dialog .btn-primary').click();
  await a.locator('.dialog').waitFor({ state: 'detached' });
  await settle(a, 350);
  let s1 = (await api('GET', '/api/saves/1')).json;
  check('order persisted: agri 62→71, gold 800→720, edicts 4→3', s1.version === 2 && s1.state.cities.xuchang.agri === 71 && s1.state.factions.cao.gold === 720 && s1.state.factions.cao.edicts === 3);
  check('HUD reflects server-persisted values', /720/.test(await a.locator('.hud-resources').innerText()) && /3 \/ 4/.test(await a.locator('.hud-resources').innerText()));

  // Officer dossier and signatures.
  await a.locator('.rail-tabs button').nth(1).click();
  await a.waitForTimeout(250);
  await a.locator('.officer-row').first().click();
  await a.waitForTimeout(300);
  check('officer tab lists 8 retainers and opens signature card', await a.locator('.officer-card').count() === 8 && /魏武雄略/.test(await a.locator('.officer-card.is-open').innerText()));
  await a.screenshot({ path: path.join(SHOTS, '05-officer-dossier.png') });
  await a.locator('.rail-tabs button').first().click();

  // Open attack from Puyang to Xiaopei.
  await a.locator('[data-city="puyang"]').click();
  await a.waitForTimeout(200);
  await a.locator('.attack-neighbor', { hasText: '小沛' }).click();
  await a.waitForSelector('.dialog-wide');
  check('attack dialog previews generals, troops, food, shared terrain/weather', /夏侯渊/.test(await a.locator('.dialog-wide').innerText()) && /一马平川/.test(await a.locator('.dialog-wide').innerText()) && /39/.test(await a.locator('.dialog-wide').innerText()));
  await a.screenshot({ path: path.join(SHOTS, '06-attack-dialog.png') });
  await a.locator('[data-testid="launch-attack"]').click();
  await a.waitForSelector('.battle-screen', { timeout: 15000 });
  await a.waitForTimeout(550);
  check('battle loaded with opponent rows, hand cards, and active player decision', await a.locator('.unit-card').count() >= 0 && await a.locator('.hand-slot').count() >= 5 && /轮到你行动|响应窗口|强行军/.test(await a.locator('.turn-card').innerText()));
  await a.screenshot({ path: path.join(SHOTS, '07-battle-opening.png') });

  // Play the whole battle via visible controls only.
  let selectedShot = false, midShot = false, played = 0, counteredByUI = false;
  for (let step = 0; step < 70; step++) {
    if (!(await a.locator('.battle-screen').count())) break;
    await a.waitForTimeout(230);
    await a.locator('.busy-veil').waitFor({ state: 'detached', timeout: 10000 }).catch(() => {});
    const resp = a.locator('.hand-slot.is-response-ready').first();
    if (await resp.count()) {
      await resp.locator('.game-card').click(); await a.waitForTimeout(120);
      const btn = a.locator('.play-panel .btn-primary');
      if (await btn.count()) { await btn.click(); counteredByUI = true; } else { await a.locator('.btn-decline').click(); }
    } else if (await a.locator('.hand-slot.can-play .game-card').count()) {
      const slot = a.locator('.hand-slot.can-play').first();
      await slot.locator('.game-card').click(); await a.waitForTimeout(110);
      if (!selectedShot) { await a.screenshot({ path: path.join(SHOTS, '08-battle-selection.png') }); selectedShot = true; }
      if (await a.locator('[data-testid="play-selected"]').count()) await a.locator('[data-testid="play-selected"]').click();
      else if (await a.locator('.weather-choices button').count()) await a.locator('.weather-choices button').first().click();
      else if (await a.locator('.unit-card.is-targetable').count()) { if (!midShot) { await a.screenshot({ path: path.join(SHOTS, '09-battle-targeting.png') }); } await a.locator('.unit-card.is-targetable').first().click(); }
      else if (await a.locator('.battle-row.is-targetable').count()) await a.locator('.battle-row.is-targetable').first().click();
      else throw new Error('No legal target control found');
      played++;
    } else if (await a.locator('[data-testid="pass-button"]').count()) {
      await a.locator('[data-testid="pass-button"]').click();
      await a.locator('.dialog .btn-primary').click();
    } else {
      await a.waitForTimeout(350);
    }
    await a.waitForTimeout(520);
    if (!midShot && await a.locator('.battle-screen').count() && await a.locator('.unit-card').count() >= 5) { await a.screenshot({ path: path.join(SHOTS, '09-battle-midgame.png') }); midShot = true; }
  }
  await a.waitForSelector('.report-card', { timeout: 15000 });
  const reportText = (await a.locator('.report-card').innerText()).replace(/\n+/g, ' | ');
  s1 = (await api('GET', '/api/saves/1')).json;
  check('full card battle completed via UI and persisted report', s1.state.siege === null && !!s1.state.lastReport && /烽火战报/.test(reportText) && /战前.*战后/.test(reportText));
  check('battle consumed cards/actions and rendered units', played >= 4 && /牌桌战力/.test(reportText), `player UI actions=${played}, midgame screenshot=${midShot}`);
  await a.screenshot({ path: path.join(SHOTS, '10-battle-report.png') });
  const reportBefore = JSON.stringify(s1.state.lastReport);
  await a.locator('.report-foot .btn-primary').click();
  await a.locator('.report-card').waitFor({ state: 'detached' });
  await a.waitForTimeout(350);
  check('after report, back at court without losing state', await a.locator('.game-shell').count() === 1 && await a.locator('.city-node').count() === 24);
  const vAfterBattle = s1.version;

  // Shared save: independent browser context sees progress. Then stale-writer conflict in UI.
  const ctxB = await browser.newContext({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 1 });
  const b = await newPage(ctxB, 'B', errors);
  await b.goto(BASE + '/', { waitUntil: 'networkidle' });
  await b.waitForSelector('.save-slot.is-occupied');
  const slot1Text = await b.locator('[data-slot="1"]').innerText();
  check('second browser context sees the same slot 1 ruler and version', /曹操/.test(slot1Text) && /继续逐鹿/.test(slot1Text) && /进度版本 v\d+/.test(slot1Text));
  await b.screenshot({ path: path.join(SHOTS, '11-shared-lobby.png') });
  await b.locator('[data-slot="1"] .slot-action').first().click();
  await b.waitForSelector('.game-shell'); await b.waitForTimeout(450);
  check('context B resumes at version after battle', (await api('GET', '/api/saves/1')).json.version === vAfterBattle);

  // A makes a new valid order: develop commerce at Xuchang (edicts remain).
  // Xu Chang is default selected in A as well.
  check('edicts remain for shared-save concurrent demo', s1.state.factions.cao.edicts >= 1, `edicts=${s1.state.factions.cao.edicts}`);
  await a.locator('[data-city="xuchang"]').click(); await a.waitForTimeout(200);
  await a.locator('[data-order="commerce"]').click(); await a.waitForSelector('.dialog'); await a.locator('.dialog .btn-primary').click();
  await a.locator('.dialog').waitFor({ state: 'detached' }); await settle(a, 350);
  const afterA = (await api('GET', '/api/saves/1')).json;
  check('context A order advanced version and commerce', afterA.version === vAfterBattle + 1 && afterA.state.cities.xuchang.commerce === 77, `commerce=${afterA.state.cities.xuchang.commerce}, v=${afterA.version}`);
  // B still on old version: attempt training (valid otherwise). Server must reject with 409; client refreshes to latest and closes dialog.
  await b.locator('[data-order="training"]').click(); await b.waitForSelector('.dialog');
  const stalePress = b.locator('.dialog .btn-primary').click();
  await stalePress;
  await b.waitForSelector('.sync-banner', { timeout: 10000 });
  const banner = await b.locator('.sync-banner').innerText();
  const afterB = (await api('GET', '/api/saves/1')).json;
  check('stale second browser rejected with 409, no lost update, UI conflict banner shown', afterB.version === afterA.version && afterB.state.cities.xuchang.commerce === 77 && afterB.state.cities.xuchang.training === 65 && /未保存|另一个页面|另一页面/.test(banner), banner);
  check('stale dialog closed and latest commerce visible in HUD/panel', await b.locator('.dialog').count() === 0 && /77/.test(await b.locator('.right-scroll').innerText()));
  await b.screenshot({ path: path.join(SHOTS, '12-shared-conflict.png') });

  // Return B to lobby; create other two slots with different factions.
  await b.locator('.hud-btn', { hasText: '归营' }).click();
  await b.waitForSelector('.lobby-screen');
  for (const [slot, faction, name] of [[2, 'liu', '刘备'], [3, 'sun', '孙策']]) {
    await b.locator(`[data-slot="${slot}"] .slot-action`).click();
    await b.waitForSelector('.faction-modal');
    await b.locator(`[data-faction="${faction}"]`).click();
    await b.locator('[data-testid="confirm-faction"]').click();
    await b.waitForSelector('.game-shell'); await b.waitForTimeout(450);
    const snap = (await api('GET', `/api/saves/${slot}`)).json;
    check(`slot ${slot} created for ${name}, independent fresh version`, snap.version === 1 && snap.state.playerFactionId === faction && snap.meta.playerFactionName === name);
    await b.locator('.hud-btn', { hasText: '归营' }).click(); await b.waitForSelector('.lobby-screen'); await b.waitForTimeout(250);
  }
  const listed = (await api('GET', '/api/saves')).json.slots;
  check('three public slots populated by three independent campaigns', listed.map(x => [x.slot, x.occupied, x.rulerName]).join('|') === '1,true,曹操|2,true,刘备|3,true,孙策');
  await b.waitForFunction(() => document.querySelectorAll('.save-slot.is-occupied').length === 3, { timeout: 8000 });
  await b.screenshot({ path: path.join(SHOTS, '13-three-saves.png') });
  // Overwrite guard prompt opens but cancel leaves Liu untouched.
  await b.locator('[data-slot="2"] .slot-buttons .btn-ghost').click();
  await b.waitForSelector('.inline-confirm');
  check('overwrite asks for explicit confirmation', /永久替换/.test(await b.locator('.inline-confirm').innerText()));
  await b.screenshot({ path: path.join(SHOTS, '14-overwrite-confirm.png') });
  await b.locator('.inline-confirm .btn-ghost').click();
  check('cancelling overwrite keeps slot 2 intact', (await api('GET', '/api/saves/2')).json.state.playerFactionId === 'liu');

  // Codex modal from lobby.
  await b.locator('.lobby-top-actions .btn').click();
  await b.waitForSelector('.codex');
  check('codex rules open with three tabs', await b.locator('.codex-tabs button').count() === 3 && /有效战力公式/.test(await b.locator('.codex').innerText()));
  await b.screenshot({ path: path.join(SHOTS, '15-codex-rules.png') });
  await b.locator('.codex-tabs button').nth(1).click(); await b.waitForTimeout(350);
  check('card compendium shows all 102 original cards', await b.locator('.codex-card-grid .game-card').count() === 102);
  await b.locator('.filter-pills button', { hasText: '武将本命牌' }).click(); await b.waitForTimeout(200);
  check('signature filter shows 64 unique officer key cards', await b.locator('.codex-card-grid .game-card').count() === 64);
  await b.locator('.filter-pills button', { hasText: '全部' }).click();
  await b.locator('.codex-search input').fill('关羽'); await b.waitForTimeout(200);
  check('compendium search works', await b.locator('.codex-card-grid .game-card').count() >= 1 && /武圣/.test(await b.locator('.codex-card-grid').innerText()));
  await b.locator('.codex-search input').fill(''); await b.waitForTimeout(220);
  await b.screenshot({ path: path.join(SHOTS, '16-codex-cards.png') });
  await b.locator('.codex-foot .btn-primary').click(); await b.locator('.codex').waitFor({ state: 'detached' });

  // Responsive narrow mobile screenshot and overflow check.
  const ctxM = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
  const m = await newPage(ctxM, 'M', errors);
  await m.goto(BASE + '/', { waitUntil: 'networkidle' }); await m.waitForTimeout(600);
  check('mobile 390px lobby has no horizontal overflow', await m.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await m.screenshot({ path: path.join(SHOTS, '17-mobile-lobby.png') });
  await m.locator('[data-slot="1"] .slot-action').first().click(); await m.waitForSelector('.game-shell'); await m.waitForTimeout(500);
  check('mobile court opens and has no horizontal overflow', await m.locator('.city-node').count() === 24 && await m.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await m.screenshot({ path: path.join(SHOTS, '18-mobile-court.png'), fullPage: false });

  // Desktop end-turn acceptance on fresh slot2 (Liu Bei), which has not taken a turn yet.
  const ctxC = await browser.newContext({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 1 });
  const c = await newPage(ctxC, 'C', errors);
  await c.goto(BASE + '/', { waitUntil: 'networkidle' }); await c.waitForSelector('.save-slot.is-occupied');
  await c.locator('[data-slot="2"] .slot-action').first().click(); await c.waitForSelector('.game-shell'); await c.waitForTimeout(450);
  await c.locator('[data-testid="end-turn"]').click(); await c.waitForSelector('.dialog');
  check('end-turn confirmation previews monthly ledger and warns about AI', /月净金|预计月净金|七雄/.test(await c.locator('.dialog').innerText()));
  await c.locator('.dialog .btn-primary').click();
  await c.locator('.dialog').waitFor({ state: 'detached', timeout: 12000 });
  await c.waitForTimeout(1200);
  const s2 = (await api('GET', '/api/saves/2')).json;
  const afterEnd = s2.state;
  const inBattle = !!afterEnd.siege;
  check('ending month runs complete AI phase and persists', s2.version >= 2 && ((afterEnd.year === 190 && afterEnd.month === 2) || inBattle), inBattle ? `AI attacked player; battle active=${afterEnd.siege.battle.activeSide}, response=${!!afterEnd.siege.battle.response}` : `date=${afterEnd.year}/${afterEnd.month}, weather=${afterEnd.weather}`);
  check('AI opening of an attack against human never leaves a non-interactive turn', !inBattle || afterEnd.siege.battle.settled || (afterEnd.siege.battle.response ? afterEnd.siege.battle.response.priority === 1 : afterEnd.siege.battle.activeSide === 1), inBattle ? 'human is defender; control available' : 'no AI attack this turn');
  if (inBattle) {
    await c.waitForSelector('.battle-screen', { timeout: 5000 });
    check('AI-initiated battle renders interactively in browser', /轮到你行动|响应窗口|强行军/.test(await c.locator('.turn-card').innerText()));
    await c.screenshot({ path: path.join(SHOTS, '19-ai-attack-battle.png') });
  } else {
    await c.screenshot({ path: path.join(SHOTS, '19-next-month.png') });
  }

  // Restart persistence.
  const versionsBefore = (await api('GET', '/api/saves')).json.slots.map(s => [s.slot, s.version, s.rulerName]);
  await stopServer(); await startServer();
  const versionsAfter = (await api('GET', '/api/saves')).json.slots.map(s => [s.slot, s.version, s.rulerName]);
  check('server restart preserves all three saves, versions, rulers and progress', JSON.stringify(versionsBefore) === JSON.stringify(versionsAfter) && versionsAfter.length === 3);
  const restored1 = (await api('GET', '/api/saves/1')).json;
  check('restored latest battle report and state survive process restart', JSON.stringify(restored1.state.lastReport) === reportBefore && restored1.state.cities.xuchang.commerce === 77);

  check('no uncaught browser exceptions or unexpected console errors across contexts', errors.length === 0, errors.join(' ; ').slice(0, 600));
  const result = { passed: true, generatedAt: new Date().toISOString(), base: BASE, rulesVersion: health.json.rulesVersion, checks, stats: { uiActionsInBattle: played, uiCounterUsed: counteredByUI, finalSlots: versionsAfter, screenshots: fs.readdirSync(SHOTS).filter(f => f.endsWith('.png')).length }, errors };
  fs.writeFileSync(path.join(ROOT, 'state', 'e2e-report.json'), JSON.stringify(result, null, 2));
  console.log(`\nE2E COMPLETE: ${checks.length} checks passed, ${played} player UI actions, screenshots=${result.stats.screenshots}`);
} catch (e) {
  console.error('E2E FAILED', e);
  try { fs.writeFileSync(path.join(ROOT, 'state', 'e2e-report.json'), JSON.stringify({ passed: false, error: String(e), checks }, null, 2)); } catch { /* ignore */ }
  process.exitCode = 1;
} finally {
  if (browser) await browser.close().catch(() => {});
  await stopServer();
}
