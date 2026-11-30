import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import * as echarts from 'echarts';
import { F1ApiService } from '../core/f1-api.service';
import { DriverInfo, SessionSummary, TelemetryOverlayResponse } from '../core/models';
import { EchartPanelComponent } from '../shared/echart-panel.component';
import { RaceEngineerConsoleComponent } from '../shared/race-engineer-console.component';

@Component({
  selector: 'app-telemetry-page',
  standalone: true,
  imports: [CommonModule, FormsModule, EchartPanelComponent, RaceEngineerConsoleComponent],
  template: `
    <div class="space-y-4">
      <section class="bg-white border border-[#d5d2c8] rounded-md p-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 class="font-display text-xl font-bold uppercase text-[#111214]">
            Head-to-Head Distance Telemetry Overlay
          </h1>
          <p class="text-xs text-[#52524e]">
            3.7 Hz OpenF1 car telemetry resampled across exact circuit distance (0 – {{ overlay()?.track_length_m ?? 5412 }}m)
          </p>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <select
            [ngModel]="sessionKey()"
            (ngModelChange)="onSessionChange($event)"
            aria-label="Telemetry session"
            class="bg-[#eae8e1] border border-[#d5d2c8] rounded px-2.5 py-1.5 text-xs font-semibold cursor-pointer"
          >
            @for (s of sessions(); track s.session_key) {
              <option [ngValue]="s.session_key">{{ s.country_name }} GP ({{ s.circuit_short_name }})</option>
            }
          </select>

          <select
            [ngModel]="driverA()"
            (ngModelChange)="driverA.set($event); loadTelemetry()"
            aria-label="Driver A"
            class="bg-[#fef2f2] border border-[#dc0000] rounded px-2.5 py-1.5 text-xs font-bold text-[#991b1b] cursor-pointer"
          >
            @for (d of drivers(); track d.driver_number) {
              <option [ngValue]="d.driver_number">A: {{ d.name_acronym }} #{{ d.driver_number }}</option>
            }
          </select>

          <select
            [ngModel]="driverB()"
            (ngModelChange)="driverB.set($event); loadTelemetry()"
            aria-label="Driver B"
            class="bg-[#eff6ff] border border-[#0f4c81] rounded px-2.5 py-1.5 text-xs font-bold text-[#0f4c81] cursor-pointer"
          >
            @for (d of drivers(); track d.driver_number) {
              <option [ngValue]="d.driver_number">B: {{ d.name_acronym }} #{{ d.driver_number }}</option>
            }
          </select>

          <label class="flex items-center gap-1.5 text-xs font-semibold bg-[#eae8e1] border border-[#d5d2c8] rounded px-2.5 py-1">
            <span>Lap</span>
            <input
              type="number"
              min="1"
              max="78"
              [ngModel]="lapNumber()"
              (ngModelChange)="lapNumber.set($event)"
              class="w-12 bg-white border border-[#d5d2c8] rounded px-1.5 py-0.5 font-mono-num text-xs"
            />
          </label>

          <button
            type="button"
            (click)="loadTelemetry()"
            class="px-3 py-1.5 rounded text-xs font-semibold bg-[#dc0000] text-white hover:bg-[#b80000] cursor-pointer"
          >
            Compare Channels
          </button>
        </div>
      </section>

      @if (overlay(); as o) {
        <!-- Driver Head-to-Head Summary Strip -->
        <section class="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div class="bg-white border border-[#d5d2c8] rounded-md p-3 flex items-center justify-between">
            <div>
              <div class="text-xs font-semibold text-[#dc0000] uppercase">Driver A (Reference)</div>
              <div class="font-display text-xl font-bold text-[#111214]">
                {{ o.driver_a.full_name }} (#{{ o.driver_a.driver_number }})
              </div>
              <div class="text-xs text-[#52524e]">{{ o.driver_a.team_name }}</div>
            </div>
            <div class="font-mono-num text-lg font-bold text-[#111214]">
              {{ o.lap_time_a ? o.lap_time_a.toFixed(3) + 's' : 'Lap ' + o.lap_number }}
            </div>
          </div>

          <div class="bg-white border border-[#d5d2c8] rounded-md p-3 flex items-center justify-between">
            <div>
              <div class="text-xs font-semibold text-[#0f4c81] uppercase">Driver B (Overlay)</div>
              <div class="font-display text-xl font-bold text-[#111214]">
                {{ o.driver_b.full_name }} (#{{ o.driver_b.driver_number }})
              </div>
              <div class="text-xs text-[#52524e]">{{ o.driver_b.team_name }}</div>
            </div>
            <div class="font-mono-num text-lg font-bold text-[#111214]">
              {{ o.lap_time_b ? o.lap_time_b.toFixed(3) + 's' : 'Lap ' + o.lap_number }}
            </div>
          </div>

          <div class="bg-[#eae8e1] border border-[#d5d2c8] rounded-md p-3 flex items-center justify-between">
            <div>
              <div class="text-xs font-semibold text-[#52524e] uppercase">Signal Pipeline</div>
              <div class="font-display text-xl font-bold text-[#111214]">{{ o.samples.length }} Distance Bins</div>
              <div class="text-xs font-mono-num text-[#52524e]">Source: {{ o.source }} · {{ o.compute_ms }}ms</div>
            </div>
            <span class="px-2 py-1 bg-white border border-[#d5d2c8] rounded font-mono-num text-xs font-bold">
              {{ o.braking_zones.length }} Brake Zones
            </span>
          </div>
        </section>

        <!-- Speed & Delta Trace -->
        <section class="bg-white border border-[#d5d2c8] rounded-md p-3">
          <h2 class="font-display text-base font-bold uppercase text-[#111214] mb-1">
            Speed (km/h) &amp; Cumulative Time Delta Δt (s)
          </h2>
          <app-echart-panel [option]="speedDeltaOption()" [height]="270" />
        </section>

        <!-- Throttle & Brake Channels -->
        <section class="bg-white border border-[#d5d2c8] rounded-md p-3">
          <h2 class="font-display text-base font-bold uppercase text-[#111214] mb-1">
            Throttle (%) &amp; Braking Pressure (%) Overlay
          </h2>
          <app-echart-panel [option]="throttleBrakeOption()" [height]="220" />
        </section>

        <!-- Corner Braking Zone Table -->
        <section class="bg-white border border-[#d5d2c8] rounded-md overflow-hidden">
          <div class="px-3 py-2 border-b border-[#d5d2c8] bg-[#eae8e1] flex items-center justify-between">
            <h2 class="font-display text-base font-bold uppercase text-[#111214]">
              Heavy Braking Point Analysis
            </h2>
            <span class="text-xs font-mono-num text-[#52524e]">Positive Apex Δ favors {{ o.driver_a.name_acronym }}</span>
          </div>
          <div class="overflow-x-auto">
            <table class="w-full text-left border-collapse text-xs">
              <thead>
                <tr class="border-b border-[#d5d2c8] bg-[#f9f8f5] font-semibold uppercase text-[#52524e]">
                  <th class="py-2 px-3">Corner</th>
                  <th class="py-2 px-3">Brake Point</th>
                  <th class="py-2 px-3 text-right">Entry {{ o.driver_a.name_acronym }}</th>
                  <th class="py-2 px-3 text-right">Entry {{ o.driver_b.name_acronym }}</th>
                  <th class="py-2 px-3 text-right">Apex {{ o.driver_a.name_acronym }}</th>
                  <th class="py-2 px-3 text-right">Apex {{ o.driver_b.name_acronym }}</th>
                  <th class="py-2 px-3 text-right">Apex Speed Δ</th>
                </tr>
              </thead>
              <tbody>
                @for (z of o.braking_zones; track z.zone_index) {
                  <tr class="border-b border-[#eae8e1] font-mono-num">
                    <td class="py-2 px-3 font-bold text-[#111214]">Zone {{ z.zone_index }}</td>
                    <td class="py-2 px-3 text-[#52524e]">{{ z.distance_m }} m</td>
                    <td class="py-2 px-3 text-right">{{ z.entry_speed_a }} km/h</td>
                    <td class="py-2 px-3 text-right">{{ z.entry_speed_b }} km/h</td>
                    <td class="py-2 px-3 text-right font-semibold text-[#dc0000]">{{ z.min_speed_a }} km/h</td>
                    <td class="py-2 px-3 text-right font-semibold text-[#0f4c81]">{{ z.min_speed_b }} km/h</td>
                    <td
                      class="py-2 px-3 text-right font-bold"
                      [class]="z.apex_delta_kmh >= 0 ? 'text-[#15803d]' : 'text-[#dc2626]'"
                    >
                      {{ z.apex_delta_kmh >= 0 ? '+' : '' }}{{ z.apex_delta_kmh }} km/h
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </section>
      }

      <app-race-engineer-console
        mode="telemetry"
        [sessionKey]="sessionKey()"
        [driverA]="driverA()"
        [driverB]="driverB()"
        [lapNumber]="lapNumber()"
      />
    </div>
  `,
})
export class TelemetryPageComponent implements OnInit {
  private readonly api = inject(F1ApiService);

