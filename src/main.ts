import './style.css';
import './ui/theme';
import { actionsFor } from './input/bindings';
import * as THREE from 'three';
import { settings, qualityProfile, detectQuality, type QualityLevel } from './core/settings';
import { RenderPipeline } from './render/pipeline';
import { Input } from './input/input';
import { HeadTracker } from './input/headTracker';
import { Hud } from './ui/hud';
import { Screens, type AppApi } from './ui/screens';
import { renderReport } from './ui/report';
import { WorldBundle } from './game/worldBundle';
import { Session, type SessionConfig, type ReportData } from './game/session';
import { audio } from './audio/audio';
import { Companion } from './link/companion';
import { hostBridge, type HostSource } from './link/hostBridge';
import { isPhoneLike } from './link/device';
import { parseLinkCode } from './link/link';
import type { LinkState, LinkTelemetry } from './link/protocol';
import { experiment } from './coach/experiment';
import { exportExperimentSession, telemetryCsv } from './ui/sessionExport';
import { TIME_LABEL, WEATHER_LABEL } from './world/environment';
import { abortDrive, finishDrive, practiceActive } from './psych/ui';
import { VrManager, type VrHost } from './vr/manager';
import type { VrSettings } from './vr/settings';

type Mode = 'menu' | 'loading' | 'driving';

