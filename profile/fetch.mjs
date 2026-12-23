import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { calculateStreaks, createSampleGitHubData } from './lib/metrics.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const CONFIG_PATH = path.join(ROOT_DIR, 'profile', 'config.json');
const DATA_PATH = path.join(ROOT_DIR, 'profile', 'data', 'github.json');
const CARDS_DIR = path.join(ROOT_DIR, 'profile', 'cards');

const LEVEL_MAP = {
  NONE: 0,
  FIRST_QUARTILE: 1,
  SECOND_QUARTILE: 2,
  THIRD_QUARTILE: 3,
  FOURTH_QUARTILE: 4
};

const USER_OVERVIEW_QUERY = `
  query UserOverview($login: String!) {
    user(login: $login) {
      login
      name
      followers {
        totalCount
      }
      pullRequests {
        totalCount
      }
      issues {
        totalCount
      }
      repositories(ownerAffiliations: OWNER, privacy: PUBLIC) {
        totalCount
      }
      contributionsCollection {
        totalCommitContributions
        totalPullRequestContributions
        totalIssueContributions
        contributionCalendar {
          totalContributions
          weeks {
            contributionDays {
              date
              contributionCount
              contributionLevel
            }
          }
        }
      }
    }
    rateLimit {
      remaining
      resetAt
    }
  }
`;

const USER_REPOS_PAGE_QUERY = `
  query UserRepos($login: String!, $cursor: String) {
    user(login: $login) {
      repositories(
        first: 100
        after: $cursor
        ownerAffiliations: OWNER
        privacy: PUBLIC
        isFork: false
        orderBy: { field: UPDATED_AT, direction: DESC }
      ) {
        pageInfo {
          hasNextPage
          endCursor
        }
        nodes {
          name
          description
          url
          stargazerCount
          forkCount
          primaryLanguage {
            name
          }
          languages(first: 15, orderBy: { field: SIZE, direction: DESC }) {
            edges {
              size
              node {
                name
              }
            }
          }
        }
      }
    }
    rateLimit {
      remaining
      resetAt
    }
  }
`;

async function graphqlRequest(token, query, variables) {
  const response = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      'User-Agent': 'dovis260310-profile-generator'
    },
    body: JSON.stringify({ query, variables })
  });

  if (response.status === 403 || response.status === 429) {
    const resetHeader = response.headers.get('x-ratelimit-reset');
    throw new Error(
      `GitHub API rate limit or permission error (HTTP ${response.status})${
        resetHeader ? `, resets at epoch ${resetHeader}` : ''
      }`
    );
  }

  if (!response.ok) {
    throw new Error(`GitHub GraphQL HTTP error ${response.status}`);
  }

  const payload = await response.json();
  if (Array.isArray(payload.errors) && payload.errors.length > 0) {
    const messages = payload.errors.map((e) => e.message).join('; ');
    throw new Error(`GitHub GraphQL error: ${messages}`);
  }

  return payload.data;
}

