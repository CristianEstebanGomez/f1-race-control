import { Routes } from '@angular/router';

export const routes: Routes = [
  { path: '', redirectTo: 'race-wall', pathMatch: 'full' },
  {
    path: 'race-wall',
    loadComponent: () => import('./pages/race-wall.page').then((m) => m.RaceWallPageComponent),
  },
  {
    path: 'telemetry',
    loadComponent: () => import('./pages/telemetry.page').then((m) => m.TelemetryPageComponent),
  },
  {
    path: 'strategy',
    loadComponent: () => import('./pages/strategy.page').then((m) => m.StrategyPageComponent),
  },
  {
    path: 'stewards',
    loadComponent: () => import('./pages/stewards.page').then((m) => m.StewardsPageComponent),
  },
  { path: '**', redirectTo: 'race-wall' },
];
