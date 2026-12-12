const { GoogleDecoder } = require('google-news-url-decoder');

const decoder = new GoogleDecoder();
const VERCEL_FALLBACK_URL = 'https://news-article-fetcher-omega.vercel.app/api/search';

// In-memory LRU-like cache for decoded Google News URLs (persists across warm invocations)
const decodedUrlCache = new Map();
const MAX_CACHE_SIZE = 2000;

function cacheDecodedUrl(rawUrl, cleanUrl) {
  if (!rawUrl || !cleanUrl || cleanUrl.includes('news.google.com')) return;
  if (decodedUrlCache.size >= MAX_CACHE_SIZE) {
    const firstKey = decodedUrlCache.keys().next().value;
    if (firstKey) decodedUrlCache.delete(firstKey);
  }
  decodedUrlCache.set(rawUrl, cleanUrl);
}

// Default UK / Scottish News Sources registry
const DEFAULT_SITE_CATALOG = [
  // Main News Sites (Priority 1)
  {
    id: 'heraldscotland.com',
    querySite: 'heraldscotland.com',
    bingSite: 'heraldscotland.com',
    matchDomains: ['heraldscotland.com'],
    label: 'The Herald',
    tier: 'main',
    priority: 1
  },
  {
    id: 'thenational.scot',
    querySite: 'thenational.scot',
    bingSite: 'thenational.scot',
    matchDomains: ['thenational.scot'],
    label: 'The National',
    tier: 'main',
    priority: 1
  },
  {
    id: 'scotsman.com',
    querySite: 'scotsman.com',
    bingSite: 'scotsman.com',
    matchDomains: ['scotsman.com'],
    label: 'The Scotsman',
    tier: 'main',
    priority: 1
  },
  {
    id: 'dailyrecord.co.uk',
    querySite: 'dailyrecord.co.uk',
    bingSite: 'dailyrecord.co.uk',
    matchDomains: ['dailyrecord.co.uk'],
    label: 'Daily Record',
    tier: 'main',
    priority: 1
  },
  {
    id: 'news.stv.tv',
    querySite: 'news.stv.tv',
    bingSite: 'news.stv.tv',
    matchDomains: ['news.stv.tv', 'stv.tv'],
    label: 'STV News',
    tier: 'main',
    priority: 1
  },
  {
    id: 'bbc.co.uk/news',
    querySites: ['bbc.co.uk/news', 'bbc.com/news'],
    bingSite: 'bbc.co.uk/news',
    matchDomains: ['bbc.co.uk', 'bbc.com'],
    label: 'BBC News',
    tier: 'main',
    priority: 1
  },
  {
    id: 'inews.co.uk',
    querySite: 'inews.co.uk',
    bingSite: 'inews.co.uk',
    matchDomains: ['inews.co.uk'],
    label: 'iNews',
    tier: 'main',
    priority: 1
  },
  // Secondary / Lower-Priority Sites (Priority 2)
  {
    id: 'dailymail.com',
    querySite: 'dailymail.com',
    bingSite: 'dailymail.co.uk',
    matchDomains: ['dailymail.com', 'dailymail.co.uk'],
    label: 'Daily Mail',
    tier: 'secondary',
    priority: 2
  },
  {
    id: 'thetimes.com',
    querySite: 'thetimes.com',
    bingSite: 'thetimes.com',
    matchDomains: ['thetimes.com', 'thetimes.co.uk'],
    label: 'The Times',
    tier: 'secondary',
    priority: 2
  }
];

const CATALOG_BY_ID = new Map(DEFAULT_SITE_CATALOG.map(s => [s.id, s]));

function normalizeSiteInput(raw) {
  if (!raw) return '';
  let s = String(raw).trim().toLowerCase();
  s = s.replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/+$/, '');
  if (s === 'dailymail.co.uk') return 'dailymail.com';
  if (s === 'thetimes.co.uk') return 'thetimes.com';
  if (s === 'bbc.co.uk' || s === 'bbc.com/news') return 'bbc.co.uk/news';
  return s;
}

