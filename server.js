const express = require('express');
const cors = require('cors');
const path = require('path');
const handleSearch = require('./api/search');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));
app.use(express.static(path.join(__dirname)));

app.get('/api/search', handleSearch);
app.post('/api/search', handleSearch);

app.listen(PORT, () => {
  console.log('Article Collector web app is running at http://localhost:' + PORT);
});
