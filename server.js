const express = require('express');
const cors = require('cors');
const path = require('path');
const { GoogleDecoder } = require('google-news-url-decoder');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname)));

const decoder = new GoogleDecoder();

// Optional backend search endpoint with full URL decoding
app.get('/api/search', async (req, res) => {
  try {
    const { q, fromDate, toDate, hl = 'en-GB', gl = 'GB', ceid = 'GB:en', max = 20 } = req.query;
    if (!q) return res.status(400).json({ error: 'Query is required' });

    let fullQuery = q;
    if (fromDate) fullQuery += ` after:${fromDate}`;
    if (toDate) fullQuery += ` before:${toDate}`;

    const rssUrl = `https://news.google.com/rss/search?q=${encodeURIComponent(fullQuery)}&hl=${hl}&gl=${gl}&ceid=${ceid}`;
    const rssRes = await fetch(rssUrl);
    const xml = await rssRes.text();

    const itemMatches = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].slice(0, parseInt(max, 10) || 20);
    const results = [];

    for (const match of itemMatches) {
      const content = match[1];
      const rawTitle = (content.match(/<title>(.*?)<\/title>/) || [])[1] || '';
      const link = (content.match(/<link>(.*?)<\/link>/) || [])[1] || '';
      const pubDate = (content.match(/<pubDate>(.*?)<\/pubDate>/) || [])[1] || '';
      const sourceMatch = content.match(/<source[^>]*>(.*?)<\/source>/);
      let sourceName = sourceMatch ? sourceMatch[1] : '';

      let title = rawTitle;
      const lastDash = title.lastIndexOf(' - ');
      if (lastDash > -1) {
        if (!sourceName) sourceName = title.substring(lastDash + 3).trim();
        title = title.substring(0, lastDash).trim();
      }

      let directUrl = link;
      try {
        const decoded = await decoder.decode(link);
        if (decoded && decoded.status && decoded.decoded_url) {
          directUrl = decoded.decoded_url;
        }
      } catch (e) {
        // keep redirect link
      }

      results.push({
        title,
        outlet: sourceName || 'News Source',
        url: directUrl,
        pubDate
      });
    }

    res.json({ status: 'ok', items: results });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.listen(PORT, () => {
  console.log(`Article Collector web app is running at http://localhost:${PORT}`);
});
