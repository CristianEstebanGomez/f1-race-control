import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import * as echarts from 'echarts';
import { F1ApiService } from '../core/f1-api.service';
import {
  PlannedStintInput,
  SavedStrategyView,
  SessionSummary,
  StintBar,
  StrategySimulationResponse,
} from '../core/models';
import { EchartPanelComponent } from '../shared/echart-panel.component';
import { RaceEngineerConsoleComponent } from '../shared/race-engineer-console.component';

@Component({
  selector: 'app-strategy-page',
  standalone: true,
  imports: [CommonModule, FormsModule, EchartPanelComponent, RaceEngineerConsoleComponent],
  template: `
    <div class="space-y-4">
      <!-- Planner & PostgreSQL Presets Split -->
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <section class="lg:col-span-7 bg-white border border-[#d5d2c8] rounded-md p-4 space-y-4">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h1 class="font-display text-xl font-bold uppercase text-[#111214]">
                Tire Degradation &amp; Pit Window Simulator
              </h1>
              <p class="text-xs text-[#52524e]">
                Models compound pace offset, fuel-burn correction (-0.055s/lap), cliff decay, and pit-lane delta
              </p>
            </div>
            <select
              [ngModel]="sessionKey()"
              (ngModelChange)="onSessionChange($event)"
              aria-label="Strategy session"
              class="bg-[#eae8e1] border border-[#d5d2c8] rounded px-2.5 py-1.5 text-xs font-semibold cursor-pointer"
            >
              @for (s of sessions(); track s.session_key) {
                <option [ngValue]="s.session_key">{{ s.country_name }} GP ({{ s.total_laps }} laps)</option>
              }
            </select>
          </div>

          <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <label class="text-xs font-semibold text-[#52524e]">
              <span>Base Lap (s)</span>
              <input
                type="number"
                step="0.2"
                [ngModel]="baseLapSec()"
                (ngModelChange)="baseLapSec.set($event); invalidate()"
                class="mt-1 w-full bg-[#f9f8f5] border border-[#d5d2c8] rounded px-2 py-1 font-mono-num text-sm text-[#111214]"
              />
            </label>
            <label class="text-xs font-semibold text-[#52524e]">
              <span>Pit Loss (s)</span>
              <input
                type="number"
                step="0.5"
                [ngModel]="pitLossSec()"
                (ngModelChange)="pitLossSec.set($event); invalidate()"
                class="mt-1 w-full bg-[#f9f8f5] border border-[#d5d2c8] rounded px-2 py-1 font-mono-num text-sm text-[#111214]"
              />
            </label>
            <label class="text-xs font-semibold text-[#52524e]">
              <span>Total Laps</span>
              <input
                type="number"
                [ngModel]="totalLaps()"
                (ngModelChange)="totalLaps.set($event); invalidate()"
                class="mt-1 w-full bg-[#f9f8f5] border border-[#d5d2c8] rounded px-2 py-1 font-mono-num text-sm text-[#111214]"
              />
            </label>
            <div class="flex items-end">
              <button
                type="button"
                (click)="runSimulation()"
                class="w-full px-3 py-1.5 rounded text-xs font-semibold bg-[#dc0000] text-white hover:bg-[#b80000] cursor-pointer"
              >
                Run Simulation
              </button>
            </div>
          </div>

          <!-- Stint Schedule Rows -->
          <div class="space-y-2">
            <div class="flex items-center justify-between text-xs font-semibold text-[#52524e]">
              <span>Planned Stint Sequence</span>
              <button
                type="button"
                (click)="addStint()"
                [disabled]="stints().length >= 4"
                class="px-2 py-0.5 border border-[#d5d2c8] rounded bg-[#eae8e1] hover:bg-[#dedbd2] text-[#111214] disabled:opacity-40 cursor-pointer"
              >
                + Add Stint
              </button>
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
              @for (st of stints(); track $index) {
                <div class="border border-[#d5d2c8] rounded p-2 bg-[#f9f8f5] space-y-1.5">
                  <div class="flex items-center justify-between text-xs font-mono-num font-bold">
                    <span>STINT {{ $index + 1 }}</span>
                    @if (stints().length > 1) {
                      <button
                        type="button"
                        (click)="removeStint($index)"
                        class="text-[#dc2626] hover:underline cursor-pointer"
                      >
                        Remove
                      </button>
                    }
                  </div>
                  <select
                    [ngModel]="st.compound"
                    (ngModelChange)="updateStint($index, $event, st.laps)"
                    class="w-full bg-white border border-[#d5d2c8] rounded px-2 py-1 text-xs font-semibold"
                  >
                    <option value="SOFT">SOFT (C3/C5)</option>
                    <option value="MEDIUM">MEDIUM</option>
                    <option value="HARD">HARD</option>
                    <option value="INTERMEDIATE">INTERMEDIATE</option>
                  </select>
                  <input
                    type="number"
                    min="3"
                    max="78"
                    [ngModel]="st.laps"
                    (ngModelChange)="updateStint($index, st.compound, $event)"
                    class="w-full bg-white border border-[#d5d2c8] rounded px-2 py-1 font-mono-num text-xs"
                  />
                </div>
              }
            </div>
          </div>

          @if (simResult(); as res) {
            <div class="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-[#eae8e1]">
              <div class="bg-[#eae8e1] rounded p-2.5">
                <div class="text-[11px] font-semibold text-[#52524e]">Total Time</div>
                <div class="font-mono-num text-base font-bold text-[#111214]">
                  {{ res.total_race_time_formatted }}
                </div>
              </div>
              <div class="bg-[#eae8e1] rounded p-2.5">
                <div class="text-[11px] font-semibold text-[#52524e]">Vs 1-Stop Base</div>
                <div
                  class="font-mono-num text-base font-bold"
                  [class]="res.undercut_delta_sec >= 0 ? 'text-[#15803d]' : 'text-[#dc2626]'"
                >
                  {{ res.undercut_delta_sec >= 0 ? '+' : '' }}{{ res.undercut_delta_sec.toFixed(2) }}s
                </div>
              </div>
              <div class="bg-[#eae8e1] rounded p-2.5">
                <div class="text-[11px] font-semibold text-[#52524e]">Pit Window</div>
                <div class="font-mono-num text-base font-bold text-[#111214]">
                  {{ res.recommended_pit_window }}
                </div>
              </div>
              <div class="bg-[#eae8e1] rounded p-2.5">
                <div class="text-[11px] font-semibold text-[#52524e]">Avg Clean Pace</div>
                <div class="font-mono-num text-base font-bold text-[#111214]">
                  {{ res.avg_lap_sec.toFixed(2) }}s
                </div>
              </div>
            </div>

            <app-echart-panel [option]="simChartOption()" [height]="230" />
          }
        </section>

        <!-- Saved Strategies in PostgreSQL (JWT Auth) -->
        <section class="lg:col-span-5 bg-white border border-[#d5d2c8] rounded-md p-4 space-y-3">
          <div class="flex items-center justify-between">
            <h2 class="font-display text-lg font-bold uppercase text-[#111214]">
              Saved strategies
            </h2>
            @if (!api.demoToken()) {
              <button
                type="button"
                (click)="signIn()"
                class="px-2.5 py-1 rounded text-xs font-semibold bg-[#111214] text-white hover:bg-[#dc0000] cursor-pointer"
              >
                Engineer login
              </button>
            } @else {
              <span class="text-xs font-mono-num font-semibold text-[#15803d]">Signed in</span>
            }
          </div>

          <div class="space-y-2 border-b border-[#eae8e1] pb-3">
            <input
              type="text"
              placeholder="Strategy preset title (e.g. Undercut Lap 15 S-H-S)"
              [(ngModel)]="newTitle"
              class="w-full bg-[#f9f8f5] border border-[#d5d2c8] rounded px-2.5 py-1.5 text-xs text-[#111214]"
            />
            <textarea
              rows="2"
              placeholder="Track temp & tyre cliff observations..."
              [(ngModel)]="newNotes"
              class="w-full bg-[#f9f8f5] border border-[#d5d2c8] rounded px-2.5 py-1.5 text-xs text-[#111214]"
            ></textarea>
            <button
              type="button"
              (click)="restricted(saveCurrentStrategy())"
              [disabled]="!simResult() || !newTitle.trim()"
              class="w-full px-3 py-1.5 rounded text-xs font-semibold bg-[#0f4c81] text-white hover:bg-[#0c3b64] disabled:opacity-40 cursor-pointer"
            >
              Save Strategy Preset
            </button>
            @if (statusMessage()) {
              <p class="text-xs font-semibold text-[#15803d]">{{ statusMessage() }}</p>
            }
          </div>

          <div class="space-y-2 max-h-80 overflow-y-auto">
            @for (item of savedStrategies(); track item.id) {
              <div class="border border-[#d5d2c8] rounded p-2.5 bg-[#f9f8f5] space-y-1">
                <div class="flex items-start justify-between gap-2">
                  <div class="font-semibold text-xs text-[#111214]">{{ item.title }}</div>
                  <button
                    type="button"
                    (click)="restricted(deletePreset(item.id))"
                    class="text-[11px] font-semibold text-[#dc2626] hover:underline shrink-0 cursor-pointer"
                  >
                    Delete
                  </button>
                </div>
                <div class="text-[11px] font-mono-num text-[#52524e]">
                  Session {{ item.sessionKey }} · Time {{ item.totalRaceTimeSec.toFixed(1) }}s · Δ
                  {{ item.undercutDeltaSec >= 0 ? '+' : '' }}{{ item.undercutDeltaSec.toFixed(2) }}s
                </div>
                @if (item.notes) {
                  <p class="text-[11px] text-[#52524e]">{{ item.notes }}</p>
                }
              </div>
            }
          </div>
        </section>
      </div>

      @if (simResult()) {
        <app-race-engineer-console mode="strategy" [sessionKey]="sessionKey()" [stints]="stints()"
          [totalLaps]="totalLaps()" [baseLap]="baseLapSec()" [pitLoss]="pitLossSec()" />
      }

      <!-- Historical Stint Matrix -->
      <section class="bg-white border border-[#d5d2c8] rounded-md p-4">
        <h2 class="font-display text-lg font-bold uppercase text-[#111214] mb-3">
          Official OpenF1 Tyre Stint Allocation Matrix (Top 12 Finishers)
        </h2>
        <div class="space-y-2">
          @for (drv of groupedStints(); track drv.driverNumber) {
            <div class="flex items-center gap-3">
              <span class="w-12 font-display font-bold text-xs text-[#111214] shrink-0">
                {{ drv.nameAcronym }}
              </span>
              <div class="flex-1 h-6 bg-[#f4f3ef] border border-[#eae8e1] rounded flex overflow-hidden">
                @for (b of drv.bars; track b.stint_number) {
                  <div
                    class="h-full flex items-center justify-center text-[10px] font-mono-num font-bold text-white border-r border-white"
                    [style.width.%]="((b.lap_end - b.lap_start + 1) / stintTotalLaps()) * 100"
                    [style.background-color]="compoundColor(b.compound)"
                    [title]="b.compound + ' L' + b.lap_start + '-' + b.lap_end"
                  >
                    {{ b.compound.slice(0, 1) }} ({{ b.lap_end - b.lap_start + 1 }})
                  </div>
                }
              </div>
            </div>
          }
        </div>
      </section>
    </div>
  `,
})
export class StrategyPageComponent implements OnInit {
  readonly api = inject(F1ApiService);

