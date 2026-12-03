// Pure game rules for the runner: no React, no three.js.
// Distances are metres along the road; the player always sits at `dist`.

export const LANE_W = 2.2;

export const TUNING = {
  START_SPEED: 12,
  MAX_SPEED: 30,
  ACCEL: 0.14, // m/s gained per second of running
  SPEED_RECOVER: 0.9,
  GRAVITY: 36,
  FAST_FALL: 60,
  JUMP_V: 12.6,
  SLIDE_TIME: 0.7,
  LANE_SPEED: 16, // sideways m/s
  HIT_SLOW: 0.55,
  INVULN: 1.1,
  MAX_THREAT: 3, // hits before the monster catches the player
  THREAT_RECOVER: 14, // clean seconds before the monster falls back a step
  MONSTER_INTRO: 5,
  MONSTER_GAPS: [9.5, 6.8, 4.4, 1.2] as const,
  COIN_VALUE: 10,
  FIRST_SPAWN: 75,
} as const;

export type ObstacleKind = "rock" | "log" | "barrier" | "hole" | "bridge" | "roots";
/** full: must change lane. low: jump. high: slide. pit: must be airborne. */
export type ObstacleRule = "full" | "low" | "high" | "pit";
export type Lane = -1 | 0 | 1;

export interface Obstacle {
  id: number;
  kind: ObstacleKind;
  rule: ObstacleRule;
  d: number; // centre distance
  len: number;
  lanes: Lane[]; // lanes it blocks
  height: number;
  hit: boolean;
}

export interface Coin {
  id: number;
  d: number;
  x: number;
  y: number;
}

export type GameEvent =
  | { type: "jump" }
  | { type: "land" }
  | { type: "slide" }
  | { type: "lane" }
  | { type: "coin"; x: number; y: number }
  | { type: "hit"; kind: ObstacleKind }
  | { type: "monsterAppear" }
  | { type: "monsterVanish" }
  | { type: "gameover" };

export interface GameState {
  phase: "running" | "over";
  time: number;
  dist: number;
  speed: number;
  lane: Lane;
  x: number;
  y: number;
  vy: number;
  grounded: boolean;
  fastFall: boolean;
  slideT: number;
  invuln: number;
  coins: number;
  score: number;
  threat: number;
  sinceHit: number;
  monster: { visible: boolean; timer: number; nextIn: number; gap: number };
  obstacles: Obstacle[];
  coinList: Coin[];
  nextSpawn: number;
}

export interface GameOptions {
  seed?: number;
  spawn?: boolean;
}

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const LANES: Lane[] = [-1, 0, 1];