  readonly sessions = signal<SessionSummary[]>([]);
  readonly drivers = signal<DriverInfo[]>([]);
  readonly sessionKey = signal<number>(9472);
  readonly driverA = signal<number>(1);
  readonly driverB = signal<number>(16);
  readonly lapNumber = signal<number>(5);
  readonly overlay = signal<TelemetryOverlayResponse | null>(null);

  readonly speedDeltaOption = computed<echarts.EChartsOption>(() => {
    const o = this.overlay();
    if (!o) return { series: [] };
    return {
      animation: false,
      backgroundColor: '#ffffff',
      tooltip: { trigger: 'axis' },
      legend: { top: 0, textStyle: { color: '#111214', fontSize: 11 } },
      grid: { left: 48, right: 52, top: 32, bottom: 26 },
      xAxis: {
        type: 'category',
        data: o.samples.map((s) => `${Math.round(s.distance_m)}m`),
        axisLabel: { color: '#52524e', fontSize: 10 },
      },
      yAxis: [
        {
          type: 'value',
          name: 'km/h',
          splitLine: { lineStyle: { color: '#eae8e1' } },
          axisLabel: { color: '#52524e', fontSize: 11 },
        },
        {
          type: 'value',
          name: 'Δt (s)',
          splitLine: { show: false },
          axisLabel: { color: '#7e22ce', fontSize: 11 },
        },
      ],
      series: [
        {
          name: `${o.driver_a.name_acronym} Speed`,
          type: 'line',
          showSymbol: false,
          lineStyle: { width: 2.2, color: '#dc0000' },
          itemStyle: { color: '#dc0000' },
          data: o.samples.map((s) => s.speed_a),
        },
        {
          name: `${o.driver_b.name_acronym} Speed`,
          type: 'line',
          showSymbol: false,
          lineStyle: { width: 2.0, color: '#0f4c81' },
          itemStyle: { color: '#0f4c81' },
          data: o.samples.map((s) => s.speed_b),
        },
        {
          name: 'Delta (s)',
          type: 'line',
          yAxisIndex: 1,
          showSymbol: false,
          lineStyle: { width: 1.6, type: 'dashed', color: '#7e22ce' },
          itemStyle: { color: '#7e22ce' },
          data: o.samples.map((s) => s.delta_sec),
        },
      ],
    };
  });

