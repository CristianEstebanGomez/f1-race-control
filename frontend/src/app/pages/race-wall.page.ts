import { RouterLink } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { CommonModule } from '@angular/common';
import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type * as echarts from 'echarts';
import { F1ApiService } from '../core/f1-api.service';
import { SessionSummary, TimingSnapshotResponse, TrackGeometry } from '../core/models';
import { EchartPanelComponent } from '../shared/echart-panel.component';
import { TrackMapComponent, TrackOverlayMode } from '../shared/track-map.component';

@Component({
  selector: 'app-race-wall-page',
  standalone: true,
  imports: [RouterLink, CommonModule, FormsModule, TrackMapComponent, EchartPanelComponent],
  styleUrl: './race-wall.page.css',
  template: `
    <div class="space-y-4">
      <header class="replay-title">
        <div>
          <h1>{{ selectedSession()?.circuit_short_name || "Race replay" }}</h1>
          @if (selectedSession(); as session) {
            <p>{{ session.year }} {{ session.country_name }} Grand Prix · OpenF1 replay</p>
          }
        </div>
        <div class="replay-lap">
          <span>Lap</span>
          <strong>{{ selectedLap() }}</strong>
          <span>/ {{ totalLaps() }}</span>
        </div>
      </header>
      <!-- Pit-Wall Control Strip -->
      <section aria-label="Race replay controls" class="replay-controls">
        <div class="replay-inputs">
          <label class="replay-session">
            <span>Grand Prix</span>
            <select
              [ngModel]="selectedSessionKey()"
              (ngModelChange)="onSessionChange($event)"
              aria-label="Select Grand Prix session"
              class="replay-select"
            >
              @for (s of sessions(); track s.session_key) {
                <option [ngValue]="s.session_key">
                  {{ s.year }} {{ s.country_name }} GP ({{ s.circuit_short_name }})
                </option>
              }
            </select>
          </label>

          <div class="replay-scrubber">
            <span class="text-xs font-semibold text-[#52524e]">Lap</span>
            <input
              type="range"
              min="1"
              [max]="totalLaps()"
              [ngModel]="selectedLap()"
              (ngModelChange)="onLapScrub($event)"
              [disabled]="!trackGeometry()"
              aria-label="Replay lap scrubber"
              class="replay-range"
            />
            <span class="font-mono-num text-xs font-bold text-[#111214] w-14 text-right">
              {{ selectedLap() }} / {{ totalLaps() }}
            </span>
          </div>

          <button
            type="button"
            [disabled]="!trackGeometry()"
            (click)="toggleReplay()"
            class="replay-play"
            [attr.aria-pressed]="isStreaming()"
            [attr.aria-label]="isStreaming() ? 'Pause replay' : 'Play replay · 5×'"
          >
            {{ isStreaming() ? 'Pause replay' : 'Play · 5×' }}
          </button>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          @if (snapshot(); as snap) {
            <span
              class="px-2.5 py-1 rounded text-xs font-mono-num font-bold border"
              [class]="flagBadgeClass(snap.track_status)"
            >
              {{ snap.status_label }}
            </span>
            <span class="text-xs font-mono-num text-[#52524e]">{{ snap.compute_ms }}ms</span>
          }
          <a
            [href]="api.exportCsvUrl(selectedSessionKey(), selectedLap())"
            class="px-2.5 py-1.5 rounded text-xs font-semibold border border-[#d5d2c8] bg-[#eae8e1] hover:bg-[#dedbd2] text-[#111214] cursor-pointer"
          >
            Export CSV
          </a>
        </div>
      </section>

      @if (reviewAccessRequired()) {
        <p role="status" class="rounded-lg border border-current p-3 text-sm">
          This interface is public. Live data and interactive features require reviewer access.
          <a class="font-semibold underline" href="/_preview/login">Sign in as reviewer</a>
        </p>
      } @else if (errorMessage()) {
        <div role="alert" class="bg-[#fef2f2] border border-[#fecaca] text-[#991b1b] px-3 py-2 rounded text-xs font-semibold">
          {{ errorMessage() }}
        </div>
      }

      <!-- Broadcast Split: Left Timing Tower (5/12) + Right Track Canvas & Analytics (7/12) -->
      <div class="race-workspace">
          <section class="race-map bg-white border border-[#d5d2c8] rounded-md p-3 space-y-3">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <h2 class="font-display text-lg font-bold uppercase text-[#111214]">
                Circuit · {{ focus()?.name_acronym }}
              </h2>
              <div role="group" aria-label="Circuit overlays" class="circuit-overlays inline-flex flex-wrap border border-[#d5d2c8] rounded bg-[#eae8e1]">
                <button
                  type="button"
                  (click)="trackMode.set('cars')"
                  [attr.aria-pressed]="trackMode() === 'cars'"
                  [class]="modeBtnClass('cars')"
                >
                  Cars
                </button>
                <button
                  type="button"
                  (click)="trackMode.set('speed')"
                  [attr.aria-pressed]="trackMode() === 'speed'"
                  [class]="modeBtnClass('speed')"
                >
                  Speed Heatmap
                </button>
                <button
                  type="button"
                  (click)="trackMode.set('brake')"
                  [attr.aria-pressed]="trackMode() === 'brake'"
                  [class]="modeBtnClass('brake')"
                >
                  Brake Zones
                </button>
              </div>
            </div>

            @if (focus(); as driver) {
              <div class="focus-strip">
                <strong [style.border-left-color]="driver.team_colour">P{{ driver.position }} · {{ driver.full_name }}</strong>
                <span>{{ driver.last_lap_sec ? formatLap(driver.last_lap_sec) : '—' }} · {{ driver.compound }}</span>
                <a routerLink="/telemetry" [queryParams]="{session: selectedSessionKey(), driver: driver.driver_number, lap: driver.lap_number}">Ask Engineer ↗</a>
              </div>
            }
            <app-track-map
              [geometry]="trackGeometry()"
              [cars]="snapshot()?.car_positions ?? []"
              [selectedDriver]="selectedDriver()"
              [mode]="trackMode()"
              (driverSelected)="selectDriver($event)"
            />

            <p class="text-xs text-[#52524e]">Historical OpenF1 replay · Positions estimated from timing gaps. Speed and braking show a reference trace.</p>
            @if (snapshot()?.weather; as w) {
              <div class="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 border-t border-[#eae8e1] text-xs font-mono-num">
                <div class="bg-[#f9f8f5] border border-[#eae8e1] rounded px-2.5 py-1.5">
                  <span class="text-[#52524e]">AIR:</span>
                  <strong class="ml-1 text-[#111214]">{{ w.air_temperature.toFixed(1) }}°C</strong>
                </div>
                <div class="bg-[#f9f8f5] border border-[#eae8e1] rounded px-2.5 py-1.5">
                  <span class="text-[#52524e]">TRACK:</span>
                  <strong class="ml-1 text-[#111214]">{{ w.track_temperature.toFixed(1) }}°C</strong>
                </div>
                <div class="bg-[#f9f8f5] border border-[#eae8e1] rounded px-2.5 py-1.5">
                  <span class="text-[#52524e]">WIND:</span>
                  <strong class="ml-1 text-[#111214]">{{ w.wind_speed.toFixed(1) }} m/s</strong>
                </div>
                <div class="bg-[#f9f8f5] border border-[#eae8e1] rounded px-2.5 py-1.5">
                  <span class="text-[#52524e]">RAIN:</span>
                  <strong class="ml-1" [class.text-[#0f4c81]]="w.rainfall > 0">
                    {{ w.rainfall > 0 ? 'WET' : 'DRY' }}
                  </strong>
                </div>
              </div>
            }
          </section>

        <!-- Timing Tower -->
        <section class="timing-panel bg-white border border-[#d5d2c8] rounded-md overflow-hidden">
          <div class="px-3 py-2.5 border-b border-[#d5d2c8] bg-[#eae8e1] flex flex-wrap items-center justify-between gap-x-2">
            <h2 class="font-display text-lg font-bold uppercase text-[#111214]">
              Timing Tower · Lap {{ selectedLap() }}
            </h2>
            <span class="text-xs text-[#52524e]">Select a driver to follow</span>
          </div>

          <div class="timing-scroll">
            <table class="w-full text-left border-collapse">
              <thead>
                <tr class="border-b border-[#d5d2c8] bg-[#f9f8f5] text-[11px] font-semibold uppercase text-[#52524e]">
                  <th class="py-2 pl-3 pr-1">Pos</th>
                  <th class="py-2 px-2">Driver</th>
                  <th class="py-2 px-2 text-right">Gap / Int</th>
                  <th class="py-2 px-2 text-right">Last Lap</th>
                  <th class="py-2 px-1 text-center">Sectors</th>
                  <th class="py-2 pl-1 pr-3 text-right">Tyre</th>
                </tr>
              </thead>
              <tbody>
                @for (row of snapshot()?.timing_rows ?? []; track row.driver_number) {
                  <tr
                    (click)="selectDriver(row.driver_number)"
                    class="border-b border-[#eae8e1] hover:bg-[#f9f8f5] cursor-pointer transition-colors"
                    [class.bg-[#fef2f2]]="row.driver_number === selectedDriver()"
                  >
                    <td class="py-1.5 pl-3 pr-1 font-mono-num text-xs font-bold text-[#111214]">
                      {{ row.position }}
                    </td>
                    <td class="py-1.5 px-2">
                      <button
                        type="button"
                        class="driver-toggle"
                        [attr.aria-label]="'Follow ' + row.name_acronym"
                        [attr.aria-pressed]="row.driver_number === selectedDriver()"
                      >
                        <span
                          class="w-2.5 h-2.5 rounded-xs shrink-0"
                          [style.background-color]="row.team_colour"
                        ></span>
                        <span class="font-display font-bold text-sm tracking-wide text-[#111214]">
                          {{ row.name_acronym }}
                        </span>
                        <span class="text-[11px] text-[#52524e] hidden sm:inline truncate max-w-[92px]">
                          {{ row.team_name }}
                        </span>
                      </button>
                    </td>
                    <td class="py-1.5 px-2 text-right font-mono-num text-xs">
                      @if (row.position === 1) {
                        <span class="font-bold text-[#111214]">LEADER</span>
                      } @else if (row.retired) {
                        <span class="text-[#dc2626] font-semibold">OUT</span>
                      } @else {
                        <span class="text-[#111214]">+{{ row.gap_to_leader_sec.toFixed(1) }}s</span>
                      }
                    </td>
                    <td class="py-1.5 px-2 text-right font-mono-num text-xs text-[#111214]">
                      {{ row.last_lap_sec ? formatLap(row.last_lap_sec) : '—' }}
                    </td>
                    <td class="py-1.5 px-1">
                      <div class="flex items-center justify-center gap-1">
                        <span [class]="sectorDotClass(row.s1_status)" title="Sector 1"></span>
                        <span [class]="sectorDotClass(row.s2_status)" title="Sector 2"></span>
                        <span [class]="sectorDotClass(row.s3_status)" title="Sector 3"></span>
                      </div>
                    </td>
                    <td class="py-1.5 pl-1 pr-3 text-right">
                      <span
                        class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] font-mono-num font-bold border"
                        [class]="compoundBadgeClass(row.compound)"
                      >
                        {{ row.compound.slice(0, 1) }} · L{{ row.tyre_age }}
                      </span>
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </section>

        <!-- Right Column: Track Canvas + Pace Chart + Weather & Flags -->
        <section class="race-analytics min-w-0 space-y-4">
          <!-- Top 10 Lap Pace Snapshot Bar Chart -->
          <div class="bg-white border border-[#d5d2c8] rounded-md p-3">
            <div class="flex items-center justify-between mb-2">
              <h2 class="font-display text-lg font-bold uppercase text-[#111214]">
                Top 10 Gap to Leader (Seconds)
              </h2>
              <span class="text-xs font-mono-num text-[#52524e]">Lap {{ selectedLap() }} Interval Spread</span>
            </div>
            @defer (on viewport) {
              <app-echart-panel [option]="gapChartOption()" [height]="215" />
            } @placeholder { <div style="height:215px" aria-busy="true"></div> }
            @error { <p>Chart unavailable. Reload to try again.</p> }
          </div>

          <!-- Latest FIA Race Control Dispatch -->
          <div class="bg-white border border-[#d5d2c8] rounded-md p-3">
            <h2 class="font-display text-base font-bold uppercase text-[#111214] mb-2">
              FIA Race Control Feed
            </h2>
            <div class="space-y-1.5 max-h-40 overflow-y-auto">
              @for (ev of (snapshot()?.recent_events ?? []).slice().reverse(); track $index) {
                <div class="flex items-start justify-between gap-3 text-xs border-b border-[#eae8e1] pb-1">
                  <span class="font-mono-num text-[#52524e] shrink-0">L{{ ev.lap_number ?? 1 }}</span>
                  <span class="flex-1 text-[#111214]">{{ ev.message }}</span>
                  @if (ev.flag) {
                    <span class="font-mono-num font-bold text-[10px] px-1.5 py-0.5 rounded bg-[#eae8e1] text-[#111214]">
                      {{ ev.flag }}
                    </span>
                  }
                </div>
              }
            </div>
          </div>
        </section>
      </div>
    </div>
  `,
})
export class RaceWallPageComponent implements OnInit, OnDestroy {
  readonly api = inject(F1ApiService);