  readonly sessions = signal<SessionSummary[]>([]);
  readonly sessionKey = signal<number>(9472);
  readonly totalLaps = signal<number>(57);
  readonly baseLapSec = signal<number>(95.2);
  readonly pitLossSec = signal<number>(22.8);
  readonly stints = signal<PlannedStintInput[]>([
    { compound: 'SOFT', laps: 17 },
    { compound: 'HARD', laps: 20 },
    { compound: 'SOFT', laps: 20 },
  ]);

  readonly simResult = signal<StrategySimulationResponse | null>(null);
  readonly savedStrategies = signal<SavedStrategyView[]>([]);
  readonly historicalStints = signal<StintBar[]>([]);
  readonly stintTotalLaps = signal<number>(57);
  readonly statusMessage = signal<string | null>(null);

  newTitle = '';
  newNotes = '';

  readonly groupedStints = computed(() => {
    const map = new Map<number, { driverNumber: number; nameAcronym: string; bars: StintBar[] }>();
    for (const s of this.historicalStints()) {
      if (!map.has(s.driver_number)) {
        map.set(s.driver_number, {
          driverNumber: s.driver_number,
          nameAcronym: s.name_acronym,
          bars: [],
        });
      }
      map.get(s.driver_number)!.bars.push(s);
    }
    return Array.from(map.values()).slice(0, 12);
  });

