// State
let state = {
  articles: [],
  isSearching: false,
  hasBackend: false
};

// DOM Elements
const searchForm = document.getElementById('searchForm');
const searchQueriesInput = document.getElementById('searchQueries');
const targetDateInput = document.getElementById('targetDate');
const groupModeSelect = document.getElementById('groupModeSelect');
const regionSelect = document.getElementById('regionSelect');
const dateFormatSelect = document.getElementById('dateFormatSelect');
const searchSubmitBtn = document.getElementById('searchSubmitBtn');
const btnToday = document.getElementById('btnToday');
const btnYesterday = document.getElementById('btnYesterday');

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

// Initialize Date to Today by default
function initDefaultDate() {
  const now = new Date();
  targetDateInput.value = now.toISOString().split('T')[0];
}

// Check if local/hosted Node backend is running
async function detectBackend() {
  try {
    const res = await fetch('/api/search?q=test&max=1', { signal: AbortSignal.timeout(1500) });
    if (res.ok) {
      state.hasBackend = true;
      console.log('Backend active with direct URL decoder.');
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
  return d.toISOString().split('T')[0];
}

// Format Date according to style preference
function formatDate(dateStr, format) {
  if (!dateStr) return 'Date unknown';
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
  let title = rawTitle.trim();
  title = title.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');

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
      outlet = 'News Outlet';
    }
  }

  return { title, outlet: outlet || 'News Outlet' };
}

// Extract direct URL if it's a Bing or Google redirect link
function extractDirectUrl(rawUrl) {
  if (!rawUrl) return '';
  const bingMatch = rawUrl.match(/url=([^&]+)/);
  if (bingMatch) {
    try {
      return decodeURIComponent(bingMatch[1]);
    } catch {}
  }
  return rawUrl;
}

// Group articles by ISO date
function groupArticlesByDate(articles) {
  const groups = {};
  for (const a of articles) {
    const iso = getIsoDate(a.pubDate) || 'unknown';
    if (!groups[iso]) groups[iso] = [];
    groups[iso].push(a);
  }
  return groups;
}

// Generate Markdown Text (Guaranteed **Bold Date** and [Outlet](URL) – Title)
function getMarkdownText() {
  const dateFormat = dateFormatSelect.value;
  const isGrouped = groupModeSelect.value === 'grouped';

  if (!state.articles.length) return '';

  if (isGrouped) {
    const groups = groupArticlesByDate(state.articles);
    let output = '';
    for (const iso of Object.keys(groups)) {
      const formattedDate = formatDate(iso, dateFormat);
      output += `**${formattedDate}**\n`;
      for (const a of groups[iso]) {
        output += `[${a.outlet}](${a.url}) – ${a.title}\n`;
      }
      output += '\n';
    }
    return output.trim();
  } else {
    return state.articles
      .map(a => {
        const dateStr = formatDate(a.pubDate, dateFormat);
        return `**${dateStr}**\n[${a.outlet}](${a.url}) – ${a.title}`;
      })
      .join('\n\n');
  }
}

