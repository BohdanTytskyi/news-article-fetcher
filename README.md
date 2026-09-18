# Article Link Collector 📰🔗

A web application designed to search news articles by specific topics and date ranges, automatically producing clean, formatted article links for clients and documentation.

## Client Format Produced

```text
**28 October 2025**
[The Scotsman](https://...) – Why AI data centres are a huge threat to our countryside
```

- **Date (bold)**
- **`[Publisher / Newspaper Name](URL) – Title of article`**
- Includes **1-Click "Copy for Word / Google Docs"** with active, clickable blue hyperlinks and bold dates.
- Includes **1-Click "Copy Markdown"** and **"Save .txt"**.

---

## 🚀 How to Host on GitHub Pages (Free & No Server Needed)

You can host this site for free in 1 minute on GitHub:

1. Create a new repository on [GitHub](https://github.com/new) (e.g., `article-link-collector`).
2. In this folder (`D:\Projects\news-article-fetcher`), run in Git Bash / Terminal:
   ```bash
   git init
   git add .
   git commit -m "Initial commit"
   git branch -M main
   git remote add origin https://github.com/<YOUR-USERNAME>/<YOUR-REPO-NAME>.git
   git push -u origin main
   ```
3. Go to your GitHub repository -> **Settings** -> **Pages** (in the left sidebar).
4. Under **Build and deployment**:
   - Source: **Deploy from a branch**
   - Branch: **main** / **(root)**
   - Click **Save**.
5. Done! Your website will be live at:
   `https://<YOUR-USERNAME>.github.io/<YOUR-REPO-NAME>/`

---

## 💻 How to Test Locally Right Now

You don't even need to install anything or run terminal commands:
- Simply double-click **`index.html`** in this folder to open it in Chrome or Edge!
- Or run `npm start` if you prefer a local Node.js server at `http://localhost:3000`.

---

## ✨ Key Features
- **Multi-query search**: Paste multiple topics (one per line) to run combined searches (e.g., *AI eh Naw*, *APRS and Data Centres*, *Scotland and data centres and moratorium*).
- **Date Range filters**: Filter from date to date with 1-click presets (Last 7d, Last 30d, 2025, 2025-Now).
- **Deduplication**: Automatically removes duplicate articles found across multiple queries.
- **Interactive removal**: Click ✕ on any article in the Cards tab to remove it before copying.
- **Rich Text Copy**: Copies standard HTML clipboard format with live clickable hyperlinks directly into Microsoft Word, Google Docs, Apple Pages, Outlook, Slack.
