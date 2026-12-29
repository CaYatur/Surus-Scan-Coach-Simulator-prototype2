import type { StressStats } from '../psych/core';
import type { AICar } from '../traffic/aiTraffic';
import type { Lane, RoadNetwork } from '../world/roadNetwork';
import { ruleAt } from '../world/roadRules';
import type { MissionDef, MissionHost, Step } from './mission';

/** Measurements of the current practice drive, read when it ends. */
export const practiceRun: { stress: StressStats | null; phases: number } = { stress: null, phases: 0 };

/** An unfinished patience run (abandoned or never reaching the junction) is scored only after a collision. */
export function stressScorable(success: boolean, s: StressStats | null): s is StressStats {
  return !!s && (success || s.collisions > 0);
}

/** Keep the lights ahead green: the empty practice road must not punish driving on. */
function greenWave(step: Step): Step {
  return {
    ...step,
    start(h, c) {
      for (const n of h.net.nodes) if (n.signalized) for (const d of ['N', 'E', 'S', 'W'] as const) if (n.arms[d]) h.signals.override(n, d, 'green');
      step.start?.(h, c);
    },
  };
}

/** Long multi-lane approach to a signalised junction, preferably with a no-overtaking stretch. */
export function stressLane(net: RoadNetwork): Lane | null {
  const c = net.lanes.filter((l) => l.index === 0 && l.edge.cls === 'boulevard' && l.edge.spec.lanes >= 2 && l.path.length > 500 && l.endNode.signalized && l.outs.some((o) => o.turn === 'S'));
  return c.find((l) => ruleAt(net.rules, l.edge, l.dir, 200, 'noOvertake')) ?? c[0] ?? null;
}

const side = (l: Lane) => (l.dir === 1 ? l.edge.lanesFwd : l.edge.lanesBwd)[1];
const pose = (l: Lane, s: number) => {
  const p = { x: 0, z: 0, h: 0 };
  l.path.sample(s, p);
  return p;
};
const along = (l: Lane, h: MissionHost) => {
  const p = h.player();
  const o = pose(l, 0);
  return (p.x - o.x) * Math.sin(l.heading) + (p.z - o.z) * Math.cos(l.heading);
};

