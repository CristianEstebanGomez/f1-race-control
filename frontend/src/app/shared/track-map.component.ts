import {
  AfterViewInit,
  Component,
  ElementRef,
  EventEmitter,
  Input,
  signal,
  OnChanges,
  OnDestroy,
  Output,
  ViewChild,
} from '@angular/core';
import { CarTrackPosition, TrackGeometry } from '../core/models';

export type TrackOverlayMode = 'cars' | 'speed' | 'brake';

@Component({
  selector: 'app-track-map',
  standalone: true,
  template: `
    <div class="relative w-full bg-white border border-[#d5d2c8] rounded-md overflow-hidden">
      <div class="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-[#121922] text-white text-xs">
        <span class="font-mono-num tracking-wide">{{ geometry?.circuit_short_name }} · {{ geometry?.track_length_m }} m</span>
        <div class="flex items-center gap-2">
          @if (active()) {
            <button type="button" class="px-3 py-2 border border-slate-500 rounded" (click)="rotate(-1)" aria-label="Rotate left">↶</button>
            <button type="button" class="px-3 py-2 border border-slate-500 rounded" (click)="rotate(1)" aria-label="Rotate right">↷</button>
          }
          <button type="button" [disabled]="!geometry || loading()" [attr.aria-pressed]="active()"
            class="rounded bg-[#d52027] px-4 py-2 font-semibold cursor-pointer" (click)="toggleView()">
            {{ loading() ? 'Loading…' : active() ? '2D map' : '3D circuit' }}
          </button>
        </div>
      </div>
      @if (notice()) { <p role="status" class="text-sm p-2">{{ notice() }}</p> }
      <div class="relative">
      <canvas #glCanvas aria-label="Three-dimensional circuit" (webglcontextlost)="fallback()"
        [style.display]="active() ? 'block' : 'none'" class="absolute inset-0 w-full h-full"></canvas>
      <canvas
        #canvasRef
        class="relative block w-full cursor-pointer" aria-label="Circuit positions"
        style="height: clamp(235px, 32vw, 360px)"
        (click)="onCanvasClick($event)"
      ></canvas>
      </div>
      @if (mode === 'speed') {
        <div class="px-3 py-1.5 border-t border-[#d5d2c8] bg-[#eae8e1] flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono-num text-[#52524e]">
          <span>&lt; 165 km/h</span>
          <div class="flex items-center gap-1.5">
            <span class="inline-block w-5 h-2 rounded-xs bg-[#0f4c81]"></span>
            <span class="inline-block w-5 h-2 rounded-xs bg-[#d97706]"></span>
            <span class="inline-block w-5 h-2 rounded-xs bg-[#dc0000]"></span>
          </div>
          <span>≥ 270 km/h</span>
        </div>
      } @else if (mode === 'brake') {
        <div class="px-3 py-1.5 border-t border-[#d5d2c8] bg-[#eae8e1] flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono-num text-[#52524e]">
          <span>COAST / ACCELERATION</span>
          <span class="inline-flex items-center gap-1.5 font-semibold text-[#dc0000]">
            <span class="inline-block w-4 h-2 rounded-xs bg-[#dc0000]"></span> HEAVY BRAKE ZONES (&gt;= 50%)
          </span>

        </div>
      }
    </div>
  `,
})
export class TrackMapComponent implements AfterViewInit, OnChanges, OnDestroy {
  @ViewChild('canvasRef', { static: true }) canvasRef!: ElementRef<HTMLCanvasElement>;