  readonly simChartOption = computed<echarts.EChartsOption>(() => {
    const res = this.simResult();
    if (!res) return { series: [] };
    return {
      animation: false,
      backgroundColor: '#ffffff',
      tooltip: { trigger: 'axis' },
      grid: { left: 48, right: 20, top: 18, bottom: 26 },
      xAxis: {
        type: 'category',
        data: res.laps.map((l) => `L${l.lap}`),
        axisLabel: { color: '#52524e', fontSize: 10 },
      },
      yAxis: {
        type: 'value',
        scale: true,
        splitLine: { lineStyle: { color: '#eae8e1' } },
        axisLabel: { color: '#52524e', fontSize: 11, formatter: '{value}s' },
      },
      series: [
        {
          name: 'Predicted Lap Time',
          type: 'line',
          showSymbol: false,
          lineStyle: { width: 2.2, color: '#dc0000' },
          data: res.laps.map((l) => l.predicted_lap_sec),
        },
      ],
    };
  });

  ngOnInit(): void {
    void this.init().catch(() => this.statusMessage.set('Session unavailable. Please retry.'));
  }

  private async init(): Promise<void> {
    const list = await this.api.listSessions();
    this.sessions.set(list);
    await this.onSessionChange(9472);
    if (this.api.demoToken()) await this.refreshPresets();
  }

