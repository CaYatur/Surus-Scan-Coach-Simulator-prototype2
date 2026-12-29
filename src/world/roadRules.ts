import { mulberry32, angleDiff } from '../core/math';
import type { Dir4, Lane, RoadEdge, RoadNetwork, RoadNode, Turn } from './roadNetwork';
import type { SignKind } from './textures';

/** Main road (anayol) or side road (tali yol). */
export type RoadRole = 'anayol' | 'tali';
export const ROLE_LABEL: Record<RoadRole, string> = { anayol: 'Anayol', tali: 'Tali yol' };

export const OPPOSITE: Record<Dir4, Dir4> = { N: 'S', S: 'N', E: 'W', W: 'E' };
const ALL: Dir4[] = ['N', 'E', 'S', 'W'];

/** Role of a road line: explicit flag, otherwise avenues and above are main roads. */
export function roleOf(rank: number, explicit?: RoadRole): RoadRole {
  return explicit ?? (rank >= 3 ? 'anayol' : 'tali');
}

/** Is the north–south line the major one at this crossing? */
export function nsIsMajor(n: RoadNode, nsRank: number, ewRank: number): boolean {
  const a = roleOf(nsRank, n.nsLine.role) === 'anayol';
  const b = roleOf(ewRank, n.ewLine.role) === 'anayol';
  if (a !== b) return a;
  return nsRank >= ewRank;
}

/** Does this arm have priority at an unsignalized priority junction? */
export function hasPriority(n: RoadNode, arm: Dir4): boolean {
  if (!n.priority) return false;
  return (arm === 'N' || arm === 'S') === (n.priority === 'ns');
}

// ——————————————————————————— right of way ———————————————————————————

export type TrafficActor = {
  x: number;
  z: number;
  v: number;
  s: number;
  lane: Lane | null;
  conn: { node: RoadNode; from: Lane; to: Lane; turn: Turn } | null;
  next?: { turn: Turn } | null;
};

/**
 * Priority vehicle the player would cut off by entering from a side-road approach.
 * Covers vehicles approaching on the main road and vehicles already inside the junction.
 */
export function priorityConflict<T extends TrafficActor>(n: RoadNode, arm: Dir4, cars: readonly T[], horizon = 3.2): T | null {
  for (const c of cars) {
    if (c.conn && c.conn.node === n) {
      if (c.conn.from.arm !== arm && (n.control[c.conn.from.arm] ?? 'none') === 'none' && c.v > 1 && n.kind === 'junction') return c;
      continue;
    }
    if (!c.lane || c.lane.endNode !== n || c.lane.arm === arm) continue;
    if ((n.control[c.lane.arm] ?? 'none') !== 'none') continue;
    const rem = c.lane.path.length - c.s;
    if (c.v > 3 && rem / c.v < horizon) return c;
  }
  return null;
}

/** Oncoming through traffic that a left turn must yield to. */
export function oncomingConflict<T extends TrafficActor>(n: RoadNode, arm: Dir4, cars: readonly T[], horizon = 2.5): T | null {
  const opp = OPPOSITE[arm];
  for (const c of cars) {
    if (c.conn && c.conn.node === n && c.conn.from.arm === opp && c.conn.turn !== 'L' && c.v > 1.5) return c;
    if (!c.lane || c.lane.endNode !== n || c.lane.arm !== opp || c.next?.turn === 'L') continue;
    const rem = c.lane.path.length - c.s;
    if (c.v > 3 && rem / c.v < horizon) return c;
  }
  return null;
}

// ——————————————————————————— signed rules ———————————————————————————

export type RuleKind = 'noOvertake' | 'noParking' | 'noStopping' | 'roadWorks' | 'slippery' | 'children' | 'pedAhead';

export type RoadRule = {
  kind: RuleKind;
  edge: RoadEdge;
  dir: 1 | -1;
  /** Extent in lane coordinates (metres from the start of the travel direction). */
  s0: number;
  s1: number;
  /** Speed limit inside the stretch (km/h), 0 = none. */
  limit: number;
};

export type TurnRule = {
  node: RoadNode;
  arm: Dir4;
  sign: SignKind;
  /** Movements forbidden from this approach. */
  banned: (Turn | 'U')[];
};

export type SignSpot = { kind: SignKind; lane: Lane; s: number };

export const RULE_INFO: Record<RuleKind, { sign: SignKind; label: string }> = {
  noOvertake: { sign: 'noOvertake', label: 'Öndeki taşıtı geçmek yasak' },
  noParking: { sign: 'noParking', label: 'Park etmek yasak' },
  noStopping: { sign: 'noStopping', label: 'Duraklamak ve park etmek yasak' },
  roadWorks: { sign: 'roadWorks', label: 'Yol çalışması' },
  slippery: { sign: 'slippery', label: 'Kaygan yol' },
  children: { sign: 'children', label: 'Çocuklar geçebilir' },
  pedAhead: { sign: 'pedAhead', label: 'Yaya geçidi yaklaşıyor' },
};

export type RoadRules = {
  rules: RoadRule[];
  turns: TurnRule[];
  spots: SignSpot[];
  byEdge: Map<number, RoadRule[]>;
  turnAt: Map<string, TurnRule>;
};