  readonly sessions = signal<SessionSummary[]>([]);
  readonly selectedSessionKey = signal<number>(9472);
  readonly selectedSession = computed(() => this.sessions().find((session) => session.session_key === this.selectedSessionKey()));
  readonly selectedLap = signal<number>(15);
  readonly selectedDriver = signal<number>(1);
  readonly trackMode = signal<TrackOverlayMode>('cars');

  readonly trackGeometry = signal<TrackGeometry | null>(null);
  readonly snapshot = signal<TimingSnapshotResponse | null>(null);
  readonly isStreaming = signal<boolean>(false);
  readonly errorMessage = signal<string | null>(null);

  readonly focus = computed(() => this.snapshot()?.timing_rows.find(row => row.driver_number === this.selectedDriver()));
  private request = 0;
  private scrubTimer?: ReturnType<typeof setTimeout>;
  private activeStream: EventSource | null = null;

  readonly totalLaps = computed(() => {
    return this.selectedSession()?.total_laps ?? this.snapshot()?.total_laps ?? 57;
  });

  readonly gapChartOption = computed<echarts.EChartsOption>(() => {
    const rows = (this.snapshot()?.timing_rows ?? []).filter((r) => !r.retired).slice(0, 10);
    if (rows.length === 0) return { backgroundColor: 'transparent', series: [] };
    return {
      animation: false,
      backgroundColor: '#ffffff',
      grid: { left: 44, right: 16, top: 18, bottom: 26 },
      tooltip: { trigger: 'axis' },
      xAxis: {
        type: 'category',
        data: rows.map((r) => r.name_acronym),
        axisLabel: { color: '#111214', fontWeight: 600, fontSize: 11 },
        axisLine: { lineStyle: { color: '#d5d2c8' } },
      },
      yAxis: {
        type: 'value',
        splitLine: { lineStyle: { color: '#eae8e1' } },
        axisLabel: { color: '#52524e', fontSize: 11, formatter: '+{value}s' },
      },
      series: [
        {
          type: 'bar',
          barMaxWidth: 26,
          data: rows.map((r) => ({
            value: r.gap_to_leader_sec,
            itemStyle: {
              color: r.driver_number === this.selectedDriver() ? '#dc0000' : r.team_colour || '#0f4c81',
            },
          })),
        },
      ],
    };
  });