// Generate Semantic Rich HTML for Word / Google Docs
// Using <b> and <p> so that pasted text preserves bolding and links everywhere
function getRichHtml() {
  const dateFormat = dateFormatSelect.value;
  const isGrouped = groupModeSelect.value === 'grouped';

  if (!state.articles.length) return '';

  let htmlBody = '';

  if (isGrouped) {
    const groups = groupArticlesByDate(state.articles);
    for (const iso of Object.keys(groups)) {
      const formattedDate = formatDate(iso, dateFormat);
      const itemsList = groups[iso]
        .map(a => `
          <p style="margin: 0 0 6pt 0; padding: 0;">
            <a href="${escapeHtml(a.url)}" style="color: #0969da; text-decoration: underline;">${escapeHtml(a.outlet)}</a> – ${escapeHtml(a.title)}
          </p>
        `)
        .join('');

      htmlBody += `
        <div style="margin-bottom: 16pt;">
          <p style="margin: 0 0 4pt 0; padding: 0;"><b>${escapeHtml(formattedDate)}</b></p>
          <div style="padding-left: 2pt;">${itemsList}</div>
        </div>
      `;
    }
  } else {
    htmlBody = state.articles
      .map(a => {
        const dateStr = formatDate(a.pubDate, dateFormat);
        return `
          <div style="margin-bottom: 14pt;">
            <p style="margin: 0 0 3pt 0; padding: 0;"><b>${escapeHtml(dateStr)}</b></p>
            <p style="margin: 0; padding: 0;"><a href="${escapeHtml(a.url)}" style="color: #0969da; text-decoration: underline;">${escapeHtml(a.outlet)}</a> – ${escapeHtml(a.title)}</p>
          </div>
        `;
      })
      .join('');
  }

  return `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; font-size: 11pt; line-height: 1.5; color: #0f172a;">
      ${htmlBody}
    </div>
  `;
}

function escapeHtml(str) {
  if (!str) return '';
  return str.replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
}

