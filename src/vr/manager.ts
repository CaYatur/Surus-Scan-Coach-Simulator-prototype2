import * as THREE from 'three';
import { settings, type QualityProfile } from '../core/settings';
import { damp, formatTime } from '../core/math';
import { audio } from '../audio/audio';
import type { RenderPipeline } from '../render/pipeline';
import type { Action, FrameInput, Input } from '../input/input';
import { expandPromptText, setPromptOverride } from '../input/prompts';
import type { Hud } from '../ui/hud';
import { vrSupported, GamepadWatch, GazeDwell, findGamepad, gamepadPrompt, gamepadToVr, type StdPad } from './device';
import type { ReportActions } from '../ui/report';
import type { ReportData, Session, SessionConfig } from '../game/session';
import { EMPTY_PAD, GrabWheel, VrDriveMapper, VrMenuMapper, readPad, vrPrompt, type HandGrab, type PadState } from './controls';
import { DistanceCuller } from './culler';
import { MirrorScheduler, cleanText, hapticFor, vignetteTarget, type Pulse } from './feedback';
import { HeadCheck, mirrorLayout } from './headCheck';
import { HudTap, VrHud } from './hud';
import { MENU_H, MENU_W, VrMenu } from './menu';
import { VrPages } from './pages';
import { makeControllerModel, makeFloorFill, makeLobby, makeVignette, pitchOf, placeRig, recenterTransform, remapCarLayers, vrCameraMask, yawOf } from './rig';
import { loadVrSettings, saveVrSettings, vrPerfProfile, type VrPerfProfile, type VrSettings } from './settings';

export interface VrHost {
  pipeline: RenderPipeline;
  input: Input;
  hud: Hud;
  session: Session | null;
  vrLoading(): boolean;
  vrApplyQuality(q: QualityProfile): void;
  /** Called after leaving VR to restore the desktop view. */
  vrEnded(): void;
  vrCloseDesktopUi(): void;
  /** VR availability changed: menus redraw their entry item. */
  vrAvailabilityChanged(): void;
  startSession(cfg: SessionConfig): void;
  resume(): void;
  finishSegment(): void;
  restartSession(): void;
  quitToMenu(): void;
  startBoardMission(id: string): void;
  bigMap(c: HTMLCanvasElement): ((x: number, y: number) => boolean) | null;
  clearMapTarget(): void;
}

type Hand = { ray: THREE.Group; grip: THREE.Group; line: THREE.Line; dot: THREE.Mesh; model: THREE.Group; src: XRInputSource | null };

type HapticPad = Gamepad & { hapticActuators?: { pulse?: (i: number, ms: number) => Promise<boolean> }[] };

/** WebXR mode: owns the headset session, the seated rig and everything drawn inside it. */
export class VrManager {
  readonly vr: VrSettings = loadVrSettings();
  active = false;
  private perf: VrPerfProfile = vrPerfProfile(this.vr.perf);
  /** Whether menus offer VR entry. */
  available = false;
  private xr: XRSession | null = null;
  private built = false;

  readonly rig = new THREE.Group();
  private offset = new THREE.Group();
  private camera = new THREE.PerspectiveCamera(70, 1, 0.05, 4500);
  private hands: Hand[] = [];
  menu!: VrMenu;
  private pages!: VrPages;
  private hud!: VrHud;
  private lobby!: THREE.Scene;
  private vignette!: ReturnType<typeof makeVignette>;
  private tap: HudTap | null = null;