export async function fetchGitHubProfileData(config, token) {
  const login = config.username;
  const overviewData = await graphqlRequest(token, USER_OVERVIEW_QUERY, { login });
  const user = overviewData?.user;
  if (!user) {
    throw new Error(`Public GitHub user "${login}" not found.`);
  }

  if (overviewData?.rateLimit && overviewData.rateLimit.remaining < 5) {
    throw new Error(
      `GitHub GraphQL rate limit nearly exhausted (${overviewData.rateLimit.remaining} remaining, resets at ${overviewData.rateLimit.resetAt}).`
    );
  }

  // Paginate public owned non-fork repositories
  const allRepos = [];
  let cursor = null;
  let hasNextPage = true;
  let pageGuard = 0;

  while (hasNextPage && pageGuard < 20) {
    pageGuard += 1;
    const repoPage = await graphqlRequest(token, USER_REPOS_PAGE_QUERY, { login, cursor });
    const conn = repoPage?.user?.repositories;
    if (!conn) break;

    for (const node of conn.nodes || []) {
      if (!node) continue;
      allRepos.push({
        name: node.name,
        description: node.description || '',
        url: node.url,
        stars: Number(node.stargazerCount) || 0,
        forks: Number(node.forkCount) || 0,
        primaryLanguage: node.primaryLanguage?.name || '',
        languages: (node.languages?.edges || []).map((edge) => ({
          name: edge.node?.name || '',
          size: Number(edge.size) || 0
        }))
      });
    }

    hasNextPage = Boolean(conn.pageInfo?.hasNextPage);
    cursor = conn.pageInfo?.endCursor || null;
  }

  // Aggregate stars and language byte sizes across public owned non-fork repos
  let totalStars = 0;
  const langMap = new Map();

  for (const repo of allRepos) {
    totalStars += repo.stars;
    // Exclude profile README repo itself if it has no code languages, languages array is empty anyway
    for (const lang of repo.languages) {
      if (!lang.name || lang.size <= 0) continue;
      langMap.set(lang.name, (langMap.get(lang.name) || 0) + lang.size);
    }
  }

  const languages = Array.from(langMap.entries())
    .map(([name, size]) => ({ name, size }))
    .sort((a, b) => b.size - a.size);

  const rawWeeks = user.contributionsCollection?.contributionCalendar?.weeks || [];
  const flatDays = [];
  const weeks = rawWeeks.map((w) => ({
    contributionDays: (w.contributionDays || []).map((d) => {
      const count = Number(d.contributionCount) || 0;
      const level =
        LEVEL_MAP[d.contributionLevel] !== undefined
          ? LEVEL_MAP[d.contributionLevel]
          : count > 0
          ? 1
          : 0;
      const item = { date: d.date, count, level };
      flatDays.push(item);
      return item;
    })
  }));

  const streaks = calculateStreaks(flatDays);
  const calendarTotal =
    Number(user.contributionsCollection?.contributionCalendar?.totalContributions) ??
    streaks.totalContributions;

  return {
    isSample: false,
    source: 'github-graphql',
    sampleLabel: '',
    fetchedAt: new Date().toISOString(),
    username: user.login || login,
    stats: {
      commits: Number(user.contributionsCollection?.totalCommitContributions) || 0,
      pullRequests: Number(user.pullRequests?.totalCount) || 0,
      issues: Number(user.issues?.totalCount) || 0,
      stars: totalStars,
      repositories: Number(user.repositories?.totalCount) || allRepos.length,
      followers: Number(user.followers?.totalCount) || 0
    },
    languages,
    calendar: {
      totalContributions: calendarTotal,
      weeks
    },
    streaks: {
      ...streaks,
      totalContributions: calendarTotal
    },
    repositories: allRepos.map((r) => ({
      name: r.name,
      description: r.description,
      url: r.url,
      stars: r.stars,
      forks: r.forks,
      primaryLanguage: r.primaryLanguage
    }))
  };
}

function hasExistingValidRealData() {
  if (!fs.existsSync(DATA_PATH)) return false;
  try {
    const existing = JSON.parse(fs.readFileSync(DATA_PATH, 'utf8'));
    return Boolean(existing && existing.isSample === false && existing.stats);
  } catch {
    return false;
  }
}

function hasExistingValidCards() {
  if (!fs.existsSync(CARDS_DIR)) return false;
  const files = fs.readdirSync(CARDS_DIR).filter((f) => f.endsWith('.svg'));
  return files.length >= 10;
}

async function main() {
  const config = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
  const token = process.env.GITHUB_TOKEN || '';
  const strict = process.argv.includes('--strict');

  fs.mkdirSync(path.dirname(DATA_PATH), { recursive: true });

  if (!token) {
    if (hasExistingValidRealData()) {
      console.log(
        '[fetch] GITHUB_TOKEN is not set. Preserving existing verified real data at profile/data/github.json.'
      );
      return;
    }

    const sample = createSampleGitHubData(config);
    fs.writeFileSync(DATA_PATH, JSON.stringify(sample, null, 2) + '\n', 'utf8');
    console.log(
      '[fetch] GITHUB_TOKEN is not set. Generated clearly labeled local sample dataset at profile/data/github.json.'
    );
    return;
  }

  try {
    const liveData = await fetchGitHubProfileData(config, token);
    fs.writeFileSync(DATA_PATH, JSON.stringify(liveData, null, 2) + '\n', 'utf8');
    console.log(
      `[fetch] Successfully fetched public GitHub GraphQL data for @${liveData.username} (${liveData.stats.repositories} public repos, ${liveData.calendar.totalContributions} contributions).`
    );
  } catch (err) {
    // Never log token or headers; only log safe error message
    console.error(`[fetch] Warning: GitHub GraphQL fetch failed: ${err.message}`);

    if (hasExistingValidRealData() || hasExistingValidCards()) {
      console.log(
        '[fetch] Preserving existing valid data/cards instead of overwriting with sample values.'
      );
      if (strict) {
        process.exitCode = 1;
      }
      return;
    }

    if (strict) {
      process.exitCode = 1;
      return;
    }

    const sample = createSampleGitHubData(config);
    fs.writeFileSync(DATA_PATH, JSON.stringify(sample, null, 2) + '\n', 'utf8');
    console.log('[fetch] Wrote labeled fallback sample data for initial local rendering.');
  }
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isDirectRun) {
  main();
}
