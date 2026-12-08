import express from 'express';
import cors from 'cors';
import { config } from './config.js';
import { api } from './routes/api.js';

export function createApp() {
  const app = express();
  app.use(cors({ origin: config.clientUrl }));
  app.use(express.json());
  app.use('/api', api);

  app.use((req, res) => res.status(404).json({ error: 'Not found' }));
  // Central error handler: HttpError -> its status, anything else -> 500.
  app.use((err, req, res, _next) => {
    const status = err.status ?? 500;
    if (status >= 500) console.error(err);
    res.status(status).json({ error: status >= 500 ? 'Something went wrong' : err.message });
  });
  return app;
}