  private drive = new VrDriveMapper();
  private nav = new VrMenuMapper();
  private wheel = new GrabWheel();
  private sched = new MirrorScheduler();
  private head: HeadCheck | null = null;
  private pads: [PadState, PadState] = [EMPTY_PAD, EMPTY_PAD];
  private bound: Session | null = null;
  private prevCoach: Session['onCoach'] = null;
  private culler: DistanceCuller | null = null;
  private floor: THREE.Mesh | null = null;
  private report: { d: ReportData; a: ReportActions } | null = null;
  private queued: Action[] = [];
  private needCenter = true;
  private last = 0;
  private dt = 0;
  private hudT = 0;
  private vig = 0;
  private vigVel = 0;
  private menuWasOpen = false;
  private hoverId: (string | null)[] = [null, null];
  private headPos = new THREE.Vector3();
  private headQ = new THREE.Quaternion();
  private seat = new THREE.Vector3();
  private raycaster = new THREE.Raycaster();
  private tmp = new THREE.Vector3();
  private tmpQ = new THREE.Quaternion();
  private tmpM = new THREE.Matrix4();
  /** True while no XR controllers are present (phone viewers). */
  fallback = false;
  private gamepad: StdPad | null = null;
  private watch = new GamepadWatch();
  private dwell = new GazeDwell();
  private dwellPage = '';
  private padNav = false;
  private padLook = new THREE.Vector3();
  private tapped = false;
  private tapAt = 0;
  private notice = '';
  private noticeUntil = 0;
  private reticle!: THREE.Mesh;
  private ring!: THREE.Mesh;
  private onPadEvent = () => {
    if (this.active) this.pollGamepad();
  };
  private onTap = () => {
    const now = performance.now();
    if (now - this.tapAt < 250) return;
    this.tapAt = now;
    this.tapped = true;
  };
  private onKey = (e: KeyboardEvent) => {
    if (this.fallback && this.menu.open && (e.code === 'Enter' || e.code === 'NumpadEnter') && !e.repeat) this.onTap();
  };

  constructor(private host: VrHost) {
    const xr = navigator.xr;
    if (!xr?.isSessionSupported) return;
    const check = () =>
      vrSupported(xr).then((ok) => {
        if (ok === this.available) return;
        this.available = ok;
        this.host.vrAvailabilityChanged();
      });
    void check();
    xr.addEventListener?.('devicechange', check);
  }

  /** Quality override while presenting. */
  get quality(): QualityProfile | null {
    return this.active ? this.perf.quality : null;
  }

