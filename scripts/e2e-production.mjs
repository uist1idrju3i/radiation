import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { chromium } from 'playwright-core';

const base = process.env.E2E_BASE_URL || 'https://radiation.moe';
const outDir = process.env.E2E_OUT_DIR || 'e2e-artifacts';
const toolsOutDir = process.env.E2E_TOOLS_OUT_DIR || outDir;
const runId = `${Date.now()}`;
const rootDir = path.resolve(new URL('..', import.meta.url).pathname);
const assetManifest = JSON.parse(fs.readFileSync(path.join(rootDir, 'docs/asset-manifest.json'), 'utf8'));
const swSource = fs.readFileSync(path.join(rootDir, 'docs/sw.js'), 'utf8');
const constant = (name) => swSource.match(new RegExp(`const ${name} = '([^']+)'`))?.[1];
const cacheName = constant('cacheName');
const cachePrefix = constant('cachePrefix');
const cacheLimit = Number(swSource.match(/const cacheLimit = (\d+)/)?.[1]);
const expectedPrecache = [...assetManifest.precache].sort();
const runtimeSeedCount = cacheLimit + 10;
const obsoleteCacheName = `${cachePrefix}obsolete-e2e`;
const siteName = 'radiation.moe';
const deepWiki = 'https://deepwiki.com/uist1idrju3i/radiation';
const mainLinks = [['/guide/', '技術解説'], ['/tools/', 'ツール'], [deepWiki, 'DeepWiki']];
const footerDisclaimer = '当サイトは現状有姿で提供し、いかなる保証も行いません。';
const guideDiagrams = {
  '/guide/radiation-belts/': ['/spectra-belt.drawio.svg', '/trapped-belt-low-orbit.drawio.svg', '/trapped-particle-gyration-helix.drawio.svg'],
  '/guide/solar-energetic-particles/': ['/spectra-sep-let.drawio.svg', '/sep-origin-propagation.drawio.svg', '/sep-averaging-windows.drawio.svg'],
  '/guide/galactic-cosmic-rays/': ['/spectra-gcr-let.drawio.svg', '/gcr-modulation-entry.drawio.svg', '/gcr-iron-let-window.drawio.svg'],
  '/guide/geomagnetic-shielding/': ['/geomagnetic-cutoff.drawio.svg', '/geomagnetic-filter-workflow.drawio.svg'],
  '/guide/secondary-radiation/': ['/secondary-pathways.drawio.svg', '/secondary-non-neutron-pathways.drawio.svg'],
  '/guide/observation-data/': ['/observation-screening.drawio.svg', '/goes16-sgps-screening.drawio.svg'],
  '/guide/orbit-environments/': ['/spectra-shield-iss.drawio.svg', '/spectra-shield-sso-800.drawio.svg', '/spectra-shield-geo.drawio.svg', '/spectra-shield-outside.drawio.svg', '/slab-oblique-incidence.drawio.svg'],
  '/guide/introduction/': ['/radiation-design-flow.drawio.svg', '/semiconductor-effects.drawio.svg', '/die-coat.drawio.svg', '/trapped-radiation-belts.drawio.svg', '/secondary-radiation-overview.drawio.svg', '/shielding-see-limit.drawio.svg'],
  '/guide/terms-units/': ['/particle-species.drawio.svg', '/flux-fluence.drawio.svg', '/energy-spectrum.drawio.svg', '/l-value-shells.drawio.svg', '/geomagnetic-cutoff-rigidity.drawio.svg', '/stopping-power-definition.drawio.svg', '/let-track-deposition.drawio.svg', '/niel-energy-partition.drawio.svg'],
  '/guide/energy-loss/': ['/bragg-curve.drawio.svg', '/particle-range.drawio.svg', '/geant4-bragg.drawio.svg', '/stopping-power-components.drawio.svg', '/range-straggling-depth.drawio.svg', '/let-track-deposition.drawio.svg', '/niel-energy-partition.drawio.svg'],
  '/guide/shielding-dose/': ['/dose-depth-curve.drawio.svg', '/irbem-dose-depth.drawio.svg', '/dose-sector-thickness.drawio.svg', '/dose-sector-comparison.drawio.svg', '/shielding-model-geometries.drawio.svg'],
  '/guide/irene-dose-results/': [
    '/irene-absolute-dose.drawio.svg', '/irene-relative-dose.drawio.svg', '/irene-dose-percentiles.drawio.svg',
    '/irene-orbit-ratios.drawio.svg', '/irene-model-ratios.drawio.svg', '/irene-geometry-ratios.drawio.svg',
    '/irene-electron-share.drawio.svg', '/irene-annual-fluence.drawio.svg',
    '/irene-one-day-statistics.drawio.svg', '/irbem-sso-time-step.drawio.svg',
  ],
  '/guide/tid/': ['/tid-charge-traps.drawio.svg', '/tid-eldrs.drawio.svg', '/tid-mos-threshold-and-leakage.drawio.svg', '/tid-supply-current-vs-dose.drawio.svg', '/tid-fet-structure-cross-sections.drawio.svg'],
  '/guide/see/': ['/see-charge-collection.drawio.svg', '/see-set-capture.drawio.svg', '/see-destructive-modes.drawio.svg', '/see-sel-current-signatures.drawio.svg', '/see-reverse-junction-funneling.drawio.svg', '/see-bulk-cmos-parasitic-thyristor.drawio.svg'],
  '/guide/device-radiation-effects/': [
    '/device-logic-processor-effects.drawio.svg', '/device-sram-dram-effects.drawio.svg', '/device-nvm-cell-and-periphery.drawio.svg',
    '/device-fpga-architecture-effects.drawio.svg', '/device-bipolar-linear-effects.drawio.svg', '/device-power-semiconductor-effects.drawio.svg',
    '/device-optoelectronic-effects.drawio.svg',
    '/device-volatile-memory-cell-internals.drawio.svg', '/device-flash-charge-storage-cross-sections.drawio.svg',
    '/device-bipolar-recombination-cross-section.drawio.svg', '/device-vertical-mosfet-breakdown-cross-section.drawio.svg',
    '/device-gan-hemt-heterostructure-cross-section.drawio.svg', '/device-pinned-photodiode-pixel-cross-section.drawio.svg',
  ],
  '/guide/displacement-damage/': ['/displacement-defects.drawio.svg', '/ccd-charge-transfer-traps.drawio.svg', '/optocoupler-displacement-paths.drawio.svg', '/ddd-dose-vs-readout-conditions.drawio.svg', '/dd-test-operations-and-readout.drawio.svg'],
  '/guide/solar-cell-radiation-degradation/': ['/solar-cell-loss-paths.drawio.svg', '/solar-cell-iv.drawio.svg', '/solar-cell-eol-power.drawio.svg', '/solar-cell-junction-recombination-cross-section.drawio.svg'],
  '/guide/material-degradation-atomic-oxygen-uv/': ['/material-exposure-paths.drawio.svg', '/misse-atomic-oxygen.drawio.svg', '/atomic-oxygen-coating-defect.drawio.svg'],
  '/guide/spacecraft-charging/': ['/spacecraft-charge-balance.drawio.svg', '/internal-charging.drawio.svg', '/spacecraft-charging-design-checks.drawio.svg'],
  '/guide/radiation-environment-specification/': ['/environment-specification-flow.drawio.svg'],
  '/guide/tid-assessment-and-design-margin/': ['/tid-margin-comparison.drawio.svg'],
  '/guide/see-rate-prediction/': ['/see-rate-folding.drawio.svg', '/see-rate-unmeasured.drawio.svg', '/see-evidence-branches.drawio.svg', '/see-mission-mode-exposure.drawio.svg'],
  '/guide/displacement-damage-and-solar-cell-prediction/': ['/displacement-prediction-flow.drawio.svg', '/solar-cell-rdc-ddd.drawio.svg'],
  '/guide/displacement-damage-testing/': ['/displacement-test-flow.drawio.svg'],
  '/guide/radiation-test-report-reading/': ['/radiation-report-review.drawio.svg'],
  '/guide/tid-testing/': ['/tid-test-sequence.drawio.svg', '/tid-annealing-timeline.drawio.svg', '/tid-eldrs.drawio.svg', '/tid-cobalt60-dosimetry.drawio.svg', '/tid-test-step-operations.drawio.svg'],
  '/guide/see-testing/': ['/let-cross-section.drawio.svg', '/proton-cross-section.drawio.svg', '/see-testing-proton-destructive-vs-nondestructive.drawio.svg', '/see-test-geometry.drawio.svg', '/see-testing-tilt-angle-cos.drawio.svg', '/see-testing-decapsulation-range.drawio.svg', '/see-test-flow.drawio.svg', '/see-alternative-methods.drawio.svg', '/proton-activation-handling.drawio.svg', '/see-effective-fluence-window.drawio.svg', '/see-test-operations-power-cycle.drawio.svg', '/see-testing-cumulative-tid.drawio.svg'],
  '/guide/shielding/': ['/shielding-areal-density.drawio.svg', '/shielding-layout.drawio.svg', '/shielding-graded-z.drawio.svg'],
  '/guide/see-mitigation/': ['/availability-series-parallel.drawio.svg', '/sel-protection-timing.drawio.svg', '/memory-scrub-refresh.drawio.svg', '/see-recovery-timeline.drawio.svg'],
  '/guide/hardening/': ['/hardening-substrates.drawio.svg', '/hardening-layout.drawio.svg', '/hardening-dice-tmr.drawio.svg', '/ecc-interleaving.drawio.svg', '/hardening-guard-gate-timing.drawio.svg', '/hardening-antifuse-link-cross-section.drawio.svg'],
  '/guide/parts-selection/': ['/flash-slc-mlc.drawio.svg', '/flash-failure-paths.drawio.svg', '/flight-heritage.drawio.svg', '/tid-flight-lot-traceability.drawio.svg'],
  '/guide/radiation-detectors/': ['/gas-detector-regions.drawio.svg', '/beam-measurement.drawio.svg', '/beam-profile-uniformity.drawio.svg', '/faraday-cup-calibration.drawio.svg', '/silicon-detector-stop-through.drawio.svg', '/detector-pin-depletion-carrier-drift.drawio.svg'],
};
const sitePages = [
  { route: '/guide/', heading: '技術解説の目次' },
  { route: '/tools/', heading: 'ツール (βテスト中)' },
  { route: '/tools/see-cross-section/', heading: '陽子 SEE 試験' },
  { route: '/tools/tid-rdm/', heading: 'TID・面密度・設計マージン' },
  { route: '/tools/ddd-niel/', heading: 'DDD・NIEL 等価フルエンス' },
  { route: '/tools/shielding-dose-curve/', heading: '遮蔽厚・面密度・線量曲線比較' },
  { route: '/tools/see-rate-convolution/', heading: 'SEE 発生率畳み込み・軌道環境概算' },
  { route: '/guide/introduction/', heading: '宇宙放射線の影響を知る', title: '宇宙放射線の影響を知る | 技術解説' },
  { route: '/guide/terms-units/', heading: '用語と単位', title: '用語と単位 | 技術解説' },
  { route: '/guide/radiation-detectors/', heading: '放射線の検出とビーム計測', title: '放射線の検出とビーム計測 | 技術解説' },
  { route: '/guide/references/', heading: '参考資料', title: '参考資料 | 技術解説' },
  ...[
    ['radiation-belts', '放射線帯と南大西洋異常'],
    ['solar-energetic-particles', '太陽高エネルギー粒子'],
    ['galactic-cosmic-rays', '銀河宇宙線'],
    ['geomagnetic-shielding', '地磁気による遮蔽'],
    ['secondary-radiation', '二次放射線と中性子'],
    ['orbit-environments', '軌道ごとの放射線環境'],
    ['observation-data', '観測データの読み方'],
    ['energy-loss', '粒子が物質に与えるエネルギー'],
    ['shielding-dose', '遮蔽と線量の見積もり'],
    ['irene-dose-results', 'IRENE の捕捉粒子線量の比較'],
    ['tid', 'トータルドーズ効果（TID）'],
    ['see', 'シングルイベント効果（SEE）'],
    ['device-radiation-effects', '代表的な半導体デバイスの放射線影響'],
    ['displacement-damage', '変位損傷'],
    ['solar-cell-radiation-degradation', '太陽電池の放射線劣化'],
    ['material-degradation-atomic-oxygen-uv', '材料の劣化、原子状酸素と紫外線'],
    ['spacecraft-charging', '宇宙機の帯電'],
    ['radiation-environment-specification', '放射線環境仕様のつくり方'],
    ['tid-assessment-and-design-margin', 'TID の評価と設計マージン'],
    ['see-rate-prediction', 'SEE 発生率の予測'],
    ['displacement-damage-and-solar-cell-prediction', '変位損傷と太陽電池劣化の予測'],
    ['displacement-damage-testing', '変位損傷試験'],
    ['radiation-test-report-reading', '試験報告の読み方'],
    ['tid-testing', 'TID 試験'],
    ['see-testing', 'SEE 試験（重イオン・陽子）'],
    ['shielding', '遮蔽による対策とその限界'],
    ['see-mitigation', '回路とシステムでの SEE 対策'],
    ['hardening', '耐放射線化技術（RHBP／RHBD）'],
    ['parts-selection', '部品選定と耐放射線保証'],
  ].map(([slug, heading]) => ({ route: `/guide/${slug}/`, heading, title: `${heading} | 技術解説` })),
];

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function assertGuideDiagram(page, route) {
  for (const src of guideDiagrams[route] ?? []) {
    const figure = page.locator('figure').filter({ has: page.locator(`img[src="${src}"]`) });
    const diagram = figure.locator(`img[src="${src}"]`);
    assert(await diagram.count() === 1, `${route} is missing ${src}`);
    await diagram.scrollIntoViewIfNeeded();
    try {
      await page.waitForFunction((selector) => {
        const img = document.querySelector(selector);
        return img?.currentSrc && img.complete && img.naturalWidth > 0;
      }, `figure img[src="${src}"]`);
      await diagram.evaluate((img) => img.decode());
    } catch (error) {
      throw new Error(`${route}: unable to decode ${src}`, { cause: error });
    }
    assert(await diagram.evaluate((img) => img.complete && img.naturalWidth > 0 && img.alt.trim().length > 0),
      `${src} did not load on ${route} or lacks alternative text`);
    assert(await figure.locator('figcaption').textContent(), `${src} lacks a caption on ${route}`);
  }
}
function chromeExecutable() {
  if (process.env.CHROME_PATH) {
    return process.env.CHROME_PATH;
  }
  for (const candidate of ['/opt/google/chrome/chrome', '/usr/bin/google-chrome', `${process.env.HOME}/.local/bin/google-chrome`]) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  try {
    return execFileSync('which', ['google-chrome'], { encoding: 'utf8' }).trim() || null;
  } catch {
    return null;
  }
}

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

async function checkNarrowTable(page, wrapper, numericCells) {
  assert(await page.locator(wrapper).evaluate((region, cells) => {
    if (getComputedStyle(region).overflowX !== 'auto' || region.scrollWidth <= region.clientWidth) return false;
    const values = [...region.querySelectorAll(cells)];
    const range = document.createRange();
    return values.length > 0 && values.every((cell) => {
      range.selectNodeContents(cell);
      return range.getClientRects().length === 1 && getComputedStyle(cell).whiteSpace === 'nowrap';
    });
  }, numericCells), wrapper + ' did not scroll with numeric cells kept on one line');
  assert(await page.evaluate(() => document.documentElement.scrollWidth === innerWidth),
    wrapper + ' widened the page');
}
assert(
  cacheName && cachePrefix && Number.isInteger(cacheLimit) && cacheLimit > 0,
  `unexpected service worker cache constants: ${cacheName}, ${cachePrefix}, ${cacheLimit}`,
);
function pathAndQuery(url) {
  const parsed = new URL(url);
  return parsed.pathname + parsed.search;
}

const results = {
  base,
  startedAt: new Date().toISOString(),
  checks: {},
  requests: [],
  responses: [],
  console: [],
  pageErrors: [],
};

let browser;
let context;
let failure = null;