export const turnKey = (n: RoadNode, arm: Dir4) => `${n.id}:${arm}`;

export function turnBetween(hin: number, hout: number): Turn | 'U' {
  const dh = angleDiff(hout, hin);
  if (Math.abs(dh) > 2.6) return 'U';
  return Math.abs(dh) < 0.5 ? 'S' : dh > 0 ? 'L' : 'R';
}

function movements(net: RoadNetwork, n: RoadNode, arm: Dir4): Map<Turn | 'U', RoadEdge> {
  const out = new Map<Turn | 'U', RoadEdge>();
  const ins = net.incomingLanes(n, arm);
  if (!ins.length) return out;
  for (const d of ALL) {
    if (d === arm) continue;
    const o = net.outgoingLanes(n, d);
    if (o.length) out.set(turnBetween(ins[0].heading, o[0].heading), o[0].edge);
  }
  return out;
}

const lanesOf = (e: RoadEdge) => [e.lanesFwd[0], e.lanesBwd[0]].filter((l): l is Lane => !!l);

/**
 * Deterministic placement of signed rules. Runs after lanes exist and before connectors are
 * built, so banned turns are removed from the graph used by AI traffic and navigation.
 */
export function planRules(net: RoadNetwork): RoadRules {
  const R: RoadRules = { rules: [], turns: [], spots: [], byEdge: new Map(), turnAt: new Map() };
  const map = net.map;
  const rng = mulberry32(map.seed ^ 0x7a11c);
  const town = map.town?.rect;
  const inTown = (x: number, z: number) => !town || (x > town.minX && x < town.maxX && z > town.minZ && z < town.maxZ);
  const spot = (kind: SignKind, lane: Lane, s: number) => R.spots.push({ kind, lane, s: Math.max(4, Math.min(lane.path.length - 4, s)) });
  const addRule = (kind: RuleKind, lane: Lane, s0: number, s1: number, limit = 0) => {
    const r: RoadRule = { kind, edge: lane.edge, dir: lane.dir, s0, s1, limit };
    R.rules.push(r);
    const list = R.byEdge.get(lane.edge.id) ?? [];
    list.push(r);
    R.byEdge.set(lane.edge.id, list);
    spot(RULE_INFO[kind].sign, lane, s0);
    if (kind === 'noOvertake') spot('noOvertakeEnd', lane, s1);
  };
  const addTurn = (node: RoadNode, arm: Dir4, sign: SignKind, banned: (Turn | 'U')[]) => {
    const t: TurnRule = { node, arm, sign, banned };
    R.turns.push(t);
    R.turnAt.set(turnKey(node, arm), t);
    const lane = net.incomingLanes(node, arm)[0];
    spot(sign, lane, lane.stopS - 14);
  };

  for (const e of net.edges) {
    for (const lane of lanesOf(e)) {
      const n = lane.endNode;
      const L = lane.path.length;
      if (hasPriority(n, lane.arm) && L > 40) {
        spot('priority', lane, L > 200 ? L - 60 : Math.min(L - 20, 14));
        if (L > 150) spot('priorityAhead', lane, L - 110);
      }
      // End of priority road: priority is lost at the next junction
      const startArm = net.armOf(lane.startNode, e);
      if (startArm && hasPriority(lane.startNode, startArm) && n.kind === 'junction' && n.armCount >= 3 && !n.signalized && !hasPriority(n, lane.arm) && L > 50) spot('priorityEnd', lane, L - 30);
      for (const z of e.zebras) {
        const s = lane.dir === 1 ? z : e.length - z;
        if (s > 45) addRule('pedAhead', lane, s - 40, s);
      }
      // Mandatory direction where the road ends in a T
      if (n.kind === 'junction' && n.armCount === 3 && !n.arms[OPPOSITE[lane.arm]] && L > 50) {
        const mv = movements(net, n, lane.arm);
        const sign: SignKind | null = mv.has('L') && mv.has('R') ? 'mustLeftRight' : mv.has('L') ? 'mustLeft' : mv.has('R') ? 'mustRight' : null;
        if (sign && e.cls !== 'highway') spot(sign, lane, lane.stopS - 12);
      }
    }
  }

  if (!map.signedRules) return R;

  const nearLandmark = (x: number, z: number, d: number) => map.landmarks.some((l) => Math.hypot(l.x - x, l.z - z) < d) || Math.hypot(map.spawn.x - x, map.spawn.z - z) < d;

  // Turn restrictions: a handful, spread out, never near landmarks
  const want: { sign: SignKind; banned: Turn[]; count: number }[] = [
    { sign: 'noLeft', banned: ['L'], count: 3 },
    { sign: 'noRight', banned: ['R'], count: 2 },
    { sign: 'mustStraight', banned: ['L', 'R'], count: 2 },
    { sign: 'mustStraightRight', banned: ['L'], count: 1 },
    { sign: 'mustStraightLeft', banned: ['R'], count: 1 },
  ];
  const chosen: RoadNode[] = [];
  const candidates = net.nodes.filter((n) => n.kind === 'junction' && n.armCount === 4 && !n.highway && !nearLandmark(n.x, n.z, 150));
  for (const w of want) {
    let left = w.count;
    const off = Math.floor(rng() * candidates.length);
    for (let i = 0; i < candidates.length && left > 0; i++) {
      const n = candidates[(i + off) % candidates.length];
      if (chosen.some((c) => Math.hypot(c.x - n.x, c.z - n.z) < 240)) continue;
      const arm = ALL.find((d) => {
        const e = n.arms[d]!;
        if (e.length < 80 || e.cls === 'boulevard') return false;
        const mv = movements(net, n, d);
        // only restrict entry into minor two-way streets that stay reachable from elsewhere
        return mv.size === 3 && w.banned.every((t) => {
          const to = mv.get(t)!;
          const far = to.a === n ? to.b : to.a;
          return to.oneway === 0 && to.spec.rank <= 2 && far.armCount >= 3;
        });
      });
      if (!arm) continue;
      addTurn(n, arm, w.sign, w.banned);
      chosen.push(n);
      left--;
    }
  }
  // No U-turn on avenues approaching signalized junctions
  let u = 0;
  for (const n of net.nodes) {
    if (u >= 6 || !n.signalized || n.highway) continue;
    const arm = ALL.find((d) => n.arms[d]?.cls === 'avenue' && n.arms[d]!.length > 80 && !R.turnAt.has(turnKey(n, d)));
    if (arm && rng() < 0.35) {
      addTurn(n, arm, 'noUturn', ['U']);
      u++;
    }
  }

  // Stretches
  const quota: Record<string, number> = { noOvertake: 8, noParking: 6, noStopping: 5, roadWorks: 3, slippery: 3, children: 5 };
  const order = net.edges.map((e) => ({ e, k: rng() })).sort((a, b) => a.k - b.k).map((o) => o.e);
  for (const e of order) {
    if (e.cls === 'highway' || e.length < 90) continue;
    const lanes = lanesOf(e);
    const lane = lanes[Math.floor(rng() * lanes.length)];
    const L = e.length;
    const rural = !inTown(e.cx, e.cz);
    const near = (k: string) => [-30, 30].some((o) => map.district(e.cx + e.rx * o, e.cz + e.rz * o) === k);
    let kind: RuleKind | null = null;
    const r = rng();
    if (rural) {
      if (L > 350) kind = quota.roadWorks > 1 && r < 0.5 ? 'roadWorks' : quota.slippery > 0 && r < 0.8 ? 'slippery' : 'noOvertake';
    } else if ((near('park') || near('school') || near('campus')) && quota.children > 0) kind = 'children';
    else if (!e.zoneLabel && !nearLandmark(e.cx, e.cz, 110)) {
      if (e.cls === 'street' && r < 0.45) kind = 'noOvertake';
      else if (e.cls === 'avenue' && r < 0.3) kind = 'noStopping';
      else if (e.cls === 'avenue' && r < 0.45) kind = 'noOvertake';
      else if (e.spec.parking > 0 && e.oneway === 0 && r < 0.6) kind = 'noParking';
      else if (e.cls === 'residential' && r > 0.85) kind = 'roadWorks';
    }
    if (!kind || quota[kind] <= 0) continue;
    quota[kind]--;
    const s0 = rural ? 100 : 16;
    const s1 = rural ? Math.min(L - 100, s0 + 260) : L - 30;
    const limit = kind === 'roadWorks' ? (rural ? 50 : 20) : kind === 'slippery' ? 70 : kind === 'children' ? 30 : 0;
    addRule(kind, lane, s0, s1, limit);
    if (kind === 'noOvertake' && e.oneway === 0) for (const o of lanes) if (o !== lane) addRule(kind, o, s0, s1);
  }
  return R;
}

