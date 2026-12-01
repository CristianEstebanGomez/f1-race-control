import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { Apollo, gql } from 'apollo-angular';
import { firstValueFrom } from 'rxjs';
import {
  DemoTokenResponse,
  DriverInfo,
  PlannedStintInput,
  RaceControlEvent,
  RaceEngineerInput,
  RaceEngineerResponse,
  SavedStrategyView,
  SessionSummary,
  SessionSyncResponse,
  StewardNoteView,
  StintsResponse,
  StrategySimulationInput,
  StrategySimulationResponse,
  TelemetryOverlayResponse,
  TimingSnapshotResponse,
  TrackGeometry,
  WeatherPoint,
} from './models';

const SESSIONS_GQL = gql`
  query SessionsOverview {
    sessions {
      sessionKey
      circuitShortName
      countryName
      totalLaps
      trackLengthM
      winnerAcronym
      drivers {
        driverNumber
        nameAcronym
        teamColour
      }
    }
  }
`;

@Injectable({ providedIn: 'root' })
export class F1ApiService {
  private readonly http = inject(HttpClient);
  private readonly apollo = inject(Apollo);

  readonly demoToken = signal<string | null>(null);
  readonly openRouterKey = signal<string>('');
  readonly openRouterModel = signal<string>('openrouter/free');

  setOpenRouterConfig(key: string, model: string): void {
    this.openRouterKey.set(key.trim());
    if (model.trim()) {
      this.openRouterModel.set(model.trim());
    }
  }
  readonly demoUsername = signal<string | null>(null);

  private authHeaders(): HttpHeaders {
    const tok = this.demoToken();
    return tok ? new HttpHeaders({ Authorization: `Bearer ${tok}` }) : new HttpHeaders();
  }

  async ensureDemoAuth(): Promise<DemoTokenResponse> {
    const res = await firstValueFrom(this.http.post<DemoTokenResponse>('/api/v1/auth/demo-token', {}));
    this.demoToken.set(res.token);
    this.demoUsername.set(res.username);
    return res;
  }

  async listSessions(): Promise<SessionSummary[]> {
    return firstValueFrom(this.http.get<SessionSummary[]>('/api/v1/sessions'));
  }

  async getDrivers(sessionKey: number): Promise<DriverInfo[]> {
    return firstValueFrom(this.http.get<DriverInfo[]>(`/api/v1/sessions/${sessionKey}/drivers`));
  }

  async getTrack(sessionKey: number): Promise<TrackGeometry> {
    return firstValueFrom(this.http.get<TrackGeometry>(`/api/v1/sessions/${sessionKey}/track`));
  }

  async getTiming(sessionKey: number, lap: number): Promise<TimingSnapshotResponse> {
    return firstValueFrom(this.http.get<TimingSnapshotResponse>(`/api/v1/sessions/${sessionKey}/timing?lap=${lap}`));
  }

  async getTelemetry(
    sessionKey: number,
    driverA: number,
    driverB: number,
    lap: number,
  ): Promise<TelemetryOverlayResponse> {
    return firstValueFrom(
      this.http.get<TelemetryOverlayResponse>(
        `/api/v1/sessions/${sessionKey}/telemetry?driverA=${driverA}&driverB=${driverB}&lap=${lap}`,
      ),
    );
  }

  async getStints(sessionKey: number): Promise<StintsResponse> {
    return firstValueFrom(this.http.get<StintsResponse>(`/api/v1/sessions/${sessionKey}/stints`));
  }

  async getRaceControl(sessionKey: number): Promise<RaceControlEvent[]> {
    return firstValueFrom(this.http.get<RaceControlEvent[]>(`/api/v1/sessions/${sessionKey}/race-control`));
  }

  async getWeather(sessionKey: number): Promise<WeatherPoint[]> {
    return firstValueFrom(this.http.get<WeatherPoint[]>(`/api/v1/sessions/${sessionKey}/weather`));
  }

  async simulateStrategy(input: StrategySimulationInput): Promise<StrategySimulationResponse> {
    return firstValueFrom(this.http.post<StrategySimulationResponse>('/api/v1/strategy/simulate', input));
  }

  async listSavedStrategies(sessionKey?: number): Promise<SavedStrategyView[]> {
    const qs = sessionKey ? `?sessionKey=${sessionKey}` : '';
    return firstValueFrom(this.http.get<SavedStrategyView[]>(`/api/v1/strategies${qs}`));
  }

  async saveStrategy(payload: {
    sessionKey: number;
    driverNumber: number;
    title: string;
    stintPlanJson: string;
    totalRaceTimeSec: number;
    undercutDeltaSec: number;
    notes: string;
  }): Promise<SavedStrategyView> {
    return firstValueFrom(
      this.http.post<SavedStrategyView>('/api/v1/strategies', payload, { headers: this.authHeaders() }),
    );
  }

  async deleteStrategy(id: number): Promise<void> {
    await firstValueFrom(this.http.delete(`/api/v1/strategies/${id}`, { headers: this.authHeaders() }));
  }

  async listStewardNotes(sessionKey: number): Promise<StewardNoteView[]> {
    return firstValueFrom(this.http.get<StewardNoteView[]>(`/api/v1/steward-notes?sessionKey=${sessionKey}`));
  }

  async createStewardNote(payload: {
    sessionKey: number;
    lapNumber: number;
    category: string;
    summary: string;
  }): Promise<StewardNoteView> {
    return firstValueFrom(
      this.http.post<StewardNoteView>('/api/v1/steward-notes', payload, { headers: this.authHeaders() }),
    );
  }

  async syncSession(sessionKey: number): Promise<SessionSyncResponse> {
    return firstValueFrom(this.http.post<SessionSyncResponse>(`/api/v1/ingest/session/${sessionKey}`, {}));
  }

  async fetchGraphqlOverview(): Promise<unknown> {
    return firstValueFrom(this.apollo.query({ query: SESSIONS_GQL, fetchPolicy: 'network-only' }));
  }

  openReplayStream(
    sessionKey: number,
    startLap: number,
    speed: number,
    onFrame: (snap: TimingSnapshotResponse) => void,
    onDone: () => void,
  ): EventSource {
    const es = new EventSource(`/api/v1/sessions/${sessionKey}/stream?startLap=${startLap}&speed=${speed}`);
    es.addEventListener('lap-timing', (ev: MessageEvent<string>) => {
      try {
        onFrame(JSON.parse(ev.data) as TimingSnapshotResponse);
      } catch {
        // Skip malformed SSE packet
      }
    });
    es.onerror = () => {
      es.close();
      onDone();
    };
    return es;
  }

  exportCsvUrl(sessionKey: number, lap: number): string {
    return `/api/v1/export/timing.csv?sessionKey=${sessionKey}&lap=${lap}`;
  }

  async adviseRaceEngineer(input: RaceEngineerInput): Promise<RaceEngineerResponse> {
    let headers = new HttpHeaders();
    const key = this.openRouterKey().trim();
    if (key && input.question?.trim()) {
      headers = headers.set('X-OpenRouter-Key', key);
    }
    const payload: RaceEngineerInput = {
      ...input,
      byok_model: input.byok_model || this.openRouterModel(),
    };
    return firstValueFrom(
      this.http.post<RaceEngineerResponse>('/api/v1/ai/race-engineer', payload, { headers }),
    );
  }
}