async function checkShieldose2Tool(browser) {
  const route = '/tools/shieldose2/';
  const licenses = [
    ['lgpl-3.0/', 'GNU Lesser General Public License v3'],
    ['gpl-3.0/', 'GNU General Public License v3'],
  ];
  for (const [suffix] of [...licenses, ['source/']]) {
    const response = await fetch(base + route + suffix, { redirect: 'manual' });
    assert(response.status === 200 && !response.headers.has('location'), 'SHIELDOSE-2 license redirects: ' + suffix);
  }
  for (const [width, colorScheme] of [[320, 'dark'], [1440, 'light']]) {
    const context = await browser.newContext({ viewport: { width, height: 960 }, colorScheme, acceptDownloads: true });
    try {
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.exposeFunction('shieldose2Violation', (directive) => errors.push(directive));
      await page.addInitScript(() => document.addEventListener('securitypolicyviolation',
        (event) => window.shieldose2Violation(event.effectiveDirective)));
      await page.goto(base + '/tools/');
      await page.locator('#auto-run').uncheck();
      await page.locator(`main a[href="${route}"]`).click();
      assert(await page.locator('details.tool-panel[open]').count() === 0, 'SHIELDOSE-2 panels start collapsed');
      const form = page.locator('#lookup');
      const ruby = page.locator('#ruby-panel');
      const open = () => form.locator('summary').click();
      const run = () => form.locator('[data-run]').click();
      const first = form.locator('tbody tr').first();
      await open();
      await run();
      await first.waitFor();
      assert(Number(await first.locator('td').last().textContent()) > 0, 'SHIELDOSE-2 computes finite dose');
      for (const [kind, extension] of [['csv', '.csv'], ['json', '.json'], ['rb', '.rb'], ['svg', '.drawio.svg']]) {
        const pending = page.waitForEvent('download');
        await form.locator(`[data-save="${kind}"]`).click();
        assert((await pending).suggestedFilename() === 'shieldose2' + extension, 'SHIELDOSE-2 download: ' + kind);
      }
      const duration = page.locator('#duration_s');
      await duration.fill('');
      await duration.press('Minus');
      assert(await duration.evaluate((input) => input.validity.badInput), 'SHIELDOSE-2 badInput precondition');
      await run();
      await form.getByText('捕捉期間に有効な数字を入力してください。').waitFor();
      await duration.fill('1');
      const other = await context.newPage();
      await other.goto(base + route);
      await page.locator('#geometry').selectOption('spherical');
      await page.locator('#depths').fill('5\n7\n15\n25\n50');
      await other.waitForFunction(() => document.getElementById('depths').value === '5\n7\n15\n25\n50');
      await run();
      await first.getByText('未評価').first().waitFor();
      await other.close();
      await page.getByText('保存履歴（元に戻す）').click();
      await page.getByRole('button', { name: 'この状態へ戻す' }).last().click();
      assert((await page.locator('#depths').inputValue()).startsWith('0.1'), 'SHIELDOSE-2 restores depths');
      await ruby.locator(':scope > summary').click();
      assert(await ruby.locator('details[open]').count() === 1, 'SHIELDOSE-2 Ruby help starts expanded');
      const code = await ruby.locator('#ruby').inputValue();
      await ruby.locator('#ruby').fill('puts "SHIELDOSE-2"\n' + code);
      await ruby.locator('[data-run]').click();
      await ruby.locator('tbody tr').first().waitFor();
      await ruby.locator('#ruby-console').getByText('1 | SHIELDOSE-2', { exact: false }).waitFor();
      await page.evaluate(() => navigator.serviceWorker.ready);
      await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
      await context.setOffline(true);
      await page.reload({ waitUntil: 'domcontentloaded' });
      await open();
      await run();
      await first.waitFor();
      await form.locator('img').evaluate((img) => img.decode());
      if (width === 320) await checkNarrowTable(page, '#lookup .tool-table-wrap', 'td:nth-child(2)');
      await page.screenshot({ path: path.join(toolsOutDir, `shieldose2-${width}-${colorScheme}-offline.png`), fullPage: true });
      for (const [suffix, heading] of licenses) {
        await page.locator(`main a[href="${route + suffix}"]`).click();
        await page.getByRole('heading', { name: heading }).waitFor();
        assert(new URL(page.url()).pathname === route + suffix, 'SHIELDOSE-2 license opens offline without redirect');
        await page.locator(`main a[href="${route}"]`).click();
        await page.getByRole('heading', { name: 'SHIELDOSE-2 遮蔽厚と吸収線量' }).waitFor();
      }
      await page.locator(`main a[href="${route}source/"]`).click();
      await page.getByRole('heading', { name: 'SHIELDOSE-2 の対応ソース' }).waitFor();
      assert(new URL(page.url()).pathname === route + 'source/', 'SHIELDOSE-2 source opens offline without redirect');
      const pending = page.waitForEvent('download');
      await page.getByRole('link', { name: 'ソース一式 (ZIP)' }).click();
      assert(!(await (await pending).failure()), 'SHIELDOSE-2 source archive downloads offline');
      assert(errors.length === 0, 'SHIELDOSE-2 page/CSP errors: ' + errors.join(', '));
      console.log(`SHIELDOSE-2 tool: ${width}px ${colorScheme}, online and offline: ok`);
    } finally {
      await context.close();
    }
  }
}

async function checkBeltTool(browser) {
  const route = '/tools/ae8-ap8/';
  for (const [width, colorScheme] of [[320, 'dark'], [1440, 'light']]) {
    const context = await browser.newContext({ viewport: { width, height: 960 }, colorScheme, acceptDownloads: true });
    try {
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.exposeFunction('beltViolation', (directive) => errors.push(directive));
      await page.addInitScript(() => document.addEventListener('securitypolicyviolation',
        (event) => window.beltViolation(event.effectiveDirective)));
      await page.goto(base + '/tools/');
      await page.locator('#auto-run').uncheck();
      await page.locator(`main a[href="${route}"]`).click();
      assert(await page.locator('details.tool-panel[open]').count() === 0, 'AE-8/AP-8 panels start collapsed');
      const form = page.locator('#lookup');
      const ruby = page.locator('#ruby-panel');
      const open = () => page.locator('a[href="#lookup"]').click();
      const run = () => form.locator('[data-run]').click();
      const output = form.locator('[data-output]');
      const first = form.locator('tbody td').nth(1);
      await open();
      await run();
      await first.waitFor();
      assert(Number(await first.textContent()) > 0, 'AE-8/AP-8 integral flux');
      for (const [kind, extension] of [['svg', '.drawio.svg'], ['csv', '.csv'], ['json', '.json'], ['rb', '.rb']]) {
        const pending = page.waitForEvent('download');
        await form.locator(`[data-save="${kind}"]`).click();
        assert((await pending).suggestedFilename() === 'ae8-ap8' + extension, 'AE-8/AP-8 download: ' + kind);
      }
      const e = form.locator('#energies input').first();
      await e.fill('401');
      await run();
      await form.getByText('エネルギーは 0.1～400 MeV の範囲で入力してください。').waitFor();
      assert(await output.isHidden(), 'AE-8/AP-8 invalid result hidden');
      await e.fill('');
      await run();
      await form.getByText('エネルギー 1に有効な数字を入力してください。').waitFor();
      await e.press('e');
      assert(await e.evaluate((input) => input.validity.badInput), 'AE-8/AP-8 badInput precondition');
      await page.locator('#l-shell').fill('2.2');
      await page.waitForFunction(() => JSON.parse(localStorage.getItem('radiation.moe:tools:ae8-ap8:v1'))?.form.l === '2.2');
      const other = await context.newPage();
      await other.goto(base + route);
      await other.locator('a[href="#lookup"]').click();
      assert(await other.locator('#l-shell').inputValue() === '2.2', 'AE-8/AP-8 valid edit persisted beside badInput');
      await other.locator('#b-b0').fill('1.25');
      await page.waitForFunction(() => document.getElementById('b-b0').value === '1.25');
      await page.getByText('保存履歴（元に戻す）').click();
      await page.getByText('B/B₀：1.2 → 1.25').waitFor();
      await page.getByRole('button', { name: 'この状態へ戻す' }).last().click();
      assert(await e.inputValue() === '2', 'AE-8/AP-8 restored initial energy');
      await other.close();
      await page.locator('a[href="#ruby-panel"]').click();
      assert(await ruby.locator('details[open]').count() === 1, 'AE-8/AP-8 Ruby reference starts expanded');
      await ruby.locator('[data-run]').click();
      await ruby.locator('tbody tr').first().waitFor();
      await page.evaluate(() => navigator.serviceWorker.ready);
      await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
      await context.setOffline(true);
      await page.reload({ waitUntil: 'domcontentloaded' });
      await open();
      await run();
      await first.waitFor();
      await form.locator('img').evaluate((img) => img.decode());
      if (width === 320) await checkNarrowTable(page, '#lookup .tool-table-wrap', 'td:nth-child(2)');
      await page.screenshot({ path: path.join(toolsOutDir, `ae8-ap8-${width}-${colorScheme}-offline.png`), fullPage: true });
      const license = '/tools/ae8-ap8/nasa-osa-1.3/';
      const licenseLink = page.getByRole('link', { name: 'NASA Open Source Agreement 1.3（原文）' });
      assert(await licenseLink.getAttribute('href') === license, 'AE-8/AP-8 links to the canonical license URL');
      await licenseLink.click();
      await page.getByRole('heading', { name: 'NASA Open Source Agreement 1.3' }).waitFor();
      assert(new URL(page.url()).pathname === license, 'AE-8/AP-8 license opens offline without a redirect');
      assert(errors.length === 0, 'AE-8/AP-8 page/CSP errors: ' + errors.join(', '));
      console.log(`AE-8/AP-8 tool: ${width}px ${colorScheme}, online and offline: ok`);
    } finally {
      await context.close();
    }
  }
}

async function checkIgrfTool(browser) {
  const route = '/tools/igrf-14/';
  for (const [width, colorScheme] of [[320, 'dark'], [1440, 'light']]) {
    const context = await browser.newContext({ viewport: { width, height: 960 }, colorScheme, acceptDownloads: true });
    try {
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.exposeFunction('igrfViolation', (directive) => errors.push(directive));
      await page.addInitScript(() => document.addEventListener('securitypolicyviolation',
        (event) => window.igrfViolation(event.effectiveDirective)));
      const settings = base + '/tools/';
      await page.goto(settings, { waitUntil: 'networkidle' });
      const link = page.locator(`main a[href="${route}"]`);
      await link.click();
      assert(await page.locator('details.tool-panel[open]').count() === 0, 'IGRF panels start collapsed');
      const form = page.locator('#field-panel');
      const ruby = page.locator('#ruby-panel');
      const open = () => page.locator('a[href="#field-panel"]').click();
      const run = (panel) => panel.locator('[data-run]').click();
      const result = async () => {
        const total = form.locator('tbody tr').nth(1).locator('td').nth(3);
        await total.waitFor();
        assert(Math.abs(Number(await total.textContent()) - 36736) < 1, 'IGRF official reference |B|');
      };
      await open();
      await run(form);
      await result();
      if (width === 320) await checkNarrowTable(page, '#field-panel .tool-table-wrap', 'td:nth-child(5)');
      for (const [key, ext] of [['svg', '.drawio.svg'], ['csv', '.csv'], ['json', '.json'], ['rb', '.rb']]) {
        const pending = page.waitForEvent('download');
        await form.locator(`[data-save="${key}"]`).click();
        assert((await pending).suggestedFilename() === 'igrf-14' + ext, 'IGRF download: ' + ext);
      }
      const year = page.locator('#year');
      await year.fill('2031');
      await run(form);
      await form.locator('[data-status]').filter({ hasText: '1900.0～2030.0' }).waitFor();
      assert(await form.locator('[data-output]').isHidden(), 'IGRF stale output after invalid epoch');
      await year.fill('');
      await year.pressSequentially('2e');
      assert(await year.evaluate((field) => field.validity.badInput), 'IGRF numeric edit is incomplete');
      await run(form);
      await form.locator('[data-status]').filter({ hasText: '有効な数字を入力してください' }).waitFor();
      const coordinate = form.locator('[data-key="coordinates"]').first();
      await coordinate.selectOption('geocentric');
      await page.reload({ waitUntil: 'domcontentloaded' });
      await open();
      assert(await coordinate.inputValue() === 'geocentric', 'IGRF saves valid edits while another input is incomplete');
      const history = page.locator('#storage-status + details');
      await history.locator('summary').click();
      await history.getByRole('button', { name: 'この状態へ戻す' }).last().click();
      assert(await coordinate.inputValue() === 'geodetic' && await year.inputValue() === '2025', 'IGRF restores example');
      await page.locator('a[href="#ruby-panel"]').click();
      assert(await ruby.locator('details[open]').count() === 1, 'IGRF Ruby reference starts expanded');
      const code = page.locator('#ruby');
      const source = await code.inputValue();
      await code.fill('puts "IGRF console"\np :recorded\n' + source);
      await run(ruby);
      await page.locator('#ruby-console').filter({ hasText: 'IGRF console' }).filter({ hasText: ':recorded' }).waitFor();
      await ruby.locator('[data-output]').waitFor();
      await code.fill('value = 1\nvalue = )');
      await run(ruby);
      await page.locator('#ruby-console').filter({ hasText: 'SyntaxError: input.rb:2:' }).waitFor();
      await code.fill(source);
      await page.goto(settings, { waitUntil: 'networkidle' });
      await page.locator('#auto-run').check();
      await link.click();
      await page.locator('#auto-run:checked').waitFor();
      await page.evaluate(() => navigator.serviceWorker.ready);
      await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
      await context.setOffline(true);
      await page.reload({ waitUntil: 'domcontentloaded' });
      await open();
      await result();
      await form.locator('img').evaluate((img) => img.decode());
      if (width === 320) await checkNarrowTable(page, '#field-panel .tool-table-wrap', 'td:nth-child(5)');
      await page.screenshot({ path: path.join(toolsOutDir, `igrf-14-${width}-${colorScheme}-offline.png`), fullPage: true });
      assert(errors.length === 0, 'IGRF page/CSP errors: ' + errors.join(', '));
      console.log(`IGRF-14 tool: ${width}px ${colorScheme}, online and offline: ok`);
    } finally {
      await context.close();
    }
  }
}

async function checkStarTool(browser) {
  const route = '/tools/nist-star/';
  for (const [width, colorScheme] of [[320, 'dark'], [1440, 'light']]) {
    const context = await browser.newContext({ viewport: { width, height: 960 }, colorScheme, acceptDownloads: true });
    try {
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.exposeFunction('starViolation', (directive) => errors.push(directive));
      await page.addInitScript(() => document.addEventListener('securitypolicyviolation',
        (event) => window.starViolation(event.effectiveDirective)));
      const settings = base + '/tools/';
      await page.goto(settings, { waitUntil: 'networkidle' });
      const link = page.locator(`main a[href="${route}"]`);
      await link.click();
      assert(await page.locator('details.tool-panel[open]').count() === 0, 'STAR panels start collapsed');
      const form = page.locator('#lookup');
      const ruby = page.locator('#ruby-panel');
      const open = () => page.locator('a[href="#lookup"]').click();
      const run = (panel) => panel.locator('[data-run]').click();
      const range = () => form.getByRole('cell', { name: '0.1705', exact: true }).waitFor();
      await open();
      await run(form);
      await range();
      if (width === 320) await checkNarrowTable(page, '#lookup .tool-table-wrap', 'td:nth-child(3)');
      for (const [key, ext] of [['svg', '.drawio.svg'], ['csv', '.csv'], ['json', '.json'], ['rb', '.rb']]) {
        const pending = page.waitForEvent('download');
        await form.locator(`[data-save="${key}"]`).click();
        assert((await pending).suggestedFilename() === 'nist-star' + ext, 'STAR download: ' + ext);
      }
      const energy = page.locator('#energies input').first();
      await energy.fill('0.0001');
      await run(form);
      await form.locator('[data-status]').filter({ hasText: '範囲で入力してください' }).waitFor();
      assert(await form.locator('[data-output]').isHidden(), 'STAR stale output after out-of-range input');
      await energy.fill('');
      await energy.pressSequentially('6e');
      assert(await energy.evaluate((field) => field.validity.badInput), 'STAR numeric edit is incomplete');
      await run(form);
      await form.locator('[data-status]').filter({ hasText: '有効な数字を入力してください' }).waitFor();
      await page.locator('#material').selectOption('si');
      await page.reload({ waitUntil: 'domcontentloaded' });
      await open();
      assert(await page.locator('#material').inputValue() === 'si', 'STAR preserves valid edits despite bad input');
      const history = page.locator('#storage-status + details');
      await history.locator('summary').click();
      await history.locator('pre').filter({ hasText: '材料：Al → Si' }).first().waitFor();
      await history.getByRole('button', { name: 'この状態へ戻す' }).last().click();
      assert(await page.locator('#material').inputValue() === 'al' && await energy.inputValue() === '10', 'STAR restores the initial form');
      await page.locator('a[href="#ruby-panel"]').click();
      assert(await ruby.locator('details[open]').count() === 1, 'STAR Ruby reference starts expanded');
      const code = page.locator('#ruby');
      const source = await code.inputValue();
      await code.fill('puts "STAR console"\np :recorded\n' + source);
      await run(ruby);
      await page.locator('#ruby-console').filter({ hasText: 'STAR console' }).filter({ hasText: ':recorded' }).waitFor();
      await ruby.locator('[data-output]').waitFor();
      await code.fill('value = 1\nvalue = )');
      await run(ruby);
      await page.locator('#ruby-console').filter({ hasText: 'SyntaxError: input.rb:2:' }).waitFor();
      const oversizedSource = '#'.padEnd(65537, 'x') + '\n' + source;
      await code.fill(oversizedSource);
      await run(ruby);
      await ruby.locator('[data-status]').filter({ hasText: '64 KiB' }).waitFor();
      await page.locator('#material').selectOption('water');
      await page.reload({ waitUntil: 'domcontentloaded' });
      await open();
      assert(await page.locator('#material').inputValue() === 'water', 'STAR restores form edits with oversized Ruby');
      assert(await code.inputValue() === oversizedSource, 'STAR restores oversized Ruby without truncation');
      await history.locator('summary').click();
      await history.getByRole('button', { name: 'この状態へ戻す' }).first().click();
      assert(await page.locator('#material').inputValue() === 'water' && await code.inputValue() === oversizedSource,
        'STAR history retains the latest form and oversized Ruby snapshot');
      await history.getByRole('button', { name: 'この状態へ戻す' }).last().click();
      assert(await page.locator('#material').inputValue() === 'al', 'STAR history restores form after oversized Ruby');
      await page.locator('a[href="#ruby-panel"]').click();
      await code.fill(source);
      await page.goto(settings, { waitUntil: 'networkidle' });
      await page.locator('#auto-run').check();
      await link.click();
      await page.locator('#auto-run:checked').waitFor();
      await page.evaluate(() => navigator.serviceWorker.ready);
      await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
      await context.setOffline(true);
      await page.reload({ waitUntil: 'domcontentloaded' });
      await open();
      await range();
      await page.locator('#degrader-mode').selectOption('areal_density_g_cm2');
      await form.getByRole('cell', { name: '算出', exact: true }).first().waitFor();
      await form.locator('img').evaluate((img) => img.decode());
      if (width === 320) await checkNarrowTable(page, '#lookup .tool-table-wrap', 'td:nth-child(3)');
      await page.screenshot({ path: path.join(toolsOutDir, `nist-star-${width}-${colorScheme}-offline.png`), fullPage: true });
      assert(errors.length === 0, 'STAR page/CSP errors: ' + errors.join(', '));
      console.log(`NIST STAR tool: ${width}px ${colorScheme}, online and offline: ok`);
    } finally {
      await context.close();
    }
  }
}

