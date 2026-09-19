
function updateModeDisplay() {
  const fastModeToggle = document.getElementById('fastModeToggle');
  const modeTitle = document.getElementById('modeTitle');
  const modeBadge = document.getElementById('modeBadge');
  const modeDesc = document.getElementById('modeDesc');
  const searchSubmitBtn = document.getElementById('searchSubmitBtn');
  const btnText = searchSubmitBtn ? searchSubmitBtn.querySelector('.btn-text') : null;

  if (fastModeToggle && fastModeToggle.checked) {
    if (modeTitle) modeTitle.textContent = '⚡ Fast Mode';
    if (modeBadge) modeBadge.textContent = 'Max 100';
    if (modeDesc) modeDesc.textContent = 'Direct search, top 100 articles (~1-2 sec)';
    if (btnText) btnText.textContent = '⚡ Fast Search (Max 100)';
  } else {
    if (modeTitle) modeTitle.textContent = '🔍 Deep Search';
    if (modeBadge) modeBadge.textContent = 'All Dates';
    if (modeDesc) modeDesc.textContent = 'Day-by-day collection (up to 1500 articles)';
    if (btnText) btnText.textContent = 'Search Articles (Deep)';
  }
}
// State
let state = {
  articles: [],
  isSearching: false,
  hasBackend: false
};

// DOM Elements
const searchForm = document.getElementById('searchForm');
const searchQueriesInput = document.getElementById('searchQueries');
const fromDateInput = document.getElementById('fromDate');
const toDateInput = document.getElementById('toDate');
const groupModeSelect = document.getElementById('groupModeSelect');
const dateFormatSelect = document.getElementById('dateFormatSelect');
const searchSubmitBtn = document.getElementById('searchSubmitBtn');
const presetChips = document.querySelectorAll('.preset-chip');

const docContent = document.getElementById('docContent');
const emptyState = document.getElementById('emptyState');
const articleCountBadge = document.getElementById('articleCountBadge');

const copyRichBtn = document.getElementById('copyRichBtn');
const copyMdBtn = document.getElementById('copyMdBtn');
const toggleRawBtn = document.getElementById('toggleRawBtn');
const rawBox = document.getElementById('rawBox');
const rawTextarea = document.getElementById('rawTextarea');

const searchLoader = document.getElementById('searchLoader');
const loaderText = document.getElementById('loaderText');
const toast = document.getElementById('toast');

const themeToggleBtn = document.getElementById('themeToggleBtn');
const themeIcon = document.getElementById('themeIcon');
const themeLabel = document.getElementById('themeLabel');

// Theme Management
function initTheme() {
  const savedTheme = localStorage.getItem('article_collector_theme') || 'light';
  applyTheme(savedTheme);
}

function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  localStorage.setItem('article_collector_theme', theme);
  if (theme === 'dark') {
    themeIcon.textContent = '☀️';
    themeLabel.textContent = 'Light';
  } else {
    themeIcon.textContent = '🌙';
    themeLabel.textContent = 'Dark';
  }
}

// Restore saved settings & search topics across browser sessions
function initSavedSettings() {
  const savedFast = localStorage.getItem('article_collector_fast_mode');
  const fastToggle = document.getElementById('fastModeToggle');
  if (fastToggle) {
    fastToggle.checked = savedFast === 'true';
    updateModeDisplay();
    fastToggle.addEventListener('change', () => {
      localStorage.setItem('article_collector_fast_mode', fastToggle.checked);
      updateModeDisplay();
    });
  }
  const savedTopics = localStorage.getItem('article_collector_topics');
  if (savedTopics !== null && savedTopics.trim().length > 0) {
    searchQueriesInput.value = savedTopics;
  }

  const savedGroup = localStorage.getItem('article_collector_group_mode');
  if (savedGroup) {
    groupModeSelect.value = savedGroup;
  }

  const savedFormat = localStorage.getItem('article_collector_date_format');
  if (savedFormat) {
    dateFormatSelect.value = savedFormat;
  }
}