  readonly throttleBrakeOption = computed<echarts.EChartsOption>(() => {
    const o = this.overlay();
    if (!o) return { series: [] };
    return {
      animation: false,
      backgroundColor: '#ffffff',
      tooltip: { trigger: 'axis' },
      legend: { top: 0, textStyle: { color: '#111214', fontSize: 11 } },
      grid: { left: 48, right: 20, top: 32, bottom: 26 },
      xAxis: {
        type: 'category',
        data: o.samples.map((s) => `${Math.round(s.distance_m)}m`),
        axisLabel: { color: '#52524e', fontSize: 10 },
      },
      yAxis: {
        type: 'value',
        min: 0,
        max: 105,
        splitLine: { lineStyle: { color: '#eae8e1' } },
        axisLabel: { color: '#52524e', fontSize: 11, formatter: '{value}%' },
      },
      series: [
        {
          name: `${o.driver_a.name_acronym} Throttle`,
          type: 'line',
          showSymbol: false,
          lineStyle: { width: 1.8, color: '#15803d' },
          itemStyle: { color: '#15803d' },
          data: o.samples.map((s) => s.throttle_a),
        },
        {
          name: `${o.driver_b.name_acronym} Throttle`,
          type: 'line',
          showSymbol: false,
          lineStyle: { width: 1.5, type: 'dashed', color: '#0f4c81' },
          itemStyle: { color: '#0f4c81' },
          data: o.samples.map((s) => s.throttle_b),
        },
        {
          name: `${o.driver_a.name_acronym} Brake`,
          type: 'line',
          showSymbol: false,
          areaStyle: { opacity: 0.14, color: '#dc0000' },
          lineStyle: { width: 1.8, color: '#dc0000' },
          itemStyle: { color: '#dc0000' },
          data: o.samples.map((s) => s.brake_a),
        },
      ],
    };
  });

  ngOnInit(): void {
    void this.init();
  }

  private async init(): Promise<void> {
    const sessList = await this.api.listSessions();
    this.sessions.set(sessList);
    await this.onSessionChange(9472);
  }

  async onSessionChange(sk: number): Promise<void> {
    const key = Number(sk);
    this.sessionKey.set(key);
    const drvs = await this.api.getDrivers(key);
    this.drivers.set(drvs);
    if (key === 9523) {
      this.driverA.set(16);
      this.driverB.set(81);
      this.lapNumber.set(12);
    } else if (key === 9558) {
      this.driverA.set(44);
      this.driverB.set(1);
      this.lapNumber.set(18);
    } else {
      this.driverA.set(1);
      this.driverB.set(16);
      this.lapNumber.set(5);
    }
    await this.loadTelemetry();
  }

  async loadTelemetry(): Promise<void> {
    const res = await this.api.getTelemetry(
      this.sessionKey(),
      Number(this.driverA()),
      Number(this.driverB()),
      Number(this.lapNumber()),
    );
    this.overlay.set(res);
  }
}