async function checkSeeRateTool(browser) {
  const route = '/tools/see-rate-convolution/';
  for (const [width, colorScheme] of [[320, 'dark'], [1440, 'light']]) {
    const context = await browser.newContext({ viewport: { width, height: 960 }, colorScheme, acceptDownloads: true });
    try {
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.exposeFunction('rateViolation', (directive) => errors.push(directive));
      await page.addInitScript(() => document.addEventListener('securitypolicyviolation',
        (event) => window.rateViolation(event.effectiveDirective)));
      const settings = base + '/tools/';
      await page.goto(settings, { waitUntil: 'networkidle' });
      const link = page.locator('main a[href="' + route + '"]');
      const open = () => page.locator('a[href="#spectrum"]').click();
      await link.click();
      assert(await page.locator('details.tool-panel[open]').count() === 0, 'SEE rate panels start collapsed');
      const form = page.locator('#spectrum');
      const ruby = page.locator('#ruby-panel');
      const run = (panel) => panel.locator('[data-run]').click();
      const expected = (value) => form.locator('[data-expected]').filter({ hasText: value }).waitFor();
      await open();
      await run(form);
      await expected('1.000000e-2');
      await form.locator('[data-coverage]').filter({ hasText: '5.000000e+1 %' }).waitFor();
      await form.getByRole('cell', { name: '未評価', exact: true }).waitFor();
      if (width === 320) await checkNarrowTable(page, '#spectrum .tool-table-wrap', 'td:nth-child(3)');
      for (const [key, ext] of [['svg', '.drawio.svg'], ['csv', '.csv'], ['json', '.json'], ['rb', '.rb']]) {
        const pending = page.waitForEvent('download');
        await form.locator('[data-save="' + key + '"]').click();
        assert((await pending).suggestedFilename().endsWith(ext), 'SEE rate download: ' + ext);
      }
      const secondBin = page.locator('#bins fieldset').nth(1).locator('[data-key="coordinate"]');
      await secondBin.fill('20');
      await run(form);
      await expected('1.500000e-2');
      await form.locator('[data-coverage]').filter({ hasText: '2.500000e+1 %' }).waitFor();
      await form.getByRole('cell', { name: '一部未評価', exact: true }).waitFor();
      await secondBin.fill('24');
      await page.locator('#exposure').selectOption('fluence');
      await page.locator('#axis').selectOption('heavy_ion_let_mev_cm2_mg');
      await page.locator('#model').selectOption('weibull');
      await form.locator('[data-key="mission"]').fill('');
      await run(form);
      await expected('6.321206e-2');
      await form.locator('[data-rate]').filter({ hasText: '期間フルエンスからは算出しません' }).waitFor();
      const mission = form.locator('[data-key="mission"]');
      const devices = form.locator('[data-key="device_count"]');
      await mission.pressSequentially('6e');
      assert(await mission.evaluate((field) => field.validity.badInput), 'SEE rate incomplete optional number fixture');
      await run(form);
      await form.locator('[data-status]').filter({ hasText: '期間に数値を入力してください' }).waitFor();
      assert(await form.locator('[data-output]').isHidden(), 'SEE rate stale output after bad input');
      await devices.fill('3');
      await page.reload({ waitUntil: 'domcontentloaded' });
      await open();
      assert(await devices.inputValue() === '3', 'SEE rate saves device count despite incomplete period');
      const history = page.locator('#storage-status + details');
      await history.locator('summary').click();
      await history.locator('pre').filter({ hasText: '台数：1 → 3' }).first().waitFor();
      await history.getByRole('button', { name: 'この状態へ戻す' }).last().click();
      assert(await devices.inputValue() === '1', 'SEE rate restores original device count');
      assert(await page.locator('#axis').inputValue() === 'proton_energy_mev', 'SEE rate restores original axis');
      await page.locator('a[href="#ruby-panel"]').click();
      assert(await ruby.locator('details[open]').count() === 1, 'SEE rate Ruby reference starts expanded');
      const source = await page.locator('#ruby').inputValue();
      await page.locator('#ruby').fill('puts "rate console"\np :recorded\n' + source);
      await run(ruby);
      await page.locator('#ruby-console').filter({ hasText: 'rate console' }).filter({ hasText: ':recorded' }).waitFor();
      await ruby.locator('[data-output]').waitFor();
      await page.locator('#ruby').fill('value = 1\nvalue = )');
      await run(ruby);
      await page.locator('#ruby-console').filter({ hasText: 'SyntaxError: input.rb:2:' }).waitFor();
      await page.locator('#ruby').fill(source);
      await page.goto(settings, { waitUntil: 'networkidle' });
      await page.locator('#auto-run').check();
      await link.click();
      await page.locator('#auto-run:checked').waitFor();
      await page.evaluate(() => navigator.serviceWorker.ready);
      await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
      await context.setOffline(true);
      await page.reload({ waitUntil: 'domcontentloaded' });
      await open();
      await expected('1.000000e-2');
      await form.locator('img').evaluate((img) => img.decode());
      await page.screenshot({ path: path.join(toolsOutDir, `see-rate-${width}-${colorScheme}-offline.png`), fullPage: true });
      assert(errors.length === 0, 'SEE rate page/CSP errors: ' + errors.join(', '));
      console.log(`SEE rate tool: ${width}px ${colorScheme}, online and offline: ok`);
    } finally {
      await context.close();
    }
  }
}

async function checkShieldingTool(browser) {
  const route = '/tools/shielding-dose-curve/';
  for (const [width, colorScheme] of [[320, 'dark'], [1440, 'light']]) {
    const context = await browser.newContext({ viewport: { width, height: 960 }, colorScheme, acceptDownloads: true });
    try {
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.exposeFunction('shieldViolation', (directive) => errors.push(directive));
      await page.addInitScript(() => document.addEventListener('securitypolicyviolation',
        (event) => window.shieldViolation(event.effectiveDirective)));
      await page.goto(base + '/tools/', { waitUntil: 'networkidle' });
      const link = page.locator('main a[href="' + route + '"]');
      await link.click();
      assert(await page.locator('details.tool-panel[open]').count() === 0, 'shielding panels start collapsed');
      const form = page.locator('#curves-panel');
      const ruby = page.locator('#ruby-panel');
      const queryTable = form.locator('[data-query-table]');
      const run = (panel) => panel.locator('[data-run]').click();
      const dose = () => queryTable.getByRole('cell', { name: '2.000000e+1', exact: true }).waitFor();
      await page.locator('a[href="#curves-panel"]').click();
      await run(form);
      await dose();
      await queryTable.getByRole('cell', { name: '8.000000e-1', exact: true }).waitFor();
      await queryTable.getByRole('cell', { name: '範囲外', exact: true }).waitFor();
      if (width === 320) await checkNarrowTable(page, '#curves-panel [data-query-table]', 'td:nth-child(3)');
      for (const [key, ext] of [['svg', '.drawio.svg'], ['csv', '.csv'], ['json', '.json'], ['rb', '.rb']]) {
        const pending = page.waitForEvent('download');
        await form.locator('[data-save="' + key + '"]').click();
        assert((await pending).suggestedFilename().endsWith(ext), 'shielding download: ' + ext);
      }
      await page.locator('#output-axis').selectOption('areal_g_cm2');
      await page.locator('#target-dose').fill('40');
      await page.locator('#rdm').fill('2');
      await run(form);
      await form.locator('[data-target-table]').getByRole('cell', { name: '5.400000e-1', exact: true }).waitFor();
      const density = page.locator('#density');
      await density.fill('');
      await density.pressSequentially('6e');
      assert(await density.evaluate((field) => field.validity.badInput), 'shielding incomplete number fixture');
      await run(form);
      await form.locator('[data-status]').filter({ hasText: 'Al の密度に数値を入力してください' }).waitFor();
      assert(await form.locator('[data-output]').isHidden(), 'shielding stale result after invalid input');
      await page.locator('#rdm').fill('3');
      assert(await density.evaluate((field) => field.validity.badInput), 'incomplete density remains while editing RDM');
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.locator('a[href="#curves-panel"]').click();
      assert(await page.locator('#rdm').inputValue() === '3', 'draft preserves RDM while density is incomplete');
      await density.fill('2.7');
      const history = page.locator('#storage-status + details');
      await history.locator('summary').click();
      await history.locator('pre').filter({ hasText: '結果の深さの単位：mm Al → g/cm²' }).first().waitFor();
      await history.getByRole('button', { name: 'この状態へ戻す' }).last().click();
      assert(await page.locator('#output-axis').inputValue() === 'al_mm', 'shielding history restores axis');
      await page.locator('a[href="#ruby-panel"]').click();
      assert(await ruby.locator('details[open]').count() === 1, 'shielding Ruby reference starts expanded');
      const source = await page.locator('#ruby').inputValue();
      await page.locator('#ruby').fill('puts "shield console"\np :recorded\n' + source);
      await run(ruby);
      await page.locator('#ruby-console').filter({ hasText: 'shield console' }).filter({ hasText: ':recorded' }).waitFor();
      await ruby.locator('[data-output]').waitFor();
      await page.locator('#ruby').fill('value = 1\nvalue = )');
      await run(ruby);
      await page.locator('#ruby-console').filter({ hasText: 'SyntaxError: input.rb:2:' }).waitFor();
      await page.locator('#ruby').fill(source);
      await page.goto(base + '/tools/', { waitUntil: 'networkidle' });
      await page.locator('#auto-run').check();
      await link.click();
      await page.locator('#auto-run:checked').waitFor();
      await page.evaluate(() => navigator.serviceWorker.ready);
      await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
      await context.setOffline(true);
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.locator('a[href="#curves-panel"]').click();
      await dose();
      await form.locator('img').evaluate((img) => img.decode());
      await page.screenshot({ path: path.join(toolsOutDir, `shielding-${width}-${colorScheme}-offline.png`), fullPage: true });
      assert(errors.length === 0, 'shielding page/CSP errors: ' + errors.join(', '));
      console.log(`Shielding tool: ${width}px ${colorScheme}, online and offline: ok`);
    } finally {
      await context.close();
    }
  }
}

async function checkDddTool(browser) {
  const route = '/tools/ddd-niel/';
  for (const [width, colorScheme] of [[320, 'dark'], [1440, 'light']]) {
    const context = await browser.newContext({ viewport: { width, height: 960 }, colorScheme, acceptDownloads: true });
    try {
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.exposeFunction('dddViolation', (directive) => errors.push(directive));
      await page.addInitScript(() => document.addEventListener('securitypolicyviolation',
        (event) => window.dddViolation(event.effectiveDirective)));
      await page.goto(base + '/tools/', { waitUntil: 'networkidle' });
      await page.locator('main a[href="' + route + '"]').click();
      assert(await page.locator('details.tool-panel[open]').count() === 0, 'DDD panels should start collapsed');
      const spectrum = page.locator('#spectrum');
      const ruby = page.locator('#ruby-panel');
      const run = (panel) => panel.locator('[data-run]').click();
      const total = (value) => spectrum.locator('[data-ddd]').filter({ hasText: value }).waitFor();
      await page.locator('a[href="#spectrum"]').click();
      await run(spectrum);
      await total('5.800000e+5');
      await spectrum.locator('[data-equivalent]').filter({ hasText: '2.900000e+8' }).waitFor();
      const layout = await spectrum.locator('.tool-table-wrap').evaluate((wrap) => ({
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        scroll: wrap.scrollWidth > wrap.clientWidth,
        nowrap: getComputedStyle(wrap.querySelector('td:nth-child(3)')).whiteSpace,
      }));
      assert(layout.overflow === 0 && layout.nowrap === 'nowrap' && (width !== 320 || layout.scroll), 'DDD table must scroll without page overflow');
      for (const [key, ext] of [['svg', '.drawio.svg'], ['csv', '.csv'], ['json', '.json'], ['rb', '.rb']]) {
        const pending = page.waitForEvent('download');
        await spectrum.locator('[data-save="' + key + '"]').click();
        assert((await pending).suggestedFilename().endsWith(ext), 'DDD download: ' + ext);
      }
      const energy = spectrum.locator('[data-key="energy_mev"]').first();
      await energy.fill('');
      await energy.pressSequentially('6e');
      assert(await energy.evaluate((field) => field.validity.badInput), 'DDD incomplete number fixture');
      await run(spectrum);
      await spectrum.locator('[data-status]').filter({ hasText: 'に数値を入力してください' }).waitFor();
      assert(await spectrum.locator('[data-output]').isHidden(), 'DDD stale result after invalid input');
      await energy.fill('10');
      await page.locator('#add-bin').click();
      await run(spectrum);
      await spectrum.locator('[data-status]').filter({ hasText: 'ビン 3・代表エネルギー' }).waitFor();
      await spectrum.locator('[data-remove]').last().click();
      const fluence = spectrum.locator('[data-key="fluence_cm2"]').first();
      await fluence.fill('2e8');
      await page.locator('#storage-status').filter({ hasText: '最終保存' }).waitFor();
      const history = page.locator('#storage-status + details');
      await history.locator('summary').click();
      await history.locator('pre').filter({ hasText: '1e8 → 2e8' }).first().waitFor();
      await history.getByRole('button', { name: 'この状態へ戻す' }).last().click();
      assert(await fluence.inputValue() === '1e8', 'DDD restore should restore fluence');
      await page.locator('a[href="#ruby-panel"]').click();
      assert(await ruby.locator('details[open]').count() === 1, 'DDD Ruby reference should start expanded');
      const source = await page.locator('#ruby').inputValue();
      await page.locator('#ruby').fill('puts "ddd console"\n' + source);
      await run(ruby);
      await page.locator('#ruby-console').filter({ hasText: 'ddd console' }).waitFor();
      await ruby.locator('[data-output]').waitFor();
      await page.locator('#ruby').fill('value = 1\nvalue = )');
      await run(ruby);
      await page.locator('#ruby-console').filter({ hasText: 'SyntaxError: input.rb:2:' }).waitFor();
      assert(await ruby.locator('[data-output]').isHidden(), 'DDD stale Ruby result after error');
      await page.locator('#ruby').fill(source);
      await page.goto(base + '/tools/', { waitUntil: 'networkidle' });
      await page.locator('#auto-run').check();
      await page.locator('main a[href="' + route + '"]').click();
      await page.locator('#auto-run:checked').waitFor();
      await page.evaluate(() => navigator.serviceWorker.ready);
      await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
      await context.setOffline(true);
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.locator('a[href="#spectrum"]').click();
      await total('5.800000e+5');
      await spectrum.locator('img').evaluate((img) => img.decode());
      await page.screenshot({ path: path.join(toolsOutDir, `ddd-${width}-${colorScheme}-offline.png`), fullPage: true });
      assert(errors.length === 0, 'DDD page/CSP errors: ' + errors.join(', '));
      console.log(`DDD tool: ${width}px ${colorScheme}, online and offline: ok`);
    } finally {
      await context.close();
    }
  }
}

