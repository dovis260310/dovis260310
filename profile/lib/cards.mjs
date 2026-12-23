import { escapeXml, computeLanguageDistribution, computeLogTowerBlocks } from './metrics.mjs';
import { buildEmbeddedFontCss, MONO_FONT_STACK, getTechIconPath, buildPixelTextGrid } from './assets.mjs';

/**
 * Wraps text lines cleanly at word boundaries within a character budget.
 */
export function wrapText(text, maxCharsPerLine, maxLines = 3) {
  const words = String(text || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return [];

  const lines = [];
  let current = '';

  for (const word of words) {
    if (!current) {
      current = word;
    } else if (current.length + 1 + word.length <= maxCharsPerLine) {
      current += ' ' + word;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);

  if (lines.length > maxLines) {
    const clipped = lines.slice(0, maxLines);
    const last = clipped[maxLines - 1];
    clipped[maxLines - 1] =
      last.length > maxCharsPerLine - 3
        ? last.slice(0, Math.max(1, maxCharsPerLine - 3)).trimEnd() + '...'
        : last + '...';
    return clipped;
  }

  return lines;
}

/**
 * Shared SVG base CSS including:
 * - Embedded JetBrains Mono subsets + monospace fallback
 * - Staggered build -> hold -> clear -> rebuild keyframe cycle (12s loop, readable >82% of cycle)
 * - Default static state is completed (opacity: 1) before/without CSS animations
 * - Full prefers-reduced-motion compliance
 */
function buildBaseCss(theme, fontCss, loopSeconds = 12, extraCss = '') {
  return `
${fontCss}
svg {
  font-family: ${MONO_FONT_STACK};
  text-rendering: geometricPrecision;
  shape-rendering: geometricPrecision;
}
.title { font-weight: 700; fill: ${theme.text}; }
.body { font-weight: 400; fill: ${theme.text}; }
.muted { font-weight: 400; fill: ${theme.secondaryText}; }
.accent { font-weight: 700; fill: ${theme.accent}; }
.accent-bright { font-weight: 700; fill: ${theme.accentBright}; }
.px {
  opacity: 1;
  animation: pxCycle ${loopSeconds}s ease-in-out infinite;
  animation-delay: var(--d, 0s);
}
.reveal {
  opacity: 1;
  animation: itemCycle ${loopSeconds}s ease-in-out infinite;
  animation-delay: var(--d, 0s);
}
@keyframes pxCycle {
  0%, 76%, 100% { opacity: 1; }
  84%, 89% { opacity: 0.14; }
  96% { opacity: 1; }
}
@keyframes itemCycle {
  0%, 78%, 100% { opacity: 1; transform: translateY(0px); }
  85%, 89% { opacity: 0.08; transform: translateY(3px); }
  96% { opacity: 1; transform: translateY(0px); }
}
${extraCss}
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    animation: none !important;
    transition: none !important;
  }
  .px, .reveal, .streak-cell, .bar-seg, .cursor {
    opacity: 1 !important;
    transform: none !important;
  }
}
`.trim();
}

function renderCardShell({ width, height, title, desc, theme, css, innerContent, sampleBadge = '' }) {
  const badgeMarkup = sampleBadge
    ? `<g transform="translate(${width - 238}, 18)">
        <rect x="0" y="0" width="214" height="22" rx="5" fill="${theme.surfaceAlt}" stroke="${theme.border}" stroke-width="1"/>
        <circle cx="12" cy="11" r="3.5" fill="${theme.pixels[3]}"/>
        <text x="22" y="15" font-size="10.5" font-weight="700" fill="${theme.secondaryText}">${escapeXml(sampleBadge)}</text>
      </g>`
    : '';

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-labelledby="card-title card-desc">
  <title id="card-title">${escapeXml(title)}</title>
  <desc id="card-desc">${escapeXml(desc)}</desc>
  <style>${css}</style>
  <rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="14" fill="${theme.background}" stroke="${theme.border}" stroke-width="1"/>
  ${badgeMarkup}
  ${innerContent}
</svg>
`;
}

function renderSectionHeader(theme, label, tagText, x = 28, y = 34) {
  return `
  <g transform="translate(${x}, ${y})">
    <rect x="0" y="-12" width="10" height="10" rx="2.5" fill="${theme.pixels[3]}"/>
    <rect x="14" y="-12" width="10" height="10" rx="2.5" fill="${theme.pixels[2]}"/>
    <rect x="28" y="-12" width="10" height="10" rx="2.5" fill="${theme.pixels[4]}"/>
    <text x="48" y="-3" font-size="13" font-weight="700" letter-spacing="1.2" fill="${theme.text}">${escapeXml(label)}</text>
    ${
      tagText
        ? `<text x="${48 + label.length * 9 + 14}" y="-3" font-size="11.5" fill="${theme.secondaryText}">${escapeXml(tagText)}</text>`
        : ''
    }
  </g>`;
}

/**
 * 1. HEADER CARD (1280 x 420)
 * - 40x40 rounded pixel avatar with 7 blue shades preserving recognizable facial features
 * - DOVIS in 5x7 pixel font animated from a contribution-style grid
 * - Role, bio, and clean status strip
 */
export async function renderHeaderCard(config, theme, avatarGridData) {
  const width = 1280;
  const height = 420;
  const displayName = config.displayName || 'DOVIS';
  const role = config.role || '';
  const bioLines = wrapText(config.bio || '', 64, 2);

  const textSample = [displayName, role, ...bioLines, `@${config.username}`, 'CONTRIBUTION PIXEL MATRIX', 'PYTHON / AI / ML'].join(' ');
  const fontCss = await buildEmbeddedFontCss(textSample);

  const extraCss = `
.bg-cell {
  opacity: 1;
}
.glyph-cell {
  opacity: 1;
  animation: glyphPulse 12s ease-in-out infinite;
  animation-delay: var(--d, 0s);
}
@keyframes glyphPulse {
  0%, 74%, 100% { opacity: 1; }
  82%, 88% { opacity: 0.16; }
  95% { opacity: 1; }
}
.av-row {
  opacity: 1;
  animation: avatarRowCycle 13s ease-in-out infinite;
  animation-delay: var(--d, 0s);
}
@keyframes avatarRowCycle {
  0%, 78%, 100% { opacity: 1; }
  85%, 89% { opacity: 0.22; }
  96% { opacity: 1; }
}
`;

  const css = buildBaseCss(theme, fontCss, 12, extraCss);

  // Avatar frame on left: 40x40 grid at pitch=8 (cell=6.8, gap=1.2, rx=1.7) -> 320x320 inside 344x344 frame
  const avFrameX = 38;
  const avFrameY = 38;
  const avFrameSize = 344;
  const avOriginX = avFrameX + 12.6;
  const avOriginY = avFrameY + 12.6;
  const pitch = 8;
  const cell = 6.7;

  const shades = theme.avatarShades;
  const avatarRowsMarkup = [];
  for (let r = 0; r < avatarGridData.gridSize; r++) {
    const delay = ((r / avatarGridData.gridSize) * 0.65).toFixed(2);
    const rects = [];
    const y = (avOriginY + r * pitch).toFixed(1);
    for (let c = 0; c < avatarGridData.gridSize; c++) {
      const shadeIndex = avatarGridData.grid[r][c];
      const fill = shades[Math.max(0, Math.min(shades.length - 1, shadeIndex))];
      const x = (avOriginX + c * pitch).toFixed(1);
      rects.push(`<rect x="${x}" y="${y}" width="${cell}" height="${cell}" rx="1.6" fill="${fill}"/>`);
    }
    avatarRowsMarkup.push(`<g class="av-row" style="--d:${delay}s">${rects.join('')}</g>`);
  }

  // 5x7 Pixel Font Contribution Matrix for DOVIS on right
  const nameGrid = buildPixelTextGrid(displayName);
  const gridX = 424;
  const gridY = 66;
  const gPitch = 17;
  const gCell = 14;
  const gridBoardW = nameGrid.cols * gPitch + 18;
  const gridBoardH = nameGrid.rows * gPitch + 18;

  const nameCells = [];
  for (let r = 0; r < nameGrid.rows; r++) {
    for (let c = 0; c < nameGrid.cols; c++) {
      const isLit = nameGrid.matrix[r][c];
      const cx = gridX + 10 + c * gPitch;
      const cy = gridY + 10 + r * gPitch;
      if (isLit) {
        const shade = (r + c) % 4 === 0 ? theme.pixels[4] : theme.pixels[3];
        const delay = (((c + r * 0.5) / (nameGrid.cols + 4)) * 0.75).toFixed(2);
        nameCells.push(
          `<rect class="glyph-cell" style="--d:${delay}s" x="${cx}" y="${cy}" width="${gCell}" height="${gCell}" rx="3.2" fill="${shade}"/>`
        );
      } else {
        // Subtle ambient contribution-graph background cells
        const ambientIdx = (r * 7 + c * 13) % 11 === 0 ? 1 : 0;
        const fill = theme.pixels[ambientIdx];
        const op = ambientIdx === 1 ? '0.55' : '0.85';
        nameCells.push(
          `<rect class="bg-cell" x="${cx}" y="${cy}" width="${gCell}" height="${gCell}" rx="3.2" fill="${fill}" opacity="${op}"/>`
        );
      }
    }
  }

  // Decorative contribution legend on top-right of header
  const legendX = 1040;
  const legendY = 44;
  const legendSquares = theme.pixels
    .map(
      (col, idx) =>
        `<rect x="${legendX + 42 + idx * 16}" y="${legendY - 10}" width="12" height="12" rx="2.5" fill="${col}"/>`
    )
    .join('');

  const bioSvg = bioLines
    .map(
      (line, idx) =>
        `<text x="424" y="${324 + idx * 24}" font-size="15.5" fill="${theme.secondaryText}">${escapeXml(line)}</text>`
    )
    .join('\n    ');

  const innerContent = `
  <!-- Avatar 40x40 Rounded Pixel Grid -->
  <rect x="${avFrameX}" y="${avFrameY}" width="${avFrameSize}" height="${avFrameSize}" rx="12" fill="${theme.surface}" stroke="${theme.border}" stroke-width="1"/>
  ${avatarRowsMarkup.join('\n  ')}

  <!-- Top metadata bar -->
  <g>
    <rect x="424" y="32" width="168" height="24" rx="6" fill="${theme.surface}" stroke="${theme.border}" stroke-width="1"/>
    <circle cx="438" cy="44" r="4" fill="${theme.pixels[3]}"/>
    <text x="450" y="48" font-size="12" font-weight="700" fill="${theme.text}">@${escapeXml(config.username)}</text>

    <text x="${legendX}" y="${legendY}" font-size="11" fill="${theme.secondaryText}">Less</text>
    ${legendSquares}
    <text x="${legendX + 128}" y="${legendY}" font-size="11" fill="${theme.secondaryText}">More</text>
  </g>

  <!-- 5x7 Contribution Pixel Name Matrix -->
  <rect x="${gridX}" y="${gridY}" width="${gridBoardW}" height="${gridBoardH}" rx="10" fill="${theme.surface}" stroke="${theme.border}" stroke-width="1"/>
  ${nameCells.join('\n  ')}

  <!-- Decorative right-side pixel telemetry block -->
  <g transform="translate(${gridX + gridBoardW + 20}, ${gridY})">
    <rect x="0" y="0" width="${1242 - (gridX + gridBoardW + 20)}" height="${gridBoardH}" rx="10" fill="${theme.surface}" stroke="${theme.border}" stroke-width="1"/>
    <text x="20" y="32" font-size="11.5" font-weight="700" fill="${theme.secondaryText}">PROFILE // FOCUS</text>
    <line x1="20" y1="44" x2="${1222 - (gridX + gridBoardW + 20)}" y2="44" stroke="${theme.border}" stroke-width="1"/>
    <rect x="20" y="60" width="10" height="10" rx="2.5" fill="${theme.pixels[4]}"/>
    <text x="38" y="69" font-size="12.5" font-weight="700" fill="${theme.text}">Artificial Intelligence</text>
    <rect x="20" y="88" width="10" height="10" rx="2.5" fill="${theme.pixels[3]}"/>
    <text x="38" y="97" font-size="12.5" font-weight="700" fill="${theme.text}">Machine Learning</text>
    <rect x="20" y="116" width="10" height="10" rx="2.5" fill="${theme.pixels[2]}"/>
    <text x="38" y="125" font-size="12.5" font-weight="700" fill="${theme.text}">AI-Powered Apps</text>
    <text x="20" y="153" font-size="11" fill="${theme.secondaryText}">STACK: Python · Git · GitHub</text>
  </g>

  <!-- Role & Bio -->
  <g class="reveal" style="--d:0.25s">
    <rect x="424" y="256" width="6" height="24" rx="3" fill="${theme.pixels[3]}"/>
    <text x="440" y="274" font-size="21" font-weight="700" fill="${theme.text}">${escapeXml(role)}</text>
    ${bioSvg}
  </g>

  <!-- Bottom pixel accent bar -->
  <g transform="translate(424, 366)">
    <rect x="0" y="0" width="818" height="16" rx="5" fill="${theme.surface}" stroke="${theme.border}" stroke-width="1"/>
    ${Array.from({ length: 40 })
      .map((_, i) => {
        const shade = theme.pixels[(i * 3 + 1) % theme.pixels.length];
        return `<rect class="px" style="--d:${(i * 0.02).toFixed(2)}s" x="${8 + i * 20.2}" y="4" width="13" height="8" rx="2" fill="${shade}"/>`;
      })
      .join('')}
  </g>
`;

  return renderCardShell({
    width,
    height,
    title: `${displayName} — ${role}`,
    desc: `${displayName} (${config.username}): ${role}. ${config.bio}`,
    theme,
    css,
    innerContent
  });
}

/**
 * 2. ABOUT CARD (1280 x 276)
 * Animated `git log --graph` panel using supplied bio and interests as descriptive entries (no fabricated dates or commit hashes).
 */
export async function renderAboutCard(config, theme) {
  const width = 1280;
  const height = 276;
  const entries = config.about || [];
  const cmdText = '$ git log --graph --decorate --oneline --notes=interests';
  const textSample =
    cmdText +
    ' ABOUT // GIT GRAPH ' +
    entries.map((e) => `${e.branch} ${e.tag} ${e.title} ${e.detail}`).join(' ');
  const fontCss = await buildEmbeddedFontCss(textSample);
  const css = buildBaseCss(theme, fontCss, 12);

  const entryRows = entries
    .map((entry, idx) => {
      const y = 108 + idx * 54;
      const delay = (0.15 + idx * 0.18).toFixed(2);
      const nodeColor = theme.pixels[Math.max(2, 4 - idx)];
      const branchX = idx === 0 ? 52 : 76;

      const connector =
        idx === 0
          ? `<line x1="52" y1="${y + 8}" x2="52" y2="${y + 56}" stroke="${theme.pixels[3]}" stroke-width="2.5"/>`
          : `<line x1="52" y1="${y - 24}" x2="52" y2="${y + (idx < entries.length - 1 ? 30 : 4)}" stroke="${theme.pixels[2]}" stroke-width="2.5"/>
             <path d="M52 ${y - 16} Q52 ${y} ${branchX} ${y}" fill="none" stroke="${nodeColor}" stroke-width="2.2"/>`;

      return `
      ${connector}
      <g class="reveal" style="--d:${delay}s">
        <rect x="${branchX - 6}" y="${y - 6}" width="12" height="12" rx="3" fill="${nodeColor}" stroke="${theme.background}" stroke-width="1.5"/>
        <rect x="104" y="${y - 13}" width="136" height="22" rx="5" fill="${theme.surfaceAlt}" stroke="${theme.border}" stroke-width="1"/>
        <text x="114" y="${y + 2}" font-size="11.5" font-weight="700" fill="${theme.accentBright}">${escapeXml(entry.tag)}</text>
        <text x="254" y="${y + 2}" font-size="14.5" font-weight="700" fill="${theme.text}">${escapeXml(entry.title)}</text>
        <text x="254" y="${y + 22}" font-size="13" fill="${theme.secondaryText}">${escapeXml(entry.detail)}</text>
      </g>`;
    })
    .join('\n');

  const innerContent = `
  ${renderSectionHeader(theme, 'ABOUT', '// git log --graph')}
  <g transform="translate(28, 52)">
    <rect x="0" y="0" width="1224" height="32" rx="7" fill="${theme.surface}" stroke="${theme.border}" stroke-width="1"/>
    <circle cx="16" cy="16" r="4.5" fill="${theme.pixels[2]}"/>
    <circle cx="30" cy="16" r="4.5" fill="${theme.pixels[3]}"/>
    <circle cx="44" cy="16" r="4.5" fill="${theme.pixels[4]}"/>
    <text x="64" y="20" font-size="12.5" font-weight="700" fill="${theme.accentBright}">${escapeXml(cmdText)}</text>
  </g>
  ${entryRows}
`;

  return renderCardShell({
    width,
    height,
    title: `About ${config.displayName}`,
    desc: `Git graph overview of ${config.displayName}'s role and AI/ML development focus.`,
    theme,
    css,
    innerContent
  });
}

