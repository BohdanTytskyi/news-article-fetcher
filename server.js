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

async function decodeWithTimeout(url, ms = 2000) {
  if (!url || !url.includes('news.google.com')) return url;
  return Promise.race([
    decoder.decode(url).then(r => (r && r.status && r.decoded_url) ? r.decoded_url : url).catch(() => url),
    new Promise(resolve => setTimeout(() => resolve(url), ms))
  ]);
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

function isTodayOrFuture(dateStr) {
  if (!dateStr) return true;
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const todayStr = y + '-' + m + '-' + d;
  return dateStr >= todayStr;
}

function expandQuery(q) {
  const variations = new Set();
  const raw = q.trim();
  variations.add(raw);

  const clean = raw.replace(/\b(and|the|or|in|of|for)\b/gi, ' ').replace(/\s+/g, ' ').trim();
  if (clean && clean.toLowerCase() !== raw.toLowerCase()) {
    variations.add(clean);
  }

  // If query had multiple phrases separated by 'and', extract core 2-term sub-phrases
  const parts = raw.split(/\band\b/i).map(s => s.trim()).filter(Boolean);
  if (parts.length >= 3) {
    variations.add((parts[0] + ' ' + parts[1]).trim());
    variations.add((parts[1] + ' ' + parts[2]).trim());
  }

  // UK / US spelling variations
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
    const { q, fromDate, toDate, max = 150 } = req.query;
    if (!q) return res.status(400).json({ error: 'Query is required' });

    const queryVariations = expandQuery(q);
    const limit = Math.min(parseInt(max, 10) || 150, 250);

    // If toDate is today or future or empty, DO NOT pass before: operator so Google delivers live up-to-the-minute news
    const isPastArchive = toDate && !isTodayOrFuture(toDate);
    const googleBeforeDate = isPastArchive ? getNextDay(toDate) : '';

    const endpoints = [];
    for (const qVar of queryVariations) {
      let fullQuery = qVar;
      if (fromDate) fullQuery += ' after:' + fromDate;
      if (googleBeforeDate) fullQuery += ' before:' + googleBeforeDate;

      endpoints.push('https://news.google.com/rss/search?q=' + encodeURIComponent(fullQuery));
      endpoints.push('https://news.google.com/rss/search?q=' + encodeURIComponent(fullQuery) + '&hl=en-GB&gl=GB&ceid=GB:en');
    }

    const responses = await Promise.allSettled(
      endpoints.map(u => fetch(u, {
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

    // Sort by publication date (newest first) before decoding so the freshest news is guaranteed
    rawItems.sort((a, b) => {
      const tA = new Date(a.pubDate).getTime() || 0;
      const tB = new Date(b.pubDate).getTime() || 0;
      return tB - tA;
    });

    const chunkSize = 10;
    const finalItems = [];
    for (let i = 0; i < rawItems.length; i += chunkSize) {
      const chunk = rawItems.slice(i, i + chunkSize);
      const decodedUrls = await Promise.all(
        chunk.map(item => decodeWithTimeout(item.rawUrl, 2000))
      );
      chunk.forEach((item, idx) => {
        finalItems.push({
          title: item.title,
          outlet: item.outlet,
          url: decodedUrls[idx] || item.rawUrl,
          pubDate: item.pubDate
        });
      });
    }

    res.json({ status: 'ok', total: finalItems.length, items: finalItems });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.listen(PORT, () => {
  console.log('Article Collector web app is running at http://localhost:' + PORT);
});
