const MONO_FONT = "'SF Mono', 'Fira Code', 'JetBrains Mono', 'Cascadia Code', Consolas, 'Liberation Mono', Menlo, monospace";
const SANS_FONT = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif";

const LANG_META = {
  TypeScript: { color: '#3178c6', badge: 'TS', text: '#ffffff' },
  JavaScript: { color: '#f1e05a', badge: 'JS', text: '#0d1117' },
  CSS: { color: '#7952b3', badge: 'CS', text: '#ffffff' },
  HTML: { color: '#e34c26', badge: 'H5', text: '#ffffff' },
  Python: { color: '#3572A5', badge: 'PY', text: '#ffffff' },
  Rust: { color: '#dea584', badge: 'RS', text: '#0d1117' },
  Vue: { color: '#41b883', badge: 'V', text: '#0d1117' },
  Markdown: { color: '#7990c9', badge: 'M↓', text: '#0d1117' },
  GLSL: { color: '#5686a5', badge: 'GL', text: '#ffffff' },
  Shell: { color: '#89e051', badge: 'SH', text: '#0d1117' },
};

const CONTRIB_COLORS = ['#161b22', '#0e4429', '#006d32', '#26a641', '#39d353'];

export function escXml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getLangMeta(lang) {
  if (!lang) return { color: '#8b949e', badge: '--', text: '#0d1117' };
  if (LANG_META[lang]) return LANG_META[lang];
  return {
    color: '#8b949e',
    badge: lang.slice(0, 2).toUpperCase(),
    text: '#0d1117',
  };
}

function renderLangBadge(x, y, lang) {
  const meta = getLangMeta(lang);
  const fontSize = meta.badge.length > 1 ? 9 : 10.5;
  return `
  <g transform="translate(${x}, ${y})">
    <rect width="18" height="18" rx="4" fill="${meta.color}" />
    <text x="9" y="12.5" text-anchor="middle" font-family="${SANS_FONT}" font-size="${fontSize}" font-weight="700" fill="${meta.text}">${escXml(meta.badge)}</text>
  </g>`;
}

function renderTrafficLights() {
  return `
  <circle cx="26" cy="24" r="5.5" fill="#ff5f56" />
  <circle cx="44" cy="24" r="5.5" fill="#ffbd2e" />
  <circle cx="62" cy="24" r="5.5" fill="#27c93f" />`;
}

function truncate(str, max) {
  const text = String(str ?? '').trim();
  if (text.length <= max) return text;
  return text.slice(0, max - 3).trimEnd() + '...';
}

function formatCompact(n) {
  if (n >= 1000) return `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}K`;
  return n.toLocaleString('en-US');
}

function renderBlinkingCursor(x, y, width = 8, height = 15, extraInner = '') {
  return `<rect x="${x}" y="${y}" width="${width}" height="${height}" rx="1.2" fill="#3fb950">
    <animate attributeName="opacity" values="0.95;0.95;0.08;0.08;0.95" keyTimes="0;0.49;0.5;0.99;1" calcMode="discrete" dur="1.05s" repeatCount="indefinite" />${extraInner}
  </rect>`;
}

/**
 * Builds a pure-SVG SMIL animation where multiple commands type in char-by-char,
 * pause, and backspace out char-by-char while the cursor tracks the end.
 */