/**
 * 3. STACK CARD (1280 x 196)
 * Animated technology tiles with official-style icons and names: Python, Git, GitHub, VS Code.
 */
export async function renderStackCard(config, theme) {
  const width = 1280;
  const height = 196;
  const stack = config.stack || [];
  const textSample =
    'TECH STACK // CORE TOOLS ' + stack.map((s) => `${s.name} ${s.category}`).join(' ');
  const fontCss = await buildEmbeddedFontCss(textSample);
  const css = buildBaseCss(theme, fontCss, 11);

  const count = Math.max(1, stack.length);
  const gap = 20;
  const marginX = 28;
  const availW = width - marginX * 2;
  const tileW = Math.floor((availW - gap * (count - 1)) / count);
  const tileH = 112;
  const tileY = 58;

  const tilesMarkup = stack
    .map((item, idx) => {
      const tx = marginX + idx * (tileW + gap);
      const delay = (0.1 + idx * 0.14).toFixed(2);
      const iconPath = getTechIconPath(item.slug);
      const pixelAccent = theme.pixels[Math.min(4, idx + 1)];

      // Mini 3x3 pixel badge on right of each tile
      const miniPixels = [];
      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 3; c++) {
          const lit = (r + c + idx) % 2 === 0;
          miniPixels.push(
            `<rect class="px" style="--d:${(idx * 0.12 + (r + c) * 0.05).toFixed(2)}s" x="${tileW - 44 + c * 9}" y="${20 + r * 9}" width="6.5" height="6.5" rx="1.5" fill="${lit ? pixelAccent : theme.pixels[0]}"/>`
          );
        }
      }

      return `
      <g class="reveal" style="--d:${delay}s" transform="translate(${tx}, ${tileY})">
        <rect x="0" y="0" width="${tileW}" height="${tileH}" rx="10" fill="${theme.surface}" stroke="${theme.border}" stroke-width="1"/>
        <rect x="18" y="22" width="52" height="52" rx="10" fill="${theme.surfaceAlt}" stroke="${theme.border}" stroke-width="1"/>
        <g transform="translate(30, 34) scale(1.1667)">
          <path d="${iconPath}" fill="${theme.pixels[3]}"/>
        </g>
        <text x="86" y="46" font-size="17" font-weight="700" fill="${theme.text}">${escapeXml(item.name)}</text>
        <text x="86" y="68" font-size="12" fill="${theme.secondaryText}">${escapeXml(item.category || 'Tool')}</text>
        ${miniPixels.join('')}
        <rect x="18" y="${tileH - 16}" width="${tileW - 36}" height="4" rx="2" fill="${theme.pixels[0]}"/>
        <rect class="px" style="--d:${delay}s" x="18" y="${tileH - 16}" width="${Math.round((tileW - 36) * 0.72)}" height="4" rx="2" fill="${pixelAccent}"/>
      </g>`;
    })
    .join('\n');

  const innerContent = `
  ${renderSectionHeader(theme, 'TECH STACK', '// core environment')}
  ${tilesMarkup}
`;

  return renderCardShell({
    width,
    height,
    title: `${config.displayName} Tech Stack`,
    desc: `Technologies used by ${config.displayName}: ${stack.map((s) => s.name).join(', ')}.`,
    theme,
    css,
    innerContent
  });
}

