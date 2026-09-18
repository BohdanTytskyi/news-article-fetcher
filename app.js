// State
let state = {
  articles: [],
  isSearching: false,
  hasBackend: false
};

// Check if optional backend API is available
async function checkBackend() {
  try {
    const res = await fetch('/api/search?q=test&max=1', { signal: AbortSignal.timeout(1500) });
    if (res.ok) {
      state.hasBackend = true;
      console.log('Backend API available with URL decoder.');
    }
  } catch {
    state.hasBackend = false;
    console.log('Static mode active (GitHub Pages mode).');
  }
}
checkBackend();

// DOM Elements
const searchForm = document.getElementById('searchForm');
const searchQueriesInput = document.getElementById('searchQueries');
const fromDateInput = document.getElementById('fromDate');
const toDateInput = document.getElementById('toDate');
const regionSelect = document.getElementById('regionSelect');
const dateFormatSelect = document.getElementById('dateFormatSelect');
const maxResultsSelect = document.getElementById('maxResults');
const sortOrderSelect = document.getElementById('sortOrder');
const searchSubmitBtn = document.getElementById('searchSubmitBtn');
const resetBtn = document.getElementById('resetBtn');

const outputPreview = document.getElementById('outputPreview');
const resultsCount = document.getElementById('resultsCount');
const tabCount = document.getElementById('tabCount');
const charStats = document.getElementById('charStats');
const articlesList = document.getElementById('articlesList');

const copyRichBtn = document.getElementById('copyRichBtn');
const copyMdBtn = document.getElementById('copyMdBtn');
const downloadTxtBtn = document.getElementById('downloadTxtBtn');

const progressContainer = document.getElementById('progressContainer');
const progressBarFill = document.getElementById('progressBarFill');
const progressText = document.getElementById('progressText');
const toast = document.getElementById('toast');

// Initialize default dates
function initDates() {
  const now = new Date();
  toDateInput.value = now.toISOString().split('T')[0];
  fromDateInput.value = '2025-01-01';
}

// Format Date according to user preference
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
  const monthNamesShort = [
    'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
    'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'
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
    case 'short':
      return `${day} ${monthNamesShort[d.getMonth()]} ${year}`;
    default:
      return `${day} ${monthNamesLong[d.getMonth()]} ${year}`;
  }
}

// Clean and extract Outlet and Title
function extractOutletAndTitle(rawTitle, rawAuthor, rawLink) {
  let title = rawTitle.trim();
  let outlet = (rawAuthor || '').trim();

  // Clean HTML entities if any
  title = title.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');

  // Google News format: "Headline text - Publisher Name"
  const lastDashIndex = title.lastIndexOf(' - ');
  if (lastDashIndex !== -1) {
    if (!outlet) {
      outlet = title.substring(lastDashIndex + 3).trim();
    }
    title = title.substring(0, lastDashIndex).trim();
  }

  // Fallback domain name if outlet is empty
  if (!outlet && rawLink) {
    try {
      const parsed = new URL(rawLink);
      outlet = parsed.hostname.replace('www.', '');
    } catch {
      outlet = 'News Outlet';
    }
  }

  return { title, outlet: outlet || 'News Outlet' };
}

// Generate Formatted Markdown Text
function generateMarkdownOutput(articles, dateFormat) {
  if (!articles.length) return '';
  return articles
    .map(a => {
      const dateStr = formatDate(a.pubDate, dateFormat);
      return `**${dateStr}**\n[${a.outlet}](${a.url}) – ${a.title}`;
    })
    .join('\n\n');
}