  @ViewChild('glCanvas', { static: true }) glCanvas!: ElementRef<HTMLCanvasElement>;
  readonly active = signal(false);
  readonly notice = signal('');
  readonly loading = signal(false);
  private scene?: import('./circuit-scene').CircuitScene;
  private angle = 1.15;
  private destroyed = false;
  private visible = true;
  private observer?: IntersectionObserver;
  private frame = 0;
  private readonly redraw = () => {
    if (this.destroyed || !this.visible || document.hidden || this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      if (this.visible && !document.hidden) this.draw();
    });
  };

  async toggleView(): Promise<void> {
    this.notice.set('');
    if (this.active()) {
      this.active.set(false);
      this.scene?.dispose();
      this.scene = undefined;
      this.redraw();
      return;
    }
    if (this.loading()) return;
    this.loading.set(true);
    try {
      const { CircuitScene } = await import('./circuit-scene');
      if (this.destroyed) return;
      if (!this.glCanvas.nativeElement.getContext('webgl2', { powerPreference: 'low-power', antialias: false })) {
        this.fallback();
        return;
      }
      this.scene = new CircuitScene(this.glCanvas.nativeElement);
      this.active.set(true);
      this.redraw();
    } catch {
      this.fallback();
    } finally {
      this.loading.set(false);
    }
  }

  fallback(): void {
    this.active.set(false);
    this.scene?.dispose();
    this.scene = undefined;
    this.notice.set('3D is unavailable on this device. The interactive 2D map remains active.');
    this.redraw();
  }

  rotate(direction: number): void {
    this.angle += direction * Math.PI / 6;
    this.redraw();
  }

  @Input() geometry: TrackGeometry | null = null;
  @Input() cars: CarTrackPosition[] = [];
  @Input() selectedDriver: number = 1;
  @Input() mode: TrackOverlayMode = 'cars';
  @Output() driverSelected = new EventEmitter<number>();

  private resizeObserver: ResizeObserver | null = null;
  private screenCars: Array<{ driver: number; cx: number; cy: number }> = [];

  ngAfterViewInit(): void {
    this.observer = new IntersectionObserver(([entry]) => {
      this.visible = entry.isIntersecting;
      this.redraw();
    });
    this.observer.observe(this.canvasRef.nativeElement);
    document.addEventListener('visibilitychange', this.redraw);
    this.resizeObserver = new ResizeObserver(this.redraw);
    this.resizeObserver.observe(this.canvasRef.nativeElement);
    this.draw();
  }

  ngOnChanges(): void {
    this.redraw();
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    document.removeEventListener('visibilitychange', this.redraw);
    cancelAnimationFrame(this.frame);
    this.observer?.disconnect();
    this.scene?.dispose();
    this.resizeObserver?.disconnect();
  }

  onCanvasClick(ev: MouseEvent): void {
    const rect = this.canvasRef.nativeElement.getBoundingClientRect();
    const mx = ev.clientX - rect.left;
    const my = ev.clientY - rect.top;
    let closest: { driver: number; dist: number } | null = null;
    for (const c of this.screenCars) {
      const d = Math.hypot(c.cx - mx, c.cy - my);
      if (d < 22 && (!closest || d < closest.dist)) {
        closest = { driver: c.driver, dist: d };
      }
    }
    if (closest) {
      this.driverSelected.emit(closest.driver);
    }
  }

  private draw(): void {
    const canvas = this.canvasRef?.nativeElement;
    if (!canvas) return;
    const width = canvas.clientWidth || 560;
    const height = canvas.clientHeight || 360;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    if (canvas.width !== Math.round(width * dpr)) canvas.width = Math.round(width * dpr);
    if (canvas.height !== Math.round(height * dpr)) canvas.height = Math.round(height * dpr);

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.clearRect(0,0,width,height);
    this.screenCars = [];
    if (this.scene && this.active() && this.geometry && this.geometry.points.length > 2) {
      try {
        const markers = this.scene.draw(this.geometry, this.cars, this.selectedDriver, this.mode, this.angle, width, height);
        this.screenCars = markers;
        const placed: Array<[number,number]> = [];
        for (const pin of markers.sort((a,b) => Number(b.selected)-Number(a.selected) || a.position-b.position)) {
          if (!pin.selected && pin.position > (width < 500 ? 2 : 5)) continue;
          const x = Math.max(2,Math.min(width-40,pin.cx+8));
          const y = Math.max(3,Math.min(height-20,pin.cy-24));
          if (placed.some(([a,b]) => Math.abs(a-x)<40 && Math.abs(b-y)<19)) continue;
          placed.push([x,y]);
          ctx.strokeStyle = pin.selected ? '#ff5257' : '#cdd5e0';
          ctx.lineWidth = pin.selected ? 2 : 1;
          ctx.beginPath();
          ctx.arc(pin.cx,pin.cy,pin.selected ? 11 : 6,0,Math.PI*2);
          ctx.stroke();
          ctx.fillStyle = pin.selected ? '#db1828' : '#f1f5f9';
          ctx.fillRect(x,y,36,17);
          ctx.fillStyle = pin.selected ? '#fff' : '#17212c';
          ctx.font = 'bold 12px monospace';
          ctx.fillText(pin.label,x+6,y+13);
        }
        return;
      } catch {
        this.fallback();
      }
    }

    // Architectural drafting grid sheet background
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = '#f0efe9';
    ctx.lineWidth = 1;
    for (let x = 24; x < width; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    for (let y = 24; y < height; y += 32) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }

    const pts = this.geometry?.points ?? [];
    if (pts.length < 10) {
      ctx.fillStyle = '#52524e';
      ctx.font = '500 13px Barlow, sans-serif';
      ctx.fillText('Loading circuit GPS trace...', 24, 36);
      return;
    }

    const xs = pts.map((p) => p.x);
    const ys = pts.map((p) => p.y);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    const pad = 40;
    const availW = Math.max(80, width - pad * 2);
    const availH = Math.max(80, height - pad * 2);
    const scale = Math.min(availW / Math.max(maxX - minX, 0.01), availH / Math.max(maxY - minY, 0.01));
    const offX = (width - (maxX - minX) * scale) * 0.5;
    const offY = (height - (maxY - minY) * scale) * 0.5;

    const toPx = (x: number, y: number): [number, number] => [
      offX + (x - minX) * scale,
      height - (offY + (y - minY) * scale),
    ];

    // Base outer asphalt track shoulder
    ctx.beginPath();
    pts.forEach((p, idx) => {
      const [px, py] = toPx(p.x, p.y);
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.closePath();
    ctx.strokeStyle = '#d5d2c8';
    ctx.lineWidth = 11;
    ctx.lineJoin = 'round';
    ctx.stroke();

    // Inner track ribbon colored according to active layer mode
    if (this.mode === 'cars') {
      ctx.beginPath();
      pts.forEach((p, idx) => {
        const [px, py] = toPx(p.x, p.y);
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.closePath();
      ctx.strokeStyle = '#27272a';
      ctx.lineWidth = 4.5;
      ctx.stroke();
    } else {
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i];
        const b = pts[(i + 1) % pts.length];
        const [ax, ay] = toPx(a.x, a.y);
        const [bx, by] = toPx(b.x, b.y);
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(bx, by);
        if (this.mode === 'speed') {
          ctx.strokeStyle =
            a.speed_kmh >= 270 ? '#dc0000' : a.speed_kmh >= 165 ? '#d97706' : '#0f4c81';
          ctx.lineWidth = 5.5;
        } else {
          ctx.strokeStyle = a.brake_pct >= 50 ? '#dc0000' : '#4b5563';
          ctx.lineWidth = a.brake_pct >= 50 ? 7 : 3.5;
        }
        ctx.stroke();
      }
    }

    // Start/finish datum tick
    const [sx, sy] = toPx(pts[0].x, pts[0].y);
    ctx.fillStyle = '#111214';
    ctx.fillRect(sx - 5, sy - 5, 10, 10);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(sx - 3, sy - 3, 6, 6);

    // Draw live race cars on track
    this.screenCars = [];
    const drawOrder = [...this.cars].sort((a, b) => b.position - a.position);
    for (const c of drawOrder) {
      const [cx, cy] = toPx(c.x, c.y);
      this.screenCars.push({ driver: c.driver_number, cx, cy });
      const isSelected = c.driver_number === this.selectedDriver;
      const isLeader = c.position === 1;

      if (isSelected) {
        ctx.beginPath();
        ctx.arc(cx, cy, 11, 0, Math.PI * 2);
        ctx.strokeStyle = '#dc0000';
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      ctx.beginPath();
      ctx.arc(cx, cy, isSelected || isLeader ? 6.5 : 5, 0, Math.PI * 2);
      ctx.fillStyle = c.team_colour || '#111214';
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      if (c.position <= 5 || isSelected) {
        const tagW = 30;
        const tx = cx + 8;
        const ty = cy - 12;
        ctx.fillStyle = isSelected ? '#dc0000' : '#111214';
        ctx.fillRect(tx, ty, tagW, 14);
        ctx.fillStyle = '#ffffff';
        ctx.font = '600 9.5px "JetBrains Mono", monospace';
        ctx.fillText(c.name_acronym, tx + 4, ty + 10);
      }
    }

    // Circuit label stamp in top-left sheet corner
    ctx.fillStyle = '#52524e';
    ctx.font = '600 11px "JetBrains Mono", monospace';
    ctx.fillText(
      `${this.geometry!.circuit_short_name.toUpperCase()} · ${this.geometry!.track_length_m} M`,
      14,
      20,
    );
  }
}