/**
 * 4. STATS CARD (630 x 340)
 * Commits, pull requests, issues, stars and repositories as animated stacked pixel towers.
 * Logarithmic visual scaling while displaying exact values.
 */
export async function renderStatsCard(config, theme, githubData) {
  const width = 630;
  const height = 340;
  const stats = githubData?.stats || {
    commits: 0,
    pullRequests: 0,
    issues: 0,
    stars: 0,
    repositories: 0
  };

  const metrics = [
    { key: 'commits', label: 'Commits', value: stats.commits },
    { key: 'pullRequests', label: 'PRs', value: stats.pullRequests },
    { key: 'issues', label: 'Issues', value: stats.issues },
    { key: 'stars', label: 'Stars', value: stats.stars },
    { key: 'repositories', label: 'Repos', value: stats.repositories }
  ];

  const maxVal = Math.max(10, ...metrics.map((m) => Number(m.value) || 0));
  const maxBlocks = 10;

  const textSample =
    'GITHUB STATS // LOG SCALE SAMPLE DATA ' +
    metrics.map((m) => `${m.label} ${m.value}`).join(' ');
  const fontCss = await buildEmbeddedFontCss(textSample);
  const css = buildBaseCss(theme, fontCss, 12);

  const colStartX = 36;
  const colGap = 18;
  const colW = Math.floor((width - colStartX * 2 - colGap * (metrics.length - 1)) / metrics.length);
  const towerBaseY = 258;
  const blockH = 11;
  const blockGap = 4;

  const towersMarkup = metrics
    .map((metric, idx) => {
      const litBlocks = computeLogTowerBlocks(metric.value, maxVal, maxBlocks);
      const cx = colStartX + idx * (colW + colGap);
      const blocks = [];

      for (let b = 0; b < maxBlocks; b++) {
        const by = towerBaseY - (b + 1) * (blockH + blockGap);
        const isLit = b < litBlocks;
        if (isLit) {
          const shadeIdx = Math.min(4, 1 + Math.floor((b / maxBlocks) * 4));
          const delay = (idx * 0.1 + b * 0.04).toFixed(2);
          blocks.push(
            `<rect class="px" style="--d:${delay}s" x="${cx + 12}" y="${by}" width="${colW - 24}" height="${blockH}" rx="3" fill="${theme.pixels[shadeIdx]}"/>`
          );
        } else {
          blocks.push(
            `<rect x="${cx + 12}" y="${by}" width="${colW - 24}" height="${blockH}" rx="3" fill="${theme.pixels[0]}" opacity="0.65"/>`
          );
        }
      }

      const exactText = String(Number(metric.value) || 0);
      return `
      <g>
        <rect x="${cx}" y="68" width="${colW}" height="244" rx="9" fill="${theme.surface}" stroke="${theme.border}" stroke-width="1"/>
        <text x="${cx + colW / 2}" y="94" text-anchor="middle" font-size="16" font-weight="700" fill="${theme.text}">${escapeXml(exactText)}</text>
        ${blocks.join('\n        ')}
        <text x="${cx + colW / 2}" y="286" text-anchor="middle" font-size="12" font-weight="700" fill="${theme.secondaryText}">${escapeXml(metric.label)}</text>
      </g>`;
    })
    .join('\n');

  const innerContent = `
  ${renderSectionHeader(theme, 'GITHUB STATS', '// log10 towers')}
  ${towersMarkup}
`;

  return renderCardShell({
    width,
    height,
    title: `${config.displayName} GitHub Statistics`,
    desc: `GitHub metrics for ${config.username}: ${metrics.map((m) => `${m.label}: ${m.value}`).join(', ')}.`,
    theme,
    css,
    innerContent,
    sampleBadge: githubData?.isSample ? 'SAMPLE PREVIEW DATA' : ''
  });
}