  ngOnInit(): void {
    void this.bootstrap();
  }

  ngOnDestroy(): void {
    this.stopStream();
  }

  readonly reviewAccessRequired = signal(false);

  private async bootstrap(): Promise<void> {
    try {
      const list = await this.api.listSessions();
      this.sessions.set(list);
      if (list.length > 0) {
        const defaultSess = list[0];
        this.selectedSessionKey.set(defaultSess.session_key);
        this.selectedLap.set(Math.min(18, defaultSess.total_laps));
      }
      await this.loadSessionGeometryAndTiming();
    } catch (err) {
      if (err instanceof HttpErrorResponse && err.status === 401 &&
          err.error?.error === 'review_access_required') {
        this.reviewAccessRequired.set(true);
        return;
      }
      this.errorMessage.set('Could not load OpenF1 session feed from backend gateway.');
    }
  }

  async onSessionChange(sessionKey: number): Promise<void> {
    this.stopStream();
    this.selectedSessionKey.set(Number(sessionKey));
    this.selectedLap.set(15);
    await this.loadSessionGeometryAndTiming();
  }

  async onLapScrub(lap: number): Promise<void> {
    this.stopStream();
    this.selectedLap.set(Number(lap));
    this.scrubTimer = setTimeout(() => void this.refreshTimingOnly(), 140);
  }

