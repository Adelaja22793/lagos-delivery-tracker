export const config = {
  port: Number(process.env.PORT ?? 4000),
  databaseUrl: process.env.DATABASE_URL ?? 'postgres://lagos:lagos@localhost:5432/lagos_tracker',
  clientUrl: process.env.CLIENT_URL ?? 'http://localhost:5173',
};
