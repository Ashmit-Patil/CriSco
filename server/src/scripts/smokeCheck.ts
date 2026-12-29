const targetUrl = process.argv[2] || process.env.HEALTH_CHECK_URL || 'http://127.0.0.1:4000';
const maxAttempts = Number(process.env.SMOKE_MAX_ATTEMPTS || 5);

async function runSmokeCheck() {
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const healthRes = await fetch(`${targetUrl.replace(/\/$/, '')}/health`, {
        headers: { 'Accept-Encoding': 'br, gzip' },
        signal: AbortSignal.timeout(8000),
      });
      if (!healthRes.ok) {
        throw new Error(`/health returned ${healthRes.status}`);
      }
      const health = (await healthRes.json()) as any;
      if (health.status !== 'ok') {
        throw new Error(`Unexpected health status: ${health.status}`);
      }

      const matchesRes = await fetch(`${targetUrl.replace(/\/$/, '')}/api/matches?page=1&limit=5`, {
        headers: { 'Accept-Encoding': 'br, gzip' },
        signal: AbortSignal.timeout(8000),
      });
      if (!matchesRes.ok) {
        throw new Error(`/api/matches returned ${matchesRes.status}`);
      }
      console.log('[SmokeCheck] Passed:', JSON.stringify({ attempt, health }));
      process.exit(0);
    } catch (err: any) {
      console.warn(`[SmokeCheck] Attempt ${attempt}/${maxAttempts} failed:`, err?.message || err);
      if (attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, 3000));
      }
    }
  }
  console.error('[SmokeCheck] All attempts failed — deployment unhealthy.');
  process.exit(1);
}

void runSmokeCheck();