/**
 * 5. LANGUAGES CARD (630 x 340)
 * 10x10 pixel grid representing language percentages, with a legend.
 */
export async function renderLanguagesCard(config, theme, githubData) {
  const width = 630;
  const height = 340;
  const dist = computeLanguageDistribution(githubData?.languages || [], 4);

  // Map up to 4 languages cleanly onto the theme's pixel shades (most prominent -> brightest/distinct blue shades)
  const langPalette = [theme.pixels[3], theme.pixels[4], theme.pixels[2], theme.pixels[1]];

  const textSample =
    'LANGUAGES // 10X10 MATRIX SAMPLE PREVIEW DATA No public language bytes detected ' +
    dist.languages.map((l) => `${l.name} ${l.percent}% (${l.cells} px)`).join(' ');
  const fontCss = await buildEmbeddedFontCss(textSample);
  const css = buildBaseCss(theme, fontCss, 12);

  // 10x10 grid on left side
  const gridBoxX = 28;
  const gridBoxY = 68;
  const gridBoxSize = 244;
  const cellPitch = 21.5;
  const cellSize = 17.5;
  const startX = gridBoxX + 16.5;
  const startY = gridBoxY + 16.5;

  const gridCells = [];
  for (let idx = 0; idx < 100; idx++) {
    const r = Math.floor(idx / 10);
    const c = idx % 10;
    const x = (startX + c * cellPitch).toFixed(1);
    const y = (startY + r * cellPitch).toFixed(1);
    const langIdx = dist.cells[idx];
    const fill =
      langIdx >= 0 ? langPalette[langIdx % langPalette.length] : theme.pixels[0];
    const delay = (((r + c) / 18) * 0.65).toFixed(2);
    gridCells.push(
      `<rect class="px" style="--d:${delay}s" x="${x}" y="${y}" width="${cellSize}" height="${cellSize}" rx="3.5" fill="${fill}"/>`
    );
  }

  // Legend panel on right side
  const legX = 292;
  const legY = 68;
  const legW = 310;
  const legH = 244;

  let legendRows = '';
  if (dist.isEmpty) {
    legendRows = `
      <text x="${legX + 22}" y="${legY + 58}" font-size="13.5" font-weight="700" fill="${theme.text}">No language data yet</text>
      <text x="${legX + 22}" y="${legY + 84}" font-size="12" fill="${theme.secondaryText}">Public repositories currently</text>
      <text x="${legX + 22}" y="${legY + 104}" font-size="12" fill="${theme.secondaryText}">report 0 indexed bytes.</text>
    `;
  } else {
    legendRows = dist.languages
      .map((lang, idx) => {
        const ry = legY + 34 + idx * 50;
        const color = langPalette[idx % langPalette.length];
        const barMaxW = legW - 44;
        const barW = Math.max(8, Math.round((lang.percent / 100) * barMaxW));
        return `
        <g class="reveal" style="--d:${(0.12 + idx * 0.12).toFixed(2)}s">
          <rect x="${legX + 22}" y="${ry - 11}" width="13" height="13" rx="3" fill="${color}"/>
          <text x="${legX + 44}" y="${ry}" font-size="13.5" font-weight="700" fill="${theme.text}">${escapeXml(lang.name)}</text>
          <text x="${legX + legW - 22}" y="${ry}" text-anchor="end" font-size="13" font-weight="700" fill="${theme.secondaryText}">${lang.percent.toFixed(1)}%</text>
          <rect x="${legX + 22}" y="${ry + 10}" width="${barMaxW}" height="6" rx="3" fill="${theme.pixels[0]}"/>
          <rect x="${legX + 22}" y="${ry + 10}" width="${barW}" height="6" rx="3" fill="${color}"/>
        </g>`;
      })
      .join('\n');
  }

  const innerContent = `
  ${renderSectionHeader(theme, 'LANGUAGES', '// 10x10 matrix')}
  <rect x="${gridBoxX}" y="${gridBoxY}" width="${gridBoxSize}" height="${gridBoxSize}" rx="10" fill="${theme.surface}" stroke="${theme.border}" stroke-width="1"/>
  ${gridCells.join('\n  ')}
  <rect x="${legX}" y="${legY}" width="${legW}" height="${legH}" rx="10" fill="${theme.surface}" stroke="${theme.border}" stroke-width="1"/>
  ${legendRows}
`;

  return renderCardShell({
    width,
    height,
    title: `${config.displayName} Top Languages`,
    desc: dist.isEmpty
      ? 'No public repository language bytes available.'
      : `Language breakdown: ${dist.languages.map((l) => `${l.name} ${l.percent}%`).join(', ')}.`,
    theme,
    css,
    innerContent,
    sampleBadge: githubData?.isSample ? 'SAMPLE PREVIEW DATA' : ''
  });
}

