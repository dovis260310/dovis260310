import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import {
  calculateStreaks,
  computeLanguageDistribution,
  computeLogTowerBlocks,
  createSampleGitHubData
} from '../lib/metrics.mjs';
import { resolveProjectMetadata, renderAll } from '../render.mjs';
import { renderLanguagesCard, renderStreakCard, renderStatsCard } from '../lib/cards.mjs';
import { validateWorkspace } from '../validate.mjs';
import { startPreviewServer } from '../preview.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..', '..');
const CONFIG = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'profile', 'config.json'), 'utf8'));

test('streak calculations handle empty data, active streaks, yesterday grace period, and broken streaks', () => {
  const empty = calculateStreaks([]);
  assert.equal(empty.totalContributions, 0);
  assert.equal(empty.currentStreak.count, 0);
  assert.equal(empty.longestStreak.count, 0);
  assert.deepEqual(empty.longestStreak.dates, []);

  // Longest streak in middle (4 days), current streak active even when today (last day) is 0 because yesterday > 0
  const days = [
    { date: '2026-12-10', count: 2 },
    { date: '2026-12-11', count: 1 },
    { date: '2026-12-12', count: 4 },
    { date: '2026-12-13', count: 3 },
    { date: '2026-12-14', count: 0 },
    { date: '2026-12-15', count: 0 },
    { date: '2026-12-16', count: 5 },
    { date: '2026-12-17', count: 2 },
    { date: '2026-12-18', count: 0 }
  ];

  const res = calculateStreaks(days);
  assert.equal(res.totalContributions, 17);
  assert.equal(res.longestStreak.count, 4);
  assert.equal(res.longestStreak.startDate, '2026-12-10');
  assert.equal(res.longestStreak.endDate, '2026-12-13');
  assert.equal(res.currentStreak.count, 2);
  assert.equal(res.currentStreak.startDate, '2026-12-16');
  assert.equal(res.currentStreak.endDate, '2026-12-17');

  // When both yesterday and today are 0, current streak resets to 0
  const broken = calculateStreaks([
    ...days,
    { date: '2026-12-19', count: 0 }
  ]);
  assert.equal(broken.currentStreak.count, 0);
  assert.equal(broken.longestStreak.count, 4);
});

test('language percentage calculation allocates exact 100 cells and handles empty accounts', () => {
  const emptyDist = computeLanguageDistribution([]);
  assert.equal(emptyDist.isEmpty, true);
  assert.equal(emptyDist.totalBytes, 0);
  assert.equal(emptyDist.cells.length, 100);
  assert.ok(emptyDist.cells.every((c) => c === -1));

  const dist = computeLanguageDistribution([
    { name: 'Python', size: 7033 },
    { name: 'HTML', size: 1988 },
    { name: 'JavaScript', size: 979 }
  ]);

  assert.equal(dist.isEmpty, false);
  assert.equal(dist.cells.length, 100);
  const sumCells = dist.languages.reduce((acc, l) => acc + l.cells, 0);
  assert.equal(sumCells, 100);
  assert.equal(dist.languages[0].name, 'Python');
  assert.ok(dist.languages[0].percent > 70);

  // Grouping > maxLanguages into "Other" while preserving 100-cell total
  const many = computeLanguageDistribution(
    [
      { name: 'Python', size: 500 },
      { name: 'HTML', size: 200 },
      { name: 'CSS', size: 150 },
      { name: 'JS', size: 100 },
      { name: 'Shell', size: 40 },
      { name: 'Dockerfile', size: 10 }
    ],
    4
  );
  assert.equal(many.languages.length, 4);
  assert.equal(many.languages[3].name, 'Other');
  assert.equal(many.languages.reduce((s, l) => s + l.cells, 0), 100);
});

test('logarithmic tower scaling handles zero, small, and large counts cleanly', () => {
  assert.equal(computeLogTowerBlocks(0, 500, 10), 0);
  assert.equal(computeLogTowerBlocks(1, 500, 10), 1);
  assert.equal(computeLogTowerBlocks(500, 500, 10), 10);
  assert.ok(computeLogTowerBlocks(25, 500, 10) > computeLogTowerBlocks(2, 500, 10));
});

