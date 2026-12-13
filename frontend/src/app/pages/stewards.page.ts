import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import * as echarts from 'echarts';
import { F1ApiService } from '../core/f1-api.service';
import { RaceControlEvent, SessionSummary, StewardNoteView, WeatherPoint } from '../core/models';
import { EchartPanelComponent } from '../shared/echart-panel.component';
import { RaceEngineerConsoleComponent } from '../shared/race-engineer-console.component';

@Component({
  selector: 'app-stewards-page',
  standalone: true,
  imports: [CommonModule, FormsModule, EchartPanelComponent, RaceEngineerConsoleComponent],
  template: `
    <div class="space-y-4">
      <section class="bg-white border border-[#d5d2c8] rounded-md p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 class="font-display text-xl font-bold uppercase text-[#111214]">
            FIA Stewards Log, Weather &amp; OpenF1 Sync
          </h1>
          <p class="text-xs text-[#52524e]">
            Review historical flag messages and conditions from OpenF1. Engineer tools require sign-in.
          </p>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <select
            [ngModel]="sessionKey()"
            (ngModelChange)="onSessionChange($event)"
            aria-label="Stewards session"
            class="bg-[#eae8e1] border border-[#d5d2c8] rounded px-2.5 py-1.5 text-xs font-semibold cursor-pointer"
          >
            @for (s of sessions(); track s.session_key) {
              <option [ngValue]="s.session_key">{{ s.country_name }} GP ({{ s.circuit_short_name }})</option>
            }
          </select>
          <button
            type="button"
            (click)="restricted(runGraphqlCheck())"
            class="px-3 py-1.5 rounded text-xs font-semibold bg-[#0f4c81] text-white hover:bg-[#0c3b64] cursor-pointer"
          >
            Test GraphQL &#64;BatchMapping
          </button>
          <button
            type="button"
            (click)="restricted(verifyLiveOpenF1())"
            class="px-3 py-1.5 rounded text-xs font-semibold bg-[#dc0000] text-white hover:bg-[#b80000] cursor-pointer"
          >
            Verify OpenF1 Upstream
          </button>
        </div>
      </section>

      @if (syncBanner()) {
        <div class="bg-[#ecfdf5] border border-[#bbf7d0] text-[#15803d] px-3 py-2 rounded text-xs font-mono-num font-semibold">
          {{ syncBanner() }}
        </div>
      }

      <app-race-engineer-console mode="stewards" [sessionKey]="sessionKey()" />

      <div class="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <!-- Weather & Official FIA Race Control Log -->
        <section class="lg:col-span-7 bg-white border border-[#d5d2c8] rounded-md p-4 space-y-4">
          <h2 class="font-display text-lg font-bold uppercase text-[#111214]">
            Track vs Air Temperature Profile (°C)
          </h2>
          <app-echart-panel [option]="weatherOption()" [height]="210" />

          <div>
            <h2 class="font-display text-lg font-bold uppercase text-[#111214] mb-2">
              Official FIA Race Control Dispatches ({{ events().length }})
            </h2>
            <div class="max-h-72 overflow-y-auto border border-[#eae8e1] rounded">
              <table class="w-full text-left border-collapse text-xs">
                <thead>
                  <tr class="border-b border-[#d5d2c8] bg-[#eae8e1] font-semibold text-[#52524e]">
                    <th class="py-1.5 px-2.5">Lap</th>
                    <th class="py-1.5 px-2.5">Category / Flag</th>
                    <th class="py-1.5 px-2.5">Steward / Control Message</th>
                  </tr>
                </thead>
                <tbody>
                  @for (ev of events(); track $index) {
                    <tr class="border-b border-[#eae8e1]">
                      <td class="py-1.5 px-2.5 font-mono-num font-bold text-[#111214]">
                        {{ ev.lap_number ?? 'PRE' }}
                      </td>
                      <td class="py-1.5 px-2.5 font-mono-num text-[11px] font-semibold">
                        {{ ev.flag || ev.category || 'INFO' }}
                      </td>
                      <td class="py-1.5 px-2.5 text-[#111214]">{{ ev.message }}</td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          </div>
        </section>

        <!-- Engineer Notes in PostgreSQL -->
        <section class="lg:col-span-5 bg-white border border-[#d5d2c8] rounded-md p-4 space-y-3">
          <h2 class="font-display text-lg font-bold uppercase text-[#111214]">
            Engineer notes
          </h2>
          <div class="space-y-2 border-b border-[#eae8e1] pb-3">
            <div class="flex gap-2">
              <input
                type="number"
                min="1"
                max="80"
                [(ngModel)]="noteLap"
                placeholder="Lap"
                class="w-20 bg-[#f9f8f5] border border-[#d5d2c8] rounded px-2 py-1 font-mono-num text-xs"
              />
              <select
                [(ngModel)]="noteCat"
                class="flex-1 bg-[#f9f8f5] border border-[#d5d2c8] rounded px-2 py-1 text-xs font-semibold"
              >
                <option value="PIT_UNDERCUT">PIT_UNDERCUT</option>
                <option value="PENALTY_RISK">PENALTY_RISK</option>
                <option value="WEATHER_CALL">WEATHER_CALL</option>
              </select>
            </div>
            <input
              type="text"
              [(ngModel)]="noteSummary"
              placeholder="Telemetry or steward incident observation..."
              class="w-full bg-[#f9f8f5] border border-[#d5d2c8] rounded px-2.5 py-1.5 text-xs"
            />
            <button
              type="button"
              (click)="restricted(addNote())"
              [disabled]="!noteSummary.trim()"
              class="w-full px-3 py-1.5 rounded text-xs font-semibold bg-[#111214] text-white hover:bg-[#dc0000] disabled:opacity-40 cursor-pointer"
            >
              Post Pit-Wall Note
            </button>
          </div>

          <div class="space-y-2 max-h-80 overflow-y-auto">
            @for (n of notes(); track n.id) {
              <div class="border border-[#d5d2c8] rounded p-2.5 bg-[#f9f8f5] text-xs space-y-1">
                <div class="flex items-center justify-between font-mono-num">
                  <span class="font-bold text-[#dc0000]">LAP {{ n.lapNumber }} · {{ n.category }}</span>
                  <span class="text-[11px] text-[#52524e]">{{ n.authorUsername }}</span>
                </div>
                <p class="text-[#111214]">{{ n.summary }}</p>
              </div>
            }
          </div>
        </section>
      </div>
    </div>
  `,
})
export class StewardsPageComponent implements OnInit {
  private readonly api = inject(F1ApiService);

