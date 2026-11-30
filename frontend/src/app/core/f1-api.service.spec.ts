import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ApolloTestingModule } from 'apollo-angular/testing';
import { F1ApiService } from './f1-api.service';

describe('F1ApiService', () => {
  let service: F1ApiService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [ApolloTestingModule],
      providers: [F1ApiService, provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(F1ApiService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('stores JWT credentials on demo auth and attaches CSV export URL', async () => {
    const promise = service.ensureDemoAuth();
    const req = httpMock.expectOne('/api/v1/auth/demo-token');
    expect(req.request.method).toBe('POST');
    req.flush({ token: 'jwt-123', username: 'race-engineer', role: 'ENGINEER', expiresInSeconds: 14400 });

    const res = await promise;
    expect(res.username).toBe('race-engineer');
    expect(service.demoToken()).toBe('jwt-123');
    expect(service.exportCsvUrl(9472, 18)).toBe('/api/v1/export/timing.csv?sessionKey=9472&lap=18');
  });

  it('forwards X-OpenRouter-Key header when invoking adviseRaceEngineer', async () => {
    service.setOpenRouterConfig('sk-or-demo-key', 'google/gemma-3-27b-it:free');
    const promise = service.adviseRaceEngineer({
      mode: 'telemetry',
      session_key: 9472,
      driver_a: 1,
      driver_b: 16,
      lap_number: 5,
      question: 'Apex speed loss?',
    });
    const req = httpMock.expectOne('/api/v1/ai/race-engineer');
    expect(req.request.method).toBe('POST');
    expect(req.request.headers.get('X-OpenRouter-Key')).toBe('sk-or-demo-key');
    expect(req.request.body.byok_model).toBe('google/gemma-3-27b-it:free');
    req.flush({
      mode: 'telemetry',
      radio_call: 'PIT-WALL // VER vs LEC L5',
      headline: 'LEC edges Turn 10 apex',
      analysis: 'Telemetry trace summary.',
      key_metrics: ['Delta +0.18s'],
      action_cue: 'Brake 4m later into Turn 1.',
      source: 'heuristic-telemetry-analyzer',
      compute_ms: 1.5,
    });
    const out = await promise;
    expect(out.radio_call).toContain('VER vs LEC');
  });
});
