import { Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { F1ApiService } from './core/f1-api.service';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  template: `
    <div class="min-h-screen flex flex-col bg-[#f4f3ef] text-[#111214]">
      <header class="sticky top-0 z-30 bg-white border-b border-[#d5d2c8]">
        <div class="max-w-[1440px] mx-auto px-4 h-14 flex items-center justify-between gap-4">
          <div class="flex items-center gap-6">
            <a routerLink="/race-wall" class="flex items-center gap-2.5 shrink-0 cursor-pointer">
              <svg class="w-7 h-7" viewBox="0 0 32 32" fill="none" aria-hidden="true">
                <rect width="32" height="32" rx="4" fill="#111214" />
                <path
                  d="M7 22L12 10H25L23.5 14H15.5L14 17.5H21.5L20 21.5H12.5L11 25"
                  stroke="#DC0000"
                  stroke-width="2.6"
                  stroke-linecap="square"
                />
              </svg>
              <span class="font-display text-xl font-bold tracking-tight uppercase text-[#111214]">
                F1 Race Control
              </span>
            </a>

            <nav class="hidden md:flex items-center gap-1" aria-label="Primary telemetry sections">
              <a
                routerLink="/race-wall"
                routerLinkActive="!text-[#dc0000] !border-[#dc0000]"
                class="px-3 py-4 text-sm font-semibold text-[#52524e] border-b-2 border-transparent hover:text-[#111214] transition-colors cursor-pointer whitespace-nowrap"
              >
                Pit-Wall Replay
              </a>
              <a
                routerLink="/telemetry"
                routerLinkActive="!text-[#dc0000] !border-[#dc0000]"
                class="px-3 py-4 text-sm font-semibold text-[#52524e] border-b-2 border-transparent hover:text-[#111214] transition-colors cursor-pointer whitespace-nowrap"
              >
                Telemetry Overlay
              </a>
              <a
                routerLink="/strategy"
                routerLinkActive="!text-[#dc0000] !border-[#dc0000]"
                class="px-3 py-4 text-sm font-semibold text-[#52524e] border-b-2 border-transparent hover:text-[#111214] transition-colors cursor-pointer whitespace-nowrap"
              >
                Pit Strategy Lab
              </a>
              <a
                routerLink="/stewards"
                routerLinkActive="!text-[#dc0000] !border-[#dc0000]"
                class="px-3 py-4 text-sm font-semibold text-[#52524e] border-b-2 border-transparent hover:text-[#111214] transition-colors cursor-pointer whitespace-nowrap"
              >
                Stewards &amp; Sync
              </a>
            </nav>
          </div>

          <div class="flex items-center gap-3">
            @if (api.demoToken()) {
              <span
                class="px-2.5 py-1 rounded text-xs font-mono-num font-semibold bg-[#ecfdf5] text-[#15803d] border border-[#bbf7d0]"
              >
                Engineer session
              </span>
            } @else {
              <button
                type="button"
                (click)="signInDemo()"
                class="px-3 py-1.5 rounded text-xs font-semibold bg-[#111214] text-white hover:bg-[#dc0000] transition-colors cursor-pointer whitespace-nowrap"
              >
                Engineer Login
              </button>
            }
          </div>
        </div>

        <nav class="flex md:hidden border-t border-[#d5d2c8] bg-[#eae8e1] overflow-x-auto" aria-label="Mobile sections">
          <a
            routerLink="/race-wall"
            routerLinkActive="!text-[#dc0000] bg-white"
            class="px-3 py-2 text-xs font-semibold text-[#52524e] whitespace-nowrap"
            >Pit-Wall</a
          >
          <a
            routerLink="/telemetry"
            routerLinkActive="!text-[#dc0000] bg-white"
            class="px-3 py-2 text-xs font-semibold text-[#52524e] whitespace-nowrap"
            >Telemetry</a
          >
          <a
            routerLink="/strategy"
            routerLinkActive="!text-[#dc0000] bg-white"
            class="px-3 py-2 text-xs font-semibold text-[#52524e] whitespace-nowrap"
            >Strategy</a
          >
          <a
            routerLink="/stewards"
            routerLinkActive="!text-[#dc0000] bg-white"
            class="px-3 py-2 text-xs font-semibold text-[#52524e] whitespace-nowrap"
            >Stewards</a
          >
        </nav>
      </header>

      <main class="flex-1 max-w-[1440px] w-full mx-auto px-4 py-4">
        <router-outlet />
      </main>

      <footer class="border-t border-[#d5d2c8] bg-white py-2.5 px-4 text-xs text-[#52524e]">
        <div class="max-w-[1440px] mx-auto flex flex-wrap items-center justify-between gap-2">
          <span>F1 Race Control — OpenF1 v1 Historical Telemetry, Polars/NumPy Engine &amp; Spring Boot SSE Gateway</span>
          <span class="font-mono-num">MIT License · Data via openf1.org</span>
        </div>
      </footer>
    </div>
  `,
})
export class AppComponent {
  readonly api = inject(F1ApiService);

  signInDemo(): void {
    void this.api.ensureDemoAuth().catch(() => window.location.assign('/_preview/login'));
  }
}