class App implements AppApi, HostSource, VrHost {
  private host = document.getElementById('app')!;
  private canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
  private camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.05, 4500);
  private placeholder = new THREE.Scene();
  pipeline: RenderPipeline;
  input = new Input();
  readonly head = new HeadTracker();
  hud: Hud;
  vr: VrManager | null = null;
  private screens: Screens;
  private bundles = new Map<'training' | 'city', WorldBundle>();
  private bundle: WorldBundle | null = null;
  session: Session | null = null;
  private mode: Mode = 'menu';
  private last = performance.now();
  private orbit = 0;
  readonly detectedQuality: QualityLevel;
  perf = { ms: 0, calls: 0, tris: 0 };
  readonly isPhone = isPhoneLike();
  readonly companion: Companion;
  /** The companion dashboard covers the screen — skip 3D rendering meanwhile. */
  private suspended = false;
  private cityQueued = false;
  private menuPlayer = { x: 40, z: -30, heading: 0, speed: 0, length: 4, width: 1.8 };

  constructor() {
    this.pipeline = new RenderPipeline(this.canvas, this.placeholder, this.camera);
    this.detectedQuality = detectQuality(this.pipeline.renderer.getContext());
    if (settings.get().qualityAuto) settings.update({ quality: this.detectedQuality });
    this.pipeline.apply(qualityProfile(settings.get().quality));
    this.hud = new Hud(this.host);
    this.hud.setVisible(false);
    this.hud.onToast = (text, kind) => hostBridge.notice(text, kind);
    this.companion = new Companion(document.body);
    this.companion.onVisibility = (v) => {
      this.suspended = v;
      if (v) this.session?.setPaused(true);
      else {
        this.last = performance.now();
        if (!this.isPhone) this.buildMenuCity();
        const s = this.session;
        if (this.mode === 'driving' && s && !s.ended && !this.screens.overlayOpen && !this.screens.menusVisible) this.screens.pauseMenu();
        else this.screens.refresh();
      }
    };
    this.screens = new Screens(this.host, this);
    this.screens.onOverlayChange = (open) => {
      if (open) this.session?.setPaused(true);
    };
    window.addEventListener('resize', () => this.pipeline.resize());
    this.pipeline.resize();
    window.addEventListener('keydown', (e) => this.overlayKeys(e), true);
    settings.on('change', ({ keys }) => {
      if (keys.includes('webcamPreview')) this.head.setPreviewVisible(settings.get().webcamPreview);
      if (keys.includes('scanMode') && settings.get().scanMode === 'webcam' && this.session) void this.head.start(this.host);
    });
    // unlock audio on the first interaction
    const unlock = () => {
      audio.unlock();
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
    hostBridge.attach(this);
    // A phone that opened the PC's pairing link (#baglan=CODE) or was paired minutes ago goes straight to the dashboard
    const hash = new URLSearchParams(location.hash.slice(1));
    const search = new URLSearchParams(location.search);
    const rawJoin = hash.get('baglan') ?? search.get('baglan');
    const joinCode = rawJoin && !experiment.active ? parseLinkCode(rawJoin) : null;
    if (rawJoin != null) {
      // Drop the code from the address bar / history
      hash.delete('baglan');
      search.delete('baglan');
      const q = search.toString();
      const h = hash.toString();
      history.replaceState(null, '', location.pathname + (q ? `?${q}` : '') + (h ? `#${h}` : ''));
    }
    if (joinCode) this.companion.join(joinCode);
    else if (!experiment.active && this.companion.resumeSaved()) this.companion.open();
    // (after the link resume above: the phone's main-menu QR card starts a fresh pairing otherwise)
    this.screens.show('main');
    // Build the city in the background for the animated menu (deferred while the dashboard is up).
    // Phones skip it: they are mostly companion displays, and a drive builds its map on demand anyway.
    if (!this.suspended && !this.isPhone) this.buildMenuCity();
    this.vr = new VrManager(this);
    requestAnimationFrame((t) => this.frame(t));
  }

  // ——————————————————————————— VR hooks ———————————————————————————

  vrAvailable() {
    return !!this.vr?.available && !this.vr.active;
  }

  vrSettings() {
    return this.vr!.vr;
  }

  setVr(patch: Partial<VrSettings>) {
    this.vr?.update(patch);
  }

  enterVr() {
    return this.vr ? this.vr.enter() : Promise.resolve(false);
  }

  vrAvailabilityChanged() {
    if (this.screens.menusVisible) this.screens.refresh();
    else if (document.querySelector('.pause')) this.screens.pauseMenu();
  }

  vrLoading() {
    return this.mode === 'loading';
  }

  vrApplyQuality(q: ReturnType<typeof qualityProfile>) {
    for (const b of this.bundles.values()) b.applyQuality(q);
    this.session?.applyQuality(q);
  }

  vrCloseDesktopUi() {
    this.screens.closeOverlay();
    if (this.session) this.screens.hideMenus();
    else if (this.screens.pageBusy) {
      // A DOM practice test cannot be seen inside the headset
      this.screens.hideMenus();
      this.screens.show('main');
    }
  }

  vrEnded() {
    this.qualityChanged();
    this.last = performance.now();
    const s = this.session;
    if (s && !s.ended) {
      this.screens.hideMenus();
      this.screens.pauseMenu();
    } else if (!s) {
      this.useMenuBackground();
      this.screens.refresh();
    }
  }

  private buildMenuCity() {
    if (this.cityQueued) return;
    this.cityQueued = true;
    this.screens.loading('Şehir oluşturuluyor…');
    setTimeout(() => {
      this.getBundle('city');
      if (this.mode === 'menu') this.useMenuBackground();
      this.screens.loading(null);
    }, 30);
  }

  private getBundle(id: 'training' | 'city'): WorldBundle {
    let b = this.bundles.get(id);
    // Experiments always use the same neutral city
    const province = experiment.active ? 0 : settings.get().province;
    if (b && b.province !== province) {
      b.dispose();
      b = undefined;
    }
    if (!b) {
      b = new WorldBundle(id, this.pipeline.renderer, this.vr?.quality ?? qualityProfile(settings.get().quality), province);
      this.bundles.set(id, b);
    }
    return b;
  }

  private useMenuBackground() {
    const b = this.bundles.get('city');
    if (!b) return;
    this.bundle = b;
    b.reset();
    b.env.set('sunset', 'clear');
    b.world.setNight(b.env.nightFactor);
    b.world.setWet(0);
    b.traffic.lightsOn = true;
    b.setDensity(qualityProfile(settings.get().quality), 1, 1);
    b.traffic.populate(this.menuPlayer, true);
    b.peds.populate(this.menuPlayer.x, this.menuPlayer.z, true);
    this.pipeline.setScene(b.scene);
    this.pipeline.setBloom(0.6);
    this.pipeline.renderer.toneMappingExposure = b.env.exposure;
    this.camera.layers.set(0);
    this.camera.layers.enable(3);
  }

  // ——————————————————————————— AppApi ———————————————————————————

  startSession(cfg: SessionConfig) {
    audio.unlock();
    // Experiment: identity/condition are frozen for the drive; a fixed seed repeats the traffic
    if (experiment.active) {
      experiment.locked = true;
      const seed = experiment.get().seed;
      cfg = { ...cfg, seed: seed ?? undefined };
    } else cfg = { ...cfg, seed: undefined };
    this.screens.hideMenus();
    this.screens.closeOverlay();
    this.mode = 'loading';
    this.screens.loading(cfg.mapId === 'city' ? 'Şehir hazırlanıyor…' : 'Eğitim alanı hazırlanıyor…');
    setTimeout(() => {
      this.session?.dispose();
      const b = this.getBundle(cfg.mapId);
      this.bundle = b;
      this.pipeline.setScene(b.scene);
      const q = this.vr?.quality ?? qualityProfile(settings.get().quality);
      this.session = new Session(b, cfg, {
        pipeline: this.pipeline,
        camera: this.camera,
        input: this.input,
        head: this.head,
        hud: this.hud,
        quality: q,
        ui: {
          openPause: () => this.screens.pauseMenu(),
          openMissionBoard: () => this.screens.missionBoard(!!this.session?.runner),
          openBigMap: () => this.screens.bigMap(),
          openHelp: () => this.screens.helpOverlay(),
          showReport: (d) => this.showReport(d),
        },
      });
      this.session.onCoach = (e) => hostBridge.coachEvent(e);
      this.session.onSegment = () => hostBridge.segmentStart();
      hostBridge.segmentStart();
      this.hud.setVisible(true);
      this.mode = 'driving';
      this.screens.loading(null);
      this.input.flush();
      if (settings.get().scanMode === 'webcam') void this.head.start(this.host);
      this.last = performance.now();
    }, 40);
  }

  resume() {
    if (!this.session) return;
    this.screens.hideMenus();
    this.hud.setVisible(true);
    this.session.setPaused(false);
    this.last = performance.now();
  }

  finishSegment() {
    this.session?.finishSegment();
  }

  restartSession() {
    if (!this.session) return;
    this.session.restart();
    this.resume();
  }

  quitToMenu() {
    this.session?.bundle.world.updateLod(0, 0, 1e9);
    this.session?.dispose();
    this.session = null;
    this.head.stop();
    this.hud.setVisible(false);
    this.screens.closeOverlay();
    this.mode = 'menu';
    experiment.locked = false;
    this.useMenuBackground();
    this.screens.show('main');
    if (practiceActive() || this.toPractice) {
      abortDrive();
      this.toPractice = false;
      if (!experiment.active) this.screens.show('psych');
    }
  }

  startBoardMission(id: string) {
    this.session?.startBoardMission(id);
    this.resume();
  }

  qualityChanged() {
    const q = qualityProfile(settings.get().quality);
    this.pipeline.apply(q);
    this.pipeline.resize();
    for (const b of this.bundles.values()) b.applyQuality(q);
    this.session?.applyQuality(q);
  }

  inSession() {
    return !!this.session;
  }

  sessionMapId() {
    return this.session?.bundle.map.id ?? null;
  }

  clearMapTarget() {
    this.session?.clearMapTarget();
  }

  bigMap(canvas: HTMLCanvasElement) {
    const s = this.session;
    if (!s) return null;
    const g = canvas.getContext('2d')!;
    const pos = s.position;
    const map = s.bundle.mapRenderer.drawFull(g, canvas.width, canvas.height, {
      player: pos,
      route: s.routeLine(),
      markers: s.bundle.markerList(),
      trail: s.trailPoints,
    });
    return (sx: number, sy: number) => {
      const dest = s.navDestination();
      if (dest && map.near(sx, sy, dest.x, dest.z)) {
        s.clearMapTarget();
        return true;
      }
      const p = map.at(sx, sy);
      s.navigateTo(p.x, p.z);
      return false;
    };
  }

  private toPractice = false;

  private showReport(d: ReportData) {
    const s = this.session;
    if (!s) return;
    if (d.mission?.def.practice && practiceActive()) {
      finishDrive(d.mission.success, d.stats.reactionTimes);
      this.toPractice = true;
      s.setPaused(true);
      setTimeout(() => this.quitToMenu(), 0);
      return;
    }
    hostBridge.report(d);
    s.setPaused(true);
    this.hud.setVisible(false);
    if (experiment.active) exportExperimentSession(d, s.csv(), experiment.get().autoExport);
    const actions = {
      onContinue: () => {
        this.screens.closeOverlay();
        s.continueFree();
        this.resume();
      },
      onRetry: () => {
        this.screens.closeOverlay();
        if (d.mission) {
          this.startSession({ ...s.cfg, mode: 'mission', missionId: d.mission.def.id, mapId: d.mission.def.map });
        } else {
          s.restart();
          this.resume();
        }
      },
      onMenu: () => this.quitToMenu(),
      csv: () => telemetryCsv(d, s.csv()),
    };
    this.vr?.onReport(d, actions);
    // Control condition: no scores or report — just a neutral end screen (files are still exported)
    if (s.quiet) this.screens.experimentDone(d, actions);
    else renderReport(this.screens.report(), d, s.bundle.mapRenderer, actions);
  }

  // ——————————————————————————— companion link (HostSource) ———————————————————————————

  linkState(): Omit<LinkState, 'feedback'> {
    const s = this.session;
    if (this.mode !== 'driving' || !s) return { mode: this.mode === 'loading' ? 'loading' : 'menu', map: '', conditions: '', mission: null };
    const env = s.bundle.env;
    const r = s.runner;
    return {
      mode: s.ended ? 'report' : s.paused ? 'paused' : 'driving',
      map: s.bundle.map.name,
      conditions: `${TIME_LABEL[env.time]} · ${WEATHER_LABEL[env.weather]}`,
      mission: r ? { icon: r.def.icon, title: r.def.title, subtitle: r.def.subtitle, objectives: r.objectives().map((o) => ({ title: o.title, status: o.status })) } : null,
    };
  }

  linkTelemetry(): LinkTelemetry | null {
    const s = this.session;
    if (this.mode !== 'driving' || !s || s.ended || s.paused) return null;
    return s.linkTelemetry();
  }

  remotePause() {
    const s = this.session;
    if (this.mode !== 'driving' || !s || s.ended || s.paused) return;
    this.screens.pauseMenu();
  }

  remoteResume() {
    const s = this.session;
    if (this.mode !== 'driving' || !s || s.ended || !s.paused) return;
    this.screens.closeOverlay();
    this.screens.hideMenus();
    this.resume();
  }

  // ——————————————————————————— overlays & keys ———————————————————————————

  private overlayKeys(e: KeyboardEvent) {
    if (this.mode !== 'driving' || !this.session) return;
    const open = this.screens.overlayOpen;
    const menus = !document.getElementById('menu-root')!.classList.contains('hidden');
    if (menus) {
      if (e.code === 'Escape') {
        e.stopPropagation();
        this.screens.back();
      }
      return;
    }
    if (!open) return;
    if (this.session.ended) return; // report visible: buttons only
    const acts = actionsFor(e.code);
    if (e.code === 'Escape' || acts.some((a) => a === 'pause' || a === 'map' || a === 'missions' || a === 'help')) {
      e.preventDefault();
      e.stopPropagation();
      this.screens.closeOverlay();
      this.resume();
    }
  }

  // ——————————————————————————— loop ———————————————————————————

  private frame(t: number) {
    requestAnimationFrame((tt) => this.frame(tt));
    if (this.vr?.active) return; // the headset drives its own loop
    const dt = Math.max(0, Math.min(0.1, (t - this.last) / 1000));
    this.last = t;
    // Companion dashboard up, or a menu overlay (e.g. the QR scanner) covering the animated city: save the GPU
    if (this.suspended || (this.mode === 'menu' && (this.screens.overlayOpen || this.screens.pageBusy))) return;
    if (this.mode === 'driving' && this.session) {
      const t0 = performance.now();
      const info = this.pipeline.renderer.info;
      info.autoReset = false;
      info.reset();
      this.session.update(dt);
      this.perf = { ms: performance.now() - t0, calls: info.render.calls, tris: info.render.triangles };
      return;
    }
    const b = this.bundle;
    if (!b) {
      this.pipeline.render();
      return;
    }
    // Animated menu background: slow orbit over the live city
    this.orbit += dt * 0.035;
    const cx = 40;
    const cz = -30;
    const r = 360;
    this.camera.position.set(cx + Math.cos(this.orbit) * r, 175 + Math.sin(this.orbit * 0.7) * 20, cz + Math.sin(this.orbit) * r);
    this.camera.lookAt(cx, 0, cz);
    this.camera.fov = 55;
    this.camera.updateProjectionMatrix();
    this.menuPlayer.x = cx;
    this.menuPlayer.z = cz;
    const sdt = Math.min(dt, 0.05);
    b.signals.update(sdt);
    b.traffic.update(sdt, this.menuPlayer, b.peds.onRoad());
    b.peds.update(sdt, this.menuPlayer, b.traffic.cars);
    b.traffic.render(sdt, cx, cz, (t / 400) % 2 < 1, 260);
    b.env.update(sdt, new THREE.Vector3(cx, 0, cz), this.camera);
    b.world.update(t / 1000);
    this.pipeline.render();
  }
}

const app = new App();
// Debug / automation hook
(window as unknown as { __ssc: App }).__ssc = app;