async function checkTidTool(browser) {
  const route = '/tools/tid-rdm/';
  for (const [width, colorScheme] of [[320, 'dark'], [1440, 'light']]) {
    const context = await browser.newContext({ viewport: { width, height: 960 }, colorScheme, acceptDownloads: true });
    try {
      const page = await context.newPage();
      const violations = [];
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.exposeFunction('tidViolation', (directive) => violations.push(directive));
      await page.addInitScript(() => document.addEventListener('securitypolicyviolation',
        (event) => window.tidViolation(event.effectiveDirective)));
      await page.goto(base + route, { waitUntil: 'networkidle' });
      assert(await page.locator('details.tool-panel[open]').count() === 0, 'TID panels should start collapsed');
      const open = (id) => page.locator('a[href="#' + id + '"]').click();
      const run = (id) => page.locator('#' + id + ' [data-run]').click();
      const body = (id) => page.locator('#' + id + ' tbody');
      const waitText = (id, text) => body(id).getByText(text, { exact: true }).waitFor();
      await open('units');
      await run('units');
      await waitText('units', '10 Gy(Si)');
      await waitText('units', '0.27 g/cm²');
      const dose = page.locator('#units [data-key="dose-value"]');
      const thickness = page.locator('#units [data-key="thickness_mm"]');
      await dose.fill('');
      await run('units');
      await waitText('units', '0.27 g/cm²');
      assert(await body('units').getByText('10 Gy(Si)', { exact: true }).count() === 0, 'TID retained dose without input');
      await thickness.fill('');
      await run('units');
      await page.locator('#units [data-status]').filter({ hasText: 'いずれかを入力してください。' }).waitFor();
      await dose.fill('1');
      await run('units');
      await waitText('units', '10 Gy(Si)');
      assert(await body('units').getByText('0.27 g/cm²', { exact: true }).count() === 0, 'TID retained areal density without input');
      await thickness.fill('1');
      await open('let');
      await run('let');
      await body('let').getByText(/16\.02176634.* Gy\(Si\)/).waitFor();
      await open('margin');
      await run('margin');
      await waitText('margin', '必要線量以上');

      const margin = page.locator('#margin');
      for (const [format, extension] of [['svg', '.drawio.svg'], ['csv', '.csv'], ['json', '.json'], ['rb', '.rb']]) {
        const download = page.waitForEvent('download');
        await margin.locator('[data-save="' + format + '"]').click();
        const file = await download;
        assert(file.suggestedFilename().endsWith(extension), 'unexpected TID ' + format + ' filename');
        const text = fs.readFileSync(await file.path(), 'utf8');
        if (format === 'svg') assert(text.includes('<text') && text.includes('&lt;mxfile&gt;') && !text.includes('foreignObject'), 'unsafe or uneditable TID SVG');
        if (format === 'json') assert(JSON.parse(text).rows[0].required_gy === 60, 'incorrect TID JSON');
        if (format === 'csv') assert(text.includes('required_gy') && text.includes('60'), 'incorrect TID CSV');
        if (format === 'rb') assert(text.includes('Radiation::TID.new do |tid|'), 'incorrect TID Ruby');
      }
      await page.locator('#add-case').click();
      const cases = margin.locator('fieldset');
      const factor = cases.last().locator('[data-key="rdm"]');
      await factor.fill('2');
      assert(await margin.locator('[data-output]').isHidden(), 'editing must invalidate TID exports');
      await run('margin');
      await waitText('margin', '80 Gy(Si)');
      await waitText('margin', '必要線量未満');
      assert(await page.evaluate(() => document.documentElement.scrollWidth === innerWidth), 'TID page overflow');
      assert(await body('margin').locator('td').last().evaluate((td) => getComputedStyle(td).whiteSpace === 'nowrap'), 'TID values wrap');
      await page.locator('#storage-status[data-state="ok"]').filter({ hasText: '最終保存' }).waitFor();
      await page.getByText('保存履歴（元に戻す）', { exact: true }).click();
      await page.getByText(/条件 2・要求 RDM：未入力 → 2/).waitFor();
      await factor.fill('');
      await run('margin');
      await margin.locator('[data-status]').filter({ hasText: /要求 RDMを入力/ }).waitFor();
      await factor.fill('2');
      const tested = cases.last().locator('[data-key="tested_gy"]');
      await tested.fill('');
      await tested.pressSequentially('6e');
      assert(await tested.evaluate((input) => input.validity.badInput), 'TID test did not create incomplete numeric input');
      await run('margin');
      await margin.locator('[data-status]').filter({ hasText: '比較する試験線量を有効な数値で入力' }).waitFor();
      assert(await margin.locator('[data-output]').isHidden(), 'TID accepted incomplete optional numeric input');
      await tested.fill('60');
      await cases.last().locator('[data-key="tested_material"]').selectOption('si_o2');
      await factor.fill('2');
      await run('margin');
      await margin.locator('[data-status]').filter({ hasText: '同じ材料' }).waitFor();
      await page.getByRole('button', { name: 'この状態へ戻す' }).last().click();
      await run('margin');
      await waitText('margin', '必要線量以上');

      const unitCase = cases.first();
      await unitCase.locator('[data-key="design_gy"]').fill('4');
      await unitCase.locator('[data-key="design_unit"]').selectOption('krad');
      await unitCase.locator('[data-key="tested_gy"]').fill('6000');
      await unitCase.locator('[data-key="tested_unit"]').selectOption('rad');
      await unitCase.locator('[data-key="output_unit"]').selectOption('krad');
      await run('margin');
      await waitText('margin', '必要線量以上');
      assert(await body('margin').getByText('6 krad(Si)', { exact: true }).count() === 2, 'TID margin did not show both doses in krad');

      await open('ruby-panel');
      const ruby = page.locator('#ruby');
      await ruby.fill('puts "TID ready"\nRadiation::TID.new do |tid|\n  tid.dose(material: :si_o2, value: 1, from: :krad, to: :gy)\nend');
      await run('ruby-panel');
      await waitText('ruby-panel', '10 Gy(SiO₂)');
      await page.locator('#ruby-console').filter({ hasText: 'TID ready' }).waitFor();
      await ruby.fill('one = 1\none = )');
      await run('ruby-panel');
      await page.locator('#ruby-console').filter({ hasText: /SyntaxError: input\.rb:2:/ }).waitFor();
      await page.evaluate(async () => {
        await navigator.serviceWorker.ready;
      });
      await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
      await context.setOffline(true);
      await page.reload({ waitUntil: 'networkidle' });
      await open('margin');
      await run('margin');
      await waitText('margin', '必要線量以上');
      assert(violations.length === 0 && errors.length === 0, 'TID policy or JS errors: ' + [...violations, ...errors]);
      await page.screenshot({ path: path.join(toolsOutDir, 'tid-' + width + '-' + colorScheme + '-offline.png'), fullPage: true });
    } finally {
      await context.close();
    }
  }
}

async function checkSeeTool(browser) {
  fs.mkdirSync(toolsOutDir, { recursive: true });
  const route = '/tools/see-cross-section/';
  for (const [width, colorScheme] of [[320, 'dark'], [1440, 'light']]) {
    const ctx = await browser.newContext({ viewport: { width, height: 960 }, colorScheme });
    try {
      await ctx.addInitScript(() => {
        window.cspViolations = [];
        addEventListener('securitypolicyviolation', (event) => window.cspViolations.push(event.violatedDirective));
        Object.defineProperty(document, 'modelContext', { value: undefined });
        Object.defineProperty(navigator, 'modelContext', { value: {
          registerTool(tool, { signal }) {
            const key = tool.name === 'radiation_see_run_ruby' ? 'seeTool' : 'fluenceTool';
            if (window[key]) throw new Error('duplicate tool');
            window[key] = tool;
            signal.addEventListener('abort', () => { window[key] = null; }, { once: true });
          },
        } });
      });
      const testPage = await ctx.newPage();
      const errors = [];
      ctx.on('request', (request) => {
        if (new URL(request.url()).origin !== new URL(base).origin) errors.push(request.url());
      });
      testPage.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
      testPage.on('pageerror', (error) => errors.push(error.message));
      const response = await testPage.goto(base + route);
      assert(response?.status() === 200, 'SEE tool did not return HTTP 200');
      await testPage.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
      const onlineCsp = (await response.headerValue('content-security-policy')) ?? '';
      assert(onlineCsp.includes("script-src 'self' 'wasm-unsafe-eval'") && !onlineCsp.includes(',')
        && onlineCsp.includes("connect-src 'none'"), 'SEE tool CSP is not scoped and detached correctly');

      for (const offline of [false, true]) {
        if (offline) {
          await ctx.setOffline(true);
          const cached = await testPage.reload();
          assert(cached?.status() === 200 && cached.fromServiceWorker(), 'SEE tool was not available offline');
        }
        assert(!await testPage.locator('#run').isVisible(), 'SEE input started open');
        await testPage.locator('#see-points > summary').click();
        await testPage.locator('#preset').selectOption('sweep');
        await testPage.locator('#use-tilt').check();
        await testPage.locator('#weibull-mode').selectOption('fit');
        const advanced = testPage.locator('#see-points .tool-advanced');
        assert(!await advanced.evaluate((details) => details.open), 'Ruby settings are open by default');
        assert((await testPage.locator('#ruby').inputValue()).includes('see.tilt'), 'GUI did not generate Ruby');
        assert(!await testPage.locator('#auto-run').isChecked(), 'automatic calculation is enabled by default');
        assert(await testPage.getByRole('button', { name: '計算を実行', exact: true }).isVisible(), 'run button is inside Ruby settings');
        await testPage.locator('#run').focus();
        assert(!await testPage.locator('#run-tip').isVisible(), 'focusing the SEE run button showed its tooltip');
        await testPage.locator('#run').press('Enter');
        await testPage.getByText('未評価', { exact: true }).waitFor();
        assert(await testPage.getByText('観測して0件', { exact: true }).count() === 1, '0 events were not distinguished');
        assert((await testPage.locator('#tilt-result').textContent()).includes('2.000000e+1'), 'tilt calculation is incorrect');
        await testPage.locator('#weibull-result').getByText(/ワイブル参考フィット：.*σ_sat.*E_th/).waitFor();
        await testPage.locator('#plot').evaluate((plot) => plot.decode());
        if (width === 320) await checkNarrowTable(testPage, '#table-wrap', '#rows td:not(:nth-child(4))');
        assert(await testPage.evaluate(() => document.documentElement.scrollWidth === innerWidth), 'SEE tool overflows');
        assert((await testPage.evaluate(() => window.cspViolations)).length === 0, 'SEE tool CSP violation');
        assert(errors.length === 0, `SEE tool browser errors: ${JSON.stringify(errors)}`);
        const file = path.join(toolsOutDir, `see-${width}-${colorScheme}-${offline ? 'offline' : 'online'}.png`);
        await testPage.screenshot({ path: file, fullPage: true });
        await advanced.locator(':scope > summary').click();
        assert(await advanced.locator('details[open] > summary').getByText('Ruby のクラスとメソッド').isVisible(),
          'Ruby reference started closed');
        await advanced.locator('#highlighted .tok-number').first().waitFor();
        assert(await testPage.evaluate(() => document.documentElement.scrollWidth === innerWidth), 'expanded Ruby editor overflows');
        if (!offline) await testPage.screenshot({ path: path.join(toolsOutDir, `see-${width}-${colorScheme}-ruby.png`), fullPage: true });
        await testPage.locator('#weibull-mode').selectOption('off');
        console.log(`SEE tool: ${width}px ${colorScheme}, ${offline ? 'offline' : 'online'}: ok (${file})`);
      }
      const downloads = [
        ['#save-svg', 'see-cross-section.drawio.svg'],
        ['#save-csv', 'see-cross-section.csv'],
        ['#save-json', 'see-cross-section.json'],
        ['#save-ruby', 'see-cross-section.rb'],
      ];
      for (const [button, filename] of downloads) {
        const pending = testPage.waitForEvent('download');
        await testPage.locator(button).click();
        const download = await pending;
        assert(download.suggestedFilename() === filename && await download.failure() === null, `download failed: ${filename}`);
      }
      await testPage.locator('#open-ruby').setInputFiles({
        name: 'empty.rb', mimeType: 'text/plain', buffer: Buffer.from('Radiation::SEE.sweep([])'),
      });
      await testPage.getByText('Ruby ファイルを読み込みました。コードはまだ実行していません。').waitFor();
      await testPage.locator('#run').click();
      await testPage.getByText(/^0 点。/).waitFor();
      await testPage.locator('#preset').selectOption('single');
      assert(await testPage.locator('#ruby').inputValue() === 'Radiation::SEE.sweep([])', 'GUI discarded imported Ruby');
      await testPage.locator('#regenerate').click();
      assert((await testPage.locator('#ruby').inputValue()).includes('see.point'), 'explicit regeneration failed');
      await testPage.locator('#ruby').fill('while true; end');
      await testPage.locator('#preset').selectOption('sweep');
      assert(await testPage.locator('#ruby').inputValue() === 'while true; end', 'GUI discarded edited Ruby');
      await testPage.locator('#run').click();
      await testPage.locator('#run-status').getByText(/上限を超え|制限時間を超え/).waitFor();
      await testPage.locator('#auto-run').check();
      await testPage.locator('#ruby').fill('Radiation::SEE.new');
      assert(await testPage.getByText(/^0 点。/).count() === 0, 'Ruby recalculated before the edit was committed');
      await testPage.locator('#ruby').blur();
      await testPage.getByText(/^0 点。/).waitFor();
      await testPage.locator('#regenerate').click();
      await testPage.getByText('観測して0件', { exact: true }).waitFor();
      await testPage.locator('#preset').selectOption('single');
      await testPage.waitForFunction(() => document.querySelectorAll('#rows tr').length === 1);
      await testPage.locator('#ruby').fill('nil');
      await testPage.locator('#ruby').blur();
      await testPage.locator('#run-status').getByText(/Ruby が返した計算条件/).waitFor();
      await testPage.locator('#auto-run').uncheck();
      assert(await testPage.evaluate(async () => {
        const { requestWorker } = await import('/tools/lib/worker-host.js');
        try {
          await requestWorker('run', 'while true; end', 1);
          return false;
        } catch (error) {
          return error.message.includes('制限時間を超え');
        }
      }), 'Worker wall-clock deadline was not enforced');
      const mcp = testPage.locator('#webmcp');
      assert(!await testPage.evaluate(() => Boolean(window.seeTool)), 'WebMCP registered without consent');
      const settings = await testPage.context().newPage();
      await settings.goto(base + '/tools/');
      const globalMcp = settings.locator('#webmcp');
      await globalMcp.check();
      await testPage.waitForFunction(() => Boolean(window.seeTool && window.fluenceTool));
      await globalMcp.uncheck();
      await testPage.waitForFunction(() => !window.seeTool && !window.fluenceTool);
      await settings.close();
      await mcp.check();
      assert(await testPage.evaluate(() => Boolean(window.seeTool)), 'WebMCP registration failed');
      await mcp.uncheck();
      assert(!await testPage.evaluate(() => Boolean(window.seeTool)), 'WebMCP tool survived opting out');
      await mcp.check();
      assert(await testPage.evaluate(() => Boolean(window.seeTool)), 'WebMCP did not register again');
      const mcpSource = [
        'Radiation::SEE.new do |see|',
        '  see.point(energy_mev: 30, fluence_cm2: 1e7, events: 0)',
        '  see.point(energy_mev: 60, fluence_cm2: 2e7, events: nil)',
        'end',
      ].join('\n');
      const mcpResult = await testPage.evaluate(async (code) => {
        const tool = window.seeTool;
        if (tool.name !== 'radiation_see_run_ruby') throw new Error('incorrect WebMCP tool');
        const unchanged = document.querySelector('#ruby').value;
        for (const input of [{ code: '' }, { code: 'あ'.repeat(6000) }, { energy_mev: 30 }]) {
          if (!(await tool.execute(input)).isError || document.querySelector('#ruby').value !== unchanged) {
            throw new Error('invalid WebMCP call modified editor');
          }
        }
        return tool.execute({ code });
      }, mcpSource);
      assert(mcpResult.structuredContent?.spec.points.length === 2, 'WebMCP did not return a sweep');
      assert(await testPage.locator('#ruby').inputValue() === mcpSource, 'WebMCP did not update editor');
      await testPage.locator('#highlighted .tok-keyword').first().waitFor();
      await testPage.getByText('未評価', { exact: true }).waitFor();
      await testPage.locator('#plot').evaluate((plot) => plot.decode());
      assert(await testPage.evaluate(async (code) => {
        const tool = window.seeTool;
        const pending = tool.execute({ code });
        document.querySelector('#webmcp').click();
        return (await pending).isError && (await tool.execute({ code })).isError && !window.seeTool;
      }, mcpSource), 'WebMCP did not abort safely on opt-out');
      const longSource = ('# ' + 'Ruby'.repeat(120) + '\n').repeat(12);
      await testPage.locator('#ruby').fill(longSource);
      await testPage.locator('#highlighted .tok-comment').first().waitFor();
      assert(await testPage.evaluate(async () => {
        const input = document.querySelector('#ruby');
        const backdrop = document.querySelector('#highlighted').parentElement;
        input.scrollTop = input.scrollHeight;
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        return input.scrollTop > 0 && Math.abs(input.scrollTop - backdrop.scrollTop) <= 1
          && input.scrollWidth === input.clientWidth && backdrop.scrollWidth === backdrop.clientWidth;
      }), 'wrapped Ruby and its highlighting drift at the bottom of the editor');
      assert((await testPage.evaluate(() => window.cspViolations)).length === 0 && errors.length === 0,
        `SEE tool browser errors after editing: ${JSON.stringify(errors)}`);
      await testPage.reload();
      await testPage.waitForFunction((source) => document.querySelector('#ruby').value === source, longSource);
      assert(await testPage.locator('#ruby').inputValue() === longSource, 'SEE draft did not preserve Ruby offline');
    } finally {
      await ctx.close();
    }
  }
}