function stressSteps(h: MissionHost): Step[] {
  const lane = stressLane(h.net)!;
  const S: StressStats = { honks: 0, tailgate: 0, harsh: 0, creep: 0, ranRed: false, collisions: 0, overtook: 0 };
  practiceRun.stress = S;
  practiceRun.phases = 0;
  const st = h.monitor.stats;
  let harsh0 = 0;
  let grace = 0;
  const harshNow = () => st.hardBrake + st.hardAccel + st.harshCorner;
  const track = (dt: number, car: AICar | null) => {
    const p = h.player();
    S.honks = st.honks;
    S.collisions = st.collisions.vehicle + st.collisions.hard;
    const now = harshNow();
    if (now > harsh0 && grace <= 0) S.harsh += now - harsh0;
    harsh0 = now;
    grace -= dt;
    if (car && p.kmh > 10) {
      const lead = h.traffic.leadOf(p, 40);
      // clearly closer than half the required gap
      if (lead && lead.car === car && lead.gap < Math.max(p.length, p.kmh / 4)) S.tailgate += dt;
    }
  };
  const left = (car: AICar | null) => {
    if (!car || car.lane?.edge !== lane.edge) return false;
    return car.s < along(lane, h) - 2;
  };
  let slow: AICar | null = null;
  let cut: AICar | null = null;
  let stopAt = -1;
  let waited = 0;
  let cutT = -1;
  const node = lane.endNode;
  const release = () => h.signals.clearOverrides();

  return [
    {
      title: 'Öndeki aracın arkasında ilerleyin',
      hint: 'Varış noktasına zamanında yetişmeniz gerekiyor. Sağ şeritte kalın.',
      voice: 'Şeridinizde kalın ve ilerleyin.',
      start() {
        harsh0 = harshNow();
        slow = h.traffic.spawnAt(lane, 70, 0.5, 'van');
        if (slow) {
          slow.speedCap = 28;
          slow.lcCooldown = 999;
        }
        h.signals.override(node, lane.arm, 'green');
      },
      update(_h, dt, c) {
        track(dt, slow);
        h.meter('Zaman baskısı', Math.max(0, 100 - (c.t / 28) * 100));
        if (left(slow)) {
          S.overtook = 1;
          return 'done';
        }
        return c.t > 28 || along(lane, h) > 260 ? 'done' : null;
      },
      end() {
        h.meter(null);
        practiceRun.phases++;
        if (slow) {
          // the slow vehicle pulls aside and speeds off
          slow.speedCap = 80;
          slow.aMax = 3;
          h.traffic.forceLaneChange(slow, side(lane));
        }
      },
    },
    {
      title: 'Kavşağa doğru devam edin',
      hint: 'Aynı şeritte ilerlemeye devam edin.',
      start() {
        cutT = -1;
      },
      update(_h, dt, c) {
        const p = h.player();
        const s = along(lane, h);
        if (cutT < 0 && c.t > 3 && p.kmh > 25) {
          const gap = 14 + p.speed * 0.8;
          cut = h.traffic.spawnAt(side(lane), s + gap + p.length, 0.8, 'hatch');
          if (cut) {
            cut.v = p.speed * 0.9;
            cut.speedCap = Math.max(25, p.kmh * 0.7);
            h.traffic.forceLaneChange(cut, lane);
            cutT = 0;
            grace = 5; // braking for the cut-in itself is expected
          }
        }
        track(dt, cutT > 4 ? cut : null);
        if (cutT >= 0) cutT += dt;
        if (left(cut)) S.overtook = 1;
        return cutT > 10 || c.t > 30 || s > lane.stopS - 110 ? 'done' : null;
      },
      end() {
        practiceRun.phases++;
        if (cut) cut.speedCap = 90;
      },
    },
    {
      title: 'Işıkta bekleyin',
      hint: 'Kırmızı ışıkta durma çizgisinin gerisinde bekleyin. Yeşil yanınca devam edin.',
      start() {
        h.signals.override(node, lane.arm, 'red');
        for (const d of ['N', 'E', 'S', 'W'] as const) if (d !== lane.arm && node.arms[d]) h.signals.override(node, d, (d === 'N' || d === 'S') === (lane.arm === 'N' || lane.arm === 'S') ? 'red' : 'green');
        for (const car of [slow, cut]) if (car && car.lane?.edge === lane.edge && car.s - along(lane, h) > 0 && along(lane, h) < lane.stopS - 60) car.speedCap = 100;
      },
      update(_h, dt, c) {
        track(dt, null);
        const p = h.player();
        const front = along(lane, h) + p.length / 2;
        // clear scripted cars out of the way so the player waits at the line itself
        for (const car of [slow, cut]) if (car && car.lane?.edge === lane.edge && car.s > lane.stopS - 45) h.traffic.remove(car);
        if (waited < 25) {
          if (front > lane.stopS + 3) {
            S.ranRed = true;
            return 'done';
          }
          if (stopAt < 0 && p.kmh < 1 && front > lane.stopS - 40) stopAt = front;
          if (stopAt >= 0) {
            waited += dt;
            S.creep = Math.max(S.creep, front - stopAt);
          } else if (c.t > 90) return 'fail';
          if (waited >= 25) {
            release();
            for (const d of ['N', 'E', 'S', 'W'] as const) if (node.arms[d]) h.signals.override(node, d, d === lane.arm ? 'green' : 'red');
            grace = 4;
          }
          return null;
        }
        waited += dt;
        return front > lane.stopS + 8 || waited > 40 ? 'done' : null;
      },
      end() {
        release();
        practiceRun.phases++;
      },
      failText: 'Kavşağa ulaşılamadı',
    },
  ];
}

export function practiceMissions(reaction: (kmh: number, title: string) => Step): MissionDef[] {
  return [
    {
      id: 'psy-brake', title: 'Fren Tepkisi', subtitle: 'Alıştırma · tepki hızı', description: 'Üç ani uyarıya frenle tepki.', map: 'training', icon: '🦶', difficulty: 1, minutes: 2, category: 'skill', practice: true,
      conditions: { time: 'noon', weather: 'clear', traffic: 0, peds: 0 }, spawn: { x: -240, z: -48, heading: Math.PI / 2 }, skills: ['Tepki'],
      steps: () => [greenWave(reaction(30, 'Fren tepkisi 1')), reaction(35, 'Fren tepkisi 2'), reaction(40, 'Fren tepkisi 3')],
    },
    {
      id: 'psy-patience', title: 'Sabır ve Stres', subtitle: 'Alıştırma · sakin sürüş', description: 'Yavaş araç, önüne kırma ve uzun kırmızı ışık.', map: 'city', icon: '🧘', difficulty: 2, minutes: 3, category: 'city', practice: true,
      conditions: { time: 'noon', weather: 'clear', traffic: 0, peds: 0 }, skills: ['Sabır'],
      spawnFor: (net) => {
        const l = stressLane(net);
        if (!l) return null;
        const p = pose(l, 30);
        return { x: p.x, z: p.z, heading: p.h };
      },
      steps: stressSteps,
    },
  ];
}
