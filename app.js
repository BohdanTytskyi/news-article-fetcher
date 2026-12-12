// Default Scottish & UK News Sources Catalog
const DEFAULT_SOURCES = [
  // Main News Sites (Priority 1)
  { id: 'heraldscotland.com', label: 'The Herald', tier: 'main', enabled: true, builtin: true },
  { id: 'thenational.scot', label: 'The National', tier: 'main', enabled: true, builtin: true },
  { id: 'scotsman.com', label: 'The Scotsman', tier: 'main', enabled: true, builtin: true },
  { id: 'dailyrecord.co.uk', label: 'Daily Record', tier: 'main', enabled: true, builtin: true },
  { id: 'news.stv.tv', label: 'STV News', tier: 'main', enabled: true, builtin: true },
  { id: 'bbc.co.uk/news', label: 'BBC News', tier: 'main', enabled: true, builtin: true },
  { id: 'inews.co.uk', label: 'iNews', tier: 'main', enabled: true, builtin: true },
  // Secondary / Lower-Priority Sites (Priority 2)
  { id: 'dailymail.com', label: 'Daily Mail', tier: 'secondary', enabled: true, builtin: true },
  { id: 'thetimes.com', label: 'The Times', tier: 'secondary', enabled: true, builtin: true }
];

const CLOUD_API_URL = 'https://news-article-fetcher-omega.vercel.app/api/search';
const SOURCES_STORAGE_KEY = 'article_collector_sources_v1';

function cloneDefaultSources() {
  return DEFAULT_SOURCES.map(s => ({ ...s }));
}

function updateModeDisplay() {
  const fastModeToggle = document.getElementById('fastModeToggle');
  const modeTitle = document.getElementById('modeTitle');
  const modeBadge = document.getElementById('modeBadge');
  const modeDesc = document.getElementById('modeDesc');
  const searchSubmitBtn = document.getElementById('searchSubmitBtn');
  const btnText = searchSubmitBtn ? searchSubmitBtn.querySelector('.btn-text') : null;

  if (fastModeToggle && fastModeToggle.checked) {
    if (modeTitle) modeTitle.textContent = '⚡ Fast Mode';
    if (modeBadge) modeBadge.textContent = 'Quick Scan';
    if (modeDesc) modeDesc.textContent = '1 pass per selected site (~2-3 sec)';
    if (btnText) btnText.textContent = '⚡ Fast Search';
  } else {
    if (modeTitle) modeTitle.textContent = '🔍 Deep Search';
    if (modeBadge) modeBadge.textContent = 'Full Archive';
    if (modeDesc) modeDesc.textContent = 'Multi-window archive search across selected sites';
    if (btnText) btnText.textContent = 'Search Articles';
  }
}