async function checkFluenceTool(browser) {
  for (const [width, colorScheme] of [[320, 'dark'], [1440, 'light']]) {
    const ctx = await browser.newContext({ viewport: { width, height: 960 }, colorScheme });
    try {
      const page = await ctx.newPage();
      const errors = [];
      page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });
      page.on('pageerror', (error) => errors.push(error.message));
      const route = '/tools/see-cross-section/';
      assert((await page.goto(base + route))?.status() === 200, 'fluence page failed to load');
      await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
      const plan = page.locator('#fluence-planning');
      assert(await plan.locator('[name="duration"]').count() === 1, 'new plan did not start with one interval');
      assert(!await plan.locator('#fluence-run').isVisible(), 'trial plan started open');
      await page.locator('a[href="#fluence-planning"]').click();
      assert(await plan.locator('#fluence-run').isVisible(), 'workflow link did not reopen trial plan');
      await plan.locator(':scope > summary').click();
      assert(!await plan.locator('#fluence-run').isVisible(), 'trial plan did not collapse');
      await plan.locator(':scope > summary').click();
      assert(await plan.locator('#fluence-plot').count() === 1, 'planning result is outside the plan');
      const planningPreset = plan.getByLabel('区間の入力例');
      const planningDuration = plan.locator('[name="duration"]');
      assert(await planningPreset.locator('option:checked').textContent() === '計測中の1区間 (例)',
        'new plan did not identify the example');
      assert(await planningDuration.inputValue() === '100', 'example duration is incorrect');
      assert(await plan.locator('[name="state"]').inputValue() === 'active', 'example phase is incorrect');
      assert(Number(await plan.locator('[name="flux"]').inputValue()) === 1e5, 'example flux is incorrect');
      await plan.locator('#fluence-run').click();
      await plan.locator('#fluence-summary').getByText(/計測中の累積：1\.000000e\+7.*全入射の累積：1\.000000e\+7/).waitFor();
      const conversion = plan.locator('#fluence-beam-conversion');
      const see = page.locator('#see-points');
      const seePreset = see.getByLabel('入力例');
      assert(await seePreset.locator('option:checked').textContent() === '観測して0件 (例)'
        && await seePreset.locator('option[value="sweep"]').textContent() === '4点スイープ (例)',
        'SEE examples are not labeled consistently');
      assert(!await conversion.locator('#fluence-beam-run').isVisible(), 'beam conversion started open');
      assert(!await see.locator('#run').isVisible(), 'SEE input started open');
      assert(await see.locator('#results #rows, #results #plot, #results #exports').count() === 3,
        'SEE output is outside the input section');
      await page.locator('a[href="#see-points"]').click();
      assert(await see.locator('#run').isVisible(), 'SEE input shortcut did not open the section');
      await see.locator(':scope > summary').click();
      assert(!await see.locator('#run').isVisible(), 'SEE input did not collapse');
      await page.locator('a[href="#results"]').click();
      assert(await see.locator('#result-summary').isVisible(), 'results link did not reopen SEE input');
      await conversion.locator(':scope > summary').click();
      const letHelp = plan.locator('.tool-help[aria-label^="シリコン中で陽子"]');
      const letTip = plan.locator('.tool-tip').filter({ hasText: 'シリコンでの質量阻止能' });
      assert(!await letTip.isVisible(), 'LET explanation started visible');
      await letHelp.focus();
      assert(await letTip.isVisible(), 'LET help badge did not explain the units');
      await page.locator('#fluence-let').focus();
      assert(!await letTip.isVisible(), 'focusing the LET field showed the explanation');
      assert(await page.locator('#event-log, #transfer-fluence, #fluence-target').count() === 0, 'retired controls remain');
      const settings = await ctx.newPage();
      await settings.goto(base + '/tools/');
      await settings.locator('#auto-run').check();
      await page.waitForFunction(() => document.querySelector('#auto-run').checked);
      await page.locator('#auto-run').uncheck();
      await settings.waitForFunction(() => !document.querySelector('#auto-run').checked);
      await settings.close();
      await page.locator('#fluence-beam-run').click();
      await page.locator('#fluence-beam').getByText('換算する値を入力してください。').waitFor();
      assert(!await page.locator('#fluence-planning .tool-advanced').evaluate((details) => details.open), 'fluence Ruby UI is open by default');
      const runTip = page.locator('#fluence-run-tip');
      const runHelp = page.locator('main [aria-describedby="fluence-run-tip"]');
      assert(!await runTip.isVisible(), 'run tooltip started visible');
      await page.locator('#fluence-run').hover();
      assert(!await runTip.isVisible(), 'hovering over run showed its tooltip');
      await runHelp.hover();
      assert(await runTip.isVisible(), 'hovering over the help badge did not show its tooltip');
      await page.locator('#fluence-run').hover();
      await runHelp.focus();
      assert(await runTip.isVisible(), 'focusing the help badge did not show its tooltip');
      await page.locator('#fluence-run').focus();
      assert(!await runTip.isVisible(), 'focusing run showed its tooltip');
      await page.locator('#fluence-planning .tool-advanced > summary').hover();
      assert(!await page.locator('#fluence-ruby-tip').isVisible(), 'hovering over the Ruby summary showed its tooltip');
      await page.locator('#fluence-planning .tool-advanced-help .tool-help').hover();
      assert(await page.locator('#fluence-ruby-tip').isVisible(), 'the help badge is unavailable when Ruby settings are closed');
      const saveStatus = page.locator('#storage-status');
      await saveStatus.getByText(/まだ保存していません/).waitFor();
      const history = page.locator('details').filter({ hasText: '保存履歴（元に戻す）' });
      await history.locator('summary').click();
      await history.getByText('保存履歴はありません。').waitFor();
      await page.locator('#fluence-let').fill('100');
      await saveStatus.getByText(/最終保存 \d{2}:\d{2}:\d{2}/).waitFor();
      await history.getByText(/シリコンの LET：未入力 → 100/).waitFor();
      await history.getByText(/\+ .*beam\.silicon/).waitFor();
      await history.getByRole('button', { name: 'この状態へ戻す' }).last().click();
      assert(await page.locator('#fluence-let').inputValue() === '', 'history did not restore LET');
      await page.evaluate(() => {
        const original = Storage.prototype.setItem;
        Storage.prototype.setItem = function (key, value) {
          if (key === 'radiation.moe:tools:see-cross-section:v1') throw new DOMException('full', 'QuotaExceededError');
          original.call(this, key, value);
        };
        window.restoreSetItem = () => { Storage.prototype.setItem = original; };
      });
      await page.locator('#fluence-let').fill('200');
      await saveStatus.getByText(/保存容量の上限に達しました。 最終保存/).waitFor();
      assert(await saveStatus.getAttribute('data-state') === 'error', 'quota failure did not show error state');
      await page.evaluate(() => window.restoreSetItem());
      await page.locator('#confidence').selectOption('0.9');
      await page.waitForFunction(() => {
        const saved = JSON.parse(localStorage.getItem('radiation.moe:tools:see-cross-section:v1'));
        return saved.fields.confidence === '0.9' && saved.fluence.fields.let === '200'
          && document.querySelector('#storage-status').dataset.state === 'ok';
      });
      await page.locator('#confidence').selectOption('0.95');
      await page.locator('#fluence-let').fill('');
      const duration = page.locator('[name="duration"]').first();
      const savedSource = await page.locator('#fluence-ruby').inputValue();
      await duration.fill('');
      const invalidState = history.locator('li').filter({ hasText: '照射区間 1・時間' }).first();
      await invalidState.waitFor();
      await duration.fill('123');
      await page.waitForFunction(() => JSON.parse(localStorage.getItem('radiation.moe:tools:see-cross-section:v1')).fluence.rows[0][2] === '123');
      assert(await page.locator('#fluence-ruby').inputValue() !== savedSource, 'expected different Ruby before restore');
      await history.locator('li').filter({ hasText: '照射区間 1・時間' }).nth(1)
        .getByRole('button', { name: 'この状態へ戻す' }).click();
      assert(await duration.inputValue() === '' && await page.locator('#fluence-ruby').inputValue() === savedSource
        && await page.locator('#fluence-run').isDisabled(), 'invalid restored conditions left Ruby from the newer state');
      await duration.fill('100');
      for (const [mode, diff] of [
        ['fit', '表示しない → 観測点から参考フィット'],
        ['manual', '観測点から参考フィット → 手入力'],
        ['off', '手入力 → 表示しない'],
      ]) {
        await see.locator('#weibull-mode').selectOption(mode);
        await history.getByText('ワイブル曲線：' + diff).waitFor();
      }
      const phase = plan.locator('[name="state"]').first();
      await phase.selectOption('off');
      await history.getByText('照射区間 1・状態：計測中 → ビーム停止').waitFor();
      await phase.selectOption('active');
      await history.locator('summary').click();
      const other = await ctx.newPage();
      await other.goto(base + route);
      await other.locator('#fluence-planning > summary').click();
      const draftKey = 'radiation.moe:tools:see-cross-section:v1';
      await other.locator('[name="duration"]').first().fill('120');
      await other.waitForFunction((key) => JSON.parse(localStorage.getItem(key))?.fluence?.rows[0][2] === '120', draftKey);
      await page.locator('#confidence').selectOption('0.9');
      await page.waitForFunction((key) => JSON.parse(localStorage.getItem(key))?.fields.confidence === '0.9', draftKey);
      assert(await page.evaluate((key) => JSON.parse(localStorage.getItem(key)).fluence.rows[0][2], draftKey) === '120',
        'saving SEE overwrote the newer fluence segment in another tab');
      await other.locator('[name="duration"]').first().fill('100');
      await other.waitForFunction((key) => JSON.parse(localStorage.getItem(key))?.fluence?.rows[0][2] === '100', draftKey);
      assert(await other.evaluate((key) => JSON.parse(localStorage.getItem(key)).fields.confidence, draftKey) === '0.9',
        'saving fluence overwrote the newer SEE confidence in another tab');
      await other.close();
      await planningDuration.fill('');
      assert(await planningPreset.inputValue() === '', 'edited row was still marked as an example');
      assert(await plan.locator('#fluence-run').isDisabled(), 'incomplete example edit was runnable');
      await plan.locator('#fluence-add').click();
      assert(await planningDuration.count() === 2, 'adding an interval did not preserve the existing interval');
      await planningPreset.selectOption({ label: '計測中の1区間 (例)' });
      assert(await planningDuration.count() === 1 && await planningDuration.inputValue() === '100'
        && await plan.locator('#fluence-run').isEnabled(), 'selecting the example did not reset the interval inputs');
      await planningDuration.fill('99');
      await planningDuration.fill('100');
      for (const [id, label] of [['let', 'LET']]) {
        const input = page.locator('#fluence-' + id);
        await input.press('-');
        assert(await input.evaluate((element) => element.validity.badInput), 'expected a partial number');
        await page.locator('#fluence-gui-status').getByText(label + 'を数値で入力してください。', { exact: true }).waitFor();
        assert(await page.locator('#fluence-run').isDisabled(), 'invalid optional number was accepted');
        await input.press('Backspace');
        assert(await page.locator('#fluence-run').isEnabled(), 'empty optional number was rejected');
      }
      await page.locator('#fluence-let').fill('10');
      await page.locator('#fluence-beam-value').fill('1.602176634');
      await page.locator('#fluence-beam-run').click();
      await page.locator('#fluence-beam').getByText(/換算結果/).waitFor();
      assert(!await page.locator('#fluence-plot').isVisible(), 'conversion launched planning calculation');
      await page.locator('#fluence-run').click();
      await page.getByText(/計測中の累積：1\.000000e\+7.*全入射の累積：1\.000000e\+7/).waitFor();
      if (width === 320) await checkNarrowTable(page, '#fluence-table-wrap', '#fluence-rows td:not(:first-child)');
      assert((await page.locator('#fluence-dose').textContent()).includes('1.602177e+1 Gy(Si)'), 'estimated dose is wrong');
      assert((await page.locator('#fluence-beam').textContent()).includes('1.000000e+7 cm⁻²'), 'beam current conversion is wrong');
      const rubySettings = plan.locator('.tool-advanced > summary');
      const fluenceEditor = page.locator('#fluence-ruby');
      await rubySettings.click();
      const generated = await fluenceEditor.inputValue();
      await fluenceEditor.fill('puts "<console>"\n' + generated.replace('\nend', '\n  beam.beam(value: 1.602176634, area_cm2: 2)\nend'));
      await page.locator('#fluence-run').click();
      await page.locator('#fluence-beam').getByText(/5\.000000e\+6 cm⁻²/).waitFor();
      await page.locator('#fluence-ruby-console').getByText(/<console>.*計算が完了しました。/s).waitFor();
      await fluenceEditor.fill('print "before "\nraise ArgumentError, "bad input"');
      await page.locator('#fluence-run').click();
      await page.locator('#fluence-ruby-console').getByText(/before .*ArgumentError: bad input.*input\.rb:2/s).waitFor();
      await fluenceEditor.fill('value = 1\nvalue = )');
      await page.locator('#fluence-run').click();
      await page.locator('#fluence-ruby-console').getByText(/SyntaxError: input\.rb:2:/).waitFor();
      await page.locator('#fluence-clear-console').click();
      await page.locator('#fluence-ruby-console').getByText('消去しました。', { exact: true }).waitFor();
      await page.locator('#fluence-regenerate').click();
      assert(!await page.locator('#fluence-beam').getByText(/5\.000000e\+6 cm⁻²/).count(),
        'old Ruby conversion remained visible after regeneration');
      await rubySettings.click();
      await page.locator('#fluence-beam-run').click();
      await page.locator('#fluence-beam').getByText(/1\.000000e\+7 cm⁻²/).waitFor();
      await page.locator('#fluence-run').click();
      await page.locator('#fluence-plot').waitFor();
      if (width === 320) await runHelp.hover();
      assert(width !== 320 || await runTip.isVisible(), 'mobile help tooltip is unavailable');
      if (width === 320) await page.screenshot({ path: path.join(toolsOutDir, 'help-320-dark.png') });
      await page.locator('#run').click();
      await page.locator('#rows').getByText('観測して0件', { exact: true }).waitFor();
      await page.locator('#fluence-plot').evaluate((plot) => plot.decode());
      const svgDownload = page.waitForEvent('download');
      await page.locator('#fluence-save-svg').click();
      const svgFile = await svgDownload;
      assert(svgFile.suggestedFilename() === 'fluence-calculator.drawio.svg' && await svgFile.failure() === null,
        'fluence SVG download failed');
      await page.locator('#fluence-beam-value').fill('3.204353268');
      await page.locator('#fluence-beam-run').click();
      await page.locator('#fluence-beam').getByText(/2\.000000e\+7 cm⁻²/).waitFor();
      for (const [button, expected] of [['#fluence-save-csv', 'state,flux_cm2_s,duration_s,end_s,effective_cm2,incident_cm2'], ['#fluence-save-json', '"fluence"']]) {
        const pending = page.waitForEvent('download');
        await page.locator(button).click();
        const text = fs.readFileSync(await (await pending).path(), 'utf8');
        assert(text.includes(expected), 'fluence export is missing its schema');
        if (button === '#fluence-save-json') {
          const combined = JSON.parse(text);
          assert(combined.see.spec.points.length === 1 && combined.fluence.result.effective_cm2 === 1e7,
            'unified JSON did not include both calculations');
          assert(combined.fluence.spec.beam.area_cm2 === 1 && Math.abs(combined.fluence.result.beam.flux_cm2_s - 2e7) < 2e-8
            && combined.result.beam.current === 3.204353268, 'JSON did not include latest standalone conversion');
        } else {
          const beamLines = text.split('\n').filter((line) => line.startsWith('# beam_flux_cm2_s='));
          const flux = Number(beamLines[0]?.match(/^# beam_flux_cm2_s=([^,]+),/)?.[1]);
          assert(beamLines.length === 1 && Math.abs(flux - 2e7) < 2e-8 && beamLines[0].includes(',current=3.204353268,'),
            'CSV did not include latest standalone conversion exactly once');
        }
      }
      assert(await page.evaluate(() => document.documentElement.scrollWidth === innerWidth), 'fluence page overflows');
      const file = path.join(toolsOutDir, `fluence-${width}-${colorScheme}.png`);
      await page.screenshot({ path: file, fullPage: true });
      const area = page.locator('#fluence-beam-area');
      await area.fill('0');
      await page.locator('#fluence-beam-run').click();
      await page.locator('#fluence-beam').getByText(/ビーム電流、フラックス、面積、電荷数/).waitFor();
      const staleExport = page.waitForEvent('download');
      await page.locator('#fluence-save-json').click();
      const afterFailure = JSON.parse(fs.readFileSync(await (await staleExport).path(), 'utf8'));
      assert(afterFailure.fluence.result.beam === null, 'failed conversion left stale beam values in the export');
      await area.fill('1');
      await ctx.setOffline(true);
      const response = await page.reload();
      assert(response?.status() === 200 && response.fromServiceWorker(), 'fluence page is not available offline');
      if (!await plan.locator('#fluence-run').isVisible()) await plan.locator(':scope > summary').click();
      if (!await conversion.locator('#fluence-beam-run').isVisible()) await conversion.locator(':scope > summary').click();
      assert(await planningPreset.inputValue() === '', 'reload marked a manually edited draft as an example');
      assert(await page.locator('#fluence-beam-value').inputValue() === '3.204353268', 'fluence input did not persist');
      await page.locator('#auto-run').check();
      await page.locator('#fluence-direction').selectOption('to_current');
      await page.locator('#fluence-beam-value').fill('10000000');
      await page.getByText(/換算結果：1\.602177e\+0 pA/).waitFor();
      await page.locator('#fluence-beam-area').fill('0');
      await page.getByText(/ビーム電流、フラックス、面積、電荷数/).waitFor();
      page.once('dialog', (dialog) => dialog.accept());
      await page.locator('#clear-draft').click();
      await page.waitForFunction((key) => !localStorage.getItem(key), draftKey);
      assert(!errors.length, `fluence browser errors: ${JSON.stringify(errors)}`);
      console.log(`Unified SEE + fluence workflow: ${width}px ${colorScheme}, online and offline drafts, calculation and exports: ok (${file})`);
    } finally {
      await ctx.close();
    }
  }
}

async function saveEvidence() {
  results.finishedAt = new Date().toISOString();
  fs.writeFileSync(path.join(outDir, 'evidence.json'), JSON.stringify(results, null, 2));
}