/** Signed rules in force at a position (lane coordinates). */
export function rulesAt(R: RoadRules, e: RoadEdge, dir: 1 | -1, s: number): RoadRule[] {
  const list = R.byEdge.get(e.id);
  return list ? list.filter((r) => r.dir === dir && s >= r.s0 && s <= r.s1) : [];
}

export function ruleAt(R: RoadRules, e: RoadEdge, dir: 1 | -1, s: number, kind: RuleKind): RoadRule | null {
  const list = R.byEdge.get(e.id);
  if (!list) return null;
  for (const r of list) if (r.kind === kind && r.dir === dir && s >= r.s0 && s <= r.s1) return r;
  return null;
}

/** Speed cap imposed by signed stretches (Infinity when none). */
export function ruleLimit(R: RoadRules, e: RoadEdge, dir: 1 | -1, s: number): number {
  const list = R.byEdge.get(e.id);
  let lim = Infinity;
  if (list) for (const r of list) if (r.limit && r.dir === dir && s >= r.s0 && s <= r.s1) lim = Math.min(lim, r.limit);
  return lim;
}

export function isBanned(R: RoadRules, n: RoadNode, arm: Dir4, t: Turn | 'U'): boolean {
  return R.turnAt.get(turnKey(n, arm))?.banned.includes(t) ?? false;
}
