import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import cors from 'cors';
import { config } from './config.js';
import { api } from './routes/api.js';

export function createApp() {
  const app = express();
  app.use(cors({ origin: config.clientUrl }));
  app.use(express.json());
  app.use('/api', api);

  // In production the server also serves the built React app (client/dist),
  // so the site, the API and Socket.IO share one URL.
  const clientDist = path.resolve(import.meta.dirname, '../../client/dist');
  if (fs.existsSync(clientDist)) {
    app.use(express.static(clientDist));
    // Any other GET (e.g. /track/LAG-DEMO42) gets index.html; React Router takes over.
    app.use((req, res, next) => {
      if (req.method !== 'GET' || req.path.startsWith('/api')) return next();
      res.sendFile(path.join(clientDist, 'index.html'));
    });
  }

  app.use((req, res) => res.status(404).json({ error: 'Not found' }));
  // Central error handler: HttpError -> its status, anything else -> 500.
  app.use((err, req, res, _next) => {
    const status = err.status ?? 500;
    if (status >= 500) console.error(err);
    res.status(status).json({ error: status >= 500 ? 'Something went wrong' : err.message });
  });
  return app;
}