// Date Range Helpers
function formatDateToIso(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function applyPreset(presetName) {
  presetChips.forEach(chip => {
    chip.classList.toggle('active', chip.dataset.preset === presetName);
  });

  const today = new Date();
  if (presetName === '7d') {
    const d = new Date();
    d.setDate(d.getDate() - 7);
    fromDateInput.value = formatDateToIso(d);
    toDateInput.value = formatDateToIso(today);
  } else if (presetName === '30d') {
    const d = new Date();
    d.setDate(d.getDate() - 30);
    fromDateInput.value = formatDateToIso(d);
    toDateInput.value = formatDateToIso(today);
  } else if (presetName === 'year') {
    fromDateInput.value = `${today.getFullYear()}-01-01`;
    toDateInput.value = formatDateToIso(today);
  } else if (presetName === 'all') {
    fromDateInput.value = '';
    toDateInput.value = '';
  }
}

// Check if local or hosted backend is accessible
async function detectBackend() {
  try {
    const res = await fetch('/api/search?q=test&max=1', { signal: AbortSignal.timeout(2000) });
    if (res.ok) {
      state.hasBackend = true;
      console.log('Backend search API active with multi-edition search & URL decoder.');
      return;
    }
  } catch {}
  state.hasBackend = false;
}

// Extract YYYY-MM-DD from date string
function getIsoDate(dateStr) {
  if (!dateStr) return '';
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return '';
  return formatDateToIso(d);
}

// Format Date according to style preference
function formatDate(dateStr, format) {
  if (!dateStr) return 'Recent';
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return dateStr;

  const day = d.getDate();
  const year = d.getFullYear();
  const monthNamesLong = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
  ];

  switch (format) {
    case 'long':
      return `${day} ${monthNamesLong[d.getMonth()]} ${year}`;
    case 'dmy': {
      const dd = String(day).padStart(2, '0');
      const mm = String(d.getMonth() + 1).padStart(2, '0');
      return `${dd}.${mm}.${year}`;
    }
    case 'iso': {
      const dd = String(day).padStart(2, '0');
      const mm = String(d.getMonth() + 1).padStart(2, '0');
      return `${year}-${mm}-${dd}`;
    }
    default:
      return `${day} ${monthNamesLong[d.getMonth()]} ${year}`;
  }
}

// Clean title and extract outlet
function cleanTitleAndOutlet(rawTitle, rawLink) {
  let title = (rawTitle || '').trim();
  title = title
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');

  let outlet = '';
  const lastDash = title.lastIndexOf(' - ');
  if (lastDash > -1) {
    outlet = title.substring(lastDash + 3).trim();
    title = title.substring(0, lastDash).trim();
  }

  if (!outlet && rawLink) {
    try {
      const u = new URL(rawLink);
      outlet = u.hostname.replace('www.', '');
    } catch {
      outlet = 'News Source';
    }
  }

  return { title, outlet: outlet || 'News Source' };
}

// Group articles by ISO date
function groupArticlesByDate(articles) {
  const groups = {};
  articles.forEach((item, index) => {
    const iso = getIsoDate(item.pubDate) || 'unknown';
    if (!groups[iso]) groups[iso] = [];
    groups[iso].push({ ...item, originalIndex: index });
  });

  const sortedDates = Object.keys(groups).sort((a, b) => {
    if (a === 'unknown') return 1;
    if (b === 'unknown') return -1;
    return b.localeCompare(a); // Newest first
  });

  return sortedDates.map(dateKey => ({
    dateKey,
    articles: groups[dateKey]
  }));
}

// Render Document Preview
function renderDocumentPreview() {
  const count = state.articles.length;
  articleCountBadge.textContent = `${count} article${count === 1 ? '' : 's'}`;

  if (!count) {
    emptyState.classList.remove('hidden');
    docContent.innerHTML = '';
    rawTextarea.value = '';
    return;
  }

  emptyState.classList.add('hidden');
  const groupMode = groupModeSelect.value;
  const dateFormat = dateFormatSelect.value;
  let html = '';

  if (groupMode === 'grouped') {
    const groups = groupArticlesByDate(state.articles);
    groups.forEach(group => {
      const dateLabel = group.dateKey === 'unknown' ? 'Recent' : formatDate(group.dateKey, dateFormat);
      html += `
        <div class="doc-group">
          <div class="doc-group-header">
            <span class="doc-group-title">${escapeHtml(dateLabel)}</span>
            <button type="button" class="btn-copy-group" data-date="${group.dateKey}" title="Copy articles for this date">
              📋 Copy Date
            </button>
          </div>
          <div class="doc-group-items">
      `;

      group.articles.forEach(art => {
        html += `
          <div class="doc-article-line">
            <div class="doc-article-content">
              <a href="${escapeHtml(art.url)}" class="doc-link" target="_blank" rel="noopener noreferrer">[${escapeHtml(art.outlet)}]</a> –
              <span class="doc-title">${escapeHtml(art.title)}</span>
            </div>
            <button type="button" class="doc-remove-btn" data-index="${art.originalIndex}" title="Remove this article">✕</button>
          </div>
        `;
      });

      html += `</div></div>`;
    });
  } else {
    state.articles.forEach((art, idx) => {
      const iso = getIsoDate(art.pubDate);
      const dateLabel = iso ? formatDate(iso, dateFormat) : 'Recent';
      html += `
        <div class="doc-item">
          <div class="doc-date">${escapeHtml(dateLabel)}</div>
          <div class="doc-article-line">
            <div class="doc-article-content">
              <a href="${escapeHtml(art.url)}" class="doc-link" target="_blank" rel="noopener noreferrer">[${escapeHtml(art.outlet)}]</a> –
              <span class="doc-title">${escapeHtml(art.title)}</span>
            </div>
            <button type="button" class="doc-remove-btn" data-index="${idx}" title="Remove this article">✕</button>
          </div>
        </div>
      `;
    });
  }

  docContent.innerHTML = html;
  updateRawOutput();
  attachPreviewEvents();
}