// Generate Rich HTML for Word / Google Docs (with active blue hyperlinks and bold dates)
function generateRichHtmlOutput(articles, dateFormat) {
  if (!articles.length) return '';
  const itemsHtml = articles
    .map(a => {
      const dateStr = formatDate(a.pubDate, dateFormat);
      return `
        <div style="margin-bottom: 14pt;">
          <div style="font-weight: bold; margin-bottom: 2pt;">${escapeHtml(dateStr)}</div>
          <div><a href="${escapeHtml(a.url)}" style="color: #0969da; text-decoration: underline;">${escapeHtml(a.outlet)}</a> – ${escapeHtml(a.title)}</div>
        </div>
      `;
    })
    .join('');

  return `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; font-size: 11pt; line-height: 1.5; color: #1f2328;">
      ${itemsHtml}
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

// Update UI Views
function updateOutputUI() {
  const dateFormat = dateFormatSelect.value;
  const count = state.articles.length;

  resultsCount.textContent = `${count} article${count === 1 ? '' : 's'}`;
  tabCount.textContent = count;

  // Textarea preview
  const mdText = generateMarkdownOutput(state.articles, dateFormat);
  outputPreview.value = mdText;

  const lineCount = mdText ? mdText.split('\n').length : 0;
  charStats.textContent = `${lineCount} lines • ${mdText.length} characters`;

  // Render Interactive Cards
  renderCards();
}

// Render Interactive Cards
function renderCards() {
  if (!state.articles.length) {
    articlesList.innerHTML = `
      <div class="empty-state">
        <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
          <circle cx="11" cy="11" r="8"></circle>
          <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
        </svg>
        <p>No articles fetched yet. Click <strong>"Fetch & Format Articles"</strong> to start.</p>
      </div>
    `;
    return;
  }

  const dateFormat = dateFormatSelect.value;
  articlesList.innerHTML = state.articles
    .map((article, index) => {
      const dateStr = formatDate(article.pubDate, dateFormat);
      return `
        <div class="article-card" data-index="${index}">
          <div class="card-top">
            <span class="date-badge">📅 ${escapeHtml(dateStr)}</span>
            <div class="card-actions">
              <a href="${escapeHtml(article.url)}" target="_blank" rel="noopener noreferrer" class="btn-ghost" title="Open in new tab">↗ Open</a>
              <button type="button" class="card-btn-delete" onclick="removeArticle(${index})" title="Remove from list">✕ Remove</button>
            </div>
          </div>
          <div class="article-row">
            <a href="${escapeHtml(article.url)}" target="_blank" rel="noopener noreferrer" class="outlet-link">[${escapeHtml(article.outlet)}]</a>
            <span class="article-title-text">– ${escapeHtml(article.title)}</span>
          </div>
        </div>
      `;
    })
    .join('');
}

// Remove single article (e.g. if irrelevant)
window.removeArticle = function(index) {
  if (index >= 0 && index < state.articles.length) {
    state.articles.splice(index, 1);
    updateOutputUI();
    showToast('Article removed from output');
  }
};

// Fetch news for a single query
async function fetchArticlesForQuery(query, fromDate, toDate, regionCode, maxResults) {
  // If backend is active, use backend endpoint (has URL decoder)
  if (state.hasBackend) {
    const [gl, hl] = regionCode.split(':');
    const params = new URLSearchParams({
      q: query,
      fromDate: fromDate || '',
      toDate: toDate || '',
      hl,
      gl,
      ceid: `${gl}:${hl}`,
      max: maxResults
    });
    try {
      const res = await fetch(`/api/search?${params}`);
      if (res.ok) {
        const data = await res.json();
        if (data.items) return data.items;
      }
    } catch (e) {
      console.warn('Backend search error, falling back to static mode:', e);
    }
  }

  // Static mode fallback (Runs on GitHub Pages directly in the browser)
  let q = query.trim();
  if (fromDate) q += ` after:${fromDate}`;
  if (toDate) q += ` before:${toDate}`;

  const [gl, hl] = regionCode.split(':');
  const googleRssUrl = `https://news.google.com/rss/search?q=${encodeURIComponent(q)}&hl=${hl}&gl=${gl}&ceid=${gl}:${hl}`;
  const rss2jsonUrl = `https://api.rss2json.com/v1/api.json?rss_url=${encodeURIComponent(googleRssUrl)}`;

  const response = await fetch(rss2jsonUrl);
  if (!response.ok) {
    throw new Error(`Service returned HTTP ${response.status}`);
  }

  const data = await response.json();
  if (data.status !== 'ok' || !Array.isArray(data.items)) {
    return [];
  }

  return data.items.slice(0, maxResults).map(item => {
    const { title, outlet } = extractOutletAndTitle(item.title, item.author, item.link);
    return {
      title,
      outlet,
      url: item.link,
      pubDate: item.pubDate,
      query: query
    };
  });
}