  readonly sessions = signal<SessionSummary[]>([]);
  readonly sessionKey = signal<number>(9472);
  readonly events = signal<RaceControlEvent[]>([]);
  readonly weather = signal<WeatherPoint[]>([]);
  readonly notes = signal<StewardNoteView[]>([]);
  readonly syncBanner = signal<string | null>(null);

  noteLap = 17;
  noteCat = 'PIT_UNDERCUT';
  noteSummary = '';

  readonly weatherOption = computed<echarts.EChartsOption>(() => {
    const pts = this.weather();
    if (pts.length === 0) return { series: [] };
    return {
      animation: false,
      backgroundColor: '#ffffff',
      tooltip: { trigger: 'axis' },
      legend: { top: 0, textStyle: { color: '#111214', fontSize: 11 } },
      grid: { left: 42, right: 16, top: 28, bottom: 24 },
      xAxis: {
        type: 'category',
        data: pts.map((p) => p.date.slice(11, 16)),
        axisLabel: { color: '#52524e', fontSize: 10 },
      },
      yAxis: {
        type: 'value',
        scale: true,
        splitLine: { lineStyle: { color: '#eae8e1' } },
        axisLabel: { color: '#52524e', fontSize: 11, formatter: '{value}°C' },
      },
      series: [
        {
          name: 'Track Temp',
          type: 'line',
          showSymbol: false,
          lineStyle: { width: 2.2, color: '#dc0000' },
          data: pts.map((p) => p.track_temperature),
        },
        {
          name: 'Air Temp',
          type: 'line',
          showSymbol: false,
          lineStyle: { width: 2.0, color: '#0f4c81' },
          data: pts.map((p) => p.air_temperature),
        },
      ],
    };
  });

  ngOnInit(): void {
    void this.init().catch(() => this.syncBanner.set('Session unavailable. Please retry.'));
  }

  private async init(): Promise<void> {
    this.sessions.set(await this.api.listSessions());
    await this.onSessionChange(9472);
  }

  async onSessionChange(sk: number): Promise<void> {
    const key = Number(sk);
    this.sessionKey.set(key);
    const [ev, wt, nt] = await Promise.all([
      this.api.getRaceControl(key),
      this.api.getWeather(key),
      this.api.demoToken() ? this.api.listStewardNotes(key).catch(() => []) : Promise.resolve([]),
    ]);
    if (key !== this.sessionKey()) return;
    this.events.set(ev);
    this.weather.set(wt);
    this.notes.set(nt);
  }

  restricted(task: Promise<void>): void {
    void task.catch(() => this.syncBanner.set('Engineer tool unavailable. Check your sign-in and try again.'));
  }

  async addNote(): Promise<void> {
    if (!this.noteSummary.trim()) return;
    if (!this.api.demoToken()) {
      await this.api.ensureDemoAuth();
    }
    await this.api.createStewardNote({
      sessionKey: this.sessionKey(),
      lapNumber: Number(this.noteLap),
      category: this.noteCat,
      summary: this.noteSummary.trim(),
    });
    this.noteSummary = '';
    this.notes.set(await this.api.listStewardNotes(this.sessionKey()));
  }

  async runGraphqlCheck(): Promise<void> {
    const t0 = performance.now();
    await this.api.fetchGraphqlOverview();
    const dt = (performance.now() - t0).toFixed(1);
    this.syncBanner.set(`GraphQL @BatchMapping query hydrated all sessions + drivers in ${dt} ms`);
  }

  async verifyLiveOpenF1(): Promise<void> {
    const res = await this.api.syncSession(this.sessionKey());
    this.syncBanner.set(
      `OpenF1 v1 verified session ${res.session_key}: ${res.drivers} drivers, ${res.laps} laps, ${res.stints} stints (${res.duration_ms} ms)`,
    );
  }
}