// State
let state = {
  articles: [],
  sources: cloneDefaultSources(),
  searchAllUk: false,
  showLowPrioInPreview: true,
  isSearching: false,
  hasBackend: false,
  activeApiEndpoint: '/api/search',
  searchRunId: 0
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

// Sources DOM Elements
const sourcesSummaryBadge = document.getElementById('sourcesSummaryBadge');
const searchAllUkToggle = document.getElementById('searchAllUkToggle');
const scopedSourcesContainer = document.getElementById('scopedSourcesContainer');
const mainSourcesList = document.getElementById('mainSourcesList');
const secondarySourcesList = document.getElementById('secondarySourcesList');
const toggleAllMainBtn = document.getElementById('toggleAllMainBtn');
const toggleAllSecBtn = document.getElementById('toggleAllSecBtn');
const customSiteInput = document.getElementById('customSiteInput');
const customSiteTier = document.getElementById('customSiteTier');
const addCustomSiteBtn = document.getElementById('addCustomSiteBtn');
const resetSourcesBtn = document.getElementById('resetSourcesBtn');

const docContent = document.getElementById('docContent');
const emptyState = document.getElementById('emptyState');
const articleCountBadge = document.getElementById('articleCountBadge');
const toggleLowPrioViewBtn = document.getElementById('toggleLowPrioViewBtn');
const lowPrioFilterText = document.getElementById('lowPrioFilterText');
const urlCleanStatus = document.getElementById('urlCleanStatus');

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

// Sources Management & Persistence
function loadSavedSources() {
  try {
    const raw = localStorage.getItem(SOURCES_STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (parsed && Array.isArray(parsed.sources) && parsed.sources.length > 0) {
      // Merge saved state with any new builtin defaults
      const savedMap = new Map(parsed.sources.map(s => [s.id, s]));
      const merged = DEFAULT_SOURCES.map(def => {
        if (savedMap.has(def.id)) {
          const s = savedMap.get(def.id);
          savedMap.delete(def.id);
          return { ...def, enabled: Boolean(s.enabled), tier: s.tier || def.tier };
        }
        return { ...def };
      });
      // Append user-added custom sites
      for (const custom of savedMap.values()) {
        if (custom && custom.id && !custom.builtin) {
          merged.push({
            id: custom.id,
            label: custom.label || custom.id,
            tier: custom.tier === 'secondary' ? 'secondary' : 'main',
            enabled: Boolean(custom.enabled),
            builtin: false
          });
        }
      }
      state.sources = merged;
    }
    if (typeof parsed.searchAllUk === 'boolean') {
      state.searchAllUk = parsed.searchAllUk;
    }
  } catch (e) {
    console.warn('Could not load saved sources:', e);
  }
}

function saveSourcesState() {
  localStorage.setItem(SOURCES_STORAGE_KEY, JSON.stringify({
    sources: state.sources,
    searchAllUk: state.searchAllUk
  }));
}

function normalizeDomainInput(input) {
  if (!input) return '';
  let s = input.trim().toLowerCase();
  s = s.replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/+$/, '');
  s = s.split(/[?#]/)[0];
  if (s === 'dailymail.co.uk') return 'dailymail.com';
  if (s === 'thetimes.co.uk') return 'thetimes.com';
  if (s === 'bbc.co.uk') return 'bbc.co.uk/news';
  return s;
}

function prettyDomainLabel(domainStr) {
  const host = domainStr.split('/')[0];
  const base = host.replace(/\.(co\.uk|org\.uk|gov\.uk|scot|com|org|net|tv|news)$/i, '');
  return base
    .split(/[.-]/)
    .filter(Boolean)
    .map(w => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ') || host;
}

function updateSourcesSummaryBadge() {
  if (!sourcesSummaryBadge) return;
  if (state.searchAllUk) {
    sourcesSummaryBadge.textContent = 'All UK News';
    return;
  }
  const mainCount = state.sources.filter(s => s.tier === 'main' && s.enabled).length;
  const secCount = state.sources.filter(s => s.tier === 'secondary' && s.enabled).length;
  if (mainCount === 0 && secCount === 0) {
    sourcesSummaryBadge.textContent = 'None selected';
  } else if (secCount > 0) {
    sourcesSummaryBadge.textContent = `${mainCount} main + ${secCount} low-prio`;
  } else {
    sourcesSummaryBadge.textContent = `${mainCount} main`;
  }
}

function renderSourcesPanel() {
  if (!mainSourcesList || !secondarySourcesList) return;

  if (searchAllUkToggle) {
    searchAllUkToggle.checked = state.searchAllUk;
  }
  if (scopedSourcesContainer) {
    scopedSourcesContainer.classList.toggle('disabled-scope', state.searchAllUk);
  }

  const renderChip = (src) => {
    const checkedClass = src.enabled ? 'checked' : '';
    const tierClass = src.tier === 'secondary' ? 'secondary-chip' : '';
    const removeBtn = !src.builtin
      ? `<button type="button" class="source-chip-remove" data-remove-id="${escapeHtml(src.id)}" title="Remove custom site">×</button>`
      : '';

    return `
      <label class="source-chip ${tierClass} ${checkedClass}" title="${escapeHtml(src.id)}">
        <input type="checkbox" data-source-id="${escapeHtml(src.id)}" ${src.enabled ? 'checked' : ''}>
        <span>${escapeHtml(src.label)}</span>
        ${removeBtn}
      </label>
    `;
  };

  mainSourcesList.innerHTML = state.sources.filter(s => s.tier === 'main').map(renderChip).join('');
  secondarySourcesList.innerHTML = state.sources.filter(s => s.tier === 'secondary').map(renderChip).join('');

  // Attach chip checkbox & remove events
  document.querySelectorAll('[data-source-id]').forEach(cb => {
    cb.addEventListener('change', (e) => {
      const id = e.currentTarget.dataset.sourceId;
      const target = state.sources.find(s => s.id === id);
      if (target) {
        target.enabled = e.currentTarget.checked;
        saveSourcesState();
        renderSourcesPanel();
      }
    });
  });

  document.querySelectorAll('[data-remove-id]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const id = e.currentTarget.dataset.removeId;
      state.sources = state.sources.filter(s => s.id !== id);
      saveSourcesState();
      renderSourcesPanel();
    });
  });

  updateSourcesSummaryBadge();
}

function handleAddCustomSite() {
  const raw = customSiteInput ? customSiteInput.value : '';
  const norm = normalizeDomainInput(raw);
  if (!norm || !norm.includes('.')) {
    showToast('Please enter a valid domain (e.g. theguardian.com)');
    return;
  }
  const tier = customSiteTier && customSiteTier.value === 'secondary' ? 'secondary' : 'main';
  const existing = state.sources.find(s => s.id === norm);
  if (existing) {
    existing.enabled = true;
    existing.tier = tier;
    saveSourcesState();
    renderSourcesPanel();
    customSiteInput.value = '';
    showToast(`Enabled ${existing.label}`);
    return;
  }

  state.sources.push({
    id: norm,
    label: prettyDomainLabel(norm),
    tier,
    enabled: true,
    builtin: false
  });
  saveSourcesState();
  renderSourcesPanel();
  if (customSiteInput) customSiteInput.value = '';
  showToast(`Added ${norm}`);
}

// Restore saved settings & search topics across browser sessions
function initSavedSettings() {
  loadSavedSources();
  renderSourcesPanel();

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
  if (savedGroup && [...groupModeSelect.options].some(o => o.value === savedGroup)) {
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
  if (window.location.protocol !== 'file:') {
    try {
      const res = await fetch('/api/search?q=Scotland&fast=1&max=1', { signal: AbortSignal.timeout(3500) });
      if (res.ok) {
        state.hasBackend = true;
        state.activeApiEndpoint = '/api/search';
        return;
      }
    } catch {}
  }
  state.hasBackend = false;
  state.activeApiEndpoint = CLOUD_API_URL;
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

function isSecondaryArticle(art) {
  return art.tier === 'secondary' || art.priority === 2;
}

// Get visible articles respecting the 1-click low-priority visibility toggle
function getVisibleArticles() {
  if (state.showLowPrioInPreview) {
    return state.articles.map((art, idx) => ({ ...art, originalIndex: idx }));
  }
  return state.articles
    .map((art, idx) => ({ ...art, originalIndex: idx }))
    .filter(art => !isSecondaryArticle(art));
}

// Group articles by ISO date, keeping Main sites (priority 1) above Secondary sites (priority 2) within each date
function groupArticlesByDate(articles) {
  const groups = {};
  articles.forEach((item, index) => {
    const iso = getIsoDate(item.pubDate) || 'unknown';
    if (!groups[iso]) groups[iso] = [];
    groups[iso].push({
      ...item,
      originalIndex: typeof item.originalIndex === 'number' ? item.originalIndex : index
    });
  });

  const sortedDates = Object.keys(groups).sort((a, b) => {
    if (a === 'unknown') return 1;
    if (b === 'unknown') return -1;
    return b.localeCompare(a); // Newest date first
  });

  return sortedDates.map(dateKey => {
    const dayItems = groups[dateKey].sort((a, b) => {
      const prioA = a.priority || (isSecondaryArticle(a) ? 2 : 1);
      const prioB = b.priority || (isSecondaryArticle(b) ? 2 : 1);
      if (prioA !== prioB) return prioA - prioB;
      return (new Date(b.pubDate).getTime() || 0) - (new Date(a.pubDate).getTime() || 0);
    });
    return {
      dateKey,
      articles: dayItems
    };
  });
}

function updateToolbarCounts() {
  const totalAll = state.articles.length;
  const secTotal = state.articles.filter(isSecondaryArticle).length;
  const visibleCount = state.showLowPrioInPreview ? totalAll : (totalAll - secTotal);

  articleCountBadge.textContent = `${visibleCount} article${visibleCount === 1 ? '' : 's'}`;

  if (toggleLowPrioViewBtn && lowPrioFilterText) {
    if (secTotal > 0) {
      toggleLowPrioViewBtn.classList.remove('hidden');
      if (state.showLowPrioInPreview) {
        toggleLowPrioViewBtn.classList.remove('muted-off');
        lowPrioFilterText.textContent = `${secTotal} low-prio included`;
      } else {
        toggleLowPrioViewBtn.classList.add('muted-off');
        lowPrioFilterText.textContent = `${secTotal} low-prio hidden`;
      }
    } else {
      toggleLowPrioViewBtn.classList.add('hidden');
    }
  }
}

function renderArticleLineHtml(art, indexForRemove) {
  const isSec = isSecondaryArticle(art);
  const lowBadge = isSec ? `<span class="doc-lowprio-badge" title="Lower-priority source">other</span>` : '';
  return `
    <div class="doc-article-line ${isSec ? 'is-secondary' : ''}" data-article-idx="${indexForRemove}">
      <div class="doc-article-content">
        <a href="${escapeHtml(art.url)}" class="doc-link" data-link-idx="${indexForRemove}" target="_blank" rel="noopener noreferrer">[${escapeHtml(art.outlet)}]</a> –
        <span class="doc-title">${escapeHtml(art.title)}</span>
      </div>
      <div class="doc-article-actions">
        ${lowBadge}
        <button type="button" class="doc-remove-btn" data-index="${indexForRemove}" title="Remove this article">✕</button>
      </div>
    </div>
  `;
}

function renderDateGroupsHtml(groups, dateFormat, copyScope = 'all') {
  let html = '';
  groups.forEach(group => {
    const dateLabel = group.dateKey === 'unknown' ? 'Recent' : formatDate(group.dateKey, dateFormat);
    html += `
      <div class="doc-group">
        <div class="doc-group-header">
          <span class="doc-group-title">${escapeHtml(dateLabel)}</span>
          <button type="button" class="btn-copy-group" data-date="${group.dateKey}" data-tier="${copyScope}" title="Copy articles for this date">
            📋 Copy Date
          </button>
        </div>
        <div class="doc-group-items">
          ${group.articles.map(art => renderArticleLineHtml(art, art.originalIndex)).join('')}
        </div>
      </div>
    `;
  });
  return html;
}

// Render Document Preview
function renderDocumentPreview() {
  updateToolbarCounts();
  const visibleArticles = getVisibleArticles();

  if (!visibleArticles.length) {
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
    const groups = groupArticlesByDate(visibleArticles);
    html = renderDateGroupsHtml(groups, dateFormat, 'all');
  } else if (groupMode === 'tiered') {
    const mainArts = visibleArticles.filter(a => !isSecondaryArticle(a));
    const secArts = visibleArticles.filter(isSecondaryArticle);

    if (mainArts.length) {
      html += renderDateGroupsHtml(groupArticlesByDate(mainArts), dateFormat, 'main');
    }
    if (secArts.length) {
      html += `<div class="doc-section-divider"><span>Other Sources (Lower Priority)</span><span>${secArts.length}</span></div>`;
      html += renderDateGroupsHtml(groupArticlesByDate(secArts), dateFormat, 'secondary');
    }
  } else {
    visibleArticles.forEach(art => {
      const iso = getIsoDate(art.pubDate);
      const dateLabel = iso ? formatDate(iso, dateFormat) : 'Recent';
      html += `
        <div class="doc-item">
          <div class="doc-date">${escapeHtml(dateLabel)}</div>
          ${renderArticleLineHtml(art, art.originalIndex)}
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
      const tierScope = e.currentTarget.dataset.tier || 'all';
      await copyDateGroup(dateKey, tierScope);
    });
  });
}

// Generate Markdown Text
function getMarkdownText(filteredArticles = null) {
  const articles = filteredArticles || getVisibleArticles();
  if (!articles.length) return '';

  const groupMode = filteredArticles ? 'grouped' : groupModeSelect.value;
  const dateFormat = dateFormatSelect.value;
  const lines = [];

  const appendGroups = (groups) => {
    groups.forEach(group => {
      const dateLabel = group.dateKey === 'unknown' ? 'Recent' : formatDate(group.dateKey, dateFormat);
      lines.push(`**${dateLabel}**`);
      group.articles.forEach(art => {
        lines.push(`[${art.outlet}](${art.url}) – ${art.title}`);
      });
      lines.push('');
    });
  };

  if (groupMode === 'grouped') {
    appendGroups(groupArticlesByDate(articles));
  } else if (groupMode === 'tiered') {
    const mainArts = articles.filter(a => !isSecondaryArticle(a));
    const secArts = articles.filter(isSecondaryArticle);
    if (mainArts.length) appendGroups(groupArticlesByDate(mainArts));
    if (secArts.length) {
      if (mainArts.length) lines.push('**Other Sources**', '');
      appendGroups(groupArticlesByDate(secArts));
    }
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
  const articles = filteredArticles || getVisibleArticles();
  if (!articles.length) return '';

  const groupMode = filteredArticles ? 'grouped' : groupModeSelect.value;
  const dateFormat = dateFormatSelect.value;
  let html = '';

  const appendGroupsHtml = (groups) => {
    groups.forEach(group => {
      const dateLabel = group.dateKey === 'unknown' ? 'Recent' : formatDate(group.dateKey, dateFormat);
      html += `<p><strong>${escapeHtml(dateLabel)}</strong></p>`;
      group.articles.forEach(art => {
        html += `<p><a href="${escapeHtml(art.url)}">[${escapeHtml(art.outlet)}]</a> – ${escapeHtml(art.title)}</p>`;
      });
      html += `<p></p>`;
    });
  };

  if (groupMode === 'grouped') {
    appendGroupsHtml(groupArticlesByDate(articles));
  } else if (groupMode === 'tiered') {
    const mainArts = articles.filter(a => !isSecondaryArticle(a));
    const secArts = articles.filter(isSecondaryArticle);
    if (mainArts.length) appendGroupsHtml(groupArticlesByDate(mainArts));
    if (secArts.length) {
      if (mainArts.length) html += `<p><strong>Other Sources</strong></p>`;
      appendGroupsHtml(groupArticlesByDate(secArts));
    }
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
async function copyDateGroup(dateKey, tierScope = 'all') {
  let groupArticles = getVisibleArticles().filter(a => (getIsoDate(a.pubDate) || 'unknown') === dateKey);
  if (tierScope === 'main') groupArticles = groupArticles.filter(a => !isSecondaryArticle(a));
  if (tierScope === 'secondary') groupArticles = groupArticles.filter(isSecondaryArticle);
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

function buildSourceQueryParams(params) {
  if (state.searchAllUk) {
    params.set('scope', 'all');
    return;
  }
  params.set('scope', 'selected');
  const mainEnabled = state.sources.filter(s => s.tier === 'main' && s.enabled).map(s => s.id);
  const secEnabled = state.sources.filter(s => s.tier === 'secondary' && s.enabled).map(s => s.id);
  params.set('mainSites', mainEnabled.length ? mainEnabled.join(',') : 'none');
  params.set('secondarySites', secEnabled.length ? secEnabled.join(',') : 'none');
}

// Fetch articles for a single topic
async function fetchArticlesForTopic(query, fromDate, toDate) {
  const isFast = document.getElementById('fastModeToggle')?.checked || false;
  const params = new URLSearchParams({
    q: query,
    max: isFast ? '200' : '1500'
  });
  if (isFast) params.append('fast', '1');
  if (fromDate) params.append('fromDate', fromDate);
  if (toDate) params.append('toDate', toDate);
  buildSourceQueryParams(params);

  // 1. Primary API (same-origin /api/search when running on Node or Vercel)
  if (window.location.protocol !== 'file:') {
    try {
      const res = await fetch(`/api/search?${params}`, { signal: AbortSignal.timeout(25000) });
      if (res.ok) {
        const data = await res.json();
        if (data && data.status === 'ok' && Array.isArray(data.items)) {
          state.activeApiEndpoint = '/api/search';
          return data.items;
        }
      }
    } catch (e) {
      console.warn('Same-origin API unavailable, trying cloud endpoint:', e);
    }
  }

  // 2. Cloud API fallback (only if not already on the same Vercel origin)
  const isAlreadyOnCloudHost = window.location.hostname === 'news-article-fetcher-omega.vercel.app';
  if (!isAlreadyOnCloudHost) {
    try {
      const resCloud = await fetch(`${CLOUD_API_URL}?${params}`, { signal: AbortSignal.timeout(25000) });
      if (resCloud.ok) {
        const dataCloud = await resCloud.json();
        if (dataCloud && dataCloud.status === 'ok' && Array.isArray(dataCloud.items)) {
          state.activeApiEndpoint = CLOUD_API_URL;
          return dataCloud.items;
        }
      }
    } catch (e) {
      console.warn('Cloud API fallback error:', e);
    }
  }

  // 3. Emergency offline/static fallback via rss2json (still respects selected sites!)
  try {
    const enabledSites = state.sources.filter(s => s.enabled);
    let qString = query.trim();
    if (!state.searchAllUk && enabledSites.length) {
      qString += ' (' + enabledSites.map(s => `site:${s.id}`).join(' OR ') + ')';
    }
    if (fromDate) qString += ` after:${fromDate}`;
    if (toDate) qString += ` before:${toDate}`;

    const googleRssUrl = `https://news.google.com/rss/search?q=${encodeURIComponent(qString)}&hl=en-GB&gl=GB&ceid=GB:en`;
    const proxyUrl = `https://api.rss2json.com/v1/api.json?rss_url=${encodeURIComponent(googleRssUrl)}`;
    const res = await fetch(proxyUrl);
    if (res.ok) {
      const data = await res.json();
      if (data.status === 'ok' && Array.isArray(data.items)) {
        return data.items.map(item => {
          const { title, outlet } = cleanTitleAndOutlet(item.title, item.link);
          const matched = state.sources.find(s => outlet.toLowerCase().includes(s.label.toLowerCase()));
          return {
            title,
            outlet: matched ? matched.label : outlet,
            url: item.link,
            pubDate: item.pubDate || '',
            tier: matched ? matched.tier : 'main',
            priority: matched && matched.tier === 'secondary' ? 2 : 1
          };
        });
      }
    }
  } catch (err) {
    console.warn('Client-side RSS fallback error:', err);
  }

  return [];
}

// Silently resolves any remaining news.google.com redirect URLs to clean publisher URLs in the background
async function cleanRemainingGoogleUrlsInBackground(runId) {
  const pendingIndices = [];
  state.articles.forEach((art, idx) => {
    if (art.url && art.url.includes('news.google.com')) {
      pendingIndices.push(idx);
    }
  });

  if (!pendingIndices.length) {
    if (urlCleanStatus) urlCleanStatus.classList.add('hidden');
    return;
  }

  if (urlCleanStatus) {
    urlCleanStatus.textContent = `🔗 Cleaning ${pendingIndices.length} links...`;
    urlCleanStatus.classList.remove('hidden');
  }

  const batchSize = 5;
  let remaining = pendingIndices.length;

  for (let i = 0; i < pendingIndices.length; i += batchSize) {
    if (state.searchRunId !== runId) return; // Cancelled by a newer search

    const batchIdx = pendingIndices.slice(i, i + batchSize);
    const urlsToDecode = batchIdx
      .map(idx => state.articles[idx]?.url)
      .filter(u => u && u.includes('news.google.com'));

    if (!urlsToDecode.length) continue;

    try {
      const res = await fetch(state.activeApiEndpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'decode', urls: urlsToDecode }),
        signal: AbortSignal.timeout(12000)
      });

      if (state.searchRunId !== runId) return;

      if (res.ok) {
        const data = await res.json();
        if (data && data.decoded) {
          let updatedAny = false;
          batchIdx.forEach(idx => {
            const art = state.articles[idx];
            if (!art) return;
            const clean = data.decoded[art.url];
            if (clean && !clean.includes('news.google.com')) {
              art.url = clean;
              updatedAny = true;
              const anchor = document.querySelector(`a.doc-link[data-link-idx="${idx}"]`);
              if (anchor) anchor.setAttribute('href', clean);
            }
          });
          if (updatedAny) updateRawOutput();
        }
      }
    } catch {
      // Stop background decoding gracefully if endpoint doesn't support POST
      break;
    }

    remaining = Math.max(0, remaining - batchIdx.length);
    if (urlCleanStatus && remaining > 0 && state.searchRunId === runId) {
      urlCleanStatus.textContent = `🔗 Cleaning ${remaining} links...`;
    }
  }

  if (state.searchRunId === runId && urlCleanStatus) {
    urlCleanStatus.textContent = '✓ Direct links ready';
    setTimeout(() => {
      if (state.searchRunId === runId) urlCleanStatus.classList.add('hidden');
    }, 2500);
  }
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

  if (!state.searchAllUk && !state.sources.some(s => s.enabled)) {
    alert('Please enable at least one news source in "News Sources".');
    if (document.getElementById('sourcesDetails')) {
      document.getElementById('sourcesDetails').open = true;
    }
    return;
  }

  localStorage.setItem('article_collector_topics', searchQueriesInput.value);

  const fromDate = fromDateInput.value;
  const toDate = toDateInput.value;
  const runId = ++state.searchRunId;

  state.isSearching = true;
  searchSubmitBtn.disabled = true;
  if (urlCleanStatus) urlCleanStatus.classList.add('hidden');
  searchLoader.classList.remove('hidden');
  loaderText.textContent = 'Searching articles across selected sources...';

  let allArticles = [];
  const seenUrls = new Set();
  const seenOutletTitles = new Set();

  try {
    const isFastMode = document.getElementById('fastModeToggle')?.checked || false;

    for (let i = 0; i < rawQueries.length; i++) {
      const q = rawQueries[i];
      loaderText.textContent = isFastMode
        ? `⚡ Fast searching "${q}" (${i + 1}/${rawQueries.length})...`
        : `🔍 Searching "${q}" across selected sites (${i + 1}/${rawQueries.length})...`;

      const results = await fetchArticlesForTopic(q, fromDate, toDate);

      for (const item of results) {
        const normTitleKey = `${(item.outlet || '').toLowerCase()}::${item.title.toLowerCase().replace(/[^a-z0-9]/g, '')}`;
        if (!seenUrls.has(item.url) && !seenOutletTitles.has(normTitleKey)) {
          seenUrls.add(item.url);
          seenOutletTitles.add(normTitleKey);
          allArticles.push({
            ...item,
            priority: item.priority || (item.tier === 'secondary' ? 2 : 1),
            tier: item.tier || (item.priority === 2 ? 'secondary' : 'main')
          });
        }
      }
    }

    // Client-side date bounds check
    if (fromDate || toDate) {
      allArticles = allArticles.filter(item => {
        const iso = getIsoDate(item.pubDate);
        if (!iso) return true;
        if (fromDate && iso < fromDate) return false;
        if (toDate && iso > toDate) return false;
        return true;
      });
    }

    // Sort: Newest day first; within each day Main sources (priority 1) before Secondary sources (priority 2)
    allArticles.sort((a, b) => {
      const dayA = getIsoDate(a.pubDate) || '';
      const dayB = getIsoDate(b.pubDate) || '';
      if (dayA !== dayB) return dayB.localeCompare(dayA);
      const prioA = a.priority || 1;
      const prioB = b.priority || 1;
      if (prioA !== prioB) return prioA - prioB;
      return (new Date(b.pubDate).getTime() || 0) - (new Date(a.pubDate).getTime() || 0);
    });

    state.articles = allArticles;
    renderDocumentPreview();
    showToast(`Found ${allArticles.length} articles!`);

    // Resolve any remaining Google News redirect URLs silently in the background
    cleanRemainingGoogleUrlsInBackground(runId);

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
  const visible = getVisibleArticles();
  if (!visible.length) {
    showToast('No articles to copy');
    return;
  }

  const richHtml = getRichHtml(null);
  const plainText = getMarkdownText(null);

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
  const visible = getVisibleArticles();
  if (!visible.length) {
    showToast('No articles to copy');
    return;
  }
  const text = getMarkdownText(null);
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

  // News Sources panel interactions
  if (searchAllUkToggle) {
    searchAllUkToggle.addEventListener('change', () => {
      state.searchAllUk = searchAllUkToggle.checked;
      saveSourcesState();
      renderSourcesPanel();
    });
  }

  if (toggleAllMainBtn) {
    toggleAllMainBtn.addEventListener('click', () => {
      const mainSites = state.sources.filter(s => s.tier === 'main');
      const allOn = mainSites.every(s => s.enabled);
      mainSites.forEach(s => { s.enabled = !allOn; });
      saveSourcesState();
      renderSourcesPanel();
    });
  }

  if (toggleAllSecBtn) {
    toggleAllSecBtn.addEventListener('click', () => {
      const secSites = state.sources.filter(s => s.tier === 'secondary');
      const anyOn = secSites.some(s => s.enabled);
      secSites.forEach(s => { s.enabled = !anyOn; });
      saveSourcesState();
      renderSourcesPanel();
    });
  }

  if (addCustomSiteBtn) {
    addCustomSiteBtn.addEventListener('click', handleAddCustomSite);
  }

  if (customSiteInput) {
    customSiteInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        handleAddCustomSite();
      }
    });
  }

  if (resetSourcesBtn) {
    resetSourcesBtn.addEventListener('click', () => {
      state.sources = cloneDefaultSources();
      state.searchAllUk = false;
      saveSourcesState();
      renderSourcesPanel();
      showToast('Restored default Scottish & UK sites');
    });
  }

  // 1-click toolbar toggle to hide/show lower-priority articles without re-searching
  if (toggleLowPrioViewBtn) {
    toggleLowPrioViewBtn.addEventListener('click', () => {
      state.showLowPrioInPreview = !state.showLowPrioInPreview;
      renderDocumentPreview();
    });
  }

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
