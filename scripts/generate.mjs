import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodePng, imageToAsciiLines } from './png-ascii.mjs';
import {
  renderActivitySvg,
  renderLanguagesSvg,
  renderNeofetchSvg,
  renderProjectsSvg,
} from './svg-cards.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function ghHeaders() {
  const headers = {
    Accept: 'application/vnd.github+json',
    'User-Agent': '5aled-jpeg-readme-generator',
  };
  if (process.env.GITHUB_TOKEN) {
    headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  }
  return headers;
}

async function fetchJson(url) {
  const res = await fetch(url, { headers: ghHeaders() });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} for ${url}`);
  }
  return res.json();
}

function formatUptime(createdAt) {
  const start = new Date(createdAt);
  const now = new Date();
  let months =
    (now.getUTCFullYear() - start.getUTCFullYear()) * 12 +
    (now.getUTCMonth() - start.getUTCMonth());
  if (now.getUTCDate() < start.getUTCDate()) months--;
  const years = Math.floor(months / 12);
  const remMonths = months % 12;
  const parts = [];
  if (years > 0) parts.push(`${years} ${years === 1 ? 'year' : 'years'}`);
  if (remMonths > 0) parts.push(`${remMonths} ${remMonths === 1 ? 'month' : 'months'}`);
  return `${parts.join(', ') || '0 months'} on GitHub`;
}

function computeStreaks(days) {
  let longest = 0;
  let running = 0;
  let activeDays = 0;

  for (const d of days) {
    if (d.level > 0) {
      activeDays++;
      running++;
      if (running > longest) longest = running;
    } else {
      running = 0;
    }
  }

  // Current streak: count backwards from the last day (allow today to be 0 if yesterday was active)
  let current = 0;
  let idx = days.length - 1;
  if (idx >= 0 && days[idx].level === 0) {
    idx--;
  }
  while (idx >= 0 && days[idx].level > 0) {
    current++;
    idx--;
  }

  return { current, longest, activeDays };
}

function groupIntoWeeks(days) {
  if (days.length === 0) return [];
  const weeks = [];
  let currentWeek = new Array(7).fill(null);

  for (const day of days) {
    const dow = new Date(`${day.date}T00:00:00Z`).getUTCDay();
    if (dow === 0 && currentWeek.some(Boolean)) {
      weeks.push(currentWeek);
      currentWeek = new Array(7).fill(null);
    }
    currentWeek[dow] = day;
  }
  if (currentWeek.some(Boolean)) {
    weeks.push(currentWeek);
  }
  return weeks;
}

async function fetchContributions(username) {
  const html = await (await fetch(`https://github.com/users/${username}/contributions`)).text();
  const days = [...html.matchAll(/data-date="(\d{4}-\d{2}-\d{2})"[^>]*data-level="(\d)"/g)]
    .map((m) => ({ date: m[1], level: Number(m[2]) }))
    .sort((a, b) => a.date.localeCompare(b.date));

  const totalMatch = html.match(/([\d,]+)\s+contributions?\s+in\s+the\s+last\s+year/i);
  const totalCommits = totalMatch ? Number(totalMatch[1].replace(/,/g, '')) : 0;
  const streaks = computeStreaks(days);
  const weeks = groupIntoWeeks(days);

  return { days, weeks, totalCommits, ...streaks };
}

function buildReadme(username, projects, links) {
  const projectLinks = projects
    .map((p) => `[${p.name}](${p.url})`)
    .join(' · ');

  const footerLinks = links
    .map((l) => `[${l.label}](${l.url})`)
    .join(' · ');

  return `<div align="center">

<a href="https://github.com/${username}">
  <img src="./assets/neofetch.svg" alt="${username} neofetch" width="860" />
</a>

<br />

<img src="./assets/projects.svg" alt="${username} projects" width="860" />

<br />

${projectLinks}

<br /><br />

<img src="./assets/languages.svg" alt="${username} languages" width="860" />

<br />

<img src="./assets/activity.svg" alt="${username} activity" width="860" />

<br />

<code>~/links</code> &nbsp; ${footerLinks}

<br />

<sub><code>${username}</code> · Auto-updated via GitHub Actions</sub>

</div>
`;
}