/**
 * 6. STREAK CARD (1280 x 308)
 * Real contribution calendar, total contributions, current streak and longest streak.
 * Highlights the longest streak progressively.
 */
export async function renderStreakCard(config, theme, githubData) {
  const width = 1280;
  const height = 308;
  const streaks = githubData?.streaks || {
    totalContributions: 0,
    currentStreak: { count: 0, startDate: null, endDate: null },
    longestStreak: { count: 0, startDate: null, endDate: null, dates: [] }
  };

  const weeks = (githubData?.calendar?.weeks || []).slice(-53);
  const longestDates = new Set(streaks.longestStreak?.dates || []);
  const longestOrder = new Map(
    (streaks.longestStreak?.dates || []).map((d, idx) => [d, idx])
  );
  const longestLen = Math.max(1, streaks.longestStreak?.dates?.length || 1);

  const formatRange = (s) =>
    s && s.count > 0 && s.startDate && s.endDate
      ? `${s.startDate} -> ${s.endDate}`
      : 'No active streak';

  const textSample = [
    'CONTRIBUTION CALENDAR & STREAK',
    'TOTAL CONTRIBUTIONS',
    'CURRENT STREAK',
    'LONGEST STREAK',
    'days',
    'SAMPLE PREVIEW DATA',
    String(streaks.totalContributions),
    String(streaks.currentStreak?.count || 0),
    String(streaks.longestStreak?.count || 0),
    formatRange(streaks.currentStreak),
    formatRange(streaks.longestStreak)
  ].join(' ');

  const fontCss = await buildEmbeddedFontCss(textSample);

  const extraCss = `
.streak-hi {
  opacity: 1;
  animation: streakTrace 12s ease-in-out infinite;
  animation-delay: var(--d, 0s);
}
@keyframes streakTrace {
  0%, 10% { opacity: 0.35; }
  22%, 78%, 100% { opacity: 1; }
  86%, 90% { opacity: 0.2; }
}
`;

  const css = buildBaseCss(theme, fontCss, 12, extraCss);

  // Top 3 stat boxes
  const statsBoxes = [
    {
      title: 'TOTAL CONTRIBUTIONS',
      value: `${streaks.totalContributions}`,
      sub: 'Last 12 months',
      accent: theme.pixels[3]
    },
    {
      title: 'CURRENT STREAK',
      value: `${streaks.currentStreak?.count || 0} days`,
      sub: formatRange(streaks.currentStreak),
      accent: theme.pixels[3]
    },
    {
      title: 'LONGEST STREAK',
      value: `${streaks.longestStreak?.count || 0} days`,
      sub: formatRange(streaks.longestStreak),
      accent: theme.pixels[4]
    }
  ];

  const boxGap = 20;
  const boxW = Math.floor((width - 56 - boxGap * 2) / 3);
  const statBoxesMarkup = statsBoxes
    .map((b, idx) => {
      const bx = 28 + idx * (boxW + boxGap);
      return `
      <g transform="translate(${bx}, 54)">
        <rect x="0" y="0" width="${boxW}" height="76" rx="10" fill="${theme.surface}" stroke="${theme.border}" stroke-width="1"/>
        <rect x="16" y="16" width="5" height="44" rx="2.5" fill="${b.accent}"/>
        <text x="32" y="28" font-size="11" font-weight="700" fill="${theme.secondaryText}">${escapeXml(b.title)}</text>
        <text x="32" y="51" font-size="20" font-weight="700" fill="${theme.text}">${escapeXml(b.value)}</text>
        <text x="${boxW - 16}" y="50" text-anchor="end" font-size="11" fill="${theme.secondaryText}">${escapeXml(b.sub)}</text>
      </g>`;
    })
    .join('\n');

  // Calendar grid across bottom (up to 53 weeks x 7 days)
  const calBoxX = 28;
  const calBoxY = 144;
  const calBoxW = 1224;
  const calBoxH = 140;

  const weekCount = Math.max(1, weeks.length);
  const cPitch = 21.5;
  const cSize = 14.5;
  const totalGridW = weekCount * cPitch;
  const calOriginX = calBoxX + Math.max(20, Math.floor((calBoxW - totalGridW) / 2));
  const calOriginY = calBoxY + 18;

  const calCells = [];
  if (weeks.length === 0) {
    // Empty calendar placeholder grid (52 x 7 unlit cells)
    for (let w = 0; w < 52; w++) {
      for (let d = 0; d < 7; d++) {
        calCells.push(
          `<rect x="${(calBoxX + 54 + w * 21.5).toFixed(1)}" y="${(calOriginY + d * 16).toFixed(1)}" width="13" height="13" rx="3" fill="${theme.pixels[0]}"/>`
        );
      }
    }
  } else {
    weeks.forEach((week, wIdx) => {
      (week.contributionDays || []).forEach((day, dIdx) => {
        const lvl = Math.max(0, Math.min(4, Number(day.level) || 0));
        const cx = (calOriginX + wIdx * cPitch).toFixed(1);
        const cy = (calOriginY + dIdx * 16).toFixed(1);
        const isLongest = longestDates.has(day.date);

        if (isLongest) {
          const order = longestOrder.get(day.date) || 0;
          const delay = ((order / longestLen) * 1.4).toFixed(2);
          calCells.push(
            `<rect class="streak-hi" style="--d:${delay}s" x="${cx}" y="${cy}" width="${cSize}" height="13" rx="3" fill="${theme.pixels[4]}" stroke="${theme.accent}" stroke-width="1.2"/>`
          );
        } else {
          calCells.push(
            `<rect x="${cx}" y="${cy}" width="${cSize}" height="13" rx="3" fill="${theme.pixels[lvl]}"/>`
          );
        }
      });
    });
  }

  const innerContent = `
  ${renderSectionHeader(theme, 'CONTRIBUTION STREAK', '// progressive longest-streak highlight')}
  ${statBoxesMarkup}
  <rect x="${calBoxX}" y="${calBoxY}" width="${calBoxW}" height="${calBoxH}" rx="10" fill="${theme.surface}" stroke="${theme.border}" stroke-width="1"/>
  ${calCells.join('\n  ')}
`;

  return renderCardShell({
    width,
    height,
    title: `${config.displayName} Contribution Calendar & Streak`,
    desc: `Total contributions: ${streaks.totalContributions}, current streak: ${streaks.currentStreak?.count || 0} days, longest streak: ${streaks.longestStreak?.count || 0} days.`,
    theme,
    css,
    innerContent,
    sampleBadge: githubData?.isSample ? 'SAMPLE PREVIEW DATA' : ''
  });
}