function escapeHtml(str) {
  if (!str) return '';
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// Attach remove and date copy handlers
function attachPreviewEvents() {
  document.querySelectorAll('.doc-remove-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      const idx = parseInt(e.currentTarget.dataset.index, 10);
      if (!isNaN(idx) && idx >= 0 && idx < state.articles.length) {
        state.articles.splice(idx, 1);
        renderDocumentPreview();
      }
    });
  });

  document.querySelectorAll('.btn-copy-group').forEach(btn => {
    btn.addEventListener('click', async (e) => {
      const dateKey = e.currentTarget.dataset.date;
      await copyDateGroup(dateKey);
    });
  });
}

// Generate Markdown Text
function getMarkdownText(filteredArticles = null) {
  const articles = filteredArticles || state.articles;
  if (!articles.length) return '';

  const groupMode = groupModeSelect.value;
  const dateFormat = dateFormatSelect.value;
  let lines = [];

  if (groupMode === 'grouped') {
    const groups = groupArticlesByDate(articles);
    groups.forEach(group => {
      const dateLabel = group.dateKey === 'unknown' ? 'Recent' : formatDate(group.dateKey, dateFormat);
      lines.push(`**${dateLabel}**`);
      group.articles.forEach(art => {
        lines.push(`[${art.outlet}](${art.url}) – ${art.title}`);
      });
      lines.push('');
    });
  } else {
    articles.forEach(art => {
      const iso = getIsoDate(art.pubDate);
      const dateLabel = iso ? formatDate(iso, dateFormat) : 'Recent';
      lines.push(`**${dateLabel}**`);
      lines.push(`[${art.outlet}](${art.url}) – ${art.title}`);
      lines.push('');
    });
  }

  return lines.join('\n').trim();
}

// Generate Rich HTML for Word & Google Docs with active links and bold dates
function getRichHtml(filteredArticles = null) {
  const articles = filteredArticles || state.articles;
  if (!articles.length) return '';

  const groupMode = groupModeSelect.value;
  const dateFormat = dateFormatSelect.value;
  let html = '';

  if (groupMode === 'grouped') {
    const groups = groupArticlesByDate(articles);
    groups.forEach(group => {
      const dateLabel = group.dateKey === 'unknown' ? 'Recent' : formatDate(group.dateKey, dateFormat);
      html += `<p><strong>${escapeHtml(dateLabel)}</strong></p>`;
      group.articles.forEach(art => {
        html += `<p><a href="${escapeHtml(art.url)}">[${escapeHtml(art.outlet)}]</a> – ${escapeHtml(art.title)}</p>`;
      });
      html += `<p></p>`;
    });
  } else {
    articles.forEach(art => {
      const iso = getIsoDate(art.pubDate);
      const dateLabel = iso ? formatDate(iso, dateFormat) : 'Recent';
      html += `<p><strong>${escapeHtml(dateLabel)}</strong><br><a href="${escapeHtml(art.url)}">[${escapeHtml(art.outlet)}]</a> – ${escapeHtml(art.title)}</p>`;
    });
  }

  return html;
}

function updateRawOutput() {
  rawTextarea.value = getMarkdownText();
}