  async onSessionChange(sk: number): Promise<void> {
    const key = Number(sk);
    this.invalidate();
    this.sessionKey.set(key);
    const found = this.sessions().find((x) => x.session_key === key);
    if (found) {
      this.totalLaps.set(found.total_laps);
      if (key === 9523) {
        this.baseLapSec.set(76.4);
        this.stints.set([
          { compound: 'MEDIUM', laps: 34 },
          { compound: 'HARD', laps: 44 },
        ]);
      } else if (key === 9558) {
        this.baseLapSec.set(91.0);
        this.stints.set([
          { compound: 'MEDIUM', laps: 26 },
          { compound: 'INTERMEDIATE', laps: 14 },
          { compound: 'SOFT', laps: 12 },
        ]);
      } else {
        this.baseLapSec.set(95.2);
        this.stints.set([
          { compound: 'SOFT', laps: 17 },
          { compound: 'HARD', laps: 20 },
          { compound: 'SOFT', laps: 20 },
        ]);
      }
    }
    const [st] = await Promise.all([this.api.getStints(key).catch(() => null), this.runSimulation()]);
    if (!st) { this.statusMessage.set('Historical stint data unavailable.'); return; }
    if (key !== this.sessionKey()) return;
    this.historicalStints.set(st.stints);
    this.stintTotalLaps.set(st.total_laps);
  }

