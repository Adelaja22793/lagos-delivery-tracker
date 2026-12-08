// globalThis.process guard lets the browser demo import modules that read config.
const env = globalThis.process?.env ?? {};

export const config = {
  port: Number(env.PORT ?? 4000),
  databaseUrl: env.DATABASE_URL ?? 'postgres://lagos:lagos@localhost:5432/lagos_tracker',
  // Public URL of the app, used for CORS and the tracking link in SMS text.
  // Render sets RENDER_EXTERNAL_URL automatically.
  clientUrl: env.CLIENT_URL ?? env.RENDER_EXTERNAL_URL ?? 'http://localhost:5173',
};