function buildCustomSiteEntry(siteStr, tier = 'main') {
  const norm = normalizeSiteInput(siteStr);
  if (!norm) return null;
  if (CATALOG_BY_ID.has(norm)) {
    const preset = CATALOG_BY_ID.get(norm);
    return {
      ...preset,
      tier,
      priority: tier === 'secondary' ? 2 : 1
    };
  }
  const hostOnly = norm.split('/')[0];
  const prettyHost = hostOnly
    .replace(/\.(co\.uk|org\.uk|gov\.uk|scot|com|org|net|tv|news)$/i, '')
    .split(/[.-]/)
    .filter(Boolean)
    .map(w => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');

  return {
    id: norm,
    querySite: norm,
    bingSite: norm,
    matchDomains: [hostOnly],
    label: prettyHost || hostOnly,
    tier,
    priority: tier === 'secondary' ? 2 : 1
  };
}

function resolveActiveSites(mainSitesParam, secondarySitesParam) {
  // If neither param was supplied, use the full default catalog (7 main + 2 secondary)
  if (mainSitesParam === undefined && secondarySitesParam === undefined) {
    return DEFAULT_SITE_CATALOG;
  }

  const active = [];
  const seen = new Set();

  if (typeof mainSitesParam === 'string' && mainSitesParam.trim() && mainSitesParam.trim() !== 'none') {
    for (const part of mainSitesParam.split(',')) {
      const entry = buildCustomSiteEntry(part, 'main');
      if (entry && !seen.has(entry.id)) {
        seen.add(entry.id);
        active.push(entry);
      }
    }
  }

  if (typeof secondarySitesParam === 'string' && secondarySitesParam.trim() && secondarySitesParam.trim() !== 'none') {
    for (const part of secondarySitesParam.split(',')) {
      const entry = buildCustomSiteEntry(part, 'secondary');
      if (entry && !seen.has(entry.id)) {
        seen.add(entry.id);
        active.push(entry);
      }
    }
  }

  return active;
}

async function decodeFast(url, timeoutMs = 2400) {
  if (!url || !url.includes('news.google.com')) return url;
  if (decodedUrlCache.has(url)) return decodedUrlCache.get(url);

  const decoded = await Promise.race([
    decoder.decode(url)
      .then(r => (r && r.status && r.decoded_url) ? r.decoded_url : url)
      .catch(() => url),
    new Promise(resolve => setTimeout(() => resolve(url), timeoutMs))
  ]);

  if (decoded && !decoded.includes('news.google.com')) {
    cacheDecodedUrl(url, decoded);
  }
  return decoded;
}

function formatDateToIso(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getNextDay(dateStr) {
  if (!dateStr) return '';
  try {
    const parts = dateStr.split('-');
    if (parts.length === 3) {
      const d = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
      d.setDate(d.getDate() + 1);
      return formatDateToIso(d);
    }
  } catch {}
  return dateStr;
}

function decodeHtmlEntities(str) {
  if (!str) return '';
  return str
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&pound;/g, '£')
    .replace(/&ndash;/g, '–')
    .replace(/&mdash;/g, '—')
    .replace(/&lsquo;|&rsquo;/g, "'")
    .replace(/&ldquo;|&rdquo;/g, '"')
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = parseInt(dec, 10);
      return code > 0 ? String.fromCodePoint(code) : _;
    })
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const code = parseInt(hex, 16);
      return code > 0 ? String.fromCodePoint(code) : _;
    })
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

// Format a single concept/phrase with UK/US & singular/plural awareness
function formatConceptToken(segment) {
  const clean = segment.trim().replace(/\s+/g, ' ');
  if (!clean) return '';

  // Exact "data centre(s)" / "data center(s)" concept
  if (/^data\s+cent(re|er)s?$/i.test(clean)) {
    return '("data centres" OR "data centre" OR "data centers")';
  }

  // Compound phrase containing "data centre(s)" + qualifier (e.g., "AI data centres", "Scotland data centres")
  const dcMatch = clean.match(/^(.*?)\bdata\s+cent(re|er)s?\b(.*)$/i);
  if (dcMatch) {
    const prefix = dcMatch[1].trim();
    const suffix = dcMatch[3].trim();
    const parts = [];
    if (prefix) parts.push(`"${prefix}"`);
    parts.push('("data centres" OR "data centre" OR "data centers")');
    if (suffix) parts.push(`"${suffix}"`);
    return parts.join(' ');
  }

  return `"${clean}"`;
}

