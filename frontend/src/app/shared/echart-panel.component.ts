import {
  AfterViewInit,
  Component,
  ElementRef,
  Input,
  OnChanges,
  OnDestroy,
  ViewChild,
} from '@angular/core';
import * as echarts from 'echarts';

@Component({
  selector: 'app-echart-panel',
  standalone: true,
  template: `<div #chartHost [style.height.px]="height" class="w-full"></div>`,
})
export class EchartPanelComponent implements AfterViewInit, OnChanges, OnDestroy {
  @ViewChild('chartHost', { static: true }) chartHost!: ElementRef<HTMLDivElement>;
  @Input({ required: true }) option!: echarts.EChartsOption;
  @Input() height = 280;

  private chart: echarts.ECharts | null = null;
  private resizeObserver: ResizeObserver | null = null;

  ngAfterViewInit(): void {
    this.chart = echarts.init(this.chartHost.nativeElement, undefined, { renderer: 'canvas' });
    this.chart.setOption(this.option, true);
    this.resizeObserver = new ResizeObserver(() => this.chart?.resize());
    this.resizeObserver.observe(this.chartHost.nativeElement);
  }

  ngOnChanges(): void {
    if (this.chart && this.option) {
      this.chart.setOption(this.option, true);
    }
  }

  ngOnDestroy(): void {
    this.resizeObserver?.disconnect();
    this.chart?.dispose();
  }
}