/**
 * 7. PROJECT CARD (three separate cards: DataMate, MailCraft AI, NoteDQuiz)
 * Dimensions: 630 x 210 (pairs cleanly side-by-side or balanced in README)
 * Uses verified repository metadata if matched; otherwise uses clearly configurable description without inventing URLs.
 */
export async function renderProjectCard(projectConfig, resolvedRepo, theme, index = 0) {
  const width = 630;
  const height = 210;

  const name = projectConfig.name;
  const isVerified = Boolean(resolvedRepo && resolvedRepo.url);
  const rawDescription =
    (resolvedRepo && resolvedRepo.description) ||
    projectConfig.description ||
    'Configurable project description in profile/config.json.';
  const descLines = wrapText(rawDescription, 58, 2);

  const primaryTag =
    (resolvedRepo && resolvedRepo.primaryLanguage) ||
    (projectConfig.tags && projectConfig.tags[0]) ||
    'Project';
  const secondaryTag =
    projectConfig.tags && projectConfig.tags[1] ? projectConfig.tags[1] : '';
  const statusLabel = isVerified ? 'VERIFIED PUBLIC REPO' : 'CONFIGURABLE PROJECT';

  const textSample = [
    name,
    ...descLines,
    primaryTag,
    secondaryTag,
    statusLabel,
    isVerified ? `Stars: ${resolvedRepo.stars} Forks: ${resolvedRepo.forks}` : 'URL unlinked (set in profile/config.json)'
  ].join(' ');

  const fontCss = await buildEmbeddedFontCss(textSample);
  const css = buildBaseCss(theme, fontCss, 12);

  // Small 4x4 pixel emblem per project
  const emblemCells = [];
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      const symmetricCol = c < 2 ? c : 3 - c;
      const on = (r * 3 + symmetricCol + index + 1) % 2 === 0;
      const shade = on ? theme.pixels[3 + ((r + index) % 2)] : theme.pixels[1];
      emblemCells.push(
        `<rect class="px" style="--d:${((r + c) * 0.06).toFixed(2)}s" x="${28 + c * 9}" y="${26 + r * 9}" width="7" height="7" rx="1.8" fill="${shade}"/>`
      );
    }
  }

  const descMarkup = descLines
    .map(
      (line, i) =>
        `<text x="28" y="${104 + i * 22}" font-size="13.5" fill="${theme.secondaryText}">${escapeXml(line)}</text>`
    )
    .join('\n  ');

  const metaRight = isVerified
    ? `<text x="${width - 28}" y="176" text-anchor="end" font-size="12" font-weight="700" fill="${theme.accentBright}">★ ${resolvedRepo.stars}   ⑂ ${resolvedRepo.forks}</text>`
    : `<text x="${width - 28}" y="176" text-anchor="end" font-size="11.5" fill="${theme.secondaryText}">Set repo URL in config.json</text>`;

  const innerContent = `
  <!-- Project Pixel Emblem & Title -->
  ${emblemCells.join('\n  ')}
  <text x="76" y="44" font-size="19" font-weight="700" fill="${theme.text}">${escapeXml(name)}</text>
  <text x="76" y="62" font-size="11" font-weight="700" fill="${isVerified ? theme.accentBright : theme.secondaryText}">${escapeXml(statusLabel)}</text>

  <line x1="28" y1="78" x2="${width - 28}" y2="78" stroke="${theme.border}" stroke-width="1"/>

  <!-- Description -->
  <g class="reveal" style="--d:0.15s">
    ${descMarkup}
  </g>

  <!-- Tags & Footer Metadata -->
  <g transform="translate(28, 158)">
    <rect x="0" y="0" width="${primaryTag.length * 8.4 + 26}" height="24" rx="6" fill="${theme.surface}" stroke="${theme.border}" stroke-width="1"/>
    <circle cx="12" cy="12" r="3.5" fill="${theme.pixels[3]}"/>
    <text x="22" y="16" font-size="11.5" font-weight="700" fill="${theme.text}">${escapeXml(primaryTag)}</text>
    ${
      secondaryTag
        ? `<g transform="translate(${Math.round(primaryTag.length * 8.4 + 36)}, 0)">
            <rect x="0" y="0" width="${secondaryTag.length * 8.4 + 22}" height="24" rx="6" fill="${theme.surface}" stroke="${theme.border}" stroke-width="1"/>
            <text x="11" y="16" font-size="11.5" fill="${theme.secondaryText}">${escapeXml(secondaryTag)}</text>
          </g>`
        : ''
    }
  </g>
  ${metaRight}
`;

  return renderCardShell({
    width,
    height,
    title: `Project: ${name}`,
    desc: `${name} — ${rawDescription}`,
    theme,
    css,
    innerContent
  });
}