/**
 * Translates natural-language topics into high-precision boolean queries
 * so Google/Bing never substitute fuzzy unrelated matches (e.g. APRS -> mortgage APR).
 */
function buildStructuredQueries(rawQuery) {
  const raw = (rawQuery || '').trim().replace(/\s+/g, ' ');
  if (!raw) return [];

  // Respect power-user queries that already include quotes, site:, or explicit boolean operators
  if (raw.includes('"') || /\bsite:/i.test(raw) || /\bOR\b/.test(raw)) {
    return [raw];
  }

  // If user separates concepts with "and" (e.g. "APRS and Data Centres", "Scotland and data centres and moratorium")
  if (/\band\b/i.test(raw)) {
    const segments = raw
      .split(/\band\b/i)
      .map(s => s.trim())
      .filter(Boolean);

    if (segments.length > 1) {
      return [segments.map(formatConceptToken).filter(Boolean).join(' ')];
    }
  }

  // If query mentions "data centre(s)" without "and" (e.g. "Ravenscraig data centres")
  if (/\bdata\s+cent(re|er)s?\b/i.test(raw)) {
    return [formatConceptToken(raw)];
  }

  // Otherwise check words: short slogans/names with <=3-char tokens (e.g. "AI eh Naw") MUST stay an exact phrase
  const words = raw.split(' ').filter(Boolean);
  if (words.length === 1) {
    return [`"${words[0]}"`];
  }

  const allSubstantiveWords = words.length <= 4 && words.every(w => w.replace(/[^a-z0-9]/gi, '').length >= 4);
  if (allSubstantiveWords) {
    // Require every substantive word verbatim regardless of word order
    return [words.map(w => `"${w}"`).join(' ')];
  }

  // Multi-word slogan / campaign / proper phrase (like "AI eh Naw")
  return [`"${raw}"`];
}

/**
 * Generates lean date windows tailored for per-site vs unrestricted queries.
 * Fixes the Fast Mode + All Time bug (previously restricted All Time to last 48h only).
 */
function generateDateWindows(fromDate, toDate, isFast, isSiteScoped) {
  const todayIso = formatDateToIso(new Date());
  const effectiveBefore = (toDate && toDate < todayIso) ? getNextDay(toDate) : '';

  // Site-scoped queries already return up to 100 items *per site* (~900 items across 9 sites).
  if (isSiteScoped) {
    if (isFast) {
      // Single clean window covering the exact requested range (or full archive when All Time)
      return [{ after: fromDate || '', before: effectiveBefore }];
    }

    // Deep Mode per-site: 2-3 smart windows per site to capture >100 items on prolific outlets + fresh live slice
    const windows = [];
    const sevenDaysAgo = new Date();
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
    const sevenDaysAgoIso = formatDateToIso(sevenDaysAgo);

    // Always include full range window first
    windows.push({ after: fromDate || '', before: effectiveBefore });

    // Add a recent live window if the range spans today
    if (!toDate || toDate >= todayIso) {
      if (!fromDate || fromDate < sevenDaysAgoIso) {
        windows.push({ after: sevenDaysAgoIso, before: '' });
      }
    }

    // If user requested a wide archive (>60 days or All Time), split a historical slice too
    if (!fromDate) {
      const ninetyDaysAgo = new Date();
      ninetyDaysAgo.setDate(ninetyDaysAgo.getDate() - 90);
      windows.push({ after: '', before: formatDateToIso(ninetyDaysAgo) });
    } else if (fromDate < sevenDaysAgoIso) {
      const startMs = new Date(fromDate + 'T00:00:00').getTime();
      const endMs = new Date((toDate && toDate < todayIso ? toDate : todayIso) + 'T00:00:00').getTime();
      if (!isNaN(startMs) && !isNaN(endMs) && (endMs - startMs) > 45 * 86400000) {
        const midIso = formatDateToIso(new Date(Math.round((startMs + endMs) / 2)));
        windows.push({ after: fromDate, before: midIso });
        windows.push({ after: midIso, before: effectiveBefore });
      }
    }

    return windows;
  }

  // Unrestricted UK-wide search windows
  if (isFast) {
    const windows = [{ after: fromDate || '', before: effectiveBefore }];
    if (!fromDate && !effectiveBefore) {
      const twoDaysAgo = new Date();
      twoDaysAgo.setDate(twoDaysAgo.getDate() - 2);
      windows.push({ after: formatDateToIso(twoDaysAgo), before: '' });
    }
    return windows;
  }

  // Unrestricted Deep Mode (bounded to ~20 windows so Vercel never hits 503 or 10s limit)
  const windows = [{ after: fromDate || '', before: effectiveBefore }];
  const twoDaysAgo = new Date();
  twoDaysAgo.setDate(twoDaysAgo.getDate() - 2);
  if (!toDate || toDate >= todayIso) {
    windows.push({ after: formatDateToIso(twoDaysAgo), before: '' });
  }

  if (fromDate) {
    const start = new Date(fromDate + 'T00:00:00');
    const end = new Date((toDate && toDate <= todayIso ? toDate : todayIso) + 'T00:00:00');
    const diffDays = Math.max(1, Math.round((end - start) / 86400000));
    const stepDays = Math.max(2, Math.ceil(diffDays / 16));
    let cur = new Date(start);
    while (cur <= end) {
      const sIso = formatDateToIso(cur);
      cur.setDate(cur.getDate() + stepDays);
      const eIso = cur <= end ? formatDateToIso(cur) : effectiveBefore;
      windows.push({ after: sIso, before: eIso });
    }
  } else {
    for (let i = 0; i < 28; i += 7) {
      const dEnd = new Date(); dEnd.setDate(dEnd.getDate() - i);
      const dStart = new Date(); dStart.setDate(dStart.getDate() - (i + 7));
      windows.push({ after: formatDateToIso(dStart), before: i === 0 ? '' : formatDateToIso(dEnd) });
    }
    for (let i = 28; i < 180; i += 30) {
      const dEnd = new Date(); dEnd.setDate(dEnd.getDate() - i);
      const dStart = new Date(); dStart.setDate(dStart.getDate() - (i + 30));
      windows.push({ after: formatDateToIso(dStart), before: formatDateToIso(dEnd) });
    }
  }
  return windows;
}