// Copy single date group
async function copyDateGroup(dateKey) {
  const groupArticles = state.articles.filter(a => (getIsoDate(a.pubDate) || 'unknown') === dateKey);
  if (!groupArticles.length) return;

  const richHtml = getRichHtml(groupArticles);
  const plainText = getMarkdownText(groupArticles);

  try {
    if (navigator.clipboard && window.ClipboardItem) {
      const item = new ClipboardItem({
        'text/html': new Blob([richHtml], { type: 'text/html' }),
        'text/plain': new Blob([plainText], { type: 'text/plain' })
      });
      await navigator.clipboard.write([item]);
    } else {
      await navigator.clipboard.writeText(plainText);
    }
    showToast('Date block copied for Word/Docs!');
  } catch {
    await navigator.clipboard.writeText(plainText);
    showToast('Date block copied!');
  }
}

// Fetch articles for a single topic
async function fetchArticlesForTopic(query, fromDate, toDate) {
  const isFast = document.getElementById('fastModeToggle')?.checked || false;
  // Query backend search endpoint with date range and max=100
  const params = new URLSearchParams({
    q: query,
    max: isFast ? '100' : '1500'
  });
  if (isFast) params.append('fast', '1');
  if (fromDate) params.append('fromDate', fromDate);
  if (toDate) params.append('toDate', toDate);

  try {
    const res = await fetch(`/api/search?${params}`);
    if (res.ok) {
      const data = await res.json();
      if (data.items && data.items.length) {
        return data.items;
      }
    }
  } catch (e) {
    console.warn('Backend query error, trying fallback:', e);
  }

  // Cloud API fallback if local backend is rate-limited or returns 0 items
  try {
    const cloudUrl = `https://news-article-fetcher-omega.vercel.app/api/search?${params}`;
    const resCloud = await fetch(cloudUrl, { signal: AbortSignal.timeout(10000) });
    if (resCloud.ok) {
      const dataCloud = await resCloud.json();
      if (dataCloud.items && dataCloud.items.length) {
        return dataCloud.items;
      }
    }
  } catch (e) {
    console.warn('Cloud API fallback error:', e);
  }

  // Client-side fallback via rss2json: Google News RSS
  try {
    let qString = query.trim();
    if (fromDate) qString += ` after:${fromDate}`;
    if (toDate) qString += ` before:${toDate}`;

    const googleRssUrl = `https://news.google.com/rss/search?q=${encodeURIComponent(qString)}`;
    const proxyUrl = `https://api.rss2json.com/v1/api.json?rss_url=${encodeURIComponent(googleRssUrl)}`;
    const res = await fetch(proxyUrl);
    if (res.ok) {
      const data = await res.json();
      if (data.status === 'ok' && Array.isArray(data.items)) {
        return data.items.map(item => {
          const { title, outlet } = cleanTitleAndOutlet(item.title, item.link);
          return {
            title,
            outlet,
            url: item.link,
            pubDate: item.pubDate || ''
          };
        });
      }
    }
  } catch (err) {
    console.warn('Client-side RSS fallback error:', err);
  }

  return [];
}

// Search form submit
async function handleSearch(e) {
  if (e) e.preventDefault();
  if (state.isSearching) return;

  const rawQueries = searchQueriesInput.value
    .split('\n')
    .map(s => s.trim())
    .filter(s => s.length > 0);

  if (!rawQueries.length) {
    alert('Please enter at least one search topic.');
    return;
  }

  // Persist current topics in localStorage
  localStorage.setItem('article_collector_topics', searchQueriesInput.value);

  const fromDate = fromDateInput.value;
  const toDate = toDateInput.value;

  state.isSearching = true;
  searchSubmitBtn.disabled = true;
  searchLoader.classList.remove('hidden');
  loaderText.textContent = 'Searching articles across all sources...';

  let allArticles = [];
  const seenUrls = new Set();
  const seenTitles = new Set();

  try {
    for (let i = 0; i < rawQueries.length; i++) {
      const q = rawQueries[i];
      const isFastMode = document.getElementById('fastModeToggle')?.checked || false;
      loaderText.textContent = isFastMode
        ? `⚡ Fast searching "${q}" directly (${i + 1}/${rawQueries.length})...`
        : `🔍 Searching "${q}" across all dates (${i + 1}/${rawQueries.length})...`;
      const results = await fetchArticlesForTopic(q, fromDate, toDate);

      for (const item of results) {
        const normTitle = item.title.toLowerCase().replace(/[^a-z0-9]/g, '');
        if (!seenUrls.has(item.url) && !seenTitles.has(normTitle)) {
          seenUrls.add(item.url);
          seenTitles.add(normTitle);
          allArticles.push(item);
        }
      }
    }

    // STRICT REVERSE CHRONOLOGICAL SORTING: Newest publication first!
    allArticles.sort((a, b) => {
      const timeA = new Date(a.pubDate).getTime() || 0;
      const timeB = new Date(b.pubDate).getTime() || 0;
      return timeB - timeA;
    });

    // Client-side date bounds check if dates were selected
    if (fromDate || toDate) {
      const todayIso = formatDateToIso(new Date());
      const isPastArchive = toDate && toDate < todayIso;

      allArticles = allArticles.filter(item => {
        const iso = getIsoDate(item.pubDate);
        if (!iso) return true; // keep if date cannot be determined
        if (fromDate && iso < fromDate) return false;
        if (isPastArchive && iso > toDate) return false;
        return true;
      });
    }

    state.articles = allArticles;
    renderDocumentPreview();
    showToast(`Found ${allArticles.length} articles!`);

  } catch (err) {
    alert(`Search error: ${err.message}`);
  } finally {
    state.isSearching = false;
    searchSubmitBtn.disabled = false;
    searchLoader.classList.add('hidden');
  }
}

