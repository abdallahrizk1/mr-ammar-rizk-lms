import http from 'k6/http';
import { check, sleep, group } from 'k6';
import { Trend, Counter, Rate } from 'k6/metrics';

const pageLatency = new Trend('page_latency_ms', true);
const rpcLatency = new Trend('supabase_rpc_latency_ms', true);
const cacheHitRate = new Rate('edge_cache_hit_rate');
const cacheHitCount = new Counter('edge_cache_hit_count');
const cacheStaleCount = new Counter('edge_cache_stale_count');
const cacheMissCount = new Counter('edge_cache_miss_count');
const rateLimitedCount = new Counter('rate_limited_429_count');
const serverErrorCount = new Counter('server_error_5xx_count');

const BASE_URL = (__ENV.BASE_URL || 'https://ammar-rizk.com').replace(/\/+$/, '');
const SUPABASE_URL = (__ENV.SUPABASE_URL || '').replace(/\/+$/, '');
const SUPABASE_ANON_KEY = __ENV.SUPABASE_ANON_KEY || '';
const TEST_PHONE = (__ENV.TEST_PHONE || '').replace(/\D/g, '');
const TEST_PASSWORD = __ENV.TEST_PASSWORD || '';
const MODE = (__ENV.MODE || 'smoke').toLowerCase();
const DISCARD_BODIES = __ENV.DISCARD_BODIES === '1';
const RPC_ONLY = __ENV.RPC_ONLY === '1';

const STAGE_PROFILES = {
  smoke: [
    { duration: '10s', target: 10 },
    { duration: '15s', target: 10 },
    { duration: '5s', target: 0 },
  ],
  load: [
    { duration: '30s', target: 30 },
    { duration: '45s', target: 80 },
    { duration: '45s', target: 150 },
    { duration: '45s', target: 200 },
    { duration: '20s', target: 0 },
  ],
  stress: [
    { duration: '30s', target: 50 },
    { duration: '45s', target: 150 },
    { duration: '45s', target: 300 },
    { duration: '45s', target: 500 },
    { duration: '30s', target: 0 },
  ],
  spike: [
    { duration: '15s', target: 20 },
    { duration: '10s', target: 250 },
    { duration: '30s', target: 250 },
    { duration: '15s', target: 20 },
    { duration: '10s', target: 0 },
  ],
};

export const options = {
  discardResponseBodies: DISCARD_BODIES,
  stages: STAGE_PROFILES[MODE] || STAGE_PROFILES.smoke,
  thresholds: {
    http_req_failed: [{ threshold: 'rate<0.10', abortOnFail: true, delayAbortEval: '20s' }],
    page_latency_ms: ['p(95)<1500'],
    supabase_rpc_latency_ms: ['p(95)<1500'],
  },
  summaryTrendStats: ['avg', 'min', 'med', 'p(90)', 'p(95)', 'p(99)', 'max'],
};

export function setup() {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY || !TEST_PHONE || !TEST_PASSWORD) {
    console.log('[INFO] Public-pages-only mode (no student credentials passed for Supabase RPCs).');
    return { accessToken: null };
  }

  const virtualEmail = `${TEST_PHONE}@student.platform.local`;
  const authRes = http.post(
    `${SUPABASE_URL}/auth/v1/token?grant_type=password`,
    JSON.stringify({ email: virtualEmail, password: TEST_PASSWORD }),
    {
      headers: {
        apikey: SUPABASE_ANON_KEY,
        'Content-Type': 'application/json',
      },
      responseType: 'text',
      tags: { endpoint: 'setup:auth' },
    }
  );

  if (authRes.status !== 200) {
    console.error(`[WARN] Test student login failed (HTTP ${authRes.status}); continuing with public pages only.`);
    return { accessToken: null };
  }

  const body = authRes.json();
  const accessToken = body && body.access_token ? body.access_token : null;
  if (!accessToken) {
    console.error('[WARN] Login response missing access_token; continuing with public pages only.');
    return { accessToken: null };
  }

  // Bind active single-student session so assert_active_student_session() permits get_student_dashboard_data
  const claimRes = http.post(
    `${SUPABASE_URL}/rest/v1/rpc/claim_student_active_session`,
    '{}',
    {
      headers: {
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      responseType: 'text',
      tags: { endpoint: 'setup:claim_session' },
    }
  );
  if (claimRes.status !== 200) {
    console.error(`[WARN] claim_student_active_session returned HTTP ${claimRes.status}: ${claimRes.body}`);
  } else {
    console.log('[OK] Authenticated & claimed active student session in setup().');
  }
  return { accessToken };
}

