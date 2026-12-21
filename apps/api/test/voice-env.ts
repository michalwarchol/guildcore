// Imported before AppModule, which reads the environment when it loads. A
// separate Redis database keeps a running dev server's sweep, which only knows
// the real LiveKit, away from the rooms these tests make up.
const redisUrl = new URL(process.env.REDIS_URL ?? 'redis://localhost:6379');
redisUrl.pathname = '/1';
process.env.REDIS_URL = redisUrl.toString();
process.env.LIVEKIT_URL = 'ws://livekit.test';
process.env.LIVEKIT_API_KEY = 'devkey';
process.env.LIVEKIT_API_SECRET = 'secret';
