const express = require('express');
const cors = require('cors');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));
app.use(express.static(path.join(__dirname)));

const { GoogleDecoder } = require('google-news-url-decoder');
const decoder = new GoogleDecoder();
const VERCEL_FALLBACK_URL = 'https://news-article-fetcher-omega.vercel.app/api/search';

async function decodeFast(url) {
  if (!url || !url.includes('news.google.com')) return url;
  return Promise.race([
    decoder.decode(url).then(r => (r && r.status && r.decoded_url) ? r.decoded_url : url).catch(() => url),
    new Promise(resolve => setTimeout(() => resolve(url), 500))
  ]);
}

function formatDateToIso(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return y + '-' + m + '-' + day;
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

// UNIFIED date chunk generator for both Fast and Deep modes
// Single source of truth: guarantees today is captured identically in both modes!
function generateDateChunks(fromDate, toDate, isFast = false) {
  const now = new Date();
  const todayIso = formatDateToIso(now);
  const twoDaysAgo = new Date();
  twoDaysAgo.setDate(twoDaysAgo.getDate() - 2);
  const twoDaysAgoIso = formatDateToIso(twoDaysAgo);

  const chunks = [];
  // 1. LIVE SLICE: ALWAYS include last 48h (after:twoDaysAgo with NO before) so today's news is 100% captured
  // Identical in Fast Mode and Deep Mode!
  chunks.push({ after: twoDaysAgoIso, before: '' });

  // If Fast Mode: only 1 additional historical range chunk is needed (instant, max 100 items)
  if (isFast) {
    if (fromDate && fromDate < twoDaysAgoIso) {
      const histEnd = (toDate && toDate < todayIso) ? getNextDay(toDate) : twoDaysAgoIso;
      chunks.push({ after: fromDate, before: histEnd });
    }
    return chunks;
  }

  // Deep Mode: day-by-day collection for thorough archives
  if (fromDate) {
    const start = new Date(fromDate + 'T00:00:00');
    const effectiveTo = toDate && toDate <= todayIso ? toDate : todayIso;
    const end = new Date(effectiveTo + 'T00:00:00');
    const diffDays = Math.max(1, Math.round((end - start) / (1000 * 60 * 60 * 24)));

    if (diffDays <= 45) {
      let cur = new Date(start);
      while (cur <= end) {
        const curIso = formatDateToIso(cur);
        chunks.push({ after: curIso, before: getNextDay(curIso) });
        cur.setDate(cur.getDate() + 1);
      }
    } else {
      const recentCutoff = new Date(end);
      recentCutoff.setDate(recentCutoff.getDate() - 14);

      let cur = new Date(start);
      while (cur < recentCutoff) {
        const s = formatDateToIso(cur);
        cur.setDate(cur.getDate() + 7);
        const nextEnd = cur < recentCutoff ? formatDateToIso(cur) : formatDateToIso(recentCutoff);
        chunks.push({ after: s, before: nextEnd });
      }

      let recCur = cur >= start ? cur : new Date(start);
      while (recCur <= end) {
        const curIso = formatDateToIso(recCur);
        chunks.push({ after: curIso, before: getNextDay(curIso) });
        recCur.setDate(recCur.getDate() + 1);
      }
    }
  } else {
    for (let i = 0; i < 14; i++) {
      const d = new Date(); d.setDate(d.getDate() - i);
      const dIso = formatDateToIso(d);
      chunks.push({ after: dIso, before: getNextDay(dIso) });
    }
    for (let i = 14; i < 90; i += 7) {
      const dEnd = new Date(); dEnd.setDate(dEnd.getDate() - i);
      const dStart = new Date(); dStart.setDate(dStart.getDate() - (i + 7));
      chunks.push({ after: formatDateToIso(dStart), before: formatDateToIso(dEnd) });
    }
    for (let i = 90; i < 365; i += 30) {
      const dEnd = new Date(); dEnd.setDate(dEnd.getDate() - i);
      const dStart = new Date(); dStart.setDate(dStart.getDate() - (i + 30));
      chunks.push({ after: formatDateToIso(dStart), before: formatDateToIso(dEnd) });
    }
    const oneYearAgo = new Date(); oneYearAgo.setDate(oneYearAgo.getDate() - 365);
    chunks.push({ after: '', before: formatDateToIso(oneYearAgo) });
  }

  return chunks;
}

function expandQuery(q) {
  const raw = q.trim();
  if (!raw) return [];

  const clean = raw.replace(/\b(and|or)\b/gi, ' ').replace(/\s+/g, ' ').trim();
  const variations = new Set();
  variations.add(clean || raw);

  if (clean.toLowerCase().includes('centres')) {
    variations.add(clean.replace(/centres/gi, 'centers'));
  } else if (clean.toLowerCase().includes('centers')) {
    variations.add(clean.replace(/centers/gi, 'centres'));
  }

  return Array.from(variations);
}

// Fallback to Vercel cloud if local residential IP is rate-limited (503)
async function fallbackToCloud(q, fromDate, toDate, max, isFast) {
  try {
    const params = new URLSearchParams({ q, max: String(max || 1500) });
    if (fromDate) params.append('fromDate', fromDate);
    if (toDate) params.append('toDate', toDate);
    if (isFast) params.append('fast', '1');

    console.log(`[Cloud Fallback] Fetching "${q}" via cloud runner (fast=${isFast})...`);
    const res = await fetch(`${VERCEL_FALLBACK_URL}?${params.toString()}`, {
      headers: { 'User-Agent': 'Mozilla/5.0' },
      signal: AbortSignal.timeout(25000)
    });
    if (res.ok) {
      const data = await res.json();
      if (data.items && data.items.length) {
        console.log(`[Cloud Fallback] Succeeded: ${data.items.length} items returned.`);
        return data;
      }
    }
  } catch (err) {
    console.warn('[Cloud Fallback] Error:', err.message);
  }
  return null;
}

async function handleSearch(req, res) {
  try {
    const { q, fromDate, toDate, max = 1500, fast } = req.query;
    if (!q) return res.status(400).json({ error: 'Query is required' });

    const isFast = fast === '1' || fast === 'true' || fast === 'on';
    const limit = isFast ? Math.min(parseInt(max, 10) || 100, 100) : Math.min(parseInt(max, 10) || 1500, 3000);

    // UNIFIED PIPELINE FOR BOTH FAST AND DEEP MODES
    const queryVariations = expandQuery(q);
    const chunks = generateDateChunks(fromDate, toDate, isFast);

    const endpoints = [];
    for (const qVar of queryVariations) {
      for (const ch of chunks) {
        let fq = qVar;
        if (ch.after) fq += ' after:' + ch.after;
        if (ch.before) fq += ' before:' + ch.before;

        endpoints.push('https://news.google.com/rss/search?q=' + encodeURIComponent(fq) + '&hl=en-GB&gl=GB&ceid=GB:en');
      }
    }

    const uniqueEndpoints = Array.from(new Set(endpoints));

    const responses = await Promise.allSettled(
      uniqueEndpoints.map(u => fetch(u, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
        },
        signal: AbortSignal.timeout(isFast ? 3000 : 4000)
      }).then(async r => {
        if (r.status === 503 || r.status === 429) {
          throw new Error('RATE_LIMITED_' + r.status);
        }
        return r.text();
      }))
    );

    let rateLimitedCount = 0;
    let successfulTexts = [];

    for (const p of responses) {
      if (p.status === 'rejected' && (p.reason?.message?.includes('RATE_LIMITED') || p.reason?.message?.includes('503'))) {
        rateLimitedCount++;
      } else if (p.status === 'fulfilled') {
        if (p.value.includes('<title>Sorry...</title>') || p.value.includes('Our systems have detected unusual traffic')) {
          rateLimitedCount++;
        } else {
          successfulTexts.push(p.value);
        }
      }
    }

    if (rateLimitedCount > 1 || (successfulTexts.length === 0 && uniqueEndpoints.length > 0)) {
      console.warn(`[Rate Limit Detected] Google returned 503 to local IP. Switching to cloud runner...`);
      const cloudResult = await fallbackToCloud(q, fromDate, toDate, max, isFast);
      if (cloudResult && cloudResult.items) {
        return res.json(cloudResult);
      }
    }

    const rawItems = [];
    const seenLinks = new Set();
    const seenTitles = new Set();

    for (const xml of successfulTexts) {
      const matches = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)];
      for (const m of matches) {
        const content = m[1];
        const rawTitle = (content.match(/<title>(.*?)<\/title>/) || [])[1] || '';
        const link = (content.match(/<link>(.*?)<\/link>/) || [])[1] || '';
        const pubDate = (content.match(/<pubDate>(.*?)<\/pubDate>/) || [])[1] || '';
        const sourceMatch = content.match(/<source[^>]*>(.*?)<\/source>/);
        let sourceName = sourceMatch ? sourceMatch[1] : '';

        let title = rawTitle.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');
        const lastDash = title.lastIndexOf(' - ');
        if (lastDash > -1) {
          if (!sourceName) sourceName = title.substring(lastDash + 3).trim();
          title = title.substring(0, lastDash).trim();
        }

        const normTitle = title.toLowerCase().replace(/[^a-z0-9]/g, '');
        if (link && !seenLinks.has(link) && !seenTitles.has(normTitle)) {
          seenLinks.add(link);
          seenTitles.add(normTitle);
          rawItems.push({
            title,
            outlet: sourceName || 'News Source',
            rawUrl: link,
            pubDate
          });
          if (rawItems.length >= limit) break;
        }
      }
      if (rawItems.length >= limit) break;
    }

    if ((rawItems.length < 3 && rateLimitedCount > 0) || rawItems.length === 0) {
      const cloudResult = await fallbackToCloud(q, fromDate, toDate, max, isFast);
      if (cloudResult && cloudResult.items && cloudResult.items.length > rawItems.length) {
        return res.json(cloudResult);
      }
    }

    rawItems.sort((a, b) => {
      const tA = new Date(a.pubDate).getTime() || 0;
      const tB = new Date(b.pubDate).getTime() || 0;
      return tB - tA;
    });

    const startTime = Date.now();
    const MAX_DECODE_MS = isFast ? 1200 : 2500;
    const chunkSize = 40;
    const finalItems = [];

    for (let i = 0; i < rawItems.length; i += chunkSize) {
      const chunk = rawItems.slice(i, i + chunkSize);
      const timeLeft = MAX_DECODE_MS - (Date.now() - startTime);

      if (timeLeft > 400) {
        const decodedUrls = await Promise.all(
          chunk.map(item => decodeFast(item.rawUrl))
        );
        chunk.forEach((item, idx) => {
          finalItems.push({
            title: item.title,
            outlet: item.outlet,
            url: decodedUrls[idx] || item.rawUrl,
            pubDate: item.pubDate
          });
        });
      } else {
        chunk.forEach(item => {
          finalItems.push({
            title: item.title,
            outlet: item.outlet,
            url: item.rawUrl,
            pubDate: item.pubDate
          });
        });
      }
    }

    res.json({ status: 'ok', total: finalItems.length, items: finalItems, mode: isFast ? 'fast' : 'deep' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}


app.get('/api/search', handleSearch);

app.listen(PORT, () => {
  console.log('Article Collector web app is running at http://localhost:' + PORT);
});
