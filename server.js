const express = require('express');
const cors = require('cors');
const path = require('path');
const { GoogleDecoder } = require('google-news-url-decoder');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));
app.use(express.static(path.join(__dirname)));

const decoder = new GoogleDecoder();

async function decodeFast(url) {
  if (!url || !url.includes('news.google.com')) return url;
  return Promise.race([
    decoder.decode(url).then(r => (r && r.status && r.decoded_url) ? r.decoded_url : url).catch(() => url),
    new Promise(resolve => setTimeout(() => resolve(url), 800))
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
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      return y + '-' + m + '-' + day;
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
  // 1. Fresh slice (last 48h to now) - ALWAYS included so today & yesterday are never pushed out
  chunks.push({ after: twoDaysAgoIso, before: '' });

  // 2. Historical range chunks
  if (fromDate) {
    const start = new Date(fromDate + 'T00:00:00');
    const end = toDate ? new Date(toDate + 'T00:00:00') : now;
    const diffDays = Math.max(1, Math.round((end - start) / (1000 * 60 * 60 * 24)));

    let step = 7;
    if (diffDays <= 7) step = 7;
    else if (diffDays <= 45) step = 10;
    else step = 30;

    let cur = new Date(start);
    while (cur < end) {
      const s = formatDateToIso(cur);
      cur.setDate(cur.getDate() + step);
      const isLast = cur >= end;
      const e = isLast ? (toDate >= todayIso ? '' : getNextDay(toDate)) : formatDateToIso(cur);
      chunks.push({ after: s, before: e });
    }
  } else {
    // All Time: chunked back into time periods
    const d30 = new Date(); d30.setDate(d30.getDate() - 30);
    const d180 = new Date(); d180.setDate(d180.getDate() - 180);
    const d365 = new Date(); d365.setDate(d365.getDate() - 365);
    chunks.push({ after: formatDateToIso(d30), before: twoDaysAgoIso });
    chunks.push({ after: formatDateToIso(d180), before: formatDateToIso(d30) });
    chunks.push({ after: formatDateToIso(d365), before: formatDateToIso(d180) });
    chunks.push({ after: '', before: formatDateToIso(d365) });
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

app.get('/api/search', async (req, res) => {
  try {
    const { q, fromDate, toDate, max = 500 } = req.query;
    if (!q) return res.status(400).json({ error: 'Query is required' });

    const queryVariations = expandQuery(q);
    const chunks = generateDateChunks(fromDate, toDate);
    const limit = Math.min(parseInt(max, 10) || 500, 1000);

    const endpoints = [];

    // Query each chunk for each variation across global and UK editions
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
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36'
        }
      }).then(r => r.text()))
    );

    const rawItems = [];
    const seenLinks = new Set();
    const seenTitles = new Set();

    for (const p of responses) {
      if (p.status !== 'fulfilled') continue;
      const xml = p.value;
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

    rawItems.sort((a, b) => {
      const tA = new Date(a.pubDate).getTime() || 0;
      const tB = new Date(b.pubDate).getTime() || 0;
      return tB - tA;
    });

    const startTime = Date.now();
    const MAX_DECODE_MS = 6500;
    const chunkSize = 30;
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
});

app.listen(PORT, () => {
  console.log('Article Collector web app is running at http://localhost:' + PORT);
});