/**
 * 8. LINKS CARD (1280 x 132)
 * GitHub profile button. Automatically hides any unconfigured/empty social links.
 */
export async function renderLinksCard(config, theme) {
  const width = 1280;
  const height = 132;
  const socials = config.socials || {};

  // Only include links that have a non-empty valid URL
  const activeLinks = Object.entries(socials)
    .filter(([, url]) => typeof url === 'string' && url.trim().length > 0)
    .map(([key, url]) => ({
      key,
      label: key.toLowerCase() === 'github' ? `GitHub // @${config.username}` : key.toUpperCase(),
      url: url.trim()
    }));

  const textSample =
    'CONNECT // VERIFIED LINKS ' + activeLinks.map((l) => `${l.label} ${l.url}`).join(' ');
  const fontCss = await buildEmbeddedFontCss(textSample);
  const css = buildBaseCss(theme, fontCss, 12);
  const ghIcon = getTechIconPath('github');

  const btnW = 360;
  const btnH = 54;
  const totalW = activeLinks.length * btnW + Math.max(0, activeLinks.length - 1) * 20;
  const startX = Math.max(28, Math.floor((width - totalW) / 2));

  const buttonsMarkup = activeLinks
    .map((item, idx) => {
      const bx = startX + idx * (btnW + 20);
      return `
      <g class="reveal" style="--d:${(0.1 + idx * 0.12).toFixed(2)}s" transform="translate(${bx}, 54)">
        <rect x="0" y="0" width="${btnW}" height="${btnH}" rx="10" fill="${theme.surface}" stroke="${theme.pixels[3]}" stroke-width="1.4"/>
        <g transform="translate(20, 15) scale(1)">
          <path d="${ghIcon}" fill="${theme.text}"/>
        </g>
        <text x="56" y="25" font-size="14" font-weight="700" fill="${theme.text}">${escapeXml(item.label)}</text>
        <text x="56" y="42" font-size="11.5" fill="${theme.accentBright}">${escapeXml(item.url.replace(/^https?:\/\//, ''))}</text>
        <rect class="px" style="--d:0.2s" x="${btnW - 32}" y="21" width="12" height="12" rx="3" fill="${theme.pixels[3]}"/>
      </g>`;
    })
    .join('\n');

  const innerContent = `
  ${renderSectionHeader(theme, 'LINKS', '// github profile')}
  ${buttonsMarkup}
`;

  return renderCardShell({
    width,
    height,
    title: `${config.displayName} Profile Links`,
    desc: `GitHub profile link for ${config.displayName}: https://github.com/${config.username}`,
    theme,
    css,
    innerContent
  });
}