  selectDriver(driverNum: number): void {
    this.selectedDriver.set(driverNum);
  }

  toggleReplay(): void {
    if (this.isStreaming()) {
      this.stopStream();
      return;
    }
    this.stopStream();
    const id = this.request;
    this.isStreaming.set(true);
    const start = this.selectedLap() >= this.totalLaps() ? 1 : this.selectedLap();
    this.activeStream = this.api.openReplayStream(
      this.selectedSessionKey(),
      start,
      5,
      (snap) => {
        if (id !== this.request) return;
        this.selectedLap.set(snap.lap_number);
        this.snapshot.set(snap);
      },
      () => { if (id === this.request) this.isStreaming.set(false); },
    );
  }

  private stopStream(): void {
    ++this.request;
    clearTimeout(this.scrubTimer);
    if (this.activeStream) {
      this.activeStream.close();
      this.activeStream = null;
    }
    this.isStreaming.set(false);
  }

  private async loadSessionGeometryAndTiming(): Promise<void> {
    const id = ++this.request;
    this.errorMessage.set(null);
    this.trackGeometry.set(null);
    this.snapshot.set(null);
    try {
      const [geom, snap] = await Promise.all([
        this.api.getTrack(this.selectedSessionKey()),
        this.api.getTiming(this.selectedSessionKey(), this.selectedLap()),
      ]);
      if (id !== this.request) return;
      this.trackGeometry.set(geom);
      this.snapshot.set(snap);
      if (snap.timing_rows.length > 0) {
        this.selectedDriver.set(snap.timing_rows[0].driver_number);
      }
    } catch {
      if (id !== this.request) return;
      this.errorMessage.set('Failed to fetch circuit geometry and race timing snapshot.');
    }
  }