function renderInteractivePrompt({ x, y, prefix, commands, fontSize = 13, charW = 7.8 }) {
  const cmdStartX = x + prefix.length * charW;
  const slotDur = 4.2; // seconds per command cycle
  const totalDur = slotDur * commands.length;

  const cursorXValues = [];
  const cursorKeyTimes = [];
  const commandElements = [];

  commands.forEach((cmd, idx) => {
    const slotStart = idx * slotDur;
    const len = cmd.length;
    const typeTime = 0.72;
    const holdTime = 2.05;
    const eraseTime = 0.55;

    const clipWidths = [];
    const clipTimes = [];

    // Type in character by character
    for (let i = 0; i <= len; i++) {
      const t = (slotStart + (i / len) * typeTime) / totalDur;
      const w = Number((i * charW).toFixed(1));
      clipWidths.push(w);
      clipTimes.push(Number(t.toFixed(4)));
      cursorXValues.push(Number((cmdStartX + w + 2).toFixed(1)));
      cursorKeyTimes.push(Number(t.toFixed(4)));
    }

    // Hold at full width, then backspace character by character
    const eraseStart = slotStart + typeTime + holdTime;
    for (let i = len; i >= 0; i--) {
      const t = (eraseStart + ((len - i) / len) * eraseTime) / totalDur;
      const w = Number((i * charW).toFixed(1));
      clipWidths.push(w);
      clipTimes.push(Number(t.toFixed(4)));
      cursorXValues.push(Number((cmdStartX + w + 2).toFixed(1)));
      cursorKeyTimes.push(Number(t.toFixed(4)));
    }

    // Ensure full-cycle keyTimes span [0, 1] cleanly
    const fullWidths = [...clipWidths];
    const fullTimes = [...clipTimes];
    if (fullTimes[0] > 0) {
      fullWidths.unshift(0);
      fullTimes.unshift(0);
    }
    if (fullTimes[fullTimes.length - 1] < 1) {
      fullWidths.push(0);
      fullTimes.push(1);
    }

    const clipId = `cmd-clip-${idx}`;
    commandElements.push(`
  <defs>
    <clipPath id="${clipId}">
      <rect x="${cmdStartX.toFixed(1)}" y="${y - 14}" width="0" height="20">
        <animate attributeName="width" values="${fullWidths.join(';')}" keyTimes="${fullTimes.join(';')}" calcMode="discrete" dur="${totalDur}s" repeatCount="indefinite" />
      </rect>
    </clipPath>
  </defs>
  <text x="${cmdStartX.toFixed(1)}" y="${y}" clip-path="url(#${clipId})" font-family="${MONO_FONT}" font-size="${fontSize}" fill="#e6edf3">${escXml(cmd)}</text>`);
  });

  if (cursorKeyTimes[0] > 0) {
    cursorXValues.unshift(Number((cmdStartX + 2).toFixed(1)));
    cursorKeyTimes.unshift(0);
  }
  if (cursorKeyTimes[cursorKeyTimes.length - 1] < 1) {
    cursorXValues.push(Number((cmdStartX + 2).toFixed(1)));
    cursorKeyTimes.push(1);
  }

  const cursorMoveAnim = `\n    <animate attributeName="x" values="${cursorXValues.join(';')}" keyTimes="${cursorKeyTimes.join(';')}" calcMode="discrete" dur="${totalDur}s" repeatCount="indefinite" />`;

  return `
  <text x="${x}" y="${y}" font-family="${MONO_FONT}" font-size="${fontSize}" fill="#58a6ff">${escXml(prefix)}</text>
${commandElements.join('\n')}
  ${renderBlinkingCursor(Number((cmdStartX + 2).toFixed(1)), y - 12, 8, 15, cursorMoveAnim)}`;
}

/**
 * Generates the Neofetch terminal card SVG.
 */