// Perform Search for all queries
async function handleSearch(e) {
  if (e) e.preventDefault();
  if (state.isSearching) return;

  const rawQueries = searchQueriesInput.value
    .split('\n')
    .map(s => s.trim())
    .filter(s => s.length > 0);

  if (!rawQueries.length) {
    alert('Please enter at least one search word or topic.');
    return;
  }

  const fromDate = fromDateInput.value;
  const toDate = toDateInput.value;
  const region = regionSelect.value;
  const maxResults = parseInt(maxResultsSelect.value, 10) || 20;
  const sortOrder = sortOrderSelect.value;

  // UI state
  state.isSearching = true;
  searchSubmitBtn.classList.add('loading');
  searchSubmitBtn.querySelector('span').textContent = 'Searching articles...';
  progressContainer.classList.remove('hidden');
  progressBarFill.style.width = '10%';
  progressText.textContent = `Searching for ${rawQueries.length} topic${rawQueries.length === 1 ? '' : 's'}...`;

  const allArticles = [];
  const seenUrls = new Set();
  const seenTitles = new Set();

  try {
    for (let i = 0; i < rawQueries.length; i++) {
      const q = rawQueries[i];
      progressText.textContent = `Searching: "${q}" (${i + 1}/${rawQueries.length})...`;
      progressBarFill.style.width = `${10 + Math.round(((i + 1) / rawQueries.length) * 80)}%`;

      try {
        const results = await fetchArticlesForQuery(q, fromDate, toDate, region, maxResults);
        for (const item of results) {
          const normTitle = item.title.toLowerCase().replace(/[^a-z0-9]/g, '');
          if (!seenUrls.has(item.url) && !seenTitles.has(normTitle)) {
            seenUrls.add(item.url);
            seenTitles.add(normTitle);
            allArticles.push(item);
          }
        }
      } catch (err) {
        console.warn(`Error searching "${q}":`, err);
      }
    }

    // Sort by publication date
    allArticles.sort((a, b) => {
      const tA = new Date(a.pubDate).getTime() || 0;
      const tB = new Date(b.pubDate).getTime() || 0;
      return sortOrder === 'asc' ? tA - tB : tB - tA;
    });

    state.articles = allArticles;
    progressBarFill.style.width = '100%';
    progressText.textContent = `Done! Found ${allArticles.length} articles.`;

    updateOutputUI();
    showToast(`Found ${allArticles.length} articles!`);

    setTimeout(() => {
      progressContainer.classList.add('hidden');
    }, 1200);

  } catch (error) {
    alert(`Search error: ${error.message}`);
    progressContainer.classList.add('hidden');
  } finally {
    state.isSearching = false;
    searchSubmitBtn.classList.remove('loading');
    searchSubmitBtn.querySelector('span').textContent = 'Fetch & Format Articles';
  }
}

// Copy as Rich Text (For Word, Google Docs, Email with live hyperlinks)
async function copyAsRichText() {
  if (!state.articles.length) {
    showToast('No articles to copy!');
    return;
  }

  const dateFormat = dateFormatSelect.value;
  const richHtml = generateRichHtmlOutput(state.articles, dateFormat);
  const plainText = generateMarkdownOutput(state.articles, dateFormat);

  try {
    if (navigator.clipboard && window.ClipboardItem) {
      const textBlob = new Blob([plainText], { type: 'text/plain' });
      const htmlBlob = new Blob([richHtml], { type: 'text/html' });
      const clipboardItem = new ClipboardItem({
        'text/plain': textBlob,
        'text/html': htmlBlob
      });
      await navigator.clipboard.write([clipboardItem]);
    } else {
      await navigator.clipboard.writeText(plainText);
    }
    showToast('Copied with active hyperlinks for Word/Docs! ✅');
  } catch (err) {
    try {
      await navigator.clipboard.writeText(plainText);
      showToast('Copied as text to clipboard! ✅');
    } catch {
      outputPreview.select();
      document.execCommand('copy');
      showToast('Copied text! ✅');
    }
  }
}

