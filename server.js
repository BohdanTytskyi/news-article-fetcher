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
    new Promise(resolve => setTimeout(() => resolve(url), 600))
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

function generateDateChunks(fromDate, toDate) {
  const now = new Date();
  const todayIso = formatDateToIso(now);
  const twoDaysAgo = new Date();
  twoDaysAgo.setDate(twoDaysAgo.getDate() - 2);
  const twoDaysAgoIso = formatDateToIso(twoDaysAgo);

  const chunks = [];
  // 1. LIVE SLICE: ALWAYS include last 48h without 'before' so today's news is 100% captured
  chunks.push({ after: twoDaysAgoIso, before: '' });

  if (fromDate) {
    const start = new Date(fromDate + 'T00:00:00');
    const effectiveTo = toDate && toDate <= todayIso ? toDate : todayIso;
    const end = new Date(effectiveTo + 'T00:00:00');
    const diffDays = Math.max(1, Math.round((end - start) / (1000 * 60 * 60 * 24)));

    if (diffDays <= 45) {
      let cur = new Date(start);
      while (cur <= end) {
        const curIso = formatDateToIso(cur);
        if (curIso === todayIso) {
          chunks.push({ after: curIso, before: '' });
        } else {
          chunks.push({ after: curIso, before: getNextDay(curIso) });
        }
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
        if (curIso === todayIso) {
          chunks.push({ after: curIso, before: '' });
        } else {
          chunks.push({ after: curIso, before: getNextDay(curIso) });
        }
        recCur.setDate(recCur.getDate() + 1);
      }
    }
  } else {
    for (let i = 0; i < 14; i++) {
      const d = new Date(); d.setDate(d.getDate() - i);
      const dIso = formatDateToIso(d);
      if (i === 0) {
        chunks.push({ after: dIso, before: '' });
      } else {
        chunks.push({ after: dIso, before: getNextDay(dIso) });
      }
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
  const variations = new Set();
  const raw = q.trim();
  variations.add(raw);

  const clean = raw.replace(/\b(and|the|or|in|of|for)\b/gi, ' ').replace(/\s+/g, ' ').trim();
  if (clean && clean.toLowerCase() !== raw.toLowerCase()) {
    variations.add(clean);
  }

  // Key sub-phrase splitting (e.g. "Scotland and data centres and moratorium" -> "Scotland data centres" & "data centres moratorium")
  const parts = raw.split(/\band\b/i).map(s => s.trim()).filter(Boolean);
  if (parts.length >= 3) {
    variations.add((parts[0] + ' ' + parts[1]).trim());
    variations.add((parts[1] + ' ' + parts[2]).trim());
  }

  const current = Array.from(variations);
  for (const item of current) {
    if (item.toLowerCase().includes('centres')) {
      variations.add(item.replace(/centres/gi, 'centers'));
    } else if (item.toLowerCase().includes('centers')) {
      variations.add(item.replace(/centers/gi, 'centres'));
    }
  }

  return Array.from(variations);
}

// Fallback to Vercel cloud if local residential IP is blocked by Google (503)
async function fallbackToCloud(q, fromDate, toDate, max) {
  try {
    const params = new URLSearchParams({ q, max: String(max || 1500) });
    if (fromDate) params.append('fromDate', fromDate);
    if (toDate) params.append('toDate', toDate);

    console.log(`[Cloud Fallback] Fetching "${q}" via cloud runner...`);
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
    const { q, fromDate, toDate, max = 1500 } = req.query;
    if (!q) return res.status(400).json({ error: 'Query is required' });

    const queryVariations = expandQuery(q);
    const chunks = generateDateChunks(fromDate, toDate);
    const limit = Math.min(parseInt(max, 10) || 1500, 3000);

    const endpoints = [];
    for (const qVar of queryVariations) {
      for (const ch of chunks) {
        let fq = qVar;
        if (ch.after) fq += ' after:' + ch.after;
        if (ch.before) fq += ' before:' + ch.before;

        endpoints.push('https://news.google.com/rss/search?q=' + encodeURIComponent(fq));
        endpoints.push('https://news.google.com/rss/search?q=' + encodeURIComponent(fq) + '&hl=en-GB&gl=GB&ceid=GB:en');
      }
    }

    const uniqueEndpoints = Array.from(new Set(endpoints));

    const responses = await Promise.allSettled(
      uniqueEndpoints.map(u => fetch(u, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
        },
        signal: AbortSignal.timeout(4000)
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

    if (rateLimitedCount > 2 || (successfulTexts.length === 0 && uniqueEndpoints.length > 0)) {
      console.warn(`[Rate Limit Detected] Google returned 503 to local IP (${rateLimitedCount} blocked). Switching to cloud runner...`);
      const cloudResult = await fallbackToCloud(q, fromDate, toDate, max);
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

    if ((rawItems.length < 5 && rateLimitedCount > 0) || rawItems.length === 0) {
      const cloudResult = await fallbackToCloud(q, fromDate, toDate, max);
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
    const MAX_DECODE_MS = 4000;
    const chunkSize = 40;
    const finalItems = [];

    for (let i = 0; i < rawItems.length; i += chunkSize) {
      const chunk = rawItems.slice(i, i + chunkSize);
      const timeLeft = MAX_DECODE_MS - (Date.now() - startTime);

      if (timeLeft > 500) {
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

    res.json({ status: 'ok', total: finalItems.length, items: finalItems });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}


app.get('/api/search', handleSearch);

app.listen(PORT, () => {
  console.log('Article Collector web app is running at http://localhost:' + PORT);
});