// Copy for Word / Google Docs
async function copyForDocs() {
  if (!state.articles.length) {
    showToast('No articles to copy');
    return;
  }

  const richHtml = getRichHtml();
  const plainText = getMarkdownText();

  try {
    if (navigator.clipboard && window.ClipboardItem) {
      const item = new ClipboardItem({
        'text/html': new Blob([richHtml], { type: 'text/html' }),
        'text/plain': new Blob([plainText], { type: 'text/plain' })
      });
      await navigator.clipboard.write([item]);
    } else {
      await navigator.clipboard.writeText(plainText);
    }
    showToast('Copied with active hyperlinks for Word/Docs! 📋');
  } catch {
    try {
      await navigator.clipboard.writeText(plainText);
      showToast('Copied text! 📋');
    } catch {
      rawTextarea.select();
      document.execCommand('copy');
      showToast('Copied! 📋');
    }
  }
}

// Copy as Markdown
async function copyAsMarkdown() {
  if (!state.articles.length) {
    showToast('No articles to copy');
    return;
  }
  const text = getMarkdownText();
  try {
    await navigator.clipboard.writeText(text);
    showToast('Markdown copied! 📋');
  } catch {
    rawTextarea.select();
    document.execCommand('copy');
    showToast('Markdown copied! 📋');
  }
}

// Show Toast
function showToast(msg) {
  toast.textContent = msg;
  toast.classList.remove('hidden');
  clearTimeout(window._toastTimer);
  window._toastTimer = setTimeout(() => {
    toast.classList.add('hidden');
  }, 2200);
}

// Setup Event Listeners
function setupEvents() {
  searchForm.addEventListener('submit', handleSearch);
  copyRichBtn.addEventListener('click', copyForDocs);
  copyMdBtn.addEventListener('click', copyAsMarkdown);

  // Auto-save topics when typing
  searchQueriesInput.addEventListener('input', () => {
    localStorage.setItem('article_collector_topics', searchQueriesInput.value);
  });

  // Auto-save format options
  groupModeSelect.addEventListener('change', () => {
    localStorage.setItem('article_collector_group_mode', groupModeSelect.value);
    renderDocumentPreview();
  });
  dateFormatSelect.addEventListener('change', () => {
    localStorage.setItem('article_collector_date_format', dateFormatSelect.value);
    renderDocumentPreview();
  });

  // Theme Toggle Button
  themeToggleBtn.addEventListener('click', () => {
    const current = document.documentElement.getAttribute('data-theme') || 'dark';
    applyTheme(current === 'dark' ? 'light' : 'dark');
  });

  // Date Preset Chips
  presetChips.forEach(chip => {
    chip.addEventListener('click', () => {
      applyPreset(chip.dataset.preset);
    });
  });

  // When user manually picks dates, clear preset chip active highlight
  fromDateInput.addEventListener('change', () => {
    presetChips.forEach(c => c.classList.remove('active'));
  });
  toDateInput.addEventListener('change', () => {
    presetChips.forEach(c => c.classList.remove('active'));
  });

  // Toggle raw text view
  toggleRawBtn.addEventListener('click', () => {
    rawBox.classList.toggle('hidden');
    const isHidden = rawBox.classList.contains('hidden');
    toggleRawBtn.querySelector('span').textContent = isHidden ? 'View Raw' : 'Hide Raw';
  });
}

// Boot
initTheme();
initSavedSettings();
setupEvents();
detectBackend();