export function renderNeofetchSvg({
  username,
  asciiLines,
  profileRows,
  aboutLines,
  contactRows,
  statsGrid,
}) {
  const width = 880;
  const height = 496;
  const charW = 7.22; // 12px monospace approx character advance
  const rightX = 342;
  const rightEnd = 852;

  const asciiSvg = asciiLines
    .map((runs, rowIdx) => {
      const y = 70 + rowIdx * 12.6;
      const tspans = runs
        .map((r) => `<tspan fill="${r.color}">${escXml(r.text)}</tspan>`)
        .join('');
      return `  <text x="26" y="${y.toFixed(1)}" xml:space="preserve" font-family="${MONO_FONT}" font-size="10.8" letter-spacing="0">${tspans}</text>`;
    })
    .join('\n');

  function renderSectionHeader(title, y) {
    const lineStart = rightX + title.length * charW + 10;
    return `
  <text x="${rightX}" y="${y}" font-family="${MONO_FONT}" font-size="12" font-weight="700" fill="#58a6ff">${escXml(title)}</text>
  <line x1="${lineStart.toFixed(1)}" y1="${y - 4}" x2="${rightEnd}" y2="${y - 4}" stroke="#30363d" stroke-width="1" stroke-dasharray="4 3" />`;
  }

  function renderDottedRow(key, value, y, xStart = rightX, xEnd = rightEnd) {
    const keyText = `. ${key}:`;
    const valStr = String(value);
    const dotStart = xStart + keyText.length * charW + 8;
    const dotEnd = xEnd - valStr.length * charW - 8;
    const dotLine =
      dotEnd > dotStart + 6
        ? `<line x1="${dotStart.toFixed(1)}" y1="${y - 3.5}" x2="${dotEnd.toFixed(1)}" y2="${y - 3.5}" stroke="#3b434b" stroke-width="1.2" stroke-dasharray="1.5 5.5" />`
        : '';

    return `
  <text x="${xStart}" y="${y}" font-family="${MONO_FONT}" font-size="12" fill="#58a6ff"><tspan fill="#484f58">.</tspan> ${escXml(key)}:</text>
  ${dotLine}
  <text x="${xEnd}" y="${y}" text-anchor="end" font-family="${MONO_FONT}" font-size="12" fill="#e6edf3">${escXml(valStr)}</text>`;
  }

  let cursorY = 74;
  const parts = [];

  parts.push(renderSectionHeader(`${username}@github`, cursorY));
  cursorY += 22;

  for (const row of profileRows) {
    parts.push(renderDottedRow(row.key, row.value, cursorY));
    cursorY += 20;
  }

  cursorY += 12;
  parts.push(renderSectionHeader('About', cursorY));
  cursorY += 21;
  for (const line of aboutLines.slice(0, 3)) {
    parts.push(
      `  <text x="${rightX}" y="${cursorY}" font-family="${MONO_FONT}" font-size="12" fill="#e6edf3">${escXml(line)}</text>`
    );
    cursorY += 19;
  }

  cursorY += 12;
  parts.push(renderSectionHeader('Contact', cursorY));
  cursorY += 21;
  for (const row of contactRows) {
    parts.push(renderDottedRow(row.key, row.value, cursorY));
    cursorY += 20;
  }

  cursorY += 12;
  parts.push(renderSectionHeader('GitHub Stats', cursorY));
  cursorY += 21;

  const colLeftEnd = 582;
  const sepX = 597;
  const colRightStart = 612;
  for (const [left, right] of statsGrid) {
    parts.push(renderDottedRow(left.key, left.value, cursorY, rightX, colLeftEnd));
    parts.push(
      `  <text x="${sepX}" y="${cursorY}" text-anchor="middle" font-family="${MONO_FONT}" font-size="12" fill="#30363d">|</text>`
    );
    parts.push(renderDottedRow(right.key, right.value, cursorY, colRightStart, rightEnd));
    cursorY += 20;
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" fill="none">
  <rect x="0.75" y="0.75" width="${width - 1.5}" height="${height - 1.5}" rx="12" fill="#0d1117" stroke="#4782e6" stroke-width="1.3" />
  <text x="26" y="38" font-family="${MONO_FONT}" font-size="13" fill="#58a6ff">${escXml(username)}@github:~$ <tspan fill="#e6edf3">neofetch</tspan></text>
${asciiSvg}
${parts.join('\n')}
${renderInteractivePrompt({
  x: 26,
  y: height - 22,
  prefix: `${username}@github:~$ `,
  commands: ['whoami', 'ls ~/projects', 'git status'],
  fontSize: 13,
  charW: 7.8,
})}
</svg>
`;
}

/**
 * Generates the `$ ls ~/projects` terminal card SVG.
 */
export function renderProjectsSvg(projects) {
  const width = 880;
  const rowHeight = 44;
  const startY = 86;
  const height = startY + projects.length * rowHeight + 14;

  const rowsSvg = projects
    .map((proj, idx) => {
      const y = startY + idx * rowHeight;
      const textY = y + 26;
      const badgeY = y + 13;
      const divider =
        idx < projects.length - 1
          ? `<line x1="28" y1="${y + rowHeight}" x2="${width - 28}" y2="${y + rowHeight}" stroke="#1b2028" stroke-width="1" />`
          : '';

      return `
  <g>
    <text x="32" y="${textY}" font-family="${MONO_FONT}" font-size="12.5" fill="#3fb950">drwx</text>
    ${renderLangBadge(92, badgeY, proj.language)}
    <text x="122" y="${textY}" font-family="${MONO_FONT}" font-size="13" font-weight="700" fill="#58a6ff">${escXml(truncate(proj.name, 20))}/</text>
    <text x="305" y="${textY}" font-family="${SANS_FONT}" font-size="12.5" fill="#8b949e">${escXml(truncate(proj.description, 56))}</text>
    <text x="${width - 32}" y="${textY}" text-anchor="end" font-family="${MONO_FONT}" font-size="12.5" fill="#3fb950">★ ${formatCompact(proj.stars)}</text>
    ${divider}
  </g>`;
    })
    .join('\n');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" fill="none">
  <rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="12" fill="#0d1117" stroke="#262c36" stroke-width="1" />
  ${renderTrafficLights()}
  <text x="32" y="64" font-family="${MONO_FONT}" font-size="13.5" font-weight="700" fill="#e6edf3"><tspan fill="#8b949e">$</tspan> ls ~/projects</text>
  ${renderBlinkingCursor(164, 51, 8.5, 16)}
${rowsSvg}
</svg>
`;
}

/**
 * Generates the `$ cat languages.txt` terminal card SVG.
 */
export function renderLanguagesSvg(languages) {
  const width = 880;
  const rowHeight = 36;
  const startY = 92;
  const height = startY + languages.length * rowHeight + 18;
  const trackX = 205;
  const trackW = 585;

  const rowsSvg = languages
    .map((item, idx) => {
      const y = startY + idx * rowHeight;
      const meta = getLangMeta(item.name);
      const fillW = Math.max(10, Math.round((trackW * item.percent) / 100));

      return `
  <g>
    ${renderLangBadge(32, y, item.name)}
    <text x="62" y="${y + 13.5}" font-family="${SANS_FONT}" font-size="13.5" font-weight="600" fill="#e6edf3">${escXml(item.name)}</text>
    <rect x="${trackX}" y="${y + 4}" width="${trackW}" height="10" rx="5" fill="#21262d" />
    <rect x="${trackX}" y="${y + 4}" width="${fillW}" height="10" rx="5" fill="${meta.color}" />
    <text x="${width - 32}" y="${y + 13.5}" text-anchor="end" font-family="${MONO_FONT}" font-size="12.5" fill="#8b949e">${item.percent}%</text>
  </g>`;
    })
    .join('\n');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" fill="none">
  <rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="12" fill="#0d1117" stroke="#262c36" stroke-width="1" />
  ${renderTrafficLights()}
  <text x="32" y="64" font-family="${MONO_FONT}" font-size="13.5" font-weight="700" fill="#e6edf3"><tspan fill="#8b949e">$</tspan> cat languages.txt</text>
  ${renderBlinkingCursor(196, 51, 8.5, 16)}
${rowsSvg}
</svg>
`;
}

/**
 * Generates the `$ git log --since=26.weeks` contribution grid & streaks SVG.
 */
export function renderActivitySvg({ weeks, currentStreak, longestStreak, totalCommits }) {
  const width = 880;
  const height = 252;
  const gridX = 32;
  const gridY = 94;
  const cellSize = 14;
  const gap = 4;
  const pitch = cellSize + gap;

  const cellsSvg = [];
  weeks.slice(-26).forEach((week, colIdx) => {
    for (let rowIdx = 0; rowIdx < 7; rowIdx++) {
      const day = week[rowIdx];
      if (!day) continue;
      const x = gridX + colIdx * pitch;
      const y = gridY + rowIdx * pitch;
      const fill = CONTRIB_COLORS[Math.min(4, Math.max(0, day.level))];
      cellsSvg.push(
        `  <rect x="${x}" y="${y}" width="${cellSize}" height="${cellSize}" rx="3" fill="${fill}" />`
      );
    }
  });

  const statsX = 562;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" fill="none">
  <rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="12" fill="#0d1117" stroke="#262c36" stroke-width="1" />
  ${renderTrafficLights()}
  <text x="32" y="64" font-family="${MONO_FONT}" font-size="13.5" font-weight="700" fill="#e6edf3"><tspan fill="#8b949e">$</tspan> git log --since=26.weeks</text>
  ${renderBlinkingCursor(262, 51, 8.5, 16)}
${cellsSvg.join('\n')}
  <g transform="translate(${statsX}, 102)">
    <text x="0" y="0" font-family="${MONO_FONT}" font-size="10.5" letter-spacing="1.5" fill="#8b949e">STREAK</text>
    <text x="0" y="21" font-family="${SANS_FONT}" font-size="20" font-weight="700" fill="#e6edf3">${currentStreak} ${currentStreak === 1 ? 'day' : 'days'}</text>

    <text x="0" y="47" font-family="${MONO_FONT}" font-size="10.5" letter-spacing="1.5" fill="#8b949e">LONGEST</text>
    <text x="0" y="68" font-family="${SANS_FONT}" font-size="20" font-weight="700" fill="#e6edf3">${longestStreak} ${longestStreak === 1 ? 'day' : 'days'}</text>

    <text x="0" y="94" font-family="${MONO_FONT}" font-size="10.5" letter-spacing="1.5" fill="#8b949e">COMMITS THIS YEAR</text>
    <text x="0" y="115" font-family="${SANS_FONT}" font-size="20" font-weight="700" fill="#e6edf3">${totalCommits.toLocaleString('en-US')}</text>
  </g>
</svg>
`;
}