  addStint(): void {
    if (this.stints().length >= 4) return;
    this.invalidate();
    this.stints.set([...this.stints(), { compound: 'MEDIUM', laps: 15 }]);
  }

  removeStint(idx: number): void {
    this.invalidate();
    this.stints.set(this.stints().filter((_, i) => i !== idx));
  }

  updateStint(idx: number, compound: PlannedStintInput['compound'], laps: number): void {
    this.invalidate();
    const next = [...this.stints()];
    next[idx] = { compound, laps: Number(laps) };
    this.stints.set(next);
  }

  private version = 0;

  invalidate(): void {
    this.version++;
    this.simResult.set(null);
    this.statusMessage.set('Run the simulation to update this plan.');
  }

  async signIn(): Promise<void> {
    try {
      await this.api.ensureDemoAuth();
      await this.refreshPresets();
    } catch { window.location.assign('/_preview/login'); }
  }

  async runSimulation(): Promise<void> {
    const id = ++this.version;
    if (!Number.isInteger(this.totalLaps()) || this.totalLaps() < 15 || this.totalLaps() > 80 ||
        this.baseLapSec() < 60 || this.baseLapSec() > 135 || this.pitLossSec() < 14 || this.pitLossSec() > 35 ||
        this.stints().some(s => !Number.isInteger(s.laps) || s.laps < 3 || s.laps > 78) ||
        this.stints().reduce((n,s) => n+s.laps,0) !== this.totalLaps()) {
      this.simResult.set(null);
      this.statusMessage.set('Check lap time (60–135 s), pit loss (14–35 s) and distance (15–80 laps). Stints must total the race distance.');
      return;
    }
    this.statusMessage.set(null);
    try {
    const res = await this.api.simulateStrategy({
      session_key: this.sessionKey(),
      driver_number: 1,
      total_laps: Number(this.totalLaps()),
      base_lap_sec: Number(this.baseLapSec()),
      pit_loss_sec: Number(this.pitLossSec()),
      fuel_burn_gain_per_lap: 0.055,
      stints: this.stints(),
    });
      if (id === this.version) this.simResult.set(res);
    } catch {
      if (id === this.version) this.statusMessage.set('Simulation unavailable. Check your plan and retry.');
    }
  }

  async refreshPresets(): Promise<void> {
    this.savedStrategies.set(await this.api.listSavedStrategies());
  }

  restricted(task: Promise<void>): void {
    void task.catch(() => this.statusMessage.set('Engineer access required. Sign in to manage saved strategies.'));
  }

  async saveCurrentStrategy(): Promise<void> {
    const sim = this.simResult();
    if (!sim || !this.newTitle.trim()) return;
    if (!this.api.demoToken()) {
      await this.api.ensureDemoAuth();
    }
    await this.api.saveStrategy({
      sessionKey: this.sessionKey(),
      driverNumber: 1,
      title: this.newTitle.trim(),
      stintPlanJson: JSON.stringify(this.stints()),
      totalRaceTimeSec: sim.total_race_time_sec,
      undercutDeltaSec: sim.undercut_delta_sec,
      notes: this.newNotes.trim(),
    });
    this.newTitle = '';
    this.newNotes = '';
    this.statusMessage.set('Strategy saved.');
    await this.refreshPresets();
  }

  async deletePreset(id: number): Promise<void> {
    if (!this.api.demoToken()) {
      await this.api.ensureDemoAuth();
    }
    await this.api.deleteStrategy(id);
    await this.refreshPresets();
  }

  compoundColor(comp: string): string {
    if (comp === 'SOFT') return '#dc2626';
    if (comp === 'MEDIUM') return '#d97706';
    if (comp === 'HARD') return '#334155';
    if (comp === 'INTERMEDIATE') return '#15803d';
    return '#2563eb';
  }
}
