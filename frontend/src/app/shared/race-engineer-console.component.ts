import { CommonModule } from '@angular/common';
import { Component, OnChanges, OnInit, SimpleChanges, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { F1ApiService } from '../core/f1-api.service';
import { PlannedStintInput, RaceEngineerResponse } from '../core/models';

const PROMPT_PRESETS: Record<'telemetry' | 'strategy' | 'stewards', string[]> = {
  telemetry: [
    'Where is Driver A losing apex speed?',
    'Compare full-throttle duty & corner exits',
    '¿Cómo va Alonso en esta vuelta?',
  ],
  strategy: [
    'Evaluate undercut window vs 1-stop',
    'Check tyre cliff risk on planned stints',
    'Optimal Safety Car box call?',
  ],
  stewards: [
    'Summarize FIA hazards & yellow risk',
    'How does track temp affect Soft wear?',
    'Assess VSC & track-limits exposure',
  ],
};

const FALLBACK_MESSAGES = {
  key_missing: 'No model key is configured. Showing the local analysis for the selected session and drivers.',
  quota_exhausted: 'The AI provider reached its usage limit. The analysis below uses the available race data.',
  key_rejected: 'The provider rejected the key or model access. Showing the local analysis.',
  provider_unavailable: 'The model is temporarily unavailable. Showing the local analysis.',
};

@Component({
  selector: 'app-race-engineer-console',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <section
      class="bg-white border border-[#d5d2c8] rounded-md p-4 space-y-3"
      aria-label="AI Race Engineer Pit-Wall Radio"
    >
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex flex-wrap items-center gap-2">
          <span class="px-2 py-0.5 rounded bg-[#111214] text-white font-mono-num text-[11px] font-bold tracking-wider uppercase">
            CH-01 PIT WALL · {{ mode() }}
          </span>
          <h2 class="font-display text-lg font-bold uppercase text-[#111214]">
            Box, Box! AI Race Engineer
          </h2>
        </div>

        <div class="flex flex-wrap items-center gap-2 text-[11px] font-mono-num text-[#52524e]">
          @if (brief(); as b) {
            <span class="px-2 py-0.5 rounded bg-[#eae8e1] text-[#111214] font-semibold">
              {{ b.source === 'cerebras' ? 'Cerebras · GPT OSS 120B' :
                 b.source.startsWith('openrouter_') ? 'OpenRouter' : 'Local analysis' }} · {{ b.compute_ms }} ms
            </span>
          }
          <button
            type="button"
            (click)="showByok.set(!showByok())"
            class="px-2.5 py-1 rounded border border-[#d5d2c8] bg-[#f4f3ef] hover:bg-[#eae8e1] text-[#111214] font-semibold cursor-pointer"
          >
            {{ showByok() ? 'Hide OpenRouter BYOK' : 'OpenRouter :free / BYOK' }}
          </button>
        </div>
      </div>

      @if (showByok()) {
        <div class="grid grid-cols-1 sm:grid-cols-12 gap-2 p-2.5 rounded bg-[#f4f3ef] border border-[#d5d2c8]">
          <input
            type="password"
            [(ngModel)]="byokKeyInput"
            (ngModelChange)="syncByok()"
            placeholder="Optional OpenRouter API key (sk-or-...) — falls back cleanly to local analyzer"
            aria-label="OpenRouter API Key"
            class="sm:col-span-6 bg-white border border-[#d5d2c8] rounded px-2.5 py-1 text-xs font-mono-num text-[#111214]"
          />
          <input
            type="text"
            [(ngModel)]="byokModelInput"
            (ngModelChange)="syncByok()"
            placeholder="Model (e.g. openrouter/free)"
            aria-label="OpenRouter Model"
            class="sm:col-span-6 bg-white border border-[#d5d2c8] rounded px-2.5 py-1 text-xs font-mono-num text-[#111214]"
          />
        </div>
      }

      <!-- Quick Radio Prompt Chips & Custom Question -->
      <div class="flex flex-wrap items-center gap-1.5">
        @for (preset of presets(); track preset) {
          <button
            type="button"
            (click)="askPreset(preset)"
            class="px-2.5 py-1 rounded border border-[#d5d2c8] bg-[#f9f8f5] hover:bg-[#eae8e1] text-xs font-medium text-[#111214] cursor-pointer"
          >
            {{ preset }}
          </button>
        }
      </div>

      <div class="flex flex-col sm:flex-row gap-2">
        <input
          type="text"
          [(ngModel)]="questionText"
          (keyup.enter)="askQuestion()"
          maxlength="400"
          placeholder="Ask your Race Engineer about braking apex, undercut timing, tyre cliff, or FIA risks..."
          aria-label="Race Engineer question"
          class="min-w-0 flex-1 bg-[#f9f8f5] border border-[#d5d2c8] rounded px-3 py-1.5 text-xs text-[#111214]"
        />
        <button
          type="button"
          [disabled]="loading() || !questionText.trim()"
          (click)="askQuestion()"
          class="px-3.5 py-1.5 rounded text-xs font-semibold bg-[#dc0000] text-white hover:bg-[#b80000] disabled:opacity-50 cursor-pointer shrink-0"
        >
          {{ loading() ? 'Decoding Telemetry...' : 'Ask Race Engineer' }}
        </button>
      </div>

      @if (errorMsg(); as err) {
        <div class="px-3 py-2 rounded bg-[#fef2f2] border border-[#fecaca] text-[#991b1b] text-xs font-mono-num">
          {{ err }}
        </div>
      }

      @if (brief(); as b) {
        @if (b.fallback_reason; as reason) {
          <div role="status" class="rounded border border-[#d5d2c8] bg-[#f4f3ef] px-3 py-2 text-xs">
            {{ fallbackMessages[reason] }}
            <button type="button" class="font-semibold underline" (click)="showByok.set(true)">
              Use your OpenRouter key
            </button>
          </div>
        }
        <div class="space-y-2.5">
          <!-- Pit-Wall Radio Banner (Contrast Anchor) -->
          <div class="bg-[#111214] text-white rounded px-3 py-2 flex flex-wrap items-center justify-between gap-2">
            <div class="flex items-center gap-2 min-w-0">
              <span class="px-1.5 py-0.5 rounded bg-[#dc0000] text-white font-mono-num text-[10px] font-bold uppercase shrink-0">
                RADIO
              </span>
              <span class="font-mono-num text-xs font-semibold truncate">{{ b.radio_call }}</span>
            </div>
            <button
              type="button"
              (click)="copyRadioCall(b.radio_call)"
              class="px-2 py-0.5 rounded border border-[#52524e] bg-[#1f2023] hover:bg-[#2d2f34] text-[11px] font-mono-num text-white cursor-pointer shrink-0"
            >
              {{ copied() ? 'Copied Call' : 'Copy Call' }}
            </button>
          </div>

          <div class="grid grid-cols-1 lg:grid-cols-12 gap-3 items-start">
            <div class="lg:col-span-8 space-y-1.5">
              <h3 class="font-display text-base font-bold text-[#111214] uppercase">{{ b.headline }}</h3>
              <span class="text-xs font-semibold text-[#52524e]">{{ b.source === 'deterministic_telemetry_engineer' ? 'Local analysis' : b.source === 'cerebras' ? 'Cerebras' : 'OpenRouter' }}</span>
              <p data-testid="engineer-analysis" class="text-sm text-[#111214] leading-relaxed">{{ b.analysis }}</p>
            </div>
            <div class="lg:col-span-4 space-y-2">
              <div class="flex flex-wrap gap-1.5">
                @for (metric of b.key_metrics; track metric) {
                  <span class="px-2 py-1 rounded bg-[#f4f3ef] border border-[#d5d2c8] font-mono-num text-[11px] font-semibold text-[#111214]">
                    {{ metric }}
                  </span>
                }
              </div>
              <div class="border border-[#bfdbfe] bg-[#eff6ff] px-2.5 py-1.5 rounded text-xs text-[#0f4c81] font-semibold">
                <span class="uppercase font-mono-num text-[10px] tracking-wider mr-1 text-[#0f4c81]">Cue:</span>{{ b.action_cue }}
              </div>
            </div>
          </div>
        </div>
      }
    </section>
  `,
})
export class RaceEngineerConsoleComponent implements OnInit, OnChanges {
  private readonly api = inject(F1ApiService);
  private requestId = 0;
  readonly fallbackMessages = FALLBACK_MESSAGES;

  readonly mode = input<'telemetry' | 'strategy' | 'stewards'>('telemetry');
  readonly sessionKey = input<number>(9472);
  readonly driverA = input<number>(1);
  readonly driverB = input<number>(16);
  readonly lapNumber = input<number>(5);
  readonly totalLaps = input<number>();
  readonly pitLoss = input<number>();
  readonly baseLap = input<number>();
  readonly stints = input<PlannedStintInput[] | undefined>(undefined);

  readonly brief = signal<RaceEngineerResponse | null>(null);
  readonly loading = signal<boolean>(false);
  readonly errorMsg = signal<string | null>(null);
  readonly showByok = signal<boolean>(false);
  readonly copied = signal<boolean>(false);

  questionText = '';
  byokKeyInput = '';
  byokModelInput = '';

  readonly presets = computed(() => PROMPT_PRESETS[this.mode()]);

  ngOnInit(): void {
    this.byokKeyInput = this.api.openRouterKey();
    this.byokModelInput = this.api.openRouterModel();
    void this.runEngineer();
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (
      changes['sessionKey'] ||
      changes['driverA'] ||
      changes['driverB'] ||
      changes['lapNumber'] ||
      changes['stints'] || changes['totalLaps'] || changes['pitLoss'] || changes['baseLap']
    ) {
      if (!changes['sessionKey']?.firstChange) {
        void this.runEngineer();
      }
    }
  }

  syncByok(): void {
    this.api.setOpenRouterConfig(this.byokKeyInput, this.byokModelInput);
  }

  askPreset(preset: string): void {
    this.questionText = preset;
    this.askQuestion();
  }

  askQuestion(): void {
    const question = this.questionText.trim();
    if (question && !this.loading()) {
      void this.runEngineer(question);
    }
  }

  private async runEngineer(question?: string): Promise<void> {
    const requestId = ++this.requestId;
    this.loading.set(true);
    this.brief.set(null);
    this.errorMsg.set(null);
    try {
      const res = await this.api.adviseRaceEngineer({
        mode: this.mode(),
        session_key: Number(this.sessionKey()) || 9472,
        driver_a: Number(this.driverA()) || 1,
        driver_b: Number(this.driverB()) || 16,
        lap_number: Number(this.lapNumber()) || 5,
        question,
        stints: this.stints(),
        total_laps: this.totalLaps(),
        pit_loss_sec: this.pitLoss(),
        base_lap_sec: this.baseLap(),
      });
      if (requestId === this.requestId) {
        this.brief.set(res);
      }
    } catch {
      if (requestId === this.requestId) {
        this.brief.set(null);
        this.errorMsg.set('Race Engineer is unavailable. Try again in a moment.');
      }
    } finally {
      if (requestId === this.requestId) {
        this.loading.set(false);
      }
    }
  }

  async copyRadioCall(text: string): Promise<void> {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        this.copied.set(true);
        setTimeout(() => this.copied.set(false), 1800);
        return;
      }
    } catch {
      // Headless or HTTP clipboard denied — use synchronous textarea fallback cleanly
    }
    try {
      const el = document.createElement('textarea');
      el.value = text;
      el.style.position = 'fixed';
      el.style.opacity = '0';
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
      this.copied.set(true);
      setTimeout(() => this.copied.set(false), 1800);
    } catch {
      this.copied.set(false);
    }
  }
}