  private build() {
    if (this.built) return;
    this.built = true;
    const r = this.host.pipeline.renderer;
    this.rig.add(this.offset);
    this.offset.add(this.camera);
    this.camera.layers.mask = vrCameraMask();
    this.vignette = makeVignette();
    this.camera.add(this.vignette);
    this.menu = new VrMenu();
    this.menu.panel.mesh.position.set(0, -0.12, -1.7);
    this.menu.hide();
    this.hud = new VrHud();
    this.rig.add(this.hud.group, this.menu.panel.mesh);
    this.lobby = makeLobby();
    for (let i = 0; i < 2; i++) {
      const ray = r.xr.getController(i);
      const grip = r.xr.getControllerGrip(i) as THREE.Group;
      const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, -1)]);
      const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0x7fb0e6, transparent: true, opacity: 0.8, depthTest: false, toneMapped: false }));
      line.renderOrder = 1100;
      line.frustumCulled = false;
      const dot = new THREE.Mesh(new THREE.SphereGeometry(0.009, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false, transparent: true, toneMapped: false }));
      dot.renderOrder = 1101;
      ray.add(line);
      this.rig.add(dot);
      const model = makeControllerModel();
      grip.add(model);
      this.offset.add(ray, grip);
      const hand: Hand = { ray, grip, line, dot, model, src: null };
      ray.addEventListener('connected', (e) => (hand.src = e.data));
      ray.addEventListener('disconnected', () => (hand.src = null));
      this.hands.push(hand);
    }
    this.reticle = new THREE.Mesh(new THREE.CircleGeometry(0.008, 16), new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false, transparent: true, toneMapped: false }));
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.018, 0.026, 32), new THREE.MeshBasicMaterial({ color: 0x7fb0e6, depthTest: false, transparent: true, toneMapped: false }));
    this.reticle.renderOrder = 1101;
    this.ring.renderOrder = 1102;
    this.reticle.visible = this.ring.visible = false;
    this.rig.add(this.reticle, this.ring);
    this.pages = new VrPages({
      fallback: () => this.fallback,
      menu: this.menu,
      vr: this.vr,
      session: () => this.bound,
      start: (cfg) => this.start(cfg),
      resume: () => this.resume(),
      finish: () => this.host.finishSegment(),
      restart: () => {
        this.resetDrive();
        this.host.vrCloseDesktopUi();
        this.host.restartSession();
        this.menu.hide();
      },
      quit: () => this.quit(),
      board: (id) => {
        this.tap?.clear();
        this.host.vrCloseDesktopUi();
        this.host.startBoardMission(id);
        this.menu.hide();
      },
      act: (a) => {
        this.queued.push(a);
        this.resume();
      },
      recenter: () => this.recenter(),
      exit: () => void this.xr?.end(),
      changed: () => this.applySettings(),
      bigMap: (c) => this.host.bigMap(c),
      clearTarget: () => this.host.clearMapTarget(),
    });
  }

  /** Resolves false when the headset session could not be started. */
  async enter(): Promise<boolean> {
    if (this.active || !navigator.xr) return true;
    audio.unlock();
    const r = this.host.pipeline.renderer;
    this.perf = vrPerfProfile(this.vr.perf);
    let session: XRSession | null = null;
    try {
      session = await navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor'] });
      this.build();
      r.xr.enabled = true;
      r.xr.setReferenceSpaceType('local');
      r.xr.setFramebufferScaleFactor(this.perf.framebufferScale);
      r.xr.setFoveation(this.perf.foveation);
      await r.xr.setSession(session);
    } catch (err) {
      console.warn('VR başlatılamadı', err);
      r.xr.enabled = false;
      void session?.end().catch(() => undefined);
      return false;
    }
    this.xr = session;
    this.active = true;
    this.needCenter = true;
    this.menuWasOpen = false;
    const onEnd = () => {
      r.xr.removeEventListener('sessionend', onEnd);
      this.leave();
    };
    r.xr.addEventListener('sessionend', onEnd);
    session.addEventListener('visibilitychange', () => {
      if (session!.visibilityState !== 'visible' && this.bound && !this.bound.paused && !this.bound.ended) this.pause();
    });
    r.xr.getReferenceSpace()?.addEventListener('reset', () => (this.needCenter = true));

    this.tap = new HudTap(this.host.hud);
    this.host.pipeline.override = (scene) => this.render(scene);
    this.host.input.external = (f, dt) => this.mergeInput(f, dt);
    setPromptOverride((a) => {
      const manual = settings.get().transmission === 'manual';
      return this.fallback ? gamepadPrompt(a, manual) : vrPrompt(a, this.vr.steerMode, manual);
    });
    this.fallback = false;
    this.padNav = false;
    this.tapped = false;
    this.tapAt = performance.now();
    this.notice = '';
    this.dwellPage = '';
    this.gamepad = this.readGamepad();
    this.watch.reset(this.gamepad);
    session.addEventListener('select', (e) => {
      if (this.fallback && (e as XRInputSourceEvent).inputSource?.gamepad?.mapping !== 'xr-standard') this.onTap();
    });
    window.addEventListener('gamepadconnected', this.onPadEvent);
    window.addEventListener('gamepaddisconnected', this.onPadEvent);
    window.addEventListener('keydown', this.onKey);
    r.shadowMap.enabled = false;
    this.host.vrApplyQuality(this.perf.quality);
    this.rig.position.set(0, 0, 0);
    this.rig.quaternion.identity();
    this.vig = 0;
    const s = this.host.session;
    if (s) {
      this.bind(s);
      if (s.ended && this.report) this.pages.report(this.report.d, this.report.a, s.quiet);
      else {
        this.host.vrCloseDesktopUi();
        this.pause();
      }
    } else {
      this.host.vrCloseDesktopUi();
      this.pages.main();
    }
    this.last = performance.now();
    r.setAnimationLoop((t, frame) => this.frame(t, frame));
    // Canvas text does not wait for web fonts
    void document.fonts?.load('500 30px "Plex Sans"', 'Ağşİ').then(() => this.active && this.menu.refresh(), () => undefined);
    return true;
  }

  private leave() {
    const r = this.host.pipeline.renderer;
    this.unbind();
    this.active = false;
    this.xr = null;
    r.setAnimationLoop(null);
    r.xr.enabled = false;
    this.rig.removeFromParent();
    this.menu.hide();
    this.tap?.dispose();
    this.tap = null;
    this.host.pipeline.override = null;
    this.host.input.external = null;
    this.host.input.ignoreGamepad = false;
    window.removeEventListener('gamepadconnected', this.onPadEvent);
    window.removeEventListener('gamepaddisconnected', this.onPadEvent);
    window.removeEventListener('keydown', this.onKey);
    this.fallback = false;
    setPromptOverride(null);
    this.host.vrEnded();
  }

  /** Every finished segment passes through here so the report can be shown in VR. */
  onReport(d: ReportData, a: ReportActions) {
    const wrap = (fn?: () => void) =>
      fn &&
      (() => {
        this.report = null;
        this.resetDrive();
        this.menu.hide();
        fn();
        if (this.host.vrLoading()) this.pages.loading('Hazırlanıyor');
      });
    this.report = { d, a: { ...a, onContinue: wrap(a.onContinue), onRetry: wrap(a.onRetry), onMenu: () => this.quit() } };
    if (this.active && this.bound) this.pages.report(d, this.report.a, this.bound.quiet);
  }

  // ——————————————— flow ———————————————

  private start(cfg: SessionConfig) {
    this.unbind();
    this.report = null;
    this.pages.loading('Hazırlanıyor');
    this.host.startSession(cfg);
  }

  private resetDrive() {
    this.drive.reset();
    this.wheel.reset();
    this.head?.reset();
    this.queued = [];
    this.tap?.clear();
  }

  private pause() {
    if (!this.bound) return;
    this.bound.setPaused(true);
    this.wheel.release();
    this.pages.pause();
  }

  private resume() {
    this.host.vrCloseDesktopUi();
    this.menu.hide();
    this.host.resume();
  }

  private quit() {
    this.unbind();
    this.report = null;
    this.tap?.clear();
    this.host.quitToMenu();
    this.rig.position.set(0, 0, 0);
    this.rig.quaternion.identity();
    this.pages.main();
  }

  /** Change VR settings from outside the headset. */
  update(patch: Partial<VrSettings>) {
    Object.assign(this.vr, patch);
    if (this.active) this.applySettings();
    else saveVrSettings(this.vr);
  }

  private applySettings() {
    saveVrSettings(this.vr);
    const next = vrPerfProfile(this.vr.perf);
    const changed = next.framebufferScale !== this.perf.framebufferScale;
    this.perf = next;
    this.wheel.lock = (this.vr.wheelLockDeg * Math.PI) / 180;
    this.host.pipeline.renderer.xr.setFoveation(this.perf.foveation);
    if (changed) {
      this.host.vrApplyQuality(this.perf.quality);
      this.culler?.invalidate();
    }
    if (this.bound) this.tune(this.bound);
  }

  private get grab() {
    return this.vr.steerMode === 'grab' && !this.fallback;
  }

  private tune(s: Session) {
    const c = s.car.cockpit;
    const grab = this.grab;
    c.setHandsVisible(!grab);
    c.drawInterval = this.perf.cockpitDrawMs;
    if (!grab) c.directWheel = null;
    this.wheel.lock = (this.vr.wheelLockDeg * Math.PI) / 180;
    this.sched.gap = this.perf.mirrorGap;
    s.mirrors.setFar(this.perf.mirrorFar);
    this.setLights(s, this.perf.singleHeadlight);
  }

  private setLights(s: Session, cheap: boolean) {
    for (const o of s.car.root.children) if ((o as THREE.PointLight).isPointLight) o.visible = !cheap;
    if (s.car.headlights[1]) s.car.headlights[1].visible = !cheap;
  }

  private bind(s: Session) {
    this.bound = s;
    this.drive.reset();
    this.wheel.reset();
    this.queued = [];
    this.sched = new MirrorScheduler(this.perf.mirrorGap);
    s.rig.setMode('cockpit');
    remapCarLayers(s.car.root, true);
    this.tune(s);
    const c = s.car.cockpit;
    const rear = c.mirrorPlanes.rear.parent!.position;
    this.head = new HeadCheck(mirrorLayout(c.eye, c.mirrorAnchors.left, c.mirrorAnchors.right, rear));
    let warm = 3;
    s.mirrors.scheduler = () => (s.paused && warm-- <= 0 ? null : this.sched.next(this.head?.glance ?? 'none'));
    s.rig.override = (dt) => this.updateRig(s, dt);
    this.prevCoach = s.onCoach;
    s.onCoach = (e) => {
      this.prevCoach?.(e);
      const p = hapticFor(e, s.quiet, settings.get().liveCoachHints);
      if (p) this.pulse(p);
    };
    this.culler = new DistanceCuller(s.bundle.world.group);
    this.floor = makeFloorFill(s.car.dims.width, s.car.dims.length);
    s.car.body.add(this.floor);
    this.placeSeat(s);
  }

  private unbind() {
    const s = this.bound;
    if (!s) return;
    this.bound = null;
    this.culler?.restore();
    this.culler = null;
    this.floor?.removeFromParent();
    this.floor?.geometry.dispose();
    this.floor = null;
    s.rig.override = null;
    s.rig.setMode('cockpit');
    s.mirrors.scheduler = null;
    s.mirrors.setFar(null);
    s.onCoach = this.prevCoach;
    s.car.cockpit.setHandsVisible(true);
    s.car.cockpit.drawInterval = 45;
    s.car.cockpit.directWheel = null;
    this.setLights(s, false);
    remapCarLayers(s.car.root, false);
    this.rig.removeFromParent();
  }

  // ——————————————— per frame ———————————————

  private hand(side: 'left' | 'right') {
    return this.hands.find((h) => h.src?.handedness === side && h.src.gamepad && !h.src.hand) ?? null;
  }

  private readGamepad(): StdPad | null {
    return findGamepad(navigator.getGamepads?.() as unknown as (StdPad | null)[]);
  }

  private say(text: string) {
    this.notice = text;
    this.noticeUntil = performance.now() + 3000;
    if (this.bound && !this.menu.open) this.tap?.push(text, 'info', 3000);
  }

  /** Polled every frame and on hot-plug events. */
  private pollGamepad() {
    this.gamepad = this.readGamepad();
    const change = this.watch.update(this.gamepad);
    if (!change || !this.fallback) return;
    this.padNav = false;
    if (change === 'connected') this.say('Oyun kumandası bağlandı');
    else {
      this.say('Oyun kumandasının bağlantısı kesildi');
      if (this.bound && !this.bound.paused && !this.bound.ended) this.pause();
    }
    this.pads = gamepadToVr(this.gamepad, this.menu.open);
    this.syncInput();
  }

  private frame(t: number, frame?: XRFrame) {
    if (!this.active) return;
    const dt = Math.max(0, Math.min(0.1, (t - this.last) / 1000));
    this.last = t;
    this.dt = dt;
    const space = this.host.pipeline.renderer.xr.getReferenceSpace();
    const pose = frame && space ? frame.getViewerPose(space) : null;
    if (pose) {
      const { position: p, orientation: o } = pose.transform;
      this.headPos.set(p.x, p.y, p.z);
      this.headQ.set(o.x, o.y, o.z, o.w);
      if (this.needCenter) this.recenter();
    }
    const hl = this.hand('left');
    const hr = this.hand('right');
    const fallback = !hl && !hr;
    if (fallback !== this.fallback) {
      this.fallback = fallback;
      this.host.input.ignoreGamepad = fallback && !settings.get().useWheelMapping;
      if (this.bound) this.tune(this.bound);
    }
    this.pollGamepad();
    this.readPads();
    const [l, r] = this.pads;
    if (this.notice && performance.now() > this.noticeUntil) this.notice = '';
    if (fallback && this.tapped && !this.menu.open && this.bound && !this.bound.ended && !this.gamepad) {
      this.tapped = false;
      this.say('Sürmek için Bluetooth oyun kumandası bağlayın');
      this.pause();
    }

    const s = this.host.session;
    if (s !== this.bound) {
      this.unbind();
      if (s && !this.host.vrLoading()) {
        this.bind(s);
        this.menu.hide();
      } else if (!s && !this.host.vrLoading() && !this.menu.open) {
        this.rig.position.set(0, 0, 0);
        this.rig.quaternion.identity();
        this.pages.main();
      }
    }
    if (this.bound && this.bound.paused && !this.bound.ended && !this.menu.open) this.pages.pause();
    if (this.bound && !this.bound.paused && !this.bound.ended && this.menu.open) this.menu.hide();

    if (this.menu.open !== this.menuWasOpen) this.syncInput();
    if (this.menu.open) this.updateMenu(dt, l, r);
    if (this.menu.open !== this.menuWasOpen) this.syncInput();

    this.tapped = false;
    if (!this.menu.open) this.reticle.visible = this.ring.visible = false;
    const grab = this.grab;
    for (const h of this.hands) h.model.visible = grab && !!this.bound && !this.menu.open;
    this.hud.group.visible = !!this.bound && !this.menu.open;

    if (this.bound) this.bound.update(dt);
    else {
      this.vignette.visible = false;
      this.render(this.lobby);
    }
  }

  private readPads() {
    if (!this.fallback) this.pads = [readPad(this.hand('left')?.src?.gamepad), readPad(this.hand('right')?.src?.gamepad)];
    else if (this.menu.open || this.host.input.ignoreGamepad) this.pads = gamepadToVr(this.gamepad, this.menu.open);
    else this.pads = [EMPTY_PAD, EMPTY_PAD];
  }

  private syncInput() {
    if (this.fallback) this.readPads();
    this.menuWasOpen = this.menu.open;
    this.drive.sync(this.pads[0], this.pads[1]);
    this.nav.sync(this.pads[0], this.pads[1]);
    this.hoverId = [null, null];
  }

  recenter() {
    recenterTransform(this.headPos, this.headQ, this.offset);
    this.needCenter = false;
    this.head?.reset();
  }

  private updateGazeMenu(dt: number, l: PadState, r: PadState) {
    const mesh = this.menu.panel.mesh;
    const look = this.vr.gaze ? 'Bakarak veya dokunarak seç' : 'Dokunarak seç';
    this.menu.setFooter(this.gamepad ? `Kumanda: gezin   ·   A: onayla   ·   B: geri   ·   ${look}` : `${look}   ·   Sürmek için oyun kumandası bağlayın`, this.notice);
    for (const h of this.hands) h.line.visible = h.dot.visible = false;
    const n = this.nav.update(dt, l, r);
    this.raycaster.ray.origin.copy(this.headPos).applyMatrix4(this.offset.matrixWorld);
    this.raycaster.ray.direction.set(0, 0, -1).applyQuaternion(this.headQ).transformDirection(this.offset.matrixWorld);
    const hit = this.raycaster.intersectObject(mesh, false)[0];
    const x = hit?.uv ? hit.uv.x * MENU_W : -1;
    const y = hit?.uv ? (1 - hit.uv.y) * MENU_H : -1;
    const w = this.menu.target(x, y);
    const id = w?.id ?? null;
    const page = this.menu.page?.id ?? '';
    if (page !== this.dwellPage) {
      this.dwellPage = page;
      // A short grace so a new page is not clicked through by accident
      this.dwell.update(0, id);
      this.dwell.t = -0.5;
    }
    const dir = this.raycaster.ray.direction;
    // Gamepad navigation keeps priority until the head turns clearly away
    if (n.move || n.adjust || n.select || n.back) {
      this.padNav = true;
      this.padLook.copy(dir);
    } else if (this.padNav && this.padLook.dot(dir) < 0.96) this.padNav = false;
    if (this.tapped) {
      this.tapped = false;
      this.padNav = false;
      if (id && this.menu.click(x, y)) {
        this.dwell.hold(id);
        return;
      }
    }
    if (n.select) {
      this.menu.select();
      this.dwell.hold(id);
      return;
    }
    if (n.back) {
      this.menu.back();
      this.dwell.hold(id);
      return;
    }
    if (n.move) this.menu.move(n.move);
    if (n.adjust) this.menu.adjust(n.adjust);
    const gazeOn = this.vr.gaze && !this.padNav && w?.kind !== 'area';
    if (id && !this.padNav) this.menu.hover(x, y, null);
    if (this.dwell.update(dt, id, gazeOn)) {
      this.menu.click(x, y);
      return;
    }
    this.reticle.visible = !!hit;
    const pr = this.dwell.progress;
    this.ring.visible = !!hit && pr > 0.1;
    if (hit) {
      this.reticle.position.copy(this.rig.worldToLocal(hit.point));
      this.ring.position.copy(this.reticle.position);
      this.ring.geometry.setDrawRange(0, Math.floor(pr * 32) * 6);
    }
  }

  private updateMenu(dt: number, l: PadState, r: PadState) {
    this.rig.updateMatrixWorld(true);
    if (this.fallback) return this.updateGazeMenu(dt, l, r);
    this.reticle.visible = this.ring.visible = false;
    this.menu.setFooter('Tetik: seç   ·   Çubuk: gezin   ·   A: onayla   ·   B: geri', '');
    const n = this.nav.update(dt, l, r);
    const mesh = this.menu.panel.mesh;
    let clicked = false;
    (['left', 'right'] as const).forEach((side, i) => {
      const h = this.hand(side);
      if (!h) return;
      h.ray.getWorldPosition(this.raycaster.ray.origin);
      h.ray.getWorldQuaternion(this.tmpQ);
      this.raycaster.ray.direction.set(0, 0, -1).applyQuaternion(this.tmpQ);
      const hit = this.raycaster.intersectObject(mesh, false)[0];
      h.line.visible = true;
      h.line.scale.z = hit ? hit.distance : 1.2;
      h.dot.visible = !!hit;
      if (!hit?.uv) {
        this.hoverId[i] = null;
        return;
      }
      h.dot.position.copy(this.rig.worldToLocal(hit.point.clone()));
      const x = hit.uv.x * MENU_W;
      const y = (1 - hit.uv.y) * MENU_H;
      // Focus follows only a change of target, so stick navigation still works
      this.hoverId[i] = this.menu.hover(x, y, this.hoverId[i]);
      if (n.click[i] && !clicked && this.menu.open) {
        clicked = this.menu.click(x, y);
        if (clicked) this.pulse({ intensity: 0.25, ms: 30 }, h);
      }
    });
    if (clicked || !this.menu.open) return;
    if (n.move) this.menu.move(n.move);
    if (n.adjust) this.menu.adjust(n.adjust);
    if (n.select) this.menu.select();
    else if (n.back) this.menu.back();
  }

  private mergeInput(f: FrameInput, dt: number) {
    const s = this.bound;
    if (!s || s.paused || s.ended || this.menu.open) {
      f.actions.clear();
      return;
    }
    const [l, r] = this.pads;
    let wheelSteer = 0;
    if (this.grab) {
      this.rig.updateMatrixWorld(true);
      this.tmpM.copy(s.car.cockpit.wheel.matrixWorld).invert();
      const g = (side: 'left' | 'right', p: PadState, i: number): HandGrab => {
        const h = this.hand(side);
        if (!h) return { held: false, x: 9, y: 9, z: 9 };
        const v = h.grip.getWorldPosition(this.tmp).applyMatrix4(this.tmpM);
        return { held: p.grip > (this.wheel.holding[i] ? 0.3 : 0.6), x: v.x, y: v.y, z: v.z };
      };
      const before = [...this.wheel.holding];
      wheelSteer = this.wheel.update(dt, [g('left', l, 0), g('right', r, 1)], s.dyn.speed);
      (['left', 'right'] as const).forEach((side, i) => {
        const h = this.hand(side);
        if (h && this.wheel.holding[i] && !before[i]) this.pulse({ intensity: 0.3, ms: 40 }, h);
      });
      s.car.cockpit.directWheel = this.wheel.angle;
    }
    const d = this.drive.update(dt, l, r, { steerMode: this.grab ? 'grab' : 'stick', transmission: settings.get().transmission, gearMode: s.dyn.gearMode, speed: s.dyn.speed, wheelSteer });
    f.drive.throttle = Math.max(f.drive.throttle, d.throttle);
    f.drive.brake = Math.max(f.drive.brake, d.brake);
    f.drive.handbrake = Math.max(f.drive.handbrake, d.handbrake);
    f.drive.clutch = Math.max(f.drive.clutch, d.clutch);
    if (Math.abs(d.steer) > Math.abs(f.drive.steer)) f.drive.steer = d.steer;
    f.horn = f.horn || d.horn;
    f.actions.delete('camera');
    f.actions.delete('recenter');
    if (f.actions.delete('pause')) this.pause();
    for (const a of [...d.actions, ...this.queued]) {
      if (a === 'pause') this.pause();
      else f.actions.add(a);
    }
    this.queued = [];
    if (d.recenter) {
      this.recenter();
      this.tap?.push('Görüş ortalandı', 'info', 1500);
    }
    f.glance = this.head?.glance ?? 'none';
    if (d.active || f.glance !== 'none') {
      f.active = true;
      this.host.input.markActive();
    }
  }

  private placeSeat(s: Session) {
    const st = settings.get();
    s.car.root.updateMatrixWorld(true);
    this.seat.copy(s.car.cockpit.eye);
    this.seat.y += st.seatHeight * 0.12;
    this.seat.z += st.seatForward * 0.12;
    placeRig(this.rig, s.car.root, s.car.body, this.seat, this.vr.horizonLock);
  }

  private updateRig(s: Session, dt: number) {
    this.placeSeat(s);
    this.culler?.update(s.dyn.x, s.dyn.z, this.perf.fogFar, this.perf.detailFar);
    // The desktop camera stays at the seat: LOD, rain and stars follow it
    s.rig.camera.position.copy(this.rig.position);
    const q = this.tmpQ.copy(this.offset.quaternion).multiply(this.headQ);
    const yaw = yawOf(q);
    const pitch = pitchOf(q);
    const live = !s.paused && !s.ended && !!this.head;
    if (live) {
      const c = s.car.cockpit;
      const eye = this.tmp.copy(this.headPos).applyMatrix4(this.offset.matrixWorld);
      s.car.body.worldToLocal(eye);
      this.head!.layout = mirrorLayout(eye, c.mirrorAnchors.left, c.mirrorAnchors.right, c.mirrorPlanes.rear.parent!.position);
      s.rig.reached = this.head!.update(dt, yaw, pitch, this.vr.headSensitivity);
    } else {
      this.head?.reset();
      s.rig.reached = 'none';
    }
    s.rig.headYaw = yaw;
    s.rig.headPitch = pitch;
    s.rig.shake = 0;
    if (this.perf.singleHeadlight) s.car.headlights[0].intensity *= 1.6;
    this.vigVel = damp(this.vigVel, s.dyn.accel, 4, dt);
    const target = live ? vignetteTarget(this.vr.vignette, s.dyn.yawRate, this.vigVel, s.dyn.speed) : 0;
    this.vig = damp(this.vig, target, target > this.vig ? 6 : 3, dt);
    this.vignette.material.uniforms.strength.value = this.vig;
    this.vignette.visible = this.vig > 0.02;
  }

  private render(scene: THREE.Scene) {
    if (this.rig.parent !== scene) scene.add(this.rig);
    if (!this.menu.open) for (const h of this.hands) h.line.visible = h.dot.visible = false;
    const s = this.bound;
    if (s) {
      const fog = scene.fog as THREE.Fog | null;
      if (fog && fog.far > this.perf.fogFar) {
        fog.far = this.perf.fogFar;
        fog.near = Math.min(fog.near, this.perf.fogFar * 0.15);
      }
      this.hudT -= this.dt;
      if (this.hudT <= 0 && this.hud.group.visible) {
        this.hudT = 0.1;
        this.updateHud(s);
      }
    }
    this.host.pipeline.renderer.render(scene, this.camera);
  }

  private updateHud(s: Session) {
    const tap = this.tap!;
    const now = performance.now();
    tap.toasts = tap.toasts.filter((t) => t.until > now);
    const r = s.runner;
    const cur = r?.objectives().find((o) => o.status === 'active');
    this.hud.update({
      cluster: tap.cluster,
      nav: s.bundle.nav.instruction,
      mission: r ? { title: cleanText(r.def.title), objective: cleanText(cur?.title ?? r.def.subtitle), hint: cleanText(expandPromptText(r.hint)), timer: formatTime(r.elapsed) } : null,
      meter: tap.meter,
      stimulus: tap.stimulus,
      toasts: tap.toasts,
      quiet: s.quiet,
      score: tap.score,
      glance: this.head?.glance ?? 'none',
      show: this.vr.hud,
      alert: tap.alert,
      need: tap.need,
      gap: tap.gap,
      chips: [...tap.chips.values()],
    });
  }

  private pulse(p: Pulse, only?: Hand) {
    if (!this.vr.haptics) return;
    if (this.fallback) {
      try {
        void (this.gamepad as Gamepad | null)?.vibrationActuator?.playEffect?.('dual-rumble', { duration: p.ms, strongMagnitude: p.intensity, weakMagnitude: p.intensity })?.catch?.(() => undefined);
      } catch {
        /* haptics are optional */
      }
      return;
    }
    for (const h of only ? [only] : this.hands) {
      const g = h.src?.gamepad as HapticPad | undefined;
      if (!g) continue;
      try {
        const act = g.hapticActuators?.[0];
        if (act?.pulse) void act.pulse(p.intensity, p.ms)?.catch?.(() => undefined);
        else void g.vibrationActuator?.playEffect?.('dual-rumble', { duration: p.ms, strongMagnitude: p.intensity, weakMagnitude: p.intensity })?.catch?.(() => undefined);
      } catch {
        /* haptics are optional */
      }
    }
  }
}
