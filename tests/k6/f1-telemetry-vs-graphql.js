import http from 'k6/http';
import { check, sleep } from 'k6';
import { Trend } from 'k6/metrics';

const BASE = __ENV.BASE_URL || 'http://host.docker.internal:8080';

const timingLatency = new Trend('rest_timing_replay_ms');
const graphqlBatchLatency = new Trend('graphql_sessions_batch_ms');
const telemetryLatency = new Trend('telemetry_alignment_ms');
const strategySimLatency = new Trend('strategy_simulation_ms');
const aiEngineerLatency = new Trend('ai_race_engineer_ms');

export const options = {
  vus: 8,
  duration: '15s',
  thresholds: {
    http_req_failed: ['rate<0.02'],
    http_req_duration: ['p(95)<250'],
  },
};

export default function () {
  const lap = 1 + (__ITER % 55);
  const timingRes = http.get(`${BASE}/api/v1/sessions/9472/timing?lap=${lap}`);
  timingLatency.add(timingRes.timings.duration);
  check(timingRes, { 'REST /timing 200': (r) => r.status === 200 });

  const gqlPayload = JSON.stringify({
    query: `{
      sessions {
        sessionKey
        circuitShortName
        drivers {
          driverNumber
          nameAcronym
        }
      }
    }`,
  });
  const gqlRes = http.post(`${BASE}/graphql`, gqlPayload, {
    headers: { 'Content-Type': 'application/json' },
  });
  graphqlBatchLatency.add(gqlRes.timings.duration);
  check(gqlRes, { 'GraphQL sessions 200': (r) => r.status === 200 });

  // Respect compute endpoint bucket (30/min) by executing telemetry & strategy on VU 1
  if (__VU === 1 && __ITER < 12) {
    const telRes = http.get(`${BASE}/api/v1/sessions/9472/telemetry?driverA=1&driverB=16&lap=5`);
    telemetryLatency.add(telRes.timings.duration);
    check(telRes, { 'Telemetry /telemetry 200': (r) => r.status === 200 });

    const simPayload = JSON.stringify({
      session_key: 9472,
      driver_number: 1,
      total_laps: 57,
      base_lap_sec: 95.2,
      pit_loss_sec: 22.8,
      fuel_burn_gain_per_lap: 0.055,
      stints: [
        { compound: 'SOFT', laps: 17 },
        { compound: 'HARD', laps: 20 },
        { compound: 'SOFT', laps: 20 },
      ],
    });
    const simRes = http.post(`${BASE}/api/v1/strategy/simulate`, simPayload, {
      headers: { 'Content-Type': 'application/json' },
    });
    strategySimLatency.add(simRes.timings.duration);
    check(simRes, { 'Strategy /simulate 200': (r) => r.status === 200 });

    const aiPayload = JSON.stringify({
      mode: 'telemetry',
      session_key: 9472,
      driver_a: 1,
      driver_b: 16,
      lap_number: 5,
      question: 'Apex speed delta benchmark',
    });
    const aiRes = http.post(`${BASE}/api/v1/ai/race-engineer`, aiPayload, {
      headers: { 'Content-Type': 'application/json' },
    });
    aiEngineerLatency.add(aiRes.timings.duration);
    check(aiRes, { 'AI Race Engineer 200': (r) => r.status === 200 });
  }

  sleep(0.3);
}
