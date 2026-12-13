import {
  BoxGeometry, BufferGeometry, Color, Float32BufferAttribute, GridHelper, InstancedMesh,
  Mesh, MeshBasicMaterial, Object3D, OrthographicCamera, Scene, Vector3, WebGLRenderer,
} from 'three';
import type { CarTrackPosition, TrackGeometry } from '../core/models';
import type { TrackOverlayMode } from './track-map.component';

// Orthographic tabletop model. One frame per input, never a permanent render loop.
export class CircuitScene {
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 600);
  private readonly grid = new GridHelper(480, 80, 0x373f4a, 0x242c36);
  private readonly surface = new Mesh(new BufferGeometry(), new MeshBasicMaterial({vertexColors: true, side: 2}));
  private readonly fleet = new InstancedMesh(new BoxGeometry(), new MeshBasicMaterial(), 6 * 24);
  private track?: TrackGeometry;
  private layer?: TrackOverlayMode;
  private points: Vector3[] = [];
  private scale = 1;
  private midX = 0;
  private midY = 0;
  private readonly pose = new Object3D();
  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new WebGLRenderer({canvas, powerPreference: 'low-power', antialias: false, alpha: false});
    this.renderer.setClearColor(0x121922);
    this.fleet.frustumCulled = false;
    this.scene.add(this.grid, this.surface, this.fleet);
  }

  private build(track: TrackGeometry, mode: TrackOverlayMode): void {
    this.track = track;
    this.layer = mode;
    const xs = track.points.map(p => p.x), ys = track.points.map(p => p.y);
    this.midX = (Math.min(...xs) + Math.max(...xs)) / 2;
    this.midY = (Math.min(...ys) + Math.max(...ys)) / 2;
    this.scale = 100 / Math.max(1, Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
    this.points = track.points.map(p => new Vector3((p.x-this.midX)*this.scale, 0, (this.midY-p.y)*this.scale));
    const n = this.points.length;
    const normals = this.points.map((_, i) => {
      const t = this.points[(i+1)%n].clone().sub(this.points[(i+n-1)%n]).normalize();
      return new Vector3(-t.z, 0, t.x);
    });
    const pos: number[] = [], rgb: number[] = [];
    const strip = (i: number, a: number, b: number, y: number, h: number, hex: number) => {
      const j = (i+1)%n, tint = new Color(hex);
      for (const [k,d,v] of [[i,a,y],[j,a,y],[j,b,h],[i,a,y],[j,b,h],[i,b,h]]) {
        const p = this.points[k], u = normals[k];
        pos.push(p.x+d*u.x, v, p.z+d*u.z);
        rgb.push(tint.r,tint.g,tint.b);
      }
    };
    track.points.forEach((p,i) => {
      const asphalt = mode === 'speed' ? (p.speed_kmh >= 270 ? 0xff483a : p.speed_kmh >= 165 ? 0xffbf43 : 0x4ab4ff)
        : mode === 'brake' ? (p.brake_pct >= 50 ? 0xff443b : 0x7d8d9f) : 0x556374;
      strip(i,-2.05,2.05,0.02,0.02,0x080d16);
      strip(i,-1.62,-1.62,0.06,1.25,0x303d50);
      strip(i,1.62,1.62,0.06,1.25,0x35485c);
      strip(i,-1.62,1.62,1.25,1.25,0xdbe4ea);
      strip(i,-1.35,1.35,1.29,1.29,asphalt);
      if (p.brake_pct >= 50 && i % 2 === 0) {
        strip(i,-1.86,-1.36,1.31,1.31,0xff463f);
        strip(i,1.36,1.86,1.31,1.31,0xff463f);
      }
      if (i === 0) strip(i,-1.6,1.6,1.34,1.34,0xffffff);
    });
    this.surface.geometry.dispose();
    this.surface.geometry = new BufferGeometry();
    this.surface.geometry.setAttribute('position',new Float32BufferAttribute(pos,3));
    this.surface.geometry.setAttribute('color',new Float32BufferAttribute(rgb,3));
  }

  draw(track: TrackGeometry, cars: CarTrackPosition[], focus: number, mode: TrackOverlayMode,
       angle: number, width: number, height: number) {
    if (this.track !== track || this.layer !== mode) this.build(track, mode);
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5, Math.sqrt(850000/(width*height)));
    const w = Math.round(width*dpr), h = Math.round(height*dpr);
    if (this.renderer.domElement.width !== w || this.renderer.domElement.height !== h) {
      this.renderer.setSize(w,h,false);
    }
    const cam = this.camera;
    cam.position.set(Math.sin(angle)*145, 165, Math.cos(angle)*145);
    cam.lookAt(0,0,0);
    cam.updateMatrixWorld();
    const view = this.points.map(p => p.clone().applyMatrix4(cam.matrixWorldInverse));
    const xs = view.map(p=>p.x), ys = view.map(p=>p.y);
    const cx = (Math.max(...xs)+Math.min(...xs))/2, cy = (Math.max(...ys)+Math.min(...ys))/2;
    const half = Math.max((Math.max(...ys)-Math.min(...ys)+14)/2,
      (Math.max(...xs)-Math.min(...xs)+16)*height/(2*width));
    cam.left = cx-half*width/height; cam.right = cx+half*width/height;
    cam.top = cy+half; cam.bottom = cy-half;
    cam.updateProjectionMatrix();
    let index = 0;
    const pins = cars.slice(0,24).map(car => {
      const p = new Vector3((car.x-this.midX)*this.scale,1.38,(this.midY-car.y)*this.scale);
      const n = this.points.length, k = Math.floor(car.progress_norm*n)%n;
      const t = this.points[(k+1)%n].clone().sub(this.points[(k+n-1)%n]);
      const yaw = Math.atan2(t.x,t.z);
      const block = (x:number,y:number,z:number,sx:number,sy:number,sz:number,color:string) => {
        const obj = this.pose;
        obj.rotation.set(0,yaw,0);
        obj.position.set(x,y,z).applyQuaternion(obj.quaternion).add(p);
        obj.scale.set(sx,sy,sz);
        obj.updateMatrix();
        this.fleet.setMatrixAt(index,obj.matrix);
        this.fleet.setColorAt(index++,new Color(color));
      };
      const paint = car.team_colour.startsWith('#') ? car.team_colour : '#'+car.team_colour;
      block(0,.39,0,1.18,.66,3.8,paint);
      block(0,.83,-.25,.78,.42,1.1,'#111722');
      block(0,.88,-1.73,2.05,.26,.48,paint);
      block(0,.22,1.7,2.1,.2,.52,paint);
      for (const z of [-1.12,1.08]) block(0,.27,z,2.05,.53,.64,'#090d13');
      p.project(cam);
      return {driver:car.driver_number,cx:(1+p.x)*width/2,cy:(1-p.y)*height/2,
        label:car.name_acronym,selected:car.driver_number===focus,position:car.position};
    });
    this.fleet.count = index;
    this.fleet.instanceMatrix.needsUpdate = true;
    if (this.fleet.instanceColor) this.fleet.instanceColor.needsUpdate = true;
    this.renderer.render(this.scene,cam);
    return pins;
  }

  dispose(): void {
    this.grid.dispose();
    this.surface.geometry.dispose();
    this.surface.material.dispose();
    this.fleet.geometry.dispose();
    (this.fleet.material as MeshBasicMaterial).dispose();
    this.fleet.dispose();
    this.renderer.dispose();
  }
}