test('empty account data renders valid SVGs without NaN or broken markup', async () => {
  const emptyData = {
    isSample: false,
    stats: { commits: 0, pullRequests: 0, issues: 0, stars: 0, repositories: 0, followers: 0 },
    languages: [],
    calendar: { totalContributions: 0, weeks: [] },
    streaks: calculateStreaks([])
  };

  for (const mode of ['dark', 'light']) {
    const theme = CONFIG.themes[mode];
    const statsSvg = await renderStatsCard(CONFIG, theme, emptyData);
    const langSvg = await renderLanguagesCard(CONFIG, theme, emptyData);
    const streakSvg = await renderStreakCard(CONFIG, theme, emptyData);

    for (const svg of [statsSvg, langSvg, streakSvg]) {
      const stripped = svg.replace(/data:font\/woff2;base64,[A-Za-z0-9+/=]+/g, 'data:font/woff2;base64,...');
      assert.ok(!/\bNaN\b/.test(stripped), `Found NaN in rendered ${mode} SVG`);
      assert.ok(!/\bundefined\b/.test(stripped), `Found undefined in rendered ${mode} SVG`);
    }
  }
});

test('project resolution never invents URLs for unmatched projects and links verified matches', () => {
  const unmatched = resolveProjectMetadata(
    { name: 'DataMate', repo: '', url: '', description: 'Configurable' },
    [{ name: 'portfolio', url: 'https://github.com/dovis260310/portfolio', stars: 0, forks: 0 }],
    'dovis260310'
  );
  assert.equal(unmatched, null);

  const matched = resolveProjectMetadata(
    { name: 'MailCraft AI', repo: '', url: '', description: 'Fallback' },
    [
      {
        name: 'mailcraft-ai',
        url: 'https://github.com/dovis260310/mailcraft-ai',
        description: 'Verified AI mail helper',
        stars: 5,
        forks: 1,
        primaryLanguage: 'Python'
      }
    ],
    'dovis260310'
  );
  assert.ok(matched);
  assert.equal(matched.url, 'https://github.com/dovis260310/mailcraft-ai');
  assert.equal(matched.description, 'Verified AI mail helper');
});

test('full sample render, workspace XML/link/workflow validation, sharp SVG rasterization, and preview HTTP server succeed', async () => {
  const sampleData = createSampleGitHubData(CONFIG);
  assert.equal(sampleData.isSample, true);

  const renderResult = await renderAll({ forceSample: true });
  assert.equal(renderResult.generatedFiles.length, 22);
  assert.equal(renderResult.isSample, true);

  const validation = validateWorkspace();
  assert.deepEqual(validation.errors, []);
  assert.equal(validation.valid, true);

  // Rasterize generated dark and light SVGs via sharp (librsvg) to verify SVG rendering compatibility
  for (const svgPath of [
    path.join(ROOT_DIR, 'profile', 'cards', 'header-dark.svg'),
    path.join(ROOT_DIR, 'profile', 'cards', 'header-light.svg'),
    path.join(ROOT_DIR, 'profile', 'cards', 'stats-dark.svg'),
    path.join(ROOT_DIR, 'profile', 'cards', 'streak-light.svg')
  ]) {
    const pngBuffer = await sharp(svgPath).png().toBuffer();
    assert.ok(pngBuffer.length > 2000, `Rendered PNG for ${path.basename(svgPath)} should be non-empty`);
  }

  // Test local preview server serves HTML and both dark/light SVGs
  const { server, url } = await startPreviewServer(0);
  try {
    const htmlRes = await fetch(`${url}/?mode=split`);
    assert.equal(htmlRes.status, 200);
    const htmlText = await htmlRes.text();
    assert.ok(htmlText.includes('Side-by-Side (Dark + Light)'));

    const darkSvgRes = await fetch(`${url}/profile/cards/header-dark.svg`);
    assert.equal(darkSvgRes.status, 200);
    assert.ok((darkSvgRes.headers.get('content-type') || '').includes('image/svg+xml'));

    const lightSvgRes = await fetch(`${url}/profile/cards/header-light.svg`);
    assert.equal(lightSvgRes.status, 200);
  } finally {
    server.close();
  }
});
