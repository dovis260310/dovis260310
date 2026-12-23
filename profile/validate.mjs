import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { XMLValidator, XMLParser } from 'fast-xml-parser';
import YAML from 'yaml';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const CARDS_DIR = path.join(ROOT_DIR, 'profile', 'cards');
const README_PATH = path.join(ROOT_DIR, 'README.md');
const WORKFLOW_PATH = path.join(ROOT_DIR, '.github', 'workflows', 'profile-cards.yml');
const PREVIEW_HTML_PATH = path.join(ROOT_DIR, 'profile', 'preview.html');

export function validateWorkspace() {
  const errors = [];
  const checks = [];

  // 1. Expected 22 SVG cards (11 cards x 2 themes: header, about, stack, stats, languages, streak, 3 projects, links, footer)
  const expectedBases = [
    'header',
    'about',
    'stack',
    'stats',
    'languages',
    'streak',
    'project-datamate',
    'project-mailcraft-ai',
    'project-notedquiz',
    'links',
    'footer'
  ];

  const expectedSvgFiles = [];
  for (const base of expectedBases) {
    expectedSvgFiles.push(`${base}-dark.svg`, `${base}-light.svg`);
  }

  for (const file of expectedSvgFiles) {
    const fullPath = path.join(CARDS_DIR, file);
    if (!fs.existsSync(fullPath)) {
      errors.push(`Missing expected SVG card: profile/cards/${file}`);
      continue;
    }

    const raw = fs.readFileSync(fullPath, 'utf8');
    const xmlValid = XMLValidator.validate(raw);
    if (xmlValid !== true) {
      errors.push(
        `Invalid XML in ${file}: ${xmlValid.err?.msg || 'Unknown XML error'} (line ${xmlValid.err?.line})`
      );
      continue;
    }

    // Security & compatibility assertions on SVG content
    if (/<script\b/i.test(raw) || /\bon[a-z]+\s*=/i.test(raw)) {
      errors.push(`Forbidden script or event handler found in ${file}`);
    }
    if (/:hover\b/i.test(raw)) {
      errors.push(`Forbidden :hover dependency found in ${file}`);
    }
    if (/url\(\s*['"]?https?:/i.test(raw) || /href=['"]https?:/i.test(raw)) {
      errors.push(`External runtime asset reference found in ${file} (must be self-contained)`);
    }
    if (!/@media\s*\(\s*prefers-reduced-motion:\s*reduce\s*\)/.test(raw)) {
      errors.push(`Missing prefers-reduced-motion support in ${file}`);
    }

    const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@_' });
    const parsed = parser.parse(raw);
    if (!parsed?.svg || !parsed.svg.title || !parsed.svg.desc) {
      errors.push(`Missing accessible <title> or <desc> in ${file}`);
    }
  }
  checks.push(`Validated ${expectedSvgFiles.length} self-contained SVG cards for strict XML validity, accessibility, reduced-motion, and zero scripts/external assets.`);

  // 2. Validate README.md picture elements, image paths, alt attributes, and hyperlinks
  if (!fs.existsSync(README_PATH)) {
    errors.push('Missing README.md');
  } else {
    const readme = fs.readFileSync(README_PATH, 'utf8');

    const srcMatches = [...readme.matchAll(/\b(?:src|srcset)="([^"]+)"/g)].map((m) => m[1]);
    if (srcMatches.length < expectedSvgFiles.length) {
      errors.push(`README.md references fewer SVG sources (${srcMatches.length}) than expected (${expectedSvgFiles.length}).`);
    }

    for (const relPath of srcMatches) {
      if (/^https?:/i.test(relPath)) {
        errors.push(`External image URL in README.md is not allowed: ${relPath}`);
        continue;
      }
      const resolved = path.resolve(ROOT_DIR, relPath);
      if (!fs.existsSync(resolved)) {
        errors.push(`Broken image path in README.md: ${relPath}`);
      }
    }

    const imgTags = [...readme.matchAll(/<img\b[^>]*>/g)].map((m) => m[0]);
    for (const tag of imgTags) {
      const altMatch = tag.match(/\balt="([^"]*)"/);
      if (!altMatch || altMatch[1].trim().length < 8) {
        errors.push(`Missing or non-descriptive alt text on <img> tag: ${tag}`);
      }
    }

    const hrefMatches = [...readme.matchAll(/\bhref="([^"]+)"/g)].map((m) => m[1]);
    for (const href of hrefMatches) {
      try {
        const parsedUrl = new URL(href);
        if (parsedUrl.protocol !== 'https:') {
          errors.push(`Non-HTTPS hyperlink in README.md: ${href}`);
        }
      } catch {
        errors.push(`Malformed hyperlink URL in README.md: ${href}`);
      }
    }

    if (!readme.includes('(prefers-color-scheme: dark)') || !readme.includes('(prefers-color-scheme: light)')) {
      errors.push('README.md is missing prefers-color-scheme dark/light <picture> media queries.');
    }

    checks.push(
      `Validated README.md (${imgTags.length} <picture> blocks, ${srcMatches.length} local SVG paths, ${hrefMatches.length} verified HTTPS links).`
    );
  }

  // 3. Validate local preview HTML exists
  if (!fs.existsSync(PREVIEW_HTML_PATH)) {
    errors.push('Missing profile/preview.html');
  } else {
    checks.push('Validated local light/dark preview page (profile/preview.html).');
  }

  // 4. Validate GitHub Actions workflow YAML syntax & security constraints
  if (!fs.existsSync(WORKFLOW_PATH)) {
    errors.push('Missing .github/workflows/profile-cards.yml');
  } else {
    const rawYaml = fs.readFileSync(WORKFLOW_PATH, 'utf8');
    let wf;
    try {
      wf = YAML.parse(rawYaml);
    } catch (err) {
      errors.push(`Invalid YAML syntax in profile-cards.yml: ${err.message}`);
    }

    if (wf) {
      if (!wf.on?.schedule || !Array.isArray(wf.on.schedule)) {
        errors.push('Workflow missing schedule cron trigger.');
      }
      if (!('workflow_dispatch' in (wf.on || {}))) {
        errors.push('Workflow missing workflow_dispatch trigger.');
      }
      const pushPaths = wf.on?.push?.paths || [];
      if (!pushPaths.includes('!profile/cards/**')) {
        errors.push('Workflow push trigger must exclude !profile/cards/** to prevent rebuild loops.');
      }
      if (wf.permissions?.contents !== 'read') {
        errors.push('Top-level workflow permissions must default to contents: read.');
      }
      const jobPerms = wf.jobs?.['update-cards']?.permissions;
      if (jobPerms?.contents !== 'write') {
        errors.push('update-cards job must scope contents: write permission.');
      }
      checks.push('Validated .github/workflows/profile-cards.yml syntax, triggers, loop exclusions, and minimal permissions.');
    }
  }

  return { valid: errors.length === 0, errors, checks };
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isDirectRun) {
  const res = validateWorkspace();
  for (const msg of res.checks) {
    console.log(`[validate] OK: ${msg}`);
  }
  if (!res.valid) {
    for (const err of res.errors) {
      console.error(`[validate] ERROR: ${err}`);
    }
    process.exitCode = 1;
  } else {
    console.log('[validate] All validation checks passed.');
  }
}