// Copy a single date block (Guaranteed Bold Date + Active Links)
window.copyGroupBlock = async function(iso) {
  const groups = groupArticlesByDate(state.articles);
  const items = groups[iso] || [];
  if (!items.length) return;

  const dateFormat = dateFormatSelect.value;
  const formattedDate = formatDate(iso, dateFormat);

  // Clean Markdown with bold date
  let mdText = `**${formattedDate}**\n`;
  for (const a of items) {
    mdText += `[${a.outlet}](${a.url}) – ${a.title}\n`;
  }
  mdText = mdText.trim();

  // Semantic HTML with <b> and <a>
  const itemsHtml = items.map(a => `
    <p style="margin: 0 0 6pt 0; padding: 0;">
      <a href="${escapeHtml(a.url)}" style="color: #0969da; text-decoration: underline;">${escapeHtml(a.outlet)}</a> – ${escapeHtml(a.title)}
    </p>
  `).join('');

  const richHtml = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; font-size: 11pt; line-height: 1.5; color: #0f172a;">
      <p style="margin: 0 0 4pt 0; padding: 0;"><b>${escapeHtml(formattedDate)}</b></p>
      <div style="padding-left: 2pt;">${itemsHtml}</div>
    </div>
  `;

  try {
    if (navigator.clipboard && window.ClipboardItem) {
      const item = new ClipboardItem({
        'text/html': new Blob([richHtml], { type: 'text/html' }),
        'text/plain': new Blob([mdText], { type: 'text/plain' })
      });
      await navigator.clipboard.write([item]);
    } else {
      await navigator.clipboard.writeText(mdText);
    }
    showToast(`Copied ${formattedDate} block! ✅`);
  } catch {
    try {
      await navigator.clipboard.writeText(mdText);
      showToast(`Copied ${formattedDate}! ✅`);
    } catch {
      showToast('Copy failed');
    }
  }
};

// Update Document Preview UI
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
  const dateFormat = dateFormatSelect.value;
  const isGrouped = groupModeSelect.value === 'grouped';

  if (isGrouped) {
    const groups = groupArticlesByDate(state.articles);
    let html = '';

    for (const iso of Object.keys(groups)) {
      const dateFormatted = formatDate(iso, dateFormat);
      const itemsHtml = groups[iso]
        .map(item => {
          const currentIndex = state.articles.indexOf(item);
          return `
            <div class="doc-article-line">
              <div class="doc-article-content">
                <a href="${escapeHtml(item.url)}" target="_blank" rel="noopener noreferrer" class="doc-link">[${escapeHtml(item.outlet)}]</a>
                <span class="doc-title">– ${escapeHtml(item.title)}</span>
              </div>
              <button type="button" class="doc-remove-btn" onclick="removeArticle(${currentIndex})" title="Remove this article" tabindex="-1">✕</button>
            </div>
          `;
        })
        .join('');

      html += `
        <div class="doc-group">
          <div class="doc-group-header">
            <div class="doc-group-title">${escapeHtml(dateFormatted)}</div>
            <button type="button" class="btn-copy-group" onclick="copyGroupBlock('${iso}')" title="Copy only this date block">
              📋 Copy Date
            </button>
          </div>
          <div class="doc-group-items">${itemsHtml}</div>
        </div>
      `;
    }
    docContent.innerHTML = html;
  } else {
    docContent.innerHTML = state.articles
      .map((item, index) => {
        const dateFormatted = formatDate(item.pubDate, dateFormat);
        return `
          <div class="doc-item" data-index="${index}">
            <div class="doc-date">${escapeHtml(dateFormatted)}</div>
            <div class="doc-article-line">
              <div class="doc-article-content">
                <a href="${escapeHtml(item.url)}" target="_blank" rel="noopener noreferrer" class="doc-link">[${escapeHtml(item.outlet)}]</a>
                <span class="doc-title">– ${escapeHtml(item.title)}</span>
              </div>
              <button type="button" class="doc-remove-btn" onclick="removeArticle(${index})" title="Remove this article" tabindex="-1">✕</button>
            </div>
          </div>
        `;
      })
      .join('');
  }

  rawTextarea.value = getMarkdownText();
}

// Remove item from preview
window.removeArticle = function(index) {
  if (index >= 0 && index < state.articles.length) {
    state.articles.splice(index, 1);
    renderDocumentPreview();
    showToast('Article removed');
  }
};

// Fetch articles for a specific query
async function fetchArticlesForTopic(query, targetDate, regionCode) {
  if (state.hasBackend) {
    const [gl, hl] = regionCode.split(':');
    const params = new URLSearchParams({
      q: query,
      fromDate: targetDate,
      toDate: targetDate,
      hl,
      gl,
      ceid: `${gl}:${hl}`
    });
    try {
      const res = await fetch(`/api/search?${params}`);
      if (res.ok) {
        const data = await res.json();
        if (data.items && data.items.length) {
          return data.items;
        }
      }
    } catch (e) {
      console.warn('Backend query error, falling back:', e);
    }
  }

  // Client-side: Query Bing News RSS (contains direct real publisher URLs)
  try {
    const bingUrl = `https://www.bing.com/news/search?q=${encodeURIComponent(query)}&format=rss`;
    const proxyUrl = `https://api.rss2json.com/v1/api.json?rss_url=${encodeURIComponent(bingUrl)}`;
    const res = await fetch(proxyUrl);
    if (res.ok) {
      const data = await res.json();
      if (data.status === 'ok' && Array.isArray(data.items) && data.items.length) {
        return data.items.map(item => {
          const directUrl = extractDirectUrl(item.link);
          const { title, outlet } = cleanTitleAndOutlet(item.title, directUrl);
          return {
            title,
            outlet,
            url: directUrl,
            pubDate: item.pubDate || targetDate
          };
        });
      }
    }
  } catch (err) {
    console.warn('Bing news search err:', err);
  }

  // Client-side fallback: Query Google News RSS via rss2json
  try {
    const googleQuery = query.trim();
    const [gl, hl] = regionCode.split(':');
    const googleRssUrl = `https://news.google.com/rss/search?q=${encodeURIComponent(googleQuery)}&hl=${hl}&gl=${gl}&ceid=${gl}:${hl}`;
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
            pubDate: item.pubDate || targetDate
          };
        });
      }
    }
  } catch (err) {
    console.warn('Google news search err:', err);
  }

  return [];
}

