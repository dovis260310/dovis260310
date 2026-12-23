/**
 * Pure utility functions for streak computation, language percentage 10x10 grid allocation,
 * logarithmic tower height scaling, XML escaping, and deterministic sample data generation.
 */

export function escapeXml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function slugifyProjectName(name) {
  return String(name ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Computes total contributions, current streak, and longest streak from calendar days.
 * Each day entry: { date: 'YYYY-MM-DD', count: number }.
 * Current streak counts active consecutive days ending at the latest day (today),
 * or ending at yesterday if today's count is 0.
 *
 * @param {Array<{date: string, count: number}>} days
 * @param {string} [referenceDate] Optional YYYY-MM-DD cap (defaults to latest date in calendar)
 */
export function calculateStreaks(days, referenceDate = null) {
  if (!Array.isArray(days) || days.length === 0) {
    return {
      totalContributions: 0,
      currentStreak: { count: 0, startDate: null, endDate: null },
      longestStreak: { count: 0, startDate: null, endDate: null, dates: [] }
    };
  }

  const sorted = [...days]
    .filter((d) => d && typeof d.date === 'string')
    .map((d) => ({ date: d.date, count: Math.max(0, Number(d.count) || 0) }))
    .sort((a, b) => a.date.localeCompare(b.date));

  const effectiveDays = referenceDate
    ? sorted.filter((d) => d.date <= referenceDate)
    : sorted;

  if (effectiveDays.length === 0) {
    return {
      totalContributions: 0,
      currentStreak: { count: 0, startDate: null, endDate: null },
      longestStreak: { count: 0, startDate: null, endDate: null, dates: [] }
    };
  }

  let totalContributions = 0;
  let longest = { count: 0, startDate: null, endDate: null, dates: [] };
  let activeRun = [];

  const isConsecutiveDay = (prevDateStr, currDateStr) => {
    const prev = new Date(`${prevDateStr}T00:00:00Z`);
    const curr = new Date(`${currDateStr}T00:00:00Z`);
    const diffDays = Math.round((curr.getTime() - prev.getTime()) / 86400000);
    return diffDays === 1;
  };

  for (let i = 0; i < effectiveDays.length; i++) {
    const entry = effectiveDays[i];
    totalContributions += entry.count;

    if (entry.count > 0) {
      if (activeRun.length > 0 && !isConsecutiveDay(activeRun[activeRun.length - 1], entry.date)) {
        activeRun = [entry.date];
      } else {
        activeRun.push(entry.date);
      }

      if (activeRun.length >= longest.count) {
        longest = {
          count: activeRun.length,
          startDate: activeRun[0],
          endDate: activeRun[activeRun.length - 1],
          dates: [...activeRun]
        };
      }
    } else {
      activeRun = [];
    }
  }

  // Compute current streak ending on the last day (today) or second-to-last day (yesterday) if today === 0
  let endIndex = effectiveDays.length - 1;
  if (effectiveDays[endIndex].count === 0) {
    if (
      endIndex > 0 &&
      effectiveDays[endIndex - 1].count > 0 &&
      isConsecutiveDay(effectiveDays[endIndex - 1].date, effectiveDays[endIndex].date)
    ) {
      endIndex = endIndex - 1;
    } else {
      endIndex = -1;
    }
  }

  let currentDates = [];
  if (endIndex >= 0) {
    currentDates.unshift(effectiveDays[endIndex].date);
    for (let j = endIndex - 1; j >= 0; j--) {
      if (
        effectiveDays[j].count > 0 &&
        isConsecutiveDay(effectiveDays[j].date, effectiveDays[j + 1].date)
      ) {
        currentDates.unshift(effectiveDays[j].date);
      } else {
        break;
      }
    }
  }

  const currentStreak =
    currentDates.length > 0
      ? {
          count: currentDates.length,
          startDate: currentDates[0],
          endDate: currentDates[currentDates.length - 1]
        }
      : { count: 0, startDate: null, endDate: null };

  return {
    totalContributions,
    currentStreak,
    longestStreak: longest
  };
}

/**
 * Computes normalized language percentages and an exact 100-cell (10x10) allocation
 * using the Largest Remainder (Hamilton) method so cells always sum to 100 (or 0 when empty).
 *
 * @param {Record<string, number> | Array<{name: string, size: number}>} languageInput
 * @param {number} maxLanguages Max distinct slices before grouping into "Other" (default 5)
 */
export function computeLanguageDistribution(languageInput, maxLanguages = 5) {
  const entries = Array.isArray(languageInput)
    ? languageInput.map((item) => ({ name: String(item.name || ''), size: Math.max(0, Number(item.size) || 0) }))
    : Object.entries(languageInput || {}).map(([name, size]) => ({
        name,
        size: Math.max(0, Number(size) || 0)
      }));

  const positive = entries.filter((e) => e.name && e.size > 0).sort((a, b) => b.size - a.size);
  const totalBytes = positive.reduce((sum, item) => sum + item.size, 0);

  if (totalBytes <= 0 || positive.length === 0) {
    return {
      totalBytes: 0,
      isEmpty: true,
      languages: [],
      cells: Array.from({ length: 100 }, () => -1)
    };
  }

  let grouped = positive;
  if (positive.length > maxLanguages) {
    const top = positive.slice(0, maxLanguages - 1);
    const otherSize = positive.slice(maxLanguages - 1).reduce((s, item) => s + item.size, 0);
    grouped = [...top, { name: 'Other', size: otherSize }];
  }

  // Exact percentage & Hamilton 100-cell allocation
  const rawQuotas = grouped.map((item, index) => {
    const exactPct = (item.size / totalBytes) * 100;
    // Guarantee at least 1 cell for any shown slice if possible when slices <= 100
    const floorCells = Math.floor(exactPct);
    return {
      index,
      name: item.name,
      size: item.size,
      percent: Number(exactPct.toFixed(1)),
      exactPct,
      cells: floorCells,
      remainder: exactPct - floorCells
    };
  });

  let allocated = rawQuotas.reduce((s, q) => s + q.cells, 0);
  let remaining = 100 - allocated;

  const byRemainder = [...rawQuotas].sort((a, b) => b.remainder - a.remainder || b.size - a.size);
  for (let i = 0; i < remaining; i++) {
    byRemainder[i % byRemainder.length].cells += 1;
  }

  // Ensure any non-zero language with 0 cells gets 1 cell from the largest language (if largest > 1)
  for (const item of rawQuotas) {
    if (item.cells === 0) {
      const donor = [...rawQuotas].sort((a, b) => b.cells - a.cells)[0];
      if (donor && donor.cells > 1) {
        donor.cells -= 1;
        item.cells = 1;
      }
    }
  }

  const cells = [];
  rawQuotas.forEach((lang, idx) => {
    for (let c = 0; c < lang.cells; c++) {
      cells.push(idx);
    }
  });

  return {
    totalBytes,
    isEmpty: false,
    languages: rawQuotas.map(({ name, size, percent, cells: cellCount }) => ({
      name,
      size,
      percent,
      cells: cellCount
    })),
    cells: cells.slice(0, 100)
  };
}

/**
 * Logarithmic scaling for pixel towers in the Stats card.
 * Maps exact non-negative count -> integer number of lit blocks in [0, maxBlocks].
 * - count === 0 -> 0 lit blocks
 * - count > 0 -> at least 1 block, scaled smoothly via log10(count + 1)
 */
export function computeLogTowerBlocks(value, maxReferenceValue, maxBlocks = 10) {
  const safeVal = Math.max(0, Number(value) || 0);
  if (safeVal === 0) return 0;
  const safeMax = Math.max(safeVal, Number(maxReferenceValue) || 1, 10);
  const ratio = Math.log10(safeVal + 1) / Math.log10(safeMax + 1);
  return Math.max(1, Math.min(maxBlocks, Math.round(ratio * maxBlocks)));
}

/**
 * Builds clearly labeled sample dataset for local rendering when GITHUB_TOKEN
 * and profile/data/github.json are unavailable. Never masquerades as verified live data.
 */
export function createSampleGitHubData(config) {
  // Generate 52 weeks (364 days) ending on a fixed deterministic date for reproducible local sample builds
  const end = new Date('2026-12-23T00:00:00Z');
  // Align start to Sunday 52 weeks earlier
  const endDayOfWeek = end.getUTCDay();
  const totalDays = 51 * 7 + (endDayOfWeek + 1);
  const start = new Date(end.getTime() - (totalDays - 1) * 86400000);

  const weeks = [];
  let currentWeek = [];
  const flatDays = [];

  for (let i = 0; i < totalDays; i++) {
    const d = new Date(start.getTime() + i * 86400000);
    const iso = d.toISOString().slice(0, 10);
    // Deterministic pattern with a clear 14-day streak near the end
    let count = 0;
    const distFromEnd = totalDays - 1 - i;
    if (distFromEnd >= 2 && distFromEnd <= 15) {
      count = ((i * 3) % 5) + 1;
    } else if (distFromEnd <= 1) {
      count = distFromEnd === 0 ? 2 : 3;
    } else if ((i * 7 + 3) % 4 === 0) {
      count = ((i * 5) % 4) + 1;
    }

    const level = count === 0 ? 0 : count === 1 ? 1 : count <= 2 ? 2 : count <= 4 ? 3 : 4;
    const dayObj = { date: iso, count, level };
    flatDays.push(dayObj);
    currentWeek.push(dayObj);
    if (currentWeek.length === 7) {
      weeks.push({ contributionDays: currentWeek });
      currentWeek = [];
    }
  }
  if (currentWeek.length > 0) {
    weeks.push({ contributionDays: currentWeek });
  }

  const streaks = calculateStreaks(flatDays);

  return {
    isSample: true,
    source: 'sample',
    sampleLabel: 'SAMPLE PREVIEW DATA (RUN WITH GITHUB_TOKEN FOR LIVE STATS)',
    fetchedAt: '2026-12-23T00:00:00Z',
    username: config.username,
    stats: {
      commits: 142,
      pullRequests: 12,
      issues: 8,
      stars: 19,
      repositories: 9,
      followers: 4
    },
    languages: [
      { name: 'Python', size: 62000 },
      { name: 'HTML', size: 21000 },
      { name: 'JavaScript', size: 11000 },
      { name: 'CSS', size: 6000 }
    ],
    calendar: {
      totalContributions: streaks.totalContributions,
      weeks
    },
    streaks,
    repositories: []
  };
}