  private async refreshTimingOnly(): Promise<void> {
    const id = ++this.request;
    this.errorMessage.set(null);
    try {
      const snap = await this.api.getTiming(this.selectedSessionKey(), this.selectedLap());
      if (id === this.request) this.snapshot.set(snap);
    } catch {
      if (id !== this.request) return;
      this.errorMessage.set('Failed to update timing snapshot for selected lap.');
    }
  }

  formatLap(sec: number): string {
    const mins = Math.floor(sec / 60);
    const rem = sec % 60;
    return `${mins}:${rem.toFixed(3).padStart(6, '0')}`;
  }

  modeBtnClass(mode: TrackOverlayMode): string {
    const active = this.trackMode() === mode;
    return active
      ? 'px-2.5 py-1 text-xs font-semibold bg-[#111214] text-white cursor-pointer'
      : 'px-2.5 py-1 text-xs font-semibold text-[#52524e] hover:text-[#111214] cursor-pointer';
  }

  sectorDotClass(st: string): string {
    if (st === 'purple') return 'inline-block w-2.5 h-2.5 rounded-xs bg-[#7e22ce]';
    if (st === 'green') return 'inline-block w-2.5 h-2.5 rounded-xs bg-[#15803d]';
    if (st === 'yellow') return 'inline-block w-2.5 h-2.5 rounded-xs bg-[#d97706]';
    return 'inline-block w-2.5 h-2.5 rounded-xs bg-[#e5e7eb]';
  }

  compoundBadgeClass(comp: string): string {
    if (comp === 'SOFT') return 'bg-[#fef2f2] text-[#dc2626] border-[#fecaca]';
    if (comp === 'MEDIUM') return 'bg-[#fffbeb] text-[#b45309] border-[#fde68a]';
    if (comp === 'HARD') return 'bg-[#f1f5f9] text-[#334155] border-[#cbd5e1]';
    if (comp === 'INTERMEDIATE') return 'bg-[#f0fdf4] text-[#15803d] border-[#bbf7d0]';
    if (comp === 'WET') return 'bg-[#eff6ff] text-[#1d4ed8] border-[#bfdbfe]';
    return 'bg-[#f3f4f6] text-[#52524e] border-[#d5d2c8]';
  }

  flagBadgeClass(status: string): string {
    if (status === 'RED') return 'bg-[#fef2f2] text-[#dc2626] border-[#fca5a5]';
    if (status === 'SC' || status === 'VSC' || status === 'YELLOW') {
      return 'bg-[#fffbeb] text-[#b45309] border-[#fcd34d]';
    }
    if (status === 'CHEQUERED') return 'bg-[#111214] text-white border-[#111214]';
    return 'bg-[#f0fdf4] text-[#15803d] border-[#86efac]';
  }
}