// Filters out non-article hub/tag/archive index pages & BBC radio/sport podcasts
function isJunkOrHubPage(title, url, siteConfig) {
  const t = (title || '').trim();
  if (!t) return true;

  if (/\bnews in and around scotland$/i.test(t)) return true;
  if (/^story and article archive for\b/i.test(t)) return true;
  if (/\|\s*latest news\s*(&|and)\s*updates/i.test(t)) return true;
  if (/\barchives$/i.test(t) && t.split(' ').length <= 5) return true;
  if (/^off the ball podcast$/i.test(t)) return true;
  if (/\bterracing teaser\b/i.test(t)) return true;

  if (url && !url.includes('news.google.com')) {
    try {
      const u = new URL(url);
      const p = u.pathname.toLowerCase();
      if (/^\/(topics?|tags?|archive|archives|authors?)\b/.test(p)) return true;
      if (p === '/' || p === '/news' || p === '/news/' || p === '/news/scotland') return true;
      if (siteConfig && siteConfig.id === 'bbc.co.uk/news') {
        if (/^\/(sounds|iplayer|programmes|sport|bitesize|weather)\b/.test(p)) return true;
      }
    } catch {}
  }

  return false;
}

function extractHost(urlStr) {
  if (!urlStr) return '';
  try {
    return new URL(urlStr).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return '';
  }
}

function matchSiteFromCatalog(sourceUrl, linkUrl, sourceName, activeSites) {
  const candidateHosts = [extractHost(sourceUrl), extractHost(linkUrl)].filter(Boolean);

  for (const host of candidateHosts) {
    if (host === 'news.google.com' || host === 'bing.com') continue;
    for (const site of activeSites) {
      for (const dom of site.matchDomains) {
        if (host === dom || host.endsWith('.' + dom)) {
          return site;
        }
      }
    }
  }

  // Fallback match by exact known publisher name (useful for Bing News RSS <News:Source>)
  if (sourceName) {
    const normName = sourceName.toLowerCase().trim();
    for (const site of activeSites) {
      const labelLower = site.label.toLowerCase();
      if (
        normName === labelLower ||
        (site.id === 'thenational.scot' && normName.includes('national scot')) ||
        (site.id === 'inews.co.uk' && (normName === 'the i paper' || normName === 'inews' || normName === 'i news')) ||
        (site.id === 'bbc.co.uk/news' && (normName === 'bbc' || normName === 'bbc news')) ||
        (site.id === 'heraldscotland.com' && (normName === 'the herald' || normName === 'heraldscotland')) ||
        (site.id === 'dailymail.com' && (normName.includes('daily mail') || normName === 'mail online'))
      ) {
        return site;
      }
    }
  }

  return null;
}