// Search form handler
async function handleSearch(e) {
  if (e) e.preventDefault();
  if (state.isSearching) return;

  const rawQueries = searchQueriesInput.value
    .split('\n')
    .map(s => s.trim())
    .filter(s => s.length > 0);

  if (!rawQueries.length) {
    alert('Please enter at least one topic.');
    return;
  }

  const targetDate = targetDateInput.value;
  if (!targetDate) {
    alert('Please choose a date.');
    return;
  }

  // Date filter mode: 'exact' vs 'recent'
  const filterModeInput = document.querySelector('input[name="dateFilterMode"]:checked');
  const isExactDate = filterModeInput && filterModeInput.value === 'exact';

  const region = regionSelect.value;

  state.isSearching = true;
  searchSubmitBtn.disabled = true;
  searchLoader.classList.remove('hidden');
  loaderText.textContent = `Searching articles for ${targetDate}...`;

  let allArticles = [];
  const seenUrls = new Set();
  const seenTitles = new Set();

  try {
    for (let i = 0; i < rawQueries.length; i++) {
      const q = rawQueries[i];
      loaderText.textContent = `Searching "${q}" (${i + 1}/${rawQueries.length})...`;
      const results = await fetchArticlesForTopic(q, targetDate, region);

      for (const item of results) {
        const normTitle = item.title.toLowerCase().replace(/[^a-z0-9]/g, '');
        if (!seenUrls.has(item.url) && !seenTitles.has(normTitle)) {
          seenUrls.add(item.url);
          seenTitles.add(normTitle);
          allArticles.push(item);
        }
      }
    }

    // STRICT CHRONOLOGICAL SORTING: Newest publication date first!
    allArticles.sort((a, b) => {
      const timeA = new Date(a.pubDate).getTime() || 0;
      const timeB = new Date(b.pubDate).getTime() || 0;
      return timeB - timeA;
    });

    // If 'exact' date mode selected, filter strictly for target date
    if (isExactDate) {
      allArticles = allArticles.filter(item => {
        const iso = getIsoDate(item.pubDate);
        return iso === targetDate;
      });

      if (!allArticles.length) {
        emptyState.innerHTML = `
          <p>No articles found published specifically on <strong>${targetDate}</strong>.<br>
          <span style="color: var(--blue-link); cursor: pointer; text-decoration: underline;" onclick="document.querySelector('input[value=recent]').checked=true; handleSearch();">
            Switch to "Recent up to this date"
          </span> to view recent publications.</p>
        `;
      }
    } else {
      // Filter out future dates if any, keep everything up to target date
      allArticles = allArticles.filter(item => {
        const iso = getIsoDate(item.pubDate);
        return !iso || iso <= targetDate;
      });
    }

    state.articles = allArticles;
    renderDocumentPreview();
    showToast(`Found ${allArticles.length} articles!`);

  } catch (err) {
    alert(`Error: ${err.message}`);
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
    showToast('Copied with active hyperlinks for Word/Docs! ✅');
  } catch {
    try {
      await navigator.clipboard.writeText(plainText);
      showToast('Copied text! ✅');
    } catch {
      rawTextarea.select();
      document.execCommand('copy');
      showToast('Copied! ✅');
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
    showToast('Markdown copied! ✅');
  } catch {
    rawTextarea.select();
    document.execCommand('copy');
    showToast('Markdown copied! ✅');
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

// Event Listeners
function setupEvents() {
  searchForm.addEventListener('submit', handleSearch);
  copyRichBtn.addEventListener('click', copyForDocs);
  copyMdBtn.addEventListener('click', copyAsMarkdown);

  groupModeSelect.addEventListener('change', renderDocumentPreview);
  dateFormatSelect.addEventListener('change', renderDocumentPreview);

  // Theme Toggle Button
  themeToggleBtn.addEventListener('click', () => {
    const current = document.documentElement.getAttribute('data-theme') || 'dark';
    applyTheme(current === 'dark' ? 'light' : 'dark');
  });

  // Quick Date Buttons
  btnToday.addEventListener('click', () => {
    const now = new Date();
    targetDateInput.value = now.toISOString().split('T')[0];
  });

  btnYesterday.addEventListener('click', () => {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    targetDateInput.value = d.toISOString().split('T')[0];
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
initDefaultDate();
setupEvents();
detectBackend();
