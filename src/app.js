const express = require('express');
const path = require('path');
require('dotenv').config();

const incidentesRoutes = require('./routes/incidentesRoutes');

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, '..', 'public')));

app.use('/api', incidentesRoutes);

const PORT = process.env.PORT || 3000;
if (require.main === module) {
  app.listen(PORT, () => {
    console.log('SentinelaIR ejecutandose en http://localhost:' + PORT);
  });
}

module.exports = app;
