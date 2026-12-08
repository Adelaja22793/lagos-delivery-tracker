export const config = {
  port: Number(process.env.PORT ?? 4000),
  databaseUrl: process.env.DATABASE_URL ?? 'postgres://lagos:lagos@localhost:5432/lagos_tracker',
  // Public URL of the app, used for CORS and the tracking link in SMS text.
  // Render sets RENDER_EXTERNAL_URL automatically.
  clientUrl: process.env.CLIENT_URL ?? process.env.RENDER_EXTERNAL_URL ?? 'http://localhost:5173',
};