try {
  const rootHeaderResponse = await fetch(`${base}/`, { cache: 'no-store' });
  const swHeaderResponse = await fetch(`${base}/sw.js`, { cache: 'no-store' });
  const rootCsp = rootHeaderResponse.headers.get('content-security-policy') || '';
  const swCsp = swHeaderResponse.headers.get('content-security-policy') || '';
  results.checks.headers = {
    root: { status: rootHeaderResponse.status, contentSecurityPolicy: rootCsp },
    sw: { status: swHeaderResponse.status, contentSecurityPolicy: swCsp },
  };
  assert(rootHeaderResponse.status === 200, 'production root did not return HTTP 200');
  assert(swHeaderResponse.status === 200, 'service worker did not return HTTP 200');
  assert(rootCsp.includes("connect-src 'none'"), 'root CSP does not contain connect-src none');
  assert(!rootCsp.includes('wasm-unsafe-eval'), 'root CSP enables WASM');
  const guideCsp = (await fetch(`${base}/guide/`, { cache: 'no-store' })).headers.get('content-security-policy') || '';
  assert(guideCsp.includes("connect-src 'none'") && !guideCsp.includes('wasm-unsafe-eval'), 'guide CSP enables WASM or network');
  assert(swCsp.includes("connect-src 'self'"), 'service worker CSP does not contain connect-src self');

  const executablePath = chromeExecutable();
  assert(executablePath, 'Google Chrome executable was not found');
  browser = await chromium.launch({ executablePath, headless: true });
  await checkSeeTool(browser);
  await checkFluenceTool(browser);
  await checkTidTool(browser);
  await checkDddTool(browser);
  await checkShieldingTool(browser);
  await checkSeeRateTool(browser);
  await checkStarTool(browser);
  await checkIgrfTool(browser);
  await checkBeltTool(browser);
  await checkShieldose2Tool(browser);
  for (const width of [320, 1440]) {
    const tocPage = await browser.newPage({ javaScriptEnabled: false, viewport: { width, height: 900 } });
    try {
      await tocPage.goto(`${base}/guide/`);
      const chapterNav = tocPage.getByRole('navigation', { name: '章の一覧' });
      assert(await chapterNav.locator('xpath=preceding-sibling::*[1][self::h1]').count() === 1,
        'chapter shortcuts did not immediately follow the title');
      const boxes = await chapterNav.getByRole('link').evaluateAll((links) =>
        links.map((link) => {
          const { top, bottom, height } = link.getBoundingClientRect();
          return { top, bottom, height };
        }));
      assert(boxes.length === 8 && boxes.every(({ top, bottom, height }) => top >= 0 && bottom < 900 && height >= 44),
        `guide chapter shortcuts were not all visible and tappable at ${width}px without JavaScript`);
      const testing = chapterNav.locator('a[href="#testing"]');
      await testing.focus();
      await testing.press('Enter');
      assert(new URL(tocPage.url()).hash === '#testing' && await tocPage.locator('#testing:target').count() === 1,
        'keyboard chapter jump did not land on the testing chapter without JavaScript');
    } finally {
      await tocPage.close();
    }
  }
  context = await browser.newContext();
  const page = await context.newPage();
  page.setDefaultTimeout(15000);

  context.on('request', (request) => {
    results.requests.push({
      method: request.method(),
      url: request.url(),
      resourceType: request.resourceType(),
      serviceWorker: Boolean(request.serviceWorker()),
    });
  });
  context.on('response', (response) => {
    results.responses.push({
      url: response.url(),
      status: response.status(),
      fromServiceWorker: response.fromServiceWorker(),
      speculationRules: response.headers()['speculation-rules'] || '',
    });
  });
  page.on('console', (message) => {
    results.console.push({ type: message.type(), text: message.text(), url: message.location()?.url || '' });
  });
  page.on('pageerror', (error) => {
    results.pageErrors.push(String(error));
  });

  const bodyText = async () => (await page.locator('body').innerText()).trim();
  const hasHeading = (name) => page.getByRole('heading', { level: 1, name, exact: true }).count();
  const globalNav = page.getByRole('navigation', { name: 'メインメニュー' });
  const brand = page.locator('header .brand');
  const assertMainLinks = async (area, description) => {
    const links = await area.getByRole('link').evaluateAll((anchors) =>
      anchors.map((anchor) => [anchor.getAttribute('href'), anchor.textContent.trim()]));
    assert(JSON.stringify(links) === JSON.stringify(mainLinks), `${description} links are incorrect`);
  };
  const assertSiteIdentity = async (title, route) => {
    assert(await page.title() === `${title} | ${siteName}`, 'unexpected page title');
    assert(await brand.textContent() === siteName && await brand.getAttribute('href') === '/', 'incorrect header home link');
    assert(await brand.getAttribute('aria-current') === (route === '/' ? 'page' : null), 'incorrect home link current state');
    await assertMainLinks(globalNav, `${title} main menu`);
    const current = await globalNav.locator('[aria-current]').evaluateAll((links) =>
      links.map((link) => [link.getAttribute('href'), link.getAttribute('aria-current')]));
    const expectedCurrent = route === '/guide/' || route === '/tools/' ? [[route, 'page']]
      : route?.startsWith('/guide/') ? [['/guide/', 'location']]
        : route?.startsWith('/tools/') ? [['/tools/', 'location']] : [];
    assert(JSON.stringify(current) === JSON.stringify(expectedCurrent), `${title} has incorrect current menu state`);
    if (route === '/') await assertMainLinks(page.locator('main .actions'), 'home actions');
    const footer = page.getByRole('contentinfo');
    assert(await footer.getByText(siteName, { exact: true }).count() === 0, 'site name still appears in the footer');
    const disclaimer = footer.getByText(footerDisclaimer, { exact: true });
    assert(await disclaimer.isVisible(), 'footer disclaimer is missing');
    assert(await disclaimer.evaluate((notice) => notice.nextElementSibling?.matches('nav')),
      'footer disclaimer does not precede the project links');
    assert(await footer.getByRole('link', { name: 'GitHub', exact: true }).getAttribute('href')
      === 'https://github.com/uist1idrju3i/radiation', 'footer GitHub link is missing or incorrect');
    assert(await footer.locator(`a[href="${deepWiki}"]`).count() === 0, 'footer still links to DeepWiki');
  };
  const pageImage = () => page.locator('main img').evaluate((img) => ({
    source: img.currentSrc ? new URL(img.currentSrc).pathname : null,
    width: img.naturalWidth,
    height: img.naturalHeight,
  }));
  const swState = () => page.evaluate(async () => {
    const registration = await navigator.serviceWorker.getRegistration('/');
    return {
      activeState: registration?.active?.state || null,
      controlled: Boolean(navigator.serviceWorker.controller),
      controllerScriptURL: navigator.serviceWorker.controller?.scriptURL || null,
      scope: registration?.scope || null,
    };
  });
  const cacheState = () => page.evaluate(async () => {
    const names = await caches.keys();
    const entries = {};
    for (const name of names) {
      const cache = await caches.open(name);
      entries[name] = (await cache.keys()).map((request) => request.url).sort();
    }
    return { names: names.sort(), entries };
  });
  const cachePathEntries = (state) => Object.fromEntries(
    Object.entries(state.entries).map(([name, urls]) => [name, urls.map(pathAndQuery).sort()]),
  );
  const screenshot = async (name) => {
    const file = path.join(outDir, name);
    await page.screenshot({ path: file, fullPage: true });
    return file;
  };
  async function waitForServiceWorker() {
    let last;
    for (let attempt = 0; attempt < 100; attempt += 1) {
      last = await swState();
      if (last.activeState === 'activated' && last.controlled) {
        return last;
      }
      await sleep(100);
    }
    throw new Error(`service worker did not activate/control the page: ${JSON.stringify(last)}`);
  }

  let releaseServiceWorker;
  const serviceWorkerGate = new Promise((resolve) => {
    releaseServiceWorker = resolve;
  });
  await context.route(`${base}/sw.js`, async (route) => {
    await serviceWorkerGate;
    await route.continue();
  });

  const setupResponse = await page.goto(`${base}/`, { waitUntil: 'load' });
  await page.evaluate(async (obsoleteName) => {
    const oldCache = await caches.open(obsoleteName);
    await oldCache.put('/obsolete-v1-seed', new Response('obsolete cache seed', {
      headers: { 'Content-Type': 'text/plain' },
    }));
  }, obsoleteCacheName);
  releaseServiceWorker();

  const sw = await waitForServiceWorker();
  await sleep(500);
  const initialCacheState = await cacheState();
  const initialEntries = cachePathEntries(initialCacheState);
  results.checks.initial = {
    status: setupResponse?.status() || null,
    body: await bodyText(),
    language: await page.locator('html').getAttribute('lang'),
    sw,
    cacheNames: initialCacheState.names,
    cacheEntries: initialEntries,
    image: await pageImage(),
    screenshot: await screenshot('01-online-root.png'),
  };
  assert(setupResponse?.status() === 200, 'initial page did not return HTTP 200');
  assert(results.checks.initial.language === 'ja', 'root document language was not Japanese');
  assert(await hasHeading('宇宙放射線と半導体') === 1, 'root heading is missing');
  await assertSiteIdentity('宇宙放射線と半導体', '/');
  assert(await page.locator('meta[property="og:title"]').getAttribute('content') === await page.title(), 'incorrect Open Graph title');
  assert(await page.locator('meta[property="og:site_name"]').getAttribute('content') === siteName, 'incorrect Open Graph site name');
  const onlineImage = results.checks.initial.image;
  assert(onlineImage.source === '/social-preview-cwebp.webp' && onlineImage.width === 1536 && onlineImage.height === 1024,
    'WebP image did not load on the online root');
  const shareImageUrl = await page.locator('meta[property="og:image"]').getAttribute('content');
  assert(shareImageUrl === 'https://radiation.moe/social-preview-jpegli.jpg', 'unexpected Open Graph image URL');
  const shareImage = await fetch(new URL(new URL(shareImageUrl).pathname, base));
  assert(shareImage.status === 200 && shareImage.headers.get('content-type') === 'image/jpeg', 'Open Graph image was not served as a JPEG');
  assert(initialEntries[cacheName]?.join(',') === expectedPrecache.join(','), 'precache entries do not match docs/asset-manifest.json');
  assert(!initialCacheState.names.includes(obsoleteCacheName), 'obsolete radiation-static cache was not deleted');

  const query = `?x=e2e-${runId}`;
  const onlineQueryResponse = await page.goto(`${base}/${query}`, { waitUntil: 'load' });
  await sleep(300);
  const afterQueryCache = cachePathEntries(await cacheState());
  results.checks.onlineQuery = {
    status: onlineQueryResponse?.status() || null,
    body: await bodyText(),
    cacheEntries: afterQueryCache,
    screenshot: await screenshot('02-online-query.png'),
  };
  assert(onlineQueryResponse?.status() === 200, 'online query URL did not return HTTP 200');
  assert(!JSON.stringify(afterQueryCache).includes(query), 'query URL was cached');

  const missingOnline = `/missing-online-${runId}`;
  const online404Response = await page.goto(`${base}${missingOnline}`, { waitUntil: 'load' });
  results.checks.online404 = {
    path: missingOnline,
    status: online404Response?.status() || null,
    body: await bodyText(),
    screenshot: await screenshot('03-online-404.png'),
  };
  assert(online404Response?.status() === 404, 'online missing path did not return HTTP 404');
  assert(await hasHeading('ページが見つかりません') === 1, 'online missing path did not render the Japanese 404');
  await assertSiteIdentity('ページが見つかりません');

  await context.setOffline(true);
  const offlineRootResponse = await page.goto(`${base}/`, { waitUntil: 'load' });
  results.checks.offlineRoot = {
    status: offlineRootResponse?.status() || null,
    body: await bodyText(),
    links: await page.locator('body a').evaluateAll((anchors) => anchors.map((anchor) => anchor.href)),
    image: await pageImage(),
    fromServiceWorker: offlineRootResponse?.fromServiceWorker() || false,
    screenshot: await screenshot('04-offline-root.png'),
  };
  assert(offlineRootResponse?.status() === 200, 'offline root did not return HTTP 200');
  assert(await hasHeading('宇宙放射線と半導体') === 1, 'offline root heading is missing');
  await assertSiteIdentity('宇宙放射線と半導体', '/');
  for (const url of ['https://github.com/uist1idrju3i/radiation', deepWiki]) {
    assert(results.checks.offlineRoot.links.includes(url), `offline root is missing ${url}`);
  }
  const { source, width, height } = results.checks.offlineRoot.image;
  assert(source === '/social-preview-cwebp.webp' && width === 1536 && height === 1024, 'WebP image did not load on the offline root');
  await page.locator('picture source').evaluate((source) => { source.media = 'not all'; });
  await page.waitForFunction(() => {
    const img = document.querySelector('picture img');
    return img.currentSrc.endsWith('/social-preview-zopflipng.png') && img.complete &&
      img.naturalWidth === 1536 && img.naturalHeight === 1024;
  });
  results.checks.offlinePngFallback = {
    image: await pageImage(),
    screenshot: await screenshot('07-offline-png-fallback.png'),
  };

  const offlineQueryResponse = await page.goto(`${base}/${query}`, { waitUntil: 'load' });
  results.checks.offlineQuery = {
    status: offlineQueryResponse?.status() || null,
    body: await bodyText(),
    fromServiceWorker: offlineQueryResponse?.fromServiceWorker() || false,
    screenshot: await screenshot('05-offline-query.png'),
  };
  assert(offlineQueryResponse?.status() === 200, 'offline query URL did not return HTTP 200');

  results.checks.offlinePages = {};
  for (const { route, heading, title = heading } of sitePages) {
    const response = await page.goto(`${base}${route}`, { waitUntil: 'load' });
    results.checks.offlinePages[route] = { status: response?.status(), fromServiceWorker: response?.fromServiceWorker() };
    assert(response?.status() === 200 && response.fromServiceWorker(), `first visit to ${route} did not work offline`);
    assert(await hasHeading(heading) === 1, `${route} heading is missing offline`);
    await assertGuideDiagram(page, route);
    const decisionTables = {
      '/guide/radiation-environment-specification/': ['環境仕様の成果物と引渡し先', 9],
      '/guide/tid-assessment-and-design-margin/': ['架空例：TID 評価記録への転記', 3],
      '/guide/see-rate-prediction/': ['SEE 発生率の入力に使える範囲', 4],
      '/guide/see-testing/': ['SEE 試験で記録する0件・未評価・上限', 4],
      '/guide/radiation-detectors/': ['測りたい量から計測方法を選ぶ', 5],
      '/guide/radiation-test-report-reading/': ['0件と観測できなかった条件の記録', 3],
      '/guide/see-mitigation/': ['SEE 対策で何を確かめるか', 4],
    };
    if (decisionTables[route]) {
      const [name, count] = decisionTables[route];
      const table = page.getByRole('table', { name, exact: true });
      assert(await table.locator('tbody th[scope="row"]').count() === count, `${route} is missing decision rows offline`);
    }
    if (route.startsWith('/guide/') && route !== '/guide/references/') {
      const notes = await page.locator('#sources + ol > li').evaluateAll((items) => items.map((item, i) => {
        const n = i + 1;
        const source = `source-${n}`;
        const citations = Array.from(document.querySelectorAll(`a[href="#${source}"]`), (link) => link.id);
        const returns = Array.from(item.querySelectorAll('a[href^="#cite-"]'), (link) => link.hash.slice(1));
        const allSuffixed = citations.length > 1 && returns.every((id, j) =>
          id === `cite-${n}${String.fromCharCode(97 + j)}`);
        return item.id === source && (citations.includes(`cite-${n}`) || allSuffixed) &&
          citations.length === returns.length && new Set(citations).size === citations.length &&
          new Set(returns).size === returns.length && citations.every((id) => id && returns.includes(id));
      }));
      assert(notes.length > 0 && notes.every(Boolean), `${route} has missing or out-of-order source links`);
    }
    await assertSiteIdentity(title, route);
    if (route === '/tools/') {
      assert(await page.locator('main a[href="/tools/see-cross-section/"]').isVisible(), 'SEE tool is not listed');
      assert(await page.locator('main a[href="/tools/tid-rdm/"]').isVisible(), 'TID tool is not listed');
      assert(await page.locator('main a[href="/tools/ddd-niel/"]').isVisible(), 'DDD tool is not listed');
      assert(await page.locator('main a[href="/tools/shielding-dose-curve/"]').isVisible(), 'shielding tool is not listed');
      assert(await page.locator('main a[href="/tools/see-rate-convolution/"]').isVisible(), 'SEE rate tool is not listed');
      assert(await page.locator('main a[href="/tools/nist-star/"]').isVisible(), 'NIST STAR is not listed');
      assert(await page.locator('main a[href="/tools/igrf-14/"]').isVisible(), 'IGRF-14 is not listed');
      assert(await page.locator('main a[href="/tools/fluence-calculator/"]').count() === 0, 'standalone fluence tool is still listed');
      assert(await page.locator('main a[href="/guide/"]').count() === 0, 'tools page repeats the guide navigation link');
    }
  }
  await page.goto(`${base}/guide/see-testing/#alternative-methods`);
  assert(await page.locator('#alternative-methods:target').count() === 1,
    'SEE alternative methods anchor is missing offline');
  await page.locator('#cite-32c').click();
  assert(await page.locator('#source-32:target').count() === 1, 'SEE alternative methods source is missing');
  await page.locator('#source-32 a[href="#cite-32c"]').click();
  assert(await page.locator('#cite-32c:target').count() === 1, 'SEE source did not return to the laser citation');
  await page.getByRole('link', { name: '回復の検証', exact: true }).click();
  await page.locator('#recovery-verification:target').waitFor({ state: 'attached' });
  await page.goto(`${base}/guide/tid-testing/`);
  const tidDestinations = await page.locator('main a[href]').evaluateAll((anchors) => [...new Set(anchors
    .filter((a) => a.origin === location.origin && a.pathname !== location.pathname)
    .map((a) => a.href))]);
  assert(tidDestinations.includes(`${base}/guide/parts-selection/#evidence`),
    'TID article does not link to the parts-selection evidence section');
  for (const href of tidDestinations) {
    const target = new URL(href);
    const fragment = target.hash.slice(1);
    target.hash = '';
    const response = await page.goto(target.href);
    assert(response?.status() === 200, `TID article has an unavailable internal link: ${href}`);
    if (fragment) {
      assert(await page.evaluate((id) => !!document.getElementById(id), decodeURIComponent(fragment)),
        `TID article has a missing internal link fragment: ${href}`);
    }
  }
  for (const [article, anchor] of [['tid-testing', 'reporting'], ['see-testing', 'orbital-see-rate']]) {
    await page.goto(`${base}/guide/${article}/#${anchor}`);
    const section = page.locator('section', { has: page.locator(`#${anchor}`) });
    await section.locator('a[href="/guide/parts-selection/#flight-heritage"]').click();
    assert(await page.locator('h3#flight-heritage:target').count() === 1,
      `${article} did not reach the flight heritage section offline`);
  }
  await page.goto(`${base}/guide/hardening/`);
  for (const id of ['rhbp-rhbd', 'process', 'layout', 'circuit', 'architecture', 'system']) {
    assert(await page.locator(`h2#${id}`).count() === 1, `hardening is missing section ${id}`);
  }
  assert(await page.locator('h3#process-node').count() === 1, 'hardening is missing the process-node comparison');
  const displacementDamageLink = page.getByRole('link', { name: '変位損傷（Displacement Damage、DD）', exact: true });
  await displacementDamageLink.click();
  assert(await page.locator('main :target').textContent() === '半導体に何が起こるか',
    'hardening displacement damage did not link to the explanation of radiation effects');
  await page.goBack();
  const desktop = page.viewportSize();
  await page.setViewportSize({ width: 320, height: desktop.height });
  assert(await page.evaluate(() => document.documentElement.scrollWidth === document.documentElement.clientWidth),
    'hardening overflowed on mobile');
  await page.setViewportSize(desktop);
  assert(await page.locator('main a[href^="https://"]').count() === await page.locator('.citations a[href^="https://"]').count(),
    'hardening has external links outside its citations');
  const hardeningLinks = await page.locator('main a[href^="/"]').evaluateAll((links) =>
    [...new Set(links.map((link) => link.href))]);
  for (const href of hardeningLinks) {
    const target = new URL(href);
    const fragment = target.hash.slice(1);
    target.hash = '';
    const response = await page.goto(target.href);
    assert(response?.status() === 200, `hardening has an unavailable link: ${href}`);
    if (fragment) {
      assert(await page.evaluate((id) => !!document.getElementById(id), fragment),
        `hardening has an unavailable fragment: ${href}`);
    }
  }
  await page.goto(`${base}/guide/parts-selection/`);
  for (const id of ['mission-rha', 'rt-plastic', 'evidence', 'flight-heritage', 'device-comparison', 'system-assurance',
    'slc-tid', 'peripherals', 'flash-see']) {
    assert(await page.locator(`h3#${id}`).count() === 1, `parts selection is missing section ${id}`);
  }
  for (const id of ['flight-observation', 'flight-fluence', 'flight-attribution']) {
    assert(await page.locator(`h5#${id}`).count() === 1, `flight heritage is missing subsection ${id}`);
  }
  assert(await page.locator('#flight-fluence ~ table').first().locator('tbody tr').count() === 12,
    'flight heritage is missing orbit or LET rows');
  await page.setViewportSize({ width: 320, height: desktop.height });
  const assertNoOverflow = () => page.evaluate(() => document.documentElement.scrollWidth === document.documentElement.clientWidth);
  assert(await assertNoOverflow(), 'parts selection overflowed on mobile');
  assert(await page.locator('main a[href^="https://"]').count() === await page.locator('.citations a[href^="https://"]').count(),
    'parts selection has external links outside its citations');
  const selectionLinks = await page.locator('main a[href^="/"]').evaluateAll((links) =>
    [...new Set(links.map((link) => link.href))]);
  for (const href of selectionLinks) {
    const target = new URL(href);
    const fragment = target.hash.slice(1);
    target.hash = '';
    const response = await page.goto(target.href);
    assert(response?.status() === 200, `parts selection has an unavailable link: ${href}`);
    if (fragment) {
      assert(await page.evaluate((id) => !!document.getElementById(id), fragment),
        `parts selection has an unavailable fragment: ${href}`);
    }
  }
  await page.goto(`${base}/guide/parts-selection/`);
  await page.getByRole('link', { name: '用語と単位「部品とメモリの種類」', exact: true }).click();
  assert(await page.locator('h2#parts-and-memory:target').count() === 1, 'parts selection did not reach the glossary section');
  assert(await assertNoOverflow(), 'memory glossary overflowed on mobile');
  const glossary = page.locator('section', { has: page.locator('h2#parts-and-memory') });
  for (const id of ['radhard', 'radtolerant', 'cots', 'nand', 'nor', 'slc-mlc', 'mram', 'feram', 'reram',
    'pcram', 'cbram', 'nram', 'fefet', 'dram', 'sram', 'magnetic-core-memory', 'vacuum-tube', 'parasitic-thyristor']) {
    assert(await glossary.locator(`h3#${id}`).count() === 1, `memory glossary is missing ${id}`);
  }
  await page.setViewportSize(desktop);
  await page.goto(`${base}/guide/references/`, { waitUntil: 'load' });
  assert(await globalNav.locator('[aria-current="location"][href="/guide/"]').count() === 1, 'reference materials did not show the parent section');
  assert(await page.getByRole('heading', { name: '何を根拠にするか', exact: true }).count() === 0, 'reference materials still show editorial guidance');
  const reportsHeading = '試験報告・会議録';
  assert(await page.getByRole('link', { name: reportsHeading, exact: true }).getAttribute('href') === '#reports'
    && await page.locator('#reports').getByRole('heading', { name: reportsHeading, exact: true }).count() === 1,
    'reference materials contents do not match the reports section');
  assert(await page.getByRole('heading', { name: '照射施設', exact: true }).count() === 0,
    'reference materials still show the irradiation facility section');
  const referenceLists = page.locator('main dl.reference-list');
  assert(await referenceLists.count() > 0 && await page.locator('main time[datetime]').count() === 1,
    'reference materials are missing the entries or shared review date offline');
  const referenceEntries = await referenceLists.locator(':scope > div').evaluateAll((entries) => entries.map((entry) => ({
    links: entry.querySelectorAll('dt a[href^="https://"]').length,
    description: entry.querySelector('dd p')?.textContent.trim(),
    metadata: entry.querySelector('dd .source')?.textContent.trim(),
  })));
  assert(referenceEntries.length > 0 && referenceEntries.every(({ links, description, metadata }) => links === 1 && description && metadata),
    'each reference must include its official link, description, and publication details offline');
  const sources = await page.locator('main a[href^="https://"]').evaluateAll((anchors) => anchors.map((anchor) => anchor.href));
  assert(sources.length === new Set(sources).size, 'reference materials repeat an external destination');
  await page.getByRole('link', { name: '技術解説の目次に戻る', exact: true }).click();
  assert(page.url() === `${base}/guide/`, 'reference materials did not lead back to the guide');
  const guideSections = page.locator('main > section:not(.citations)');
  const chapterTargets = await page.getByRole('navigation', { name: '章の一覧' }).getByRole('link').evaluateAll((links) =>
    links.map((link) => link.getAttribute('href')));
  assert(chapterTargets.length === 8 && chapterTargets.join(',') ===
    (await guideSections.evaluateAll((sections) => sections.map((section) => `#${section.id}`))).join(','),
    'guide chapter navigation does not match its sections');
  const guideEntries = guideSections.locator('dl > div');
  const chapterEntries = async (id) => page.locator(`#${id} dt a`).evaluateAll((links) =>
    links.map((link) => link.getAttribute('href')));
  assert((await chapterEntries('transport')).join(',') === [
    '/guide/energy-loss/', '/guide/secondary-radiation/', '/guide/orbit-environments/', '/guide/shielding-dose/',
  ].join(','), 'guide did not group particle transport and shielding in the expected order');
  assert((await chapterEntries('assessment'))[1] === '/guide/irene-dose-results/', 'IRENE is not listed after the environment specification');
  assert((await chapterEntries('testing')).join(',') === [
    '/guide/radiation-detectors/', '/guide/tid-testing/', '/guide/displacement-damage-testing/',
    '/guide/see-testing/', '/guide/radiation-test-report-reading/',
  ].join(','), 'guide did not order testing topics from measurement to use of results');
  const plannedEntries = guideEntries.filter({ hasText: '準備中' });
  assert(await plannedEntries.count() === 0, 'the guide still has unpublished topics');
  assert(await guideEntries.locator('dd .source a[href^="#source-"]').count() === await guideEntries.count(),
    'guide topics are missing source information');
  for (const { route, heading } of sitePages.slice(sitePages.findIndex(({ route }) => route === '/guide/references/') + 1)) {
    assert(await guideEntries.getByRole('link', { name: heading, exact: true }).getAttribute('href') === route,
      `guide is missing a link to ${route}`);
  }
  await guideEntries.getByRole('link', { name: '参考資料', exact: true }).click();
  assert(page.url() === `${base}/guide/references/`, 'guide did not lead to reference materials');
  await page.getByRole('link', { name: '技術解説の目次に戻る', exact: true }).click();
  await page.getByRole('link', { name: '導入：宇宙放射線の影響を知る', exact: true }).click();
  assert(page.url() === `${base}/guide/introduction/` && await hasHeading('宇宙放射線の影響を知る') === 1,
    'guide table of contents did not lead to the introduction offline');
  assert(await globalNav.locator('[aria-current="location"][href="/guide/"]').count() === 1, 'introduction did not show the parent section');
  const chapterLocation = page.getByRole('navigation', { name: 'この記事の章' });
  assert(await chapterLocation.getByRole('link').getAttribute('href') === '/guide/#basics',
    'introduction did not have a link to its chapter');
  const chapterNeighbors = page.getByRole('navigation', { name: '章内の記事移動' });
  assert(await chapterNeighbors.locator('a[rel="prev"]').count() === 0, 'first article had a previous article');
  await chapterNeighbors.locator('a[rel="next"]').click();
  assert(page.url() === `${base}/guide/terms-units/` && await chapterNeighbors.locator('a[rel="next"]').count() === 0,
    'last article did not end the chapter navigation offline');
  await chapterNeighbors.locator('a[rel="prev"]').click();
  assert(page.url() === `${base}/guide/introduction/`, 'previous article did not return to the introduction offline');
  await chapterNeighbors.getByRole('link', { name: '目次のこの記事に戻る' }).click();
  assert(await page.locator('#topic-introduction:target').count() === 1, 'article did not return to its entry offline');
  await guideEntries.getByRole('link', { name: '導入：宇宙放射線の影響を知る', exact: true }).click();
  const introductionHeadings = await page.getByRole('heading', { level: 2 }).allTextContents();
  assert(introductionHeadings.join('|') === [
    '宇宙で放射線が問題になる理由', '放射線はどこから来るか', '半導体に何が起こるか',
    '内部帯電と静電気放電', '環境から判断までの流れ', '見落としやすい点', '読み進め方', '参考資料', '出典',
  ].join('|'), 'introduction sections did not match the reading order');
  const effectsTable = page.getByRole('table', { name: '半導体で起こる放射線影響の比較' });
  assert((await effectsTable.getByRole('columnheader').allTextContents()).join(',') === '比較項目,TID 効果,変位損傷,SEE',
    'introduction comparison table did not distinguish the three radiation effects');
  const readingSection = page.locator('section').filter({ has: page.getByRole('heading', { name: '読み進め方', exact: true }) });
  const termsRoute = '/guide/terms-units/';
  await readingSection.getByRole('link', { name: '用語と単位', exact: true }).click();
  assert(page.url() === `${base}${termsRoute}` && await hasHeading('用語と単位') === 1,
    'introduction did not lead to the glossary offline');
  assert(await globalNav.locator('[aria-current="location"][href="/guide/"]').count() === 1,
    'glossary did not show the parent section');
  const termsIndex = page.getByRole('navigation', { name: '用語索引' });
  const termTargets = await termsIndex.getByRole('link').evaluateAll((links) =>
    links.map((link) => link.getAttribute('href')));
  const terms = page.locator('main section h3[id]');
  const termIds = await terms.evaluateAll((headings) => headings.map((heading) => `#${heading.id}`));
  assert(termIds.length > 0 && new Set(termIds).size === termIds.length && termTargets.join(',') === termIds.join(','),
    'glossary index did not link to every term');
  for (const [name, id] of [['飛程', 'range'], ['ブラッグピーク', 'bragg-peak'], ['放射化', 'activation'], ['線量–深さ曲線', 'dose-depth-curve'], ['可用性', 'availability']]) {
    await termsIndex.getByRole('link', { name, exact: true }).click();
    assert(await page.locator(`#${id}:target`).count() === 1, `glossary index did not reach ${id}`);
  }
  await termsIndex.getByRole('link', { name: '吸収線量', exact: true }).click();
  assert(await page.locator('#absorbed-dose:target').count() === 1, 'glossary index did not reach absorbed dose');
  await termsIndex.locator('a[href="#tid"]').click();
  await page.locator('main a[href="/guide/tid/#fet-structure-tid"]').click();
  assert(await page.locator('#fet-structure-tid:target').count() === 1, 'glossary did not lead to the FET structure offline');
  await page.locator('main a[href="/guide/tid-testing/#bias-temperature"]').first().click();
  assert(await page.locator('#bias-temperature:target').count() === 1, 'FET structure did not lead to TID test conditions offline');
  await page.locator('main a[href="/guide/tid/#fet-structure-tid"]').click();
  assert(await page.locator('#fet-structure-tid:target').count() === 1, 'TID test conditions did not link back to the FET structure offline');
  await page.goto(`${base}/guide/see-testing/#event-counting`);
  await page.locator('main a[href="/guide/see/#sel-current-signatures"]').click();
  assert(await page.locator('#sel-current-signatures:target').count() === 1, 'SEE event counting did not lead to SEL waveforms offline');
  await page.locator('main a[href="/guide/see-testing/#event-counting"]').click();
  assert(await page.locator('#event-counting:target').count() === 1, 'SEL waveforms did not link back to SEE event counting offline');
  await page.goto(`${base}/guide/radiation-detectors/#pin-detector-drift`);
  await page.locator('main a[href="/guide/see/#junction-funneling"]').click();
  assert(await page.locator('#junction-funneling:target').count() === 1, 'PIN detector did not lead to reverse-biased junction collection offline');
  await page.locator('main a[href="/guide/radiation-detectors/#pin-detector-drift"]').click();
  assert(await page.locator('#pin-detector-drift:target').count() === 1, 'reverse-biased junction did not link back to the PIN detector offline');
  await page.goto(`${base}${termsRoute}#absorbed-dose`);
  const originalViewport = page.viewportSize();
  await page.setViewportSize({ width: 320, height: originalViewport.height });
  const unitsTable = page.getByRole('table', { name: 'エネルギー積分量とエネルギー微分量の単位例' });
  assert(await unitsTable.evaluate((table) =>
    table.getBoundingClientRect().right <= document.documentElement.clientWidth &&
    document.documentElement.scrollWidth === document.documentElement.clientWidth), 'glossary overflowed on mobile');
  await page.goto(`${base}/guide/energy-loss/#range`);
  assert(await page.locator('h3#geant4-bragg').count() === 1, 'energy-loss is missing the Geant4 comparison');
  assert(await page.locator('#range:target').count() === 1, 'energy-loss did not preserve the range anchor');
  assert(await page.getByRole('heading', { level: 3, name: '感応領域まで届くか', exact: true }).count() === 1,
    'energy-loss did not include the range guidance');
  const rangeTable = page.getByRole('table', { name: 'NIST の陽子・α 粒子の Si 中の飛程（計算値）' });
  assert(await rangeTable.getByRole('cell', { name: '0.05080', exact: true }).count() === 1,
    'energy-loss did not include the NIST projected range');
  assert(await rangeTable.evaluate(() => document.documentElement.scrollWidth === document.documentElement.clientWidth),
    'energy-loss overflowed on mobile');
  await page.getByRole('link', { name: 'SEE 試験', exact: true }).click();
  assert(page.url() === `${base}/guide/see-testing/`, 'energy-loss did not lead to SEE testing offline');
  await page.goto(`${base}/guide/shielding-dose/#sector-analysis`);
  assert(await page.locator('#sector-analysis:target').count() === 1, 'shielding-dose did not include the sector analysis guidance');
  const sectorDiagram = page.locator('figure img[src="/dose-sector.drawio.svg"]');
  assert(await sectorDiagram.evaluate((img) => img.complete && img.naturalWidth > 0 && img.alt.trim().length > 0),
    'the sector diagram did not load offline or lacks alternative text');
  const doseTable = page.getByRole('table', { name: /公開モデルの GEO 計算例/ });
  assert(await doseTable.getByRole('cell', { name: '244.6', exact: true }).count() === 1,
    'shielding-dose did not include the GEO dose example');
  assert(await doseTable.evaluate(() => document.documentElement.scrollWidth === document.documentElement.clientWidth),
    'shielding-dose overflowed on mobile');
  await page.getByRole('link', { name: 'IRENE の捕捉粒子線量の比較', exact: true }).click();
  assert(page.url() === `${base}/guide/irene-dose-results/`, 'shielding-dose did not lead to IRENE results offline');
  await assertGuideDiagram(page, '/guide/irene-dose-results/');
  const irene = page.locator('main');
  const ratios = irene.getByRole('table', { name: /年間 Mean の比/ });
  assert(await ratios.getByRole('row', { name: /陽子・GEO/ }).getByRole('cell', { name: '—' }).count() === 3,
    'IRENE comparison did not mask GEO AP9');
  assert(await irene.getByRole('table', { name: /年間累積線量の百分位/ }).getByRole('row').count() === 7,
    'IRENE percentile table is incomplete');
  await irene.locator('#cite-1a').click();
  assert(await page.locator('#source-1:target').count() === 1, 'IRENE source did not resolve');
  await page.locator('#source-1 a[href="#cite-1a"]').click();
  assert(await page.locator('#cite-1a:target').count() === 1, 'IRENE source return did not resolve');
  assert(await ratios.evaluate(() => document.documentElement.scrollWidth === document.documentElement.clientWidth),
    'IRENE results overflowed on mobile');
  await page.goto(`${base}/guide/shielding-dose/`);
  await page.getByRole('link', { name: 'TID 試験', exact: true }).click();
  assert(page.url() === `${base}/guide/tid-testing/`, 'shielding-dose did not lead to TID testing offline');
  await page.setViewportSize(originalViewport);
  for (const [id, route, target = id] of [
    ['bragg-peak', 'energy-loss'], ['dose-depth-curve', 'shielding-dose'], ['tid', 'tid-testing', 'bias-temperature'],
    ['see-test-plot', 'see-testing'], ['maximum-test-let', 'see-testing'], ['proton-see-plot', 'see-testing'],
    ['shielding-thickness', 'shielding'], ['availability', 'see-mitigation'],
    ['activation', 'see-testing', 'proton-activation'],
  ]) {
    await page.goto(`${base}${termsRoute}#${id}`);
    assert(await page.locator(`#${id}:target`).count() === 1, `legacy glossary target is missing: ${id}`);
    const href = `/guide/${route}/#${target}`;
    await page.locator(`main a[href="${href}"]`).click();
    await page.locator(`#${target}:target`).waitFor({ state: 'attached' });
    assert(await page.locator(`#${target}:target`).count() === 1, `article target is missing: ${href}`);
  }
  const seeTables = page.locator('main table');
  await page.setViewportSize({ width: 320, height: originalViewport.height });
  for (const id of ['tilt-angle', 'proton-see']) {
    await page.locator(`.article-index a[href="#${id}"]`).click();
    assert(await page.locator(`#${id}:target`).count() === 1, `SEE article section is missing: ${id}`);
  }
  assert(await page.locator('#proton-activation ~ table:not(#local-irradiation-sources + table)').count() === 2 &&
    await page.locator('#local-irradiation-sources + table').count() === 1 &&
    await seeTables.evaluateAll((tables) =>
    tables.every((table) => table.getBoundingClientRect().right <= document.documentElement.clientWidth) &&
    document.documentElement.scrollWidth === document.documentElement.clientWidth), 'SEE activation or alternative-source tables are missing or overflow on mobile');
  await page.setViewportSize(originalViewport);
  const seeDestinations = await page.locator('main a[href]').evaluateAll((anchors) => [...new Set(anchors
    .filter((a) => a.origin === location.origin && a.pathname !== location.pathname).map((a) => a.href))]);
  for (const href of seeDestinations) {
    const url = new URL(href);
    const target = decodeURIComponent(url.hash.slice(1));
    url.hash = '';
    const response = await page.goto(url.href);
    assert(response?.status() === 200, `SEE article has an unavailable internal link: ${href}`);
    if (target) {
      assert(await page.evaluate((id) => !!document.getElementById(id), target), `SEE article has a missing internal link fragment: ${href}`);
    }
  }
  await page.goto(`${base}/guide/shielding/`);
  for (const id of ['graded-z', 'spot-shielding', 'shielding-verification']) {
    assert(await page.locator(`h2#${id}`).count() === 1, `shielding section is missing: ${id}`);
  }
  await page.setViewportSize({ width: 320, height: originalViewport.height });
  assert(await page.evaluate(() => document.documentElement.scrollWidth === document.documentElement.clientWidth),
    'shielding article overflowed on mobile');
  await page.setViewportSize(originalViewport);
  const shieldingLinks = await page.locator('main a[href^="/"]').evaluateAll((links) =>
    [...new Set(links.map((link) => link.href))]);
  for (const href of shieldingLinks) {
    const target = new URL(href);
    const fragment = target.hash.slice(1);
    target.hash = '';
    const response = await page.goto(target.href);
    assert(response?.status() === 200, `shielding article has an unavailable link: ${href}`);
    if (fragment) {
      assert(await page.evaluate((id) => !!document.getElementById(id), fragment),
        `shielding article has an unavailable fragment: ${href}`);
    }
  }
  await page.goto(`${base}/guide/see-mitigation/`);
  for (const id of ['sel-protection', 'seb-segr-set', 'restart', 'scrubbing', 'refresh', 'availability', 'recovery-verification']) {
    assert(await page.locator(`h2#${id}`).count() === 1, `SEE mitigation section is missing: ${id}`);
  }
  for (const id of ['redundant-see', 'single-point-failure']) {
    await page.goto(`${base}/guide/see-mitigation/#${id}`);
    assert(await page.locator(`h3#${id}:target`).count() === 1, `SEE mitigation section is missing: ${id}`);
  }
  await page.setViewportSize({ width: 320, height: originalViewport.height });
  assert(await page.evaluate(() => document.documentElement.scrollWidth === document.documentElement.clientWidth),
    'SEE mitigation article overflowed on mobile');
  await page.setViewportSize(originalViewport);
  const mitigationLinks = await page.locator('main a[href^="/"]').evaluateAll((links) =>
    [...new Set(links.map((link) => link.href))]);
  for (const href of mitigationLinks) {
    const target = new URL(href);
    const fragment = target.hash.slice(1);
    target.hash = '';
    const response = await page.goto(target.href);
    assert(response?.status() === 200, `SEE mitigation article has an unavailable link: ${href}`);
    if (fragment) {
      assert(await page.evaluate((id) => !!document.getElementById(id), fragment),
        `SEE mitigation article has an unavailable fragment: ${href}`);
    }
  }
  await page.goto(`${base}${termsRoute}`);
  const citation = page.getByRole('link', { name: '出典 1', exact: true });
  await citation.focus();
  await page.keyboard.press('Enter');
  assert(await page.locator('#source-1:target').count() === 1, 'citation did not reach its source by keyboard');
  const backToCitation = page.getByRole('link', { name: '出典 1 の引用箇所へ戻る', exact: true });
  await backToCitation.focus();
  await page.keyboard.press('Enter');
  assert(await page.locator('#cite-1:target').count() === 1, 'source did not return to its citation by keyboard');
  for (const mark of ['a', 'e']) {
    await page.goto(`${base}/guide/energy-loss/#cite-2-${mark}`);
    await page.getByRole('link', { name: `出典 2、引用箇所 ${mark}`, exact: true }).focus();
    await page.keyboard.press('Enter');
    assert(await page.locator('#source-2:target').count() === 1, 'shared citation did not reach its source');
    await page.getByRole('link', { name: `出典 2 の引用箇所 ${mark} へ戻る`, exact: true }).focus();
    await page.keyboard.press('Enter');
    assert(await page.locator(`#cite-2-${mark}:target`).count() === 1, 'shared source did not return to the selected citation');
  }
  await page.goto(`${base}${termsRoute}#cite-1`);
  await page.getByRole('link', { name: '技術解説の目次に戻る', exact: true }).click();
  await guideEntries.getByRole('link', { name: '用語と単位', exact: true }).click();
  assert(page.url() === `${base}${termsRoute}`, 'guide did not lead to the glossary offline');
  const detectorRoute = '/guide/radiation-detectors/';
  await page.getByRole('link', { name: '放射線の検出とビーム計測', exact: true }).click();
  assert(page.url() === `${base}${detectorRoute}#current` && await page.locator('#current:target').count() === 1,
    'glossary did not reach the current conversion offline');
  assert(await globalNav.locator('[aria-current="location"][href="/guide/"]').count() === 1,
    'beam measurement did not show the parent section');
  await page.getByRole('link', { name: '技術解説の目次に戻る', exact: true }).click();
  await page.getByRole('link', { name: '放射線の検出とビーム計測', exact: true }).click();
  assert(page.url() === `${base}${detectorRoute}` && await hasHeading('放射線の検出とビーム計測') === 1,
    'guide table of contents did not reach the radiation detectors page offline');
  const detectorIndex = page.getByRole('navigation', { name: 'このページの目次' });
  await detectorIndex.getByRole('link', { name: '付与エネルギーと LET' }).click();
  assert(await page.locator('#energy-let:target').count() === 1, 'detector index did not reach the energy and LET section offline');
  await page.goto(`${base}/guide/introduction/`, { waitUntil: 'load' });
  const readingLinks = await readingSection.getByRole('link').evaluateAll((links) => links.map((link) => link.getAttribute('href')));
  assert([...new Set(readingLinks)].sort().join(',') ===
    ['/guide/#chapters', '/guide/#effects', '/guide/#environment', '/guide/#transport', termsRoute].join(','),
    'introduction did not route readers to the expected guide pages and chapters');
  await page.goto(`${base}/guide/introduction/#internal-charging`, { waitUntil: 'load' });
  assert(await page.locator('#internal-charging:target').count() === 1, 'the original charging fragment is missing');
  await page.getByRole('link', { name: '放電が回路へ伝わる図', exact: true }).click();
  assert(page.url() === `${base}/guide/spacecraft-charging/#discharge` &&
    await page.locator('img[src="/internal-charging.drawio.svg"]').evaluate((image) => image.complete && image.naturalWidth > 0),
  'the original charging section did not reach the relocated figure offline');
  await page.goBack({ waitUntil: 'load' });
  await readingSection.getByRole('link', { name: '放射線環境', exact: true }).click();
  assert(page.url() === `${base}/guide/#environment` && await page.locator('#environment:target').count() === 1,
    'introduction did not reach the environment chapter offline');
  await page.goBack({ waitUntil: 'load' });
  await page.getByRole('link', { name: '技術解説の目次に戻る', exact: true }).click();
  assert(page.url() === `${base}/guide/`, 'introduction did not lead back to the guide table of contents');

  for (const [slug, heading, section, related] of [
    ['geomagnetic-shielding', '地磁気による遮蔽', 'cutoff', 'galactic-cosmic-rays'],
    ['secondary-radiation', '二次放射線と中性子', 'neutron-response', 'orbit-environments'],
    ['observation-data', '観測データの読み方', 'quality', 'references'],
    ['tid', 'トータルドーズ効果（TID）', 'charge-trapping', 'tid-testing'],
    ['see', 'シングルイベント効果（SEE）', 'charge-collection', 'see-testing'],
    ['displacement-damage', '変位損傷', 'lattice-defects', 'solar-cell-radiation-degradation'],
    ['solar-cell-radiation-degradation', '太陽電池の放射線劣化', 'cover-materials', 'material-degradation-atomic-oxygen-uv'],
    ['material-degradation-atomic-oxygen-uv', '材料の劣化、原子状酸素と紫外線', 'atomic-oxygen', 'solar-cell-radiation-degradation'],
    ['spacecraft-charging', '宇宙機の帯電', 'surface-charging', 'see'],
    ['radiation-environment-specification', '放射線環境仕様のつくり方', 'required', 'tid-assessment-and-design-margin'],
    ['tid-assessment-and-design-margin', 'TID の評価と設計マージン', 'margin', 'radiation-environment-specification'],
    ['see-rate-prediction', 'SEE 発生率の予測', 'rate', 'see-testing'],
    ['displacement-damage-and-solar-cell-prediction', '変位損傷と太陽電池劣化の予測', 'equivalent-fluence', 'displacement-damage-testing'],
    ['displacement-damage-testing', '変位損傷試験', 'beam', 'displacement-damage-and-solar-cell-prediction'],
    ['radiation-test-report-reading', '試験報告の読み方', 'conditions', 'parts-selection#evidence'],
  ]) {
    const route = `/guide/${slug}/`;
    await guideEntries.getByRole('link', { name: heading, exact: true }).click();
    assert(page.url() === `${base}${route}` && await page.locator(`h2#${section}`).count() === 1,
      `guide table of contents did not reach ${route} offline`);
    const [relatedSlug, relatedAnchor] = related.split('#');
    const relatedRoute = `/guide/${relatedSlug}/`;
    const relatedHref = relatedAnchor ? `${relatedRoute}#${relatedAnchor}` : relatedRoute;
    const relatedLink = page.locator(`main a[href="${relatedHref}"]:not(.article-neighbors a)`);
    await (relatedAnchor ? relatedLink.filter({ hasText: '部品選定と耐放射線保証' }) : relatedLink).click();
    assert(page.url() === `${base}${relatedHref}`, `${route} did not reach ${relatedHref} offline`);
    await page.locator(`main a[href="${route}"]:not(.article-neighbors a)`).click();
    assert(page.url() === `${base}${route}`, `${relatedRoute} did not link back to ${route} offline`);
    await page.getByRole('link', { name: '技術解説の目次に戻る', exact: true }).click();
  }

  for (const route of ['/guide/observation-data/', '/guide/shielding-dose/', '/guide/see-rate-prediction/']) {
    const response = await page.goto(`${base}${route}`, { waitUntil: 'load' });
    assert(response?.status() === 200 && response.fromServiceWorker(), `${route} did not load from the service worker`);
    await assertGuideDiagram(page, route);
  }
  results.checks.offlineAliases = {};
  for (const { route, heading } of sitePages) {
    for (const alias of [route.slice(0, -1), `${route}index.html${query}`]) {
      const response = await page.goto(`${base}${alias}`, { waitUntil: 'load' });
      results.checks.offlineAliases[alias] = { status: response?.status(), fromServiceWorker: response?.fromServiceWorker() };
      assert(response?.status() === 200 && response.fromServiceWorker(),
        `offline alias ${alias} returned ${response?.status()} instead of 200 from the service worker`);
      assert(await hasHeading(heading) === 1, `${alias} heading is missing offline`);
    }
  }

  const missingOffline = `/missing-offline-${runId}/nested`;
  const offline404Response = await page.goto(`${base}${missingOffline}`, { waitUntil: 'load' });
  results.checks.offline404 = {
    path: missingOffline,
    status: offline404Response?.status() || null,
    body: await bodyText(),
    fromServiceWorker: offline404Response?.fromServiceWorker() || false,
    screenshot: await screenshot('06-offline-404.png'),
  };
  assert(offline404Response?.status() === 404, 'offline missing path did not return HTTP 404');
  assert(await hasHeading('ページが見つかりません') === 1, 'offline missing path did not render the Japanese 404');
  await assertSiteIdentity('ページが見つかりません');
  await page.getByRole('link', { name: 'トップへ戻る' }).click();
  assert(await hasHeading('宇宙放射線と半導体') === 1, 'home recovery link did not work offline');
  await globalNav.getByRole('link', { name: 'ツール' }).click();
  await page.waitForURL(`${base}/tools/`);
  await brand.click();
  await page.waitForURL(`${base}/`);
  assert(await hasHeading('宇宙放射線と半導体') === 1, 'header home link did not work offline');

  const removedRoute = `${base}/references/`;
  const removedOffline = await page.goto(removedRoute, { waitUntil: 'load' });
  assert(removedOffline?.status() === 404 && removedOffline.fromServiceWorker(), 'removed reference URL did not return HTTP 404 offline');

  await context.setOffline(false);
  const removedOnline = await page.goto(removedRoute, { waitUntil: 'load' });
  assert(removedOnline?.status() === 404, 'removed reference URL did not return HTTP 404 online');
  for (const { route, heading, title = heading } of sitePages) {
    const response = await page.goto(`${base}${route}`, { waitUntil: 'load' });
    assert(response?.status() === 200 && page.url() === `${base}${route}`, `${route} is not served at its expected URL`);
    assert(await hasHeading(heading) === 1, `${route} heading is missing online`);
    await assertGuideDiagram(page, route);
    await assertSiteIdentity(title, route);
  }
  await page.evaluate(async ({ runId: seedRunId, cacheName, seedCount }) => {
    const cache = await caches.open(cacheName);
    for (let index = 0; index < seedCount; index += 1) {
      await cache.put(`/runtime-seed-${seedRunId}-${index}`, new Response('runtime cache seed'));
    }
  }, { runId, cacheName, seedCount: runtimeSeedCount });
  const beforeTrim = cachePathEntries(await cacheState())[cacheName] || [];
  const trimResponse = await page.goto(`${base}/`, { waitUntil: 'load' });
  await sleep(500);
  const afterTrimState = cachePathEntries(await cacheState());
  const afterTrim = afterTrimState[cacheName] || [];
  results.checks.cacheLimit = {
    navigationStatus: trimResponse?.status() || null,
    beforeCount: beforeTrim.length,
    afterCount: afterTrim.length,
    precacheRetained: expectedPrecache.every((asset) => afterTrim.includes(asset)),
    queryRetained: afterTrim.some((asset) => asset.includes('?')),
  };
  assert(beforeTrim.length === expectedPrecache.length + runtimeSeedCount, `cache trim setup expected ${expectedPrecache.length + runtimeSeedCount} entries but found ${beforeTrim.length}`);
  assert(trimResponse?.status() === 200, 'cache trim navigation did not return HTTP 200');
  assert(afterTrim.length <= cacheLimit, `cache was not trimmed to the configured limit: ${afterTrim.length}`);
  assert(results.checks.cacheLimit.precacheRetained, 'cache trim evicted a precache asset');
  assert(!results.checks.cacheLimit.queryRetained, 'cache trim left a query URL in cache');

  const thirdPartyRequests = results.requests.filter((request) => {
    try {
      const origin = new URL(request.url).origin;
      return origin !== base && origin !== 'https://a.nel.cloudflare.com';
    } catch {
      return true;
    }
  });
  const analyticsOrSpeculationRequests = results.requests.filter((request) => (
    request.url.includes('cloudflareinsights') ||
    request.url.includes('/cdn-cgi/rum') ||
    request.url.includes('/cdn-cgi/speculation')
  ));
  const expectedConsole = (entry) => (
    entry.type === 'warning' && entry.text.includes('Permissions-Policy') && entry.text.includes('bluetooth')
  ) || (
    entry.type === 'error' && entry.text.includes('Failed to load resource') && entry.text.includes('404')
  );
  const serviceWorkerRequests = results.requests.filter((request) => request.serviceWorker);
  results.summary = {
    thirdPartyRequests,
    analyticsOrSpeculationRequests,
    responsesWithSpeculationRulesHeader: results.responses.filter((response) => response.speculationRules),
    unexpectedConsoleEntries: results.console.filter((entry) => !expectedConsole(entry)),
    pageErrors: results.pageErrors,
    serviceWorkerRequestCount: serviceWorkerRequests.length,
  };
  assert(serviceWorkerRequests.some((request) => request.url.endsWith('/asset-manifest.json')), 'service worker network requests were not captured');
  assert(thirdPartyRequests.length === 0, `third-party requests were observed: ${JSON.stringify(thirdPartyRequests)}`);
  assert(analyticsOrSpeculationRequests.length === 0, 'Web Analytics or Speed Brain requests were observed');
  assert(results.summary.responsesWithSpeculationRulesHeader.length === 0, 'Speculation-Rules header was observed');
  assert(results.summary.unexpectedConsoleEntries.length === 0, `unexpected console entries: ${JSON.stringify(results.summary.unexpectedConsoleEntries)}`);
  assert(results.pageErrors.length === 0, `page errors: ${JSON.stringify(results.pageErrors)}`);

  console.log('production E2E: ok');
} catch (error) {
  failure = error;
  console.error(error?.stack || error);
  process.exitCode = 1;
} finally {
  results.failure = failure ? String(failure.stack || failure) : null;
  await saveEvidence();
  if (context) {
    await context.close();
  }
  if (browser) {
    await browser.close();
  }
}