export function createGame(options: GameOptions = {}) {
  const rand = mulberry32(options.seed ?? 1);
  const spawning = options.spawn ?? true;
  let nextId = 1;
  let events: GameEvent[] = [];

  const state: GameState = {
    phase: "running",
    time: 0,
    dist: 0,
    speed: TUNING.START_SPEED,
    lane: 0,
    x: 0,
    y: 0,
    vy: 0,
    grounded: true,
    fastFall: false,
    slideT: 0,
    invuln: 0,
    coins: 0,
    score: 0,
    threat: 0,
    sinceHit: 0,
    monster: {
      visible: true,
      timer: TUNING.MONSTER_INTRO,
      nextIn: 0,
      gap: TUNING.MONSTER_GAPS[0],
    },
    obstacles: [],
    coinList: [],
    nextSpawn: TUNING.FIRST_SPAWN,
  };

  const pick = <T,>(list: readonly T[]): T => list[Math.floor(rand() * list.length)] as T;
  const range = (a: number, b: number) => a + rand() * (b - a);

  function addObstacle(
    kind: ObstacleKind,
    rule: ObstacleRule,
    d: number,
    len: number,
    lanes: Lane[],
    height: number,
  ) {
    const o: Obstacle = { id: nextId++, kind, rule, d, len, lanes, height, hit: false };
    state.obstacles.push(o);
    return o;
  }

  function addCoin(d: number, x: number, y: number) {
    state.coinList.push({ id: nextId++, d, x, y });
  }

  function coinLine(lane: Lane, from: number, count: number, y = 1) {
    for (let i = 0; i < count; i++) addCoin(from + i * 1.7, lane * LANE_W, y);
  }

  /** An arc that follows a jump over something centred at `centre`. */
  function coinArc(lane: Lane, centre: number, span: number) {
    const count = 7;
    for (let i = 0; i < count; i++) {
      const t = i / (count - 1);
      addCoin(centre - span / 2 + t * span, lane * LANE_W, 1 + 4 * t * (1 - t) * 1.7);
    }
  }

  /** A smooth sweep from one lane to another. */
  function coinCurve(from: Lane, to: Lane, start: number, count: number) {
    for (let i = 0; i < count; i++) {
      const t = i / (count - 1);
      const ease = 0.5 - 0.5 * Math.cos(Math.PI * t);
      addCoin(start + i * 1.7, (from + (to - from) * ease) * LANE_W, 1);
    }
  }

  const otherLanes = (lane: Lane) => LANES.filter((l) => l !== lane);

  /** Places one pattern starting at `d`, returns its length. Every pattern leaves a way through. */
  function spawnPattern(d: number, difficulty: number): number {
    const roll = rand();
    const jumpSpan = Math.max(6, state.speed * 0.55);

    if (roll < 0.14) {
      // One big rock, coins in a free lane
      const lane = pick(LANES);
      addObstacle("rock", "full", d + 6, 1.8, [lane], 2);
      coinLine(pick(otherLanes(lane)), d, 8);
      return 14;
    }
    if (roll < 0.26) {
      // Two rocks, one gap
      const free = pick(LANES);
      addObstacle("rock", "full", d + 8, 1.8, otherLanes(free), 2);
      coinLine(free, d + 2, 7);
      return 16;
    }
    if (roll < 0.4) {
      // Fallen tree across the whole road: jump
      addObstacle("log", "low", d + 8, 1, [-1, 0, 1], 0.8);
      coinArc(pick(LANES), d + 8, jumpSpan);
      return 16;
    }
    if (roll < 0.54) {
      // Wooden barrier: slide
      const wide = rand() < 0.5 + difficulty * 0.4;
      const free = pick(LANES);
      addObstacle("barrier", "high", d + 8, 0.6, wide ? [-1, 0, 1] : otherLanes(free), 1.25);
      coinLine(wide ? pick(LANES) : pick(otherLanes(free)), d + 3, 6, 0.55);
      return 16;
    }
    if (roll < 0.66) {
      // Deep hole in one or two lanes
      const free = pick(LANES);
      const lanes = rand() < 0.4 + difficulty * 0.4 ? otherLanes(free) : [pick(otherLanes(free))];
      addObstacle("hole", "pit", d + 8, 3, lanes, 0);
      coinCurve(pick(lanes), free, d, 6);
      return 16;
    }
    if (roll < 0.76) {
      // Broken bridge: one lane of planks is left
      const safe = pick(LANES);
      addObstacle("bridge", "pit", d + 10, 5, otherLanes(safe), 0);
      coinLine(safe, d + 4, 8);
      return 20;
    }
    if (roll < 0.88) {
      // Tree roots: jump or sidestep
      const free = pick(LANES);
      const lanes = rand() < 0.5 ? otherLanes(free) : [pick(LANES)];
      addObstacle("roots", "low", d + 7, 1.2, lanes, 0.6);
      coinArc(pick(lanes), d + 7, jumpSpan);
      return 14;
    }
    if (difficulty > 0.25 && roll < 0.94) {
      // Combo: jump a log, then slide a barrier
      const gap = Math.max(13, state.speed * 0.95);
      addObstacle("log", "low", d + 6, 1, [-1, 0, 1], 0.8);
      addObstacle("barrier", "high", d + 6 + gap, 0.6, [-1, 0, 1], 1.25);
      coinLine(pick(LANES), d + 6 + gap - 5, 6, 0.55);
      return 12 + gap;
    }
    // Coins only: a winding trail across the lanes
    const a = pick(LANES);
    const b = pick(otherLanes(a));
    coinCurve(a, b, d, 7);
    coinCurve(b, pick(otherLanes(b)), d + 12, 7);
    return 26;
  }

  function onHit(o: Obstacle) {
    o.hit = true;
    state.threat += 1;
    state.sinceHit = 0;
    state.invuln = TUNING.INVULN;
    state.speed *= TUNING.HIT_SLOW;
    events.push({ type: "hit", kind: o.kind });
    if (state.threat >= TUNING.MAX_THREAT) {
      state.phase = "over";
      if (!state.monster.visible) events.push({ type: "monsterAppear" });
      state.monster.visible = true;
      events.push({ type: "gameover" });
      return;
    }
    if (!state.monster.visible) {
      state.monster.visible = true;
      events.push({ type: "monsterAppear" });
    }
    state.monster.timer = Math.max(state.monster.timer, 5);
  }

  function stepMonster(dt: number) {
    const m = state.monster;
    if (m.visible) {
      // At the last warning the monster stays in sight.
      if (state.threat < TUNING.MAX_THREAT - 1) m.timer -= dt;
      if (m.timer <= 0) {
        m.visible = false;
        m.nextIn = range(16, 30);
        events.push({ type: "monsterVanish" });
      }
    } else {
      m.nextIn -= dt;
      if (m.nextIn <= 0) {
        m.visible = true;
        m.timer = range(3.5, 5);
        events.push({ type: "monsterAppear" });
      }
    }
    if (state.threat > 0) {
      state.sinceHit += dt;
      if (state.sinceHit >= TUNING.THREAT_RECOVER) {
        state.threat -= 1;
        state.sinceHit = 0;
        if (m.visible) m.timer = Math.min(m.timer, 1.5);
      }
    }
    const target = TUNING.MONSTER_GAPS[Math.min(state.threat, TUNING.MAX_THREAT)] ?? 1.2;
    m.gap += (target - m.gap) * Math.min(1, dt * 2.5);
  }

  function step(dt: number) {
    if (state.phase !== "running") return;
    const s = state;
    s.time += dt;

    const cruise = Math.min(TUNING.MAX_SPEED, TUNING.START_SPEED + TUNING.ACCEL * s.time);
    s.speed += (cruise - s.speed) * Math.min(1, dt * TUNING.SPEED_RECOVER);
    s.dist += s.speed * dt;

    // Sideways
    const targetX = s.lane * LANE_W;
    const dx = targetX - s.x;
    const maxMove = TUNING.LANE_SPEED * dt;
    s.x += Math.abs(dx) <= maxMove ? dx : Math.sign(dx) * maxMove;

    // Vertical
    if (!s.grounded) {
      s.vy -= (s.fastFall ? TUNING.FAST_FALL + TUNING.GRAVITY : TUNING.GRAVITY) * dt;
      s.y += s.vy * dt;
      if (s.y <= 0) {
        s.y = 0;
        s.vy = 0;
        s.grounded = true;
        s.fastFall = false;
        events.push({ type: "land" });
      }
    }
    if (s.slideT > 0) s.slideT = Math.max(0, s.slideT - dt);
    if (s.invuln > 0) s.invuln = Math.max(0, s.invuln - dt);

    // Spawning
    if (spawning) {
      const difficulty = (cruise - TUNING.START_SPEED) / (TUNING.MAX_SPEED - TUNING.START_SPEED);
      while (s.nextSpawn < s.dist + 150) {
        const len = spawnPattern(s.nextSpawn, difficulty);
        const breather = Math.max(10, s.speed * (1.15 - 0.45 * difficulty)) + range(0, 6);
        s.nextSpawn += len + breather;
      }
    }

    // Obstacles
    const sliding = s.slideT > 0 && s.grounded;
    if (s.invuln <= 0) {
      for (const o of s.obstacles) {
        if (o.hit) continue;
        if (s.dist + 0.3 < o.d - o.len / 2 || s.dist - 0.3 > o.d + o.len / 2) continue;
        if (!o.lanes.some((l) => Math.abs(s.x - l * LANE_W) < 0.95)) continue;
        const struck =
          o.rule === "full" ||
          (o.rule === "low" && s.y < o.height) ||
          (o.rule === "high" && !sliding) ||
          (o.rule === "pit" && s.y < 0.15);
        if (struck) {
          onHit(o);
          break;
        }
      }
    }

    // Coins
    const bodyY = s.y + (sliding ? 0.45 : 0.9);
    for (let i = s.coinList.length - 1; i >= 0; i--) {
      const c = s.coinList[i];
      if (!c) continue;
      if (c.d < s.dist - 12) {
        s.coinList.splice(i, 1);
        continue;
      }
      if (
        Math.abs(c.d - s.dist) < 0.9 &&
        Math.abs(c.x - s.x) < 0.95 &&
        Math.abs(c.y - bodyY) < 1.2
      ) {
        s.coinList.splice(i, 1);
        s.coins += 1;
        events.push({ type: "coin", x: c.x, y: c.y });
      }
    }
    for (let i = s.obstacles.length - 1; i >= 0; i--) {
      const o = s.obstacles[i];
      if (o && o.d + o.len < s.dist - 14) s.obstacles.splice(i, 1);
    }

    if (s.phase === "running") stepMonster(dt);
    s.score = Math.floor(s.dist) + s.coins * TUNING.COIN_VALUE;
  }

  function moveLeft() {
    if (state.phase !== "running" || state.lane <= -1) return;
    state.lane = (state.lane - 1) as Lane;
    events.push({ type: "lane" });
  }
  function moveRight() {
    if (state.phase !== "running" || state.lane >= 1) return;
    state.lane = (state.lane + 1) as Lane;
    events.push({ type: "lane" });
  }
  function jump() {
    if (state.phase !== "running" || !state.grounded) return;
    state.grounded = false;
    state.vy = TUNING.JUMP_V;
    state.slideT = 0;
    events.push({ type: "jump" });
  }
  function slide() {
    if (state.phase !== "running") return;
    if (!state.grounded) {
      state.fastFall = true; // drop quickly, then slide on landing
    }
    state.slideT = TUNING.SLIDE_TIME;
    events.push({ type: "slide" });
  }

  return {
    state,
    step,
    moveLeft,
    moveRight,
    jump,
    slide,
    addObstacle,
    addCoin,
    drainEvents(): GameEvent[] {
      const out = events;
      events = [];
      return out;
    },
  };
}

export type Game = ReturnType<typeof createGame>;