// Run fetches in controlled concurrency batches to prevent Google 503 rate limits
async function fetchInBatches(urls, batchSize, timeoutMs) {
  const results = [];
  for (let i = 0; i < urls.length; i += batchSize) {
    const slice = urls.slice(i, i + batchSize);
    const settled = await Promise.allSettled(
      slice.map(entry =>
        fetch(entry.url, {
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0.0.0 Safari/537.36',
            'Accept': 'application/rss+xml, application/xml, text/xml, */*'
          },
          signal: AbortSignal.timeout(timeoutMs)
        }).then(async r => {
          if (r.status === 503 || r.status === 429) {
            throw new Error('RATE_LIMITED_' + r.status);
          }
          const text = await r.text();
          return { text, site: entry.site };
        })
      )
    );
    results.push(...settled);
  }
  return results;
}

// Supplementary & fallback UK search via Bing News RSS (returns already-decoded direct URLs!)
async function fetchBingNewsItems(structuredQueries, activeSites, isSiteScoped, fromDate, toDate) {
  const bingEndpoints = [];

  for (const sq of structuredQueries) {
    if (isSiteScoped && activeSites.length > 0) {
      // Group into Main and Secondary Bing queries (2 lightweight requests)
      const mainGroup = activeSites.filter(s => s.priority === 1);
      const secGroup = activeSites.filter(s => s.priority !== 1);

      for (const grp of [mainGroup, secGroup]) {
        if (!grp.length) continue;
        const siteClause = '(' + grp.map(s => `site:${s.bingSite}`).join(' OR ') + ')';
        const fq = `${sq} ${siteClause}`;
        bingEndpoints.push(`https://www.bing.com/news/search?q=${encodeURIComponent(fq)}&format=rss&mkt=en-GB`);
      }
    } else {
      bingEndpoints.push(`https://www.bing.com/news/search?q=${encodeURIComponent(sq)}&format=rss&mkt=en-GB`);
    }
  }

  const items = [];
  const settled = await Promise.allSettled(
    bingEndpoints.map(u =>
      fetch(u, {
        headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' },
        signal: AbortSignal.timeout(3200)
      }).then(r => (r.ok ? r.text() : ''))
    )
  );

  for (const p of settled) {
    if (p.status !== 'fulfilled' || !p.value) continue;
    const matches = [...p.value.matchAll(/<item>([\s\S]*?)<\/item>/g)];
    for (const m of matches) {
      const content = m[1];
      const rawTitle = (content.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || '';
      const rawLink = decodeHtmlEntities((content.match(/<link>([\s\S]*?)<\/link>/) || [])[1] || '');
      const pubDate = (content.match(/<pubDate>([\s\S]*?)<\/pubDate>/) || [])[1] || '';
      const rawSource = decodeHtmlEntities((content.match(/<News:Source>([\s\S]*?)<\/News:Source>/i) || [])[1] || '');

      // Extract direct article URL from Bing's apiclick wrapper
      let directUrl = rawLink;
      try {
        const parsed = new URL(rawLink);
        const embedded = parsed.searchParams.get('url');
        if (embedded) directUrl = embedded;
      } catch {}

      if (fromDate || toDate) {
        const d = new Date(pubDate);
        if (!isNaN(d.getTime())) {
          const iso = formatDateToIso(d);
          if (fromDate && iso < fromDate) continue;
          if (toDate && iso > toDate) continue;
        }
      }

      const title = decodeHtmlEntities(rawTitle).trim();
      let matchedSite = null;
      if (isSiteScoped) {
        matchedSite = matchSiteFromCatalog('', directUrl, rawSource, activeSites);
        if (!matchedSite) continue;
      } else {
        matchedSite = matchSiteFromCatalog('', directUrl, rawSource, DEFAULT_SITE_CATALOG);
      }

      if (isJunkOrHubPage(title, directUrl, matchedSite)) continue;

      items.push({
        title,
        outlet: matchedSite ? matchedSite.label : (rawSource || extractHost(directUrl) || 'News Source'),
        rawUrl: directUrl,
        pubDate,
        priority: matchedSite ? matchedSite.priority : 1,
        tier: matchedSite ? matchedSite.tier : 'main',
        siteId: matchedSite ? matchedSite.id : extractHost(directUrl)
      });
    }
  }

  return items;
}

// Local-only cloud fallback (guarded so Vercel never calls itself recursively!)
async function fallbackToCloud(queryParams) {
  if (process.env.VERCEL) return null;
  try {
    const params = new URLSearchParams(queryParams);
    const res = await fetch(`${VERCEL_FALLBACK_URL}?${params.toString()}`, {
      headers: { 'User-Agent': 'Mozilla/5.0' },
      signal: AbortSignal.timeout(15000)
    });
    if (res.ok) {
      const data = await res.json();
      if (data && Array.isArray(data.items) && data.items.length > 0) {
        return data;
      }
    }
  } catch (err) {
    console.warn('[Cloud Fallback] Error:', err.message);
  }
  return null;
}

async function handleDecodeBatch(req, res, urls) {
  if (!Array.isArray(urls) || !urls.length) {
    return res.json({ status: 'ok', decoded: {} });
  }
  const slice = urls.slice(0, 6);
  const decodedPairs = await Promise.all(
    slice.map(async (u, idx) => {
      if (idx > 0) await new Promise(r => setTimeout(r, idx * 120));
      return [u, await decodeFast(u, 3000)];
    })
  );
  const mapObj = {};
  for (const [orig, clean] of decodedPairs) {
    mapObj[orig] = clean;
  }
  return res.json({ status: 'ok', decoded: mapObj });
}

async function handleSearch(req, res) {
  try {
    // Support POST batch URL decoding for remaining undecoded links in huge Deep searches
    if (req.method === 'POST' && req.body && req.body.action === 'decode') {
      return await handleDecodeBatch(req, res, req.body.urls);
    }

    const {
      q,
      fromDate = '',
      toDate = '',
      max = '1500',
      fast,
      scope = 'selected',
      mainSites,
      secondarySites
    } = req.query;

    if (!q) return res.status(400).json({ error: 'Query is required' });

    const isFast = fast === '1' || fast === 'true' || fast === 'on';
    const limit = isFast
      ? Math.min(parseInt(max, 10) || 150, 250)
      : Math.min(parseInt(max, 10) || 1500, 3000);

    const isSiteScoped = scope !== 'all';
    const activeSites = isSiteScoped ? resolveActiveSites(mainSites, secondarySites) : [];

    if (isSiteScoped && activeSites.length === 0) {
      return res.json({ status: 'ok', total: 0, items: [], mode: isFast ? 'fast' : 'deep' });
    }

    const structuredQueries = buildStructuredQueries(q);
    const windows = generateDateWindows(fromDate, toDate, isFast, isSiteScoped);

    // Build Google News RSS endpoints (main sites first so priority 1 always leads)
    const orderedSites = isSiteScoped
      ? [...activeSites].sort((a, b) => a.priority - b.priority)
      : [null];

    const endpointEntries = [];
    const seenUrls = new Set();

    for (const site of orderedSites) {
      const siteQueries = site
        ? (Array.isArray(site.querySites) ? site.querySites : [site.querySite])
        : [null];

      for (const siteQ of siteQueries) {
        for (const sq of structuredQueries) {
          for (const win of windows) {
            let fq = sq;
            if (siteQ) fq += ` site:${siteQ}`;
            if (win.after) fq += ` after:${win.after}`;
            if (win.before) fq += ` before:${win.before}`;

            const url = `https://news.google.com/rss/search?q=${encodeURIComponent(fq)}&hl=en-GB&gl=GB&ceid=GB:en`;
            if (!seenUrls.has(url)) {
              seenUrls.add(url);
              endpointEntries.push({ url, site });
            }
          }
        }
      }
    }

    // Run Google News RSS batches and Bing News RSS in parallel
    const [googleResponses, bingItems] = await Promise.all([
      fetchInBatches(endpointEntries, 10, isFast ? 4500 : 5000),
      fetchBingNewsItems(structuredQueries, activeSites, isSiteScoped, fromDate, toDate)
    ]);

    let rateLimitedCount = 0;
    const successfulPayloads = [];

    for (const p of googleResponses) {
      if (p.status === 'rejected' && (p.reason?.message?.includes('RATE_LIMITED') || p.reason?.message?.includes('503'))) {
        rateLimitedCount++;
      } else if (p.status === 'fulfilled' && p.value && p.value.text) {
        if (
          p.value.text.includes('<title>Sorry...</title>') ||
          p.value.text.includes('Our systems have detected unusual traffic')
        ) {
          rateLimitedCount++;
        } else {
          successfulPayloads.push(p.value);
        }
      }
    }

    // Local-only cloud fallback if residential IP got blocked by Google AND Bing found nothing
    if (!process.env.VERCEL && successfulPayloads.length === 0 && rateLimitedCount > 0 && bingItems.length === 0) {
      const cloudData = await fallbackToCloud(req.query);
      if (cloudData) return res.json(cloudData);
    }

    const rawItems = [];
    const seenLinks = new Set();
    const itemBySiteTitle = new Map();

    // 1. Parse Google News RSS items with strict <source url="..."> domain verification
    for (const payload of successfulPayloads) {
      const matches = [...payload.text.matchAll(/<item>([\s\S]*?)<\/item>/g)];
      for (const m of matches) {
        const content = m[1];
        const rawTitle = (content.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || '';
        const link = decodeHtmlEntities((content.match(/<link>([\s\S]*?)<\/link>/) || [])[1] || '').trim();
        const pubDate = (content.match(/<pubDate>([\s\S]*?)<\/pubDate>/) || [])[1] || '';
        const sourceTagMatch = content.match(/<source(?:\s+url="([^"]*)")?[^>]*>([\s\S]*?)<\/source>/i);
        const sourceUrl = sourceTagMatch ? (sourceTagMatch[1] || '') : '';
        let sourceName = sourceTagMatch ? decodeHtmlEntities(sourceTagMatch[2] || '').trim() : '';

        let title = decodeHtmlEntities(rawTitle).trim();
        const lastDash = title.lastIndexOf(' - ');
        if (lastDash > -1) {
          if (!sourceName) sourceName = title.substring(lastDash + 3).trim();
          title = title.substring(0, lastDash).trim();
        }

        // Strict domain whitelist check
        let matchedSite = null;
        if (isSiteScoped) {
          matchedSite = matchSiteFromCatalog(sourceUrl, link, sourceName, activeSites) || payload.site;
          // Double-check: if <source url="..."> was present and belongs to an unlisted third-party domain, reject it!
          if (sourceUrl) {
            const verified = matchSiteFromCatalog(sourceUrl, '', sourceName, activeSites);
            if (!verified) continue;
            matchedSite = verified;
          }
          if (!matchedSite) continue;
        } else {
          matchedSite = matchSiteFromCatalog(sourceUrl, link, sourceName, DEFAULT_SITE_CATALOG);
        }

        // Date bounds filter (guards against RSS boundary bleed)
        if (fromDate || toDate) {
          const d = new Date(pubDate);
          if (!isNaN(d.getTime())) {
            const iso = formatDateToIso(d);
            if (fromDate && iso < fromDate) continue;
            if (toDate && iso > toDate) continue;
          }
        }

        if (isJunkOrHubPage(title, link, matchedSite)) continue;

        const outletLabel = matchedSite ? matchedSite.label : (sourceName || 'News Source');
        const normTitleKey = `${outletLabel.toLowerCase()}::${title.toLowerCase().replace(/[^a-z0-9]/g, '')}`;

        if (link && !seenLinks.has(link) && !itemBySiteTitle.has(normTitleKey)) {
          seenLinks.add(link);
          const entry = {
            title,
            outlet: outletLabel,
            rawUrl: link,
            pubDate,
            priority: matchedSite ? matchedSite.priority : 1,
            tier: matchedSite ? matchedSite.tier : 'main',
            siteId: matchedSite ? matchedSite.id : extractHost(sourceUrl)
          };
          itemBySiteTitle.set(normTitleKey, entry);
          rawItems.push(entry);
        }
      }
    }

    // 2. Merge supplementary / fallback Bing News items (and upgrade Google redirect URLs with Bing's direct URLs!)
    for (const bItem of bingItems) {
      const normTitleKey = `${bItem.outlet.toLowerCase()}::${bItem.title.toLowerCase().replace(/[^a-z0-9]/g, '')}`;
      const existing = itemBySiteTitle.get(normTitleKey);
      if (existing) {
        if (existing.rawUrl.includes('news.google.com') && bItem.rawUrl && !bItem.rawUrl.includes('news.google.com')) {
          cacheDecodedUrl(existing.rawUrl, bItem.rawUrl);
          existing.rawUrl = bItem.rawUrl;
        }
      } else if (bItem.rawUrl && !seenLinks.has(bItem.rawUrl)) {
        seenLinks.add(bItem.rawUrl);
        itemBySiteTitle.set(normTitleKey, bItem);
        rawItems.push(bItem);
      }
    }

    // Sort: Main priority items get decoded FIRST, and newest dates come first
    rawItems.sort((a, b) => {
      if (a.priority !== b.priority) return a.priority - b.priority;
      const tA = new Date(a.pubDate).getTime() || 0;
      const tB = new Date(b.pubDate).getTime() || 0;
      return tB - tA;
    });

    const cappedItems = rawItems.slice(0, limit);

    // Decode Google News URLs within Vercel-safe time budget (Main sites decoded first!)
    const decodeStart = Date.now();
    const MAX_DECODE_BUDGET_MS = isFast ? 2800 : 4000;
    const batchSize = 6;
    const decodedItems = [];

    for (let i = 0; i < cappedItems.length; i += batchSize) {
      const chunk = cappedItems.slice(i, i + batchSize);
      const timeRemaining = MAX_DECODE_BUDGET_MS - (Date.now() - decodeStart);

      if (timeRemaining > 900) {
        const perUrlTimeout = Math.min(2600, Math.max(1200, timeRemaining));
        const urls = await Promise.all(
          chunk.map(async (item, idx) => {
            if (idx > 0 && item.rawUrl.includes('news.google.com') && !decodedUrlCache.has(item.rawUrl)) {
              await new Promise(r => setTimeout(r, idx * 110));
            }
            return decodeFast(item.rawUrl, perUrlTimeout);
          })
        );
        chunk.forEach((item, idx) => {
          const finalUrl = urls[idx] || item.rawUrl;
          const siteConf = CATALOG_BY_ID.get(item.siteId) || null;
          if (!isJunkOrHubPage(item.title, finalUrl, siteConf)) {
            decodedItems.push({
              title: item.title,
              outlet: item.outlet,
              url: finalUrl,
              pubDate: item.pubDate,
              priority: item.priority,
              tier: item.tier,
              siteId: item.siteId
            });
          }
        });
      } else {
        chunk.forEach(item => {
          decodedItems.push({
            title: item.title,
            outlet: item.outlet,
            url: item.rawUrl,
            pubDate: item.pubDate,
            priority: item.priority,
            tier: item.tier,
            siteId: item.siteId
          });
        });
      }
    }

    // Final sort: Chronological by day (newest day first), and WITHIN each day Main sites (priority 1) before Secondary (priority 2)
    decodedItems.sort((a, b) => {
      const dA = new Date(a.pubDate);
      const dB = new Date(b.pubDate);
      const dayA = !isNaN(dA.getTime()) ? formatDateToIso(dA) : '';
      const dayB = !isNaN(dB.getTime()) ? formatDateToIso(dB) : '';
      if (dayA !== dayB) return dayB.localeCompare(dayA);
      if (a.priority !== b.priority) return a.priority - b.priority;
      return (dB.getTime() || 0) - (dA.getTime() || 0);
    });

    return res.json({
      status: 'ok',
      total: decodedItems.length,
      items: decodedItems,
      mode: isFast ? 'fast' : 'deep'
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}

module.exports = handleSearch;