async function main() {
  const config = JSON.parse(await fs.readFile(path.join(ROOT, 'profile.config.json'), 'utf8'));
  const username = config.username;

  console.log(`Fetching GitHub data for ${username}...`);
  const [user, reposRaw, contrib] = await Promise.all([
    fetchJson(`https://api.github.com/users/${username}`),
    fetchJson(`https://api.github.com/users/${username}/repos?per_page=100&sort=updated`),
    fetchContributions(username),
  ]);

  const ownRepos = reposRaw.filter((r) => !r.fork && r.name.toLowerCase() !== username.toLowerCase());
  const totalStars = ownRepos.reduce((sum, r) => sum + (r.stargazers_count || 0), 0);

  // Aggregate language bytes across non-fork repos
  const langBytes = {};
  await Promise.all(
    ownRepos.map(async (r) => {
      try {
        const langs = await fetchJson(r.languages_url);
        for (const [lang, bytes] of Object.entries(langs)) {
          langBytes[lang] = (langBytes[lang] || 0) + bytes;
        }
      } catch {
        // Ignore individual repo language fetch failures
      }
    })
  );

  const sortedLangs = Object.entries(langBytes).sort((a, b) => b[1] - a[1]);
  const totalBytes = sortedLangs.reduce((sum, [, b]) => sum + b, 0) || 1;
  const topLanguages = sortedLangs.slice(0, 5).map(([name, bytes]) => ({
    name,
    bytes,
    percent: Math.max(1, Math.round((bytes / totalBytes) * 100)),
  }));

  // Featured projects selection
  const repoMap = new Map(ownRepos.map((r) => [r.name, r]));
  const orderedRepos = [];
  for (const name of config.featuredRepos || []) {
    if (repoMap.has(name)) {
      orderedRepos.push(repoMap.get(name));
      repoMap.delete(name);
    }
  }
  for (const rest of repoMap.values()) {
    if (orderedRepos.length >= 6) break;
    orderedRepos.push(rest);
  }
  const featuredProjects = orderedRepos.slice(0, 6).map((r) => ({
    name: r.name,
    url: r.html_url,
    language: r.language || 'Markdown',
    stars: r.stargazers_count || 0,
    description:
      config.repoDescriptions?.[r.name] ||
      r.description ||
      `${r.language || 'Web'} project on GitHub`,
  }));

  // Avatar -> green ASCII art
  let asciiLines = [];
  try {
    const avatarRes = await fetch(user.avatar_url);
    const avatarBuf = Buffer.from(await avatarRes.arrayBuffer());
    const decoded = decodePng(avatarBuf);
    asciiLines = imageToAsciiLines(decoded, {
      cols: 42,
      rows: 29,
      crop: config.asciiCrop,
    });
  } catch (err) {
    console.warn('Avatar ASCII conversion fallback:', err.message);
    asciiLines = Array.from({ length: 24 }, () => [{ color: '#3fb950', text: '  ::..::..::  ' }]);
  }

  const topLangSummary = topLanguages
    .slice(0, 4)
    .map((l) => l.name)
    .join(', ');

  const displayName = config.name || user.name || username;
  const location = user.location || config.location || 'Earth';
  const website = user.blog || config.website || '';

  const profileRows = [
    { key: 'Name', value: displayName },
    { key: 'Role', value: config.role || 'Software Developer' },
    { key: 'Host', value: config.host || 'GitHub' },
    { key: 'Location', value: location },
    { key: 'Uptime', value: formatUptime(user.created_at) },
    { key: 'Languages', value: topLangSummary || 'TypeScript, JavaScript' },
  ];

  const contactRows = [{ key: 'GitHub', value: `github.com/${username}` }];
  if (website) {
    contactRows.push({
      key: 'Website',
      value: website.replace(/^https?:\/\//, '').replace(/\/$/, ''),
    });
  } else {
    contactRows.push({ key: 'Projects', value: `${ownRepos.length} public repositories` });
  }

  const statsGrid = [
    [
      { key: 'Repos', value: String(ownRepos.length) },
      { key: 'Stars', value: String(totalStars) },
    ],
    [
      { key: 'Followers', value: String(user.followers) },
      { key: 'Following', value: String(user.following) },
    ],
    [
      { key: 'Contributions', value: contrib.totalCommits.toLocaleString('en-US') },
      { key: 'Active days', value: String(contrib.activeDays) },
    ],
    [
      { key: 'Streak', value: `${contrib.current}d` },
      { key: 'Best streak', value: `${contrib.longest}d` },
    ],
  ];

  const assetsDir = path.join(ROOT, 'assets');
  await fs.mkdir(assetsDir, { recursive: true });

  await Promise.all([
    fs.writeFile(
      path.join(assetsDir, 'neofetch.svg'),
      renderNeofetchSvg({
        username,
        asciiLines,
        profileRows,
        aboutLines: config.about || [user.bio || 'Building cool things on the web.'],
        contactRows,
        statsGrid,
      }),
      'utf8'
    ),
    fs.writeFile(path.join(assetsDir, 'projects.svg'), renderProjectsSvg(featuredProjects), 'utf8'),
    fs.writeFile(path.join(assetsDir, 'languages.svg'), renderLanguagesSvg(topLanguages), 'utf8'),
    fs.writeFile(
      path.join(assetsDir, 'activity.svg'),
      renderActivitySvg({
        weeks: contrib.weeks,
        currentStreak: contrib.current,
        longestStreak: contrib.longest,
        totalCommits: contrib.totalCommits,
      }),
      'utf8'
    ),
    fs.writeFile(
      path.join(ROOT, 'README.md'),
      buildReadme(username, featuredProjects, config.links || []),
      'utf8'
    ),
  ]);

  console.log('Generated all 4 SVGs in assets/ and updated README.md!');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