// Copy as standard Markdown
async function copyAsMarkdown() {
  if (!state.articles.length) {
    showToast('No articles to copy!');
    return;
  }
  const dateFormat = dateFormatSelect.value;
  const mdText = generateMarkdownOutput(state.articles, dateFormat);

  try {
    await navigator.clipboard.writeText(mdText);
    showToast('Markdown copied to clipboard! ✅');
  } catch {
    outputPreview.select();
    document.execCommand('copy');
    showToast('Markdown copied! ✅');
  }
}

// Download as .txt file
function downloadTxt() {
  if (!state.articles.length) {
    showToast('No articles to save!');
    return;
  }
  const dateFormat = dateFormatSelect.value;
  const content = generateMarkdownOutput(state.articles, dateFormat);
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `articles_${new Date().toISOString().slice(0,10)}.txt`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  showToast('File downloaded! 💾');
}

// Show Toast Notification
function showToast(message) {
  toast.textContent = message;
  toast.classList.remove('hidden');
  clearTimeout(window._toastTimeout);
  window._toastTimeout = setTimeout(() => {
    toast.classList.add('hidden');
  }, 2500);
}

// Setup Event Listeners
function setupEventListeners() {
  searchForm.addEventListener('submit', handleSearch);
  copyRichBtn.addEventListener('click', copyAsRichText);
  copyMdBtn.addEventListener('click', copyAsMarkdown);
  downloadTxtBtn.addEventListener('click', downloadTxt);

  dateFormatSelect.addEventListener('change', updateOutputUI);
  sortOrderSelect.addEventListener('change', () => {
    const sortOrder = sortOrderSelect.value;
    state.articles.sort((a, b) => {
      const tA = new Date(a.pubDate).getTime() || 0;
      const tB = new Date(b.pubDate).getTime() || 0;
      return sortOrder === 'asc' ? tA - tB : tB - tA;
    });
    updateOutputUI();
  });

  // Example query chips
  document.querySelectorAll('.chip').forEach(chip => {
    chip.addEventListener('click', () => {
      const q = chip.dataset.query;
      const current = searchQueriesInput.value.trim();
      if (!current.includes(q)) {
        searchQueriesInput.value = current ? `${current}\n${q}` : q;
      }
    });
  });

  // Date Preset buttons
  document.querySelectorAll('.preset-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.preset-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');

      const preset = btn.dataset.preset;
      const now = new Date();
      toDateInput.value = now.toISOString().split('T')[0];

      if (preset === 'all') {
        fromDateInput.value = '';
        toDateInput.value = '';
      } else if (preset === '7d') {
        const d = new Date();
        d.setDate(d.getDate() - 7);
        fromDateInput.value = d.toISOString().split('T')[0];
      } else if (preset === '30d') {
        const d = new Date();
        d.setDate(d.getDate() - 30);
        fromDateInput.value = d.toISOString().split('T')[0];
      } else if (preset === 'y2025') {
        fromDateInput.value = '2025-01-01';
        toDateInput.value = '2025-12-31';
      } else if (preset === '2025-2026') {
        fromDateInput.value = '2025-01-01';
        toDateInput.value = now.toISOString().split('T')[0];
      }
    });
  });

  // Tab switcher (Formatted Text vs Interactive Cards)
  document.querySelectorAll('.tab-btn').forEach(tab => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.tab-btn').forEach(t => t.classList.remove('active'));
      document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));

      tab.classList.add('active');
      const target = tab.dataset.tab === 'text' ? 'textView' : 'cardsView';
      document.getElementById(target).classList.add('active');
    });
  });

  // Reset button
  resetBtn.addEventListener('click', () => {
    searchQueriesInput.value = `AI eh Naw\nAPRS and Data Centres\nScotland and data centres and moratorium`;
    initDates();
    regionSelect.value = 'GB:en';
    dateFormatSelect.value = 'long';
    maxResultsSelect.value = '20';
    sortOrderSelect.value = 'desc';
    showToast('Reset to default Scottish news parameters');
  });
}

// Boot
initDates();
setupEventListeners();