/**
 * 9. FOOTER CARD (1280 x 172)
 * Animated terminal showing `git push origin main`, pixel progress bar, and `Everything up-to-date`.
 */
export async function renderFooterCard(config, theme) {
  const width = 1280;
  const height = 172;
  const cmd = '$ git push origin main';
  const status = 'Everything up-to-date';
  const branchInfo = `branch 'main' -> github.com/${config.username}`;

  const fontCss = await buildEmbeddedFontCss(`${cmd} ${status} ${branchInfo} 100% [OK]`);

  const extraCss = `
.bar-seg {
  opacity: 1;
  animation: progressSeg 11s ease-in-out infinite;
  animation-delay: var(--d, 0s);
}
@keyframes progressSeg {
  0%, 76%, 100% { opacity: 1; }
  83%, 88% { opacity: 0.12; }
  95% { opacity: 1; }
}
.status-line {
  opacity: 1;
  animation: statusCycle 11s ease-in-out infinite;
}
@keyframes statusCycle {
  0%, 78%, 100% { opacity: 1; }
  83%, 91% { opacity: 0.15; }
  96% { opacity: 1; }
}
`;
  const css = buildBaseCss(theme, fontCss, 11, extraCss);

  const totalSegments = 36;
  const segs = [];
  for (let i = 0; i < totalSegments; i++) {
    const shade = theme.pixels[Math.min(4, 2 + Math.floor((i / totalSegments) * 3))];
    const delay = ((i / totalSegments) * 0.7).toFixed(2);
    segs.push(
      `<rect class="bar-seg" style="--d:${delay}s" x="${152 + i * 20}" y="84" width="15" height="14" rx="2.5" fill="${shade}"/>`
    );
  }

  const innerContent = `
  <rect x="24" y="20" width="1232" height="132" rx="10" fill="${theme.surface}" stroke="${theme.border}" stroke-width="1"/>
  <!-- Terminal window header -->
  <circle cx="46" cy="40" r="4.5" fill="${theme.pixels[2]}"/>
  <circle cx="60" cy="40" r="4.5" fill="${theme.pixels[3]}"/>
  <circle cx="74" cy="40" r="4.5" fill="${theme.pixels[4]}"/>
  <text x="96" y="44" font-size="11.5" fill="${theme.secondaryText}">zsh — ${escapeXml(branchInfo)}</text>
  <line x1="24" y1="56" x2="1256" y2="56" stroke="${theme.border}" stroke-width="1"/>

  <!-- Command -->
  <text x="44" y="76" font-size="13.5" font-weight="700" fill="${theme.text}">${escapeXml(cmd)}</text>

  <!-- Pixel Progress Bar -->
  <text x="44" y="96" font-size="12" font-weight="700" fill="${theme.secondaryText}">Writing objects</text>
  <rect x="166" y="80" width="${totalSegments * 20 + 8}" height="22" rx="5" fill="${theme.background}" stroke="${theme.border}" stroke-width="1"/>
  ${segs.map((s) => s.replace(/x="(\d+)"/, (_, n) => `x="${Number(n) + 20}"`)).join('\n  ')}
  <text x="${166 + totalSegments * 20 + 20}" y="96" font-size="12.5" font-weight="700" fill="${theme.accentBright}">100% (done)</text>

  <!-- Final Output -->
  <g class="status-line">
    <rect x="44" y="116" width="10" height="10" rx="2.5" fill="${theme.pixels[4]}"/>
    <text x="62" y="126" font-size="14" font-weight="700" fill="${theme.accentBright}">${escapeXml(status)}</text>
  </g>
`;

  return renderCardShell({
    width,
    height,
    title: 'Terminal Footer — Everything up-to-date',
    desc: 'Animated git push origin main terminal footer with pixel progress bar and Everything up-to-date status.',
    theme,
    css,
    innerContent
  });
}