export default function (data) {
  if (!RPC_ONLY) {
    group('Public Pages', () => {
      const pages = ['/', '/courses', '/login', '/help'];
      const path = pages[Math.floor(Math.random() * pages.length)];

      const res = http.get(`${BASE_URL}${path}`, {
        headers: {
          'Accept-Encoding': 'br, gzip, deflate',
        },
        tags: { endpoint: path },
        redirects: 2,
      });

      pageLatency.add(res.timings.duration);
      if (res.status === 429) rateLimitedCount.add(1);
      if (res.status >= 500) serverErrorCount.add(1);

      const cacheHeader = (
        res.headers['X-Vinext-Cache'] ||
        res.headers['x-vinext-cache'] ||
        res.headers['Cf-Cache-Status'] ||
        res.headers['cf-cache-status'] ||
        ''
      ).toUpperCase();

      if (cacheHeader) {
        const isServedFromCache = cacheHeader === 'HIT' || cacheHeader === 'STALE';
        cacheHitRate.add(isServedFromCache);
        if (cacheHeader === 'HIT') cacheHitCount.add(1);
        else if (cacheHeader === 'STALE') cacheStaleCount.add(1);
        else cacheMissCount.add(1);
      }

      check(res, {
        'page status is 200': (r) => r.status === 200,
      });
    });
  }

  if (data && data.accessToken) {
    group('Student Supabase RPCs', () => {
      const rpcName =
        Math.random() < 0.6 ? 'get_student_dashboard_data' : 'get_student_courses_catalog';

      const res = http.post(`${SUPABASE_URL}/rest/v1/rpc/${rpcName}`, '{}', {
        headers: {
          apikey: SUPABASE_ANON_KEY,
          Authorization: `Bearer ${data.accessToken}`,
          'Content-Type': 'application/json',
        },
        tags: { endpoint: `rpc:${rpcName}` },
      });

      rpcLatency.add(res.timings.duration);
      if (res.status === 429) rateLimitedCount.add(1);
      if (res.status >= 500) serverErrorCount.add(1);

      check(res, {
        'rpc status is 200': (r) => r.status === 200,
      });
    });
  }

  sleep(1 + Math.random() * 2);
}

function fmt(num, digits = 1) {
  return typeof num === 'number' && !Number.isNaN(num) ? num.toFixed(digits) : 'N/A';
}

export function handleSummary(data) {
  const reqs = data.metrics.http_reqs ? data.metrics.http_reqs.values : {};
  const failed = data.metrics.http_req_failed ? data.metrics.http_req_failed.values : {};
  const page = data.metrics.page_latency_ms ? data.metrics.page_latency_ms.values : {};
  const rpc = data.metrics.supabase_rpc_latency_ms ? data.metrics.supabase_rpc_latency_ms.values : {};
  const vusMax = data.metrics.vus_max ? data.metrics.vus_max.values.max : 0;
  const r429 = data.metrics.rate_limited_429_count ? data.metrics.rate_limited_429_count.values.count : 0;
  const r5xx = data.metrics.server_error_5xx_count ? data.metrics.server_error_5xx_count.values.count : 0;
  const cacheVal = data.metrics.edge_cache_hit_rate ? data.metrics.edge_cache_hit_rate.values.rate : null;
  const cHit = data.metrics.edge_cache_hit_count ? data.metrics.edge_cache_hit_count.values.count : 0;
  const cStale = data.metrics.edge_cache_stale_count ? data.metrics.edge_cache_stale_count.values.count : 0;
  const cMiss = data.metrics.edge_cache_miss_count ? data.metrics.edge_cache_miss_count.values.count : 0;

  const rps = reqs.rate || 0;
  const failPct = (failed.rate || 0) * 100;
  const estActiveLow = Math.round(rps * 5);
  const estActiveHigh = Math.round(rps * 12);

  const waiting = data.metrics.http_req_waiting ? data.metrics.http_req_waiting.values : {};
  const lines = [
    '',
    '==============================================================',
    `  LOAD TEST SUMMARY | MODE: ${MODE.toUpperCase()} | TARGET: ${RPC_ONLY ? SUPABASE_URL : BASE_URL}${DISCARD_BODIES ? ' | DISCARD_BODIES=1' : ''}${RPC_ONLY ? ' | RPC_ONLY=1' : ''}`,
    '==============================================================',
    `  Max Concurrent VUs      : ${vusMax}`,
    `  Total Requests          : ${reqs.count || 0}`,
    `  Throughput (RPS)        : ${fmt(rps, 2)} req/s`,
    `  Est. Active Students    : ~${estActiveLow} - ${estActiveHigh} browsing concurrently`,
    `  Error Rate              : ${fmt(failPct, 2)}% (429: ${r429} | 5xx: ${r5xx})`,
    `  Server TTFB (med/avg/p95): ${fmt(waiting.med)}ms / ${fmt(waiting.avg)}ms / ${fmt(waiting['p(95)'])}ms`,
    page.max > 0
      ? `  Pages Latency (avg/p95) : ${fmt(page.avg)}ms / ${fmt(page['p(95)'])}ms (max: ${fmt(page.max)}ms)`
      : '  Pages Latency           : Skipped (RPC_ONLY=1 run)',
    rpc.max > 0
      ? `  Supabase RPC (avg/p95)  : ${fmt(rpc.avg)}ms / ${fmt(rpc['p(95)'])}ms (max: ${fmt(rpc.max)}ms)`
      : '  Supabase RPC            : Skipped (public-pages-only run)',
    cacheVal !== null
      ? `  Edge Cache Hit Rate     : ${fmt(cacheVal * 100, 1)}% (HIT: ${cHit} | STALE: ${cStale} | MISS: ${cMiss})`
      : '  Edge Cache Hit Rate     : No X-Vinext-Cache / Cf-Cache-Status header seen',
    '==============================================================',
    '',
  ];

  const outputs = { stdout: lines.join('\n') };
  if (__ENV.REPORT_PATH) {
    outputs[__ENV.REPORT_PATH] = JSON.stringify(data, null, 2);
  }
  return outputs;
}
