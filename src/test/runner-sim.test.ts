import { describe, expect, it } from "vitest";
import { createGame, LANE_W, TUNING, type Game } from "@/game/sim";

const DT = 1 / 120;
function run(game: Game, seconds: number, each?: (g: Game) => void) {
  for (let t = 0; t < seconds; t += DT) {
    each?.(game);
    game.step(DT);
  }
}
const types = (g: Game) => g.drainEvents().map((e) => e.type);

describe("runner rules", () => {
  it("shows the monster for the first 5 seconds, then it vanishes", () => {
    const g = createGame({ spawn: false });
    run(g, 4.9);
    expect(g.state.monster.visible).toBe(true);
    run(g, 0.2);
    expect(g.state.monster.visible).toBe(false);
    expect(types(g)).toContain("monsterVanish");
  });

  it("brings the monster back unexpectedly later on", () => {
    const g = createGame({ spawn: false });
    run(g, 40);
    expect(types(g)).toContain("monsterAppear");
  });

  it("a hit brings the monster closer and the third hit ends the run", () => {
    const g = createGame({ spawn: false });
    run(g, 6);
    const farGap = g.state.monster.gap;
    for (let hit = 1; hit <= 3; hit++) {
      g.addObstacle("rock", "full", g.state.dist + 10, 1.8, [0], 2);
      run(g, 2.5);
      expect(g.state.threat).toBe(hit);
      if (hit === 1) {
        expect(g.state.monster.visible).toBe(true);
        expect(g.state.monster.gap).toBeLessThan(farGap);
      }
    }
    expect(g.state.phase).toBe("over");
    expect(types(g)).toContain("gameover");
  });

  it("the monster falls back after a clean stretch", () => {
    const g = createGame({ spawn: false });
    g.addObstacle("rock", "full", 10, 1.8, [0], 2);
    run(g, 2);
    expect(g.state.threat).toBe(1);
    run(g, TUNING.THREAT_RECOVER + 1);
    expect(g.state.threat).toBe(0);
  });

  it("changing lane avoids a rock", () => {
    const g = createGame({ spawn: false });
    g.addObstacle("rock", "full", 20, 1.8, [0], 2);
    g.moveRight();
    run(g, 3);
    expect(g.state.x).toBeCloseTo(LANE_W);
    expect(g.state.threat).toBe(0);
  });

  it("cannot leave the three lanes", () => {
    const g = createGame({ spawn: false });
    g.moveLeft();
    g.moveLeft();
    g.moveLeft();
    expect(g.state.lane).toBe(-1);
  });

  it("jumping clears a fallen tree, running into it does not", () => {
    const hitIt = createGame({ spawn: false });
    hitIt.addObstacle("log", "low", 20, 1, [-1, 0, 1], 0.8);
    run(hitIt, 3);
    expect(hitIt.state.threat).toBe(1);

    const jumped = createGame({ spawn: false });
    jumped.addObstacle("log", "low", 20, 1, [-1, 0, 1], 0.8);
    run(jumped, 3, (g) => {
      if (g.state.dist > 16.5 && g.state.dist < 17) g.jump();
    });
    expect(jumped.state.threat).toBe(0);
  });

  it("sliding passes under a barrier, jumping does not", () => {
    const slid = createGame({ spawn: false });
    slid.addObstacle("barrier", "high", 20, 0.6, [-1, 0, 1], 1.25);
    run(slid, 3, (g) => {
      if (g.state.dist > 17 && g.state.dist < 17.2) g.slide();
    });
    expect(slid.state.threat).toBe(0);

    const jumped = createGame({ spawn: false });
    jumped.addObstacle("barrier", "high", 20, 0.6, [-1, 0, 1], 1.25);
    run(jumped, 3, (g) => {
      if (g.state.dist > 17 && g.state.dist < 17.2) g.jump();
    });
    expect(jumped.state.threat).toBe(1);
  });

  it("a deep hole must be jumped", () => {
    const fell = createGame({ spawn: false });
    fell.addObstacle("hole", "pit", 20, 3, [0], 0);
    run(fell, 3);
    expect(fell.state.threat).toBe(1);

    const jumped = createGame({ spawn: false });
    jumped.addObstacle("hole", "pit", 20, 3, [0], 0);
    run(jumped, 3, (g) => {
      if (g.state.dist > 17.5 && g.state.dist < 18) g.jump();
    });
    expect(jumped.state.threat).toBe(0);
  });

  it("collecting a coin raises the coin counter and the score", () => {
    const g = createGame({ spawn: false });
    g.addCoin(10, 0, 1);
    g.addCoin(12, LANE_W, 1); // other lane: missed
    run(g, 2);
    expect(g.state.coins).toBe(1);
    expect(g.state.score).toBe(Math.floor(g.state.dist) + TUNING.COIN_VALUE);
    expect(types(g)).toContain("coin");
  });

  it("speeds up over time up to the top speed", () => {
    const g = createGame({ spawn: false });
    run(g, 30);
    expect(g.state.speed).toBeGreaterThan(TUNING.START_SPEED + 2);
    run(g, 300);
    expect(g.state.speed).toBeLessThanOrEqual(TUNING.MAX_SPEED);
    expect(g.state.speed).toBeGreaterThan(TUNING.MAX_SPEED - 1);
  });

  it("never spawns a wall that blocks all three lanes with no way through", () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const g = createGame({ seed });
      const seen = new Set<string>();
      for (let t = 0; t < 240; t += 1 / 30) {
        g.state.threat = 0; // keep running through hits
        g.state.phase = "running";
        g.step(1 / 30);
        for (const o of g.state.obstacles) {
          seen.add(o.kind);
          if (o.rule === "full" || o.rule === "pit") expect(o.lanes.length).toBeLessThan(3);
        }
      }
      expect(seen.size).toBe(6);
    }
  });
});
