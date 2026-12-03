import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Coins,
  Home,
  Pause,
  Play,
  RotateCcw,
  Skull,
  Volume2,
  VolumeX,
} from "lucide-react";
import { createAudio, type GameAudio } from "./audio";
import { createGame, TUNING, type Game as Sim } from "./sim";
import { createView, type GameView } from "./view";

type Mode = "menu" | "running" | "paused" | "over";
interface Result {
  score: number;
  coins: number;
  dist: number;
  best: number;
  record: boolean;
}

const BEST_KEY = "beast-valley-best";
const MUTE_KEY = "beast-valley-muted";
const SWIPE = 26;

export default function Game() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const flashRef = useRef<HTMLDivElement>(null);
  const scoreRef = useRef<HTMLSpanElement>(null);
  const coinRef = useRef<HTMLSpanElement>(null);
  const distRef = useRef<HTMLSpanElement>(null);
  const speedRef = useRef<HTMLSpanElement>(null);

  const simRef = useRef<Sim | null>(null);
  const viewRef = useRef<GameView | null>(null);
  const audioRef = useRef<GameAudio | null>(null);
  const modeRef = useRef<Mode>("menu");
  const overTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [mode, setModeState] = useState<Mode>("menu");
  const [showOver, setShowOver] = useState(false);
  const [muted, setMuted] = useState(false);
  const [best, setBest] = useState(0);
  const [result, setResult] = useState<Result | null>(null);
  const [touch, setTouch] = useState(false);
  const [threat, setThreat] = useState(0);
  const [monsterSeen, setMonsterSeen] = useState(false);
  const [loaded, setLoaded] = useState(false);

  const setMode = useCallback((m: Mode) => {
    modeRef.current = m;
    setModeState(m);
  }, []);

  const start = useCallback(() => {
    const audio = audioRef.current;
    const view = viewRef.current;
    if (!view) return;
    if (overTimer.current) clearTimeout(overTimer.current);
    simRef.current = createGame({ seed: Date.now() & 0xffffff });
    view.reset();
    setShowOver(false);
    setThreat(0);
    setMonsterSeen(true);
    audio?.unlock();
    audio?.resume();
    audio?.startMusic();
    audio?.onEvent({ type: "monsterAppear" });
    setMode("running");
  }, [setMode]);

  const pause = useCallback(() => {
    if (modeRef.current !== "running") return;
    audioRef.current?.pause();
    setMode("paused");
  }, [setMode]);

  const resume = useCallback(() => {
    if (modeRef.current !== "paused") return;
    audioRef.current?.resume();
    setMode("running");
  }, [setMode]);

  const toMenu = useCallback(() => {
    if (overTimer.current) clearTimeout(overTimer.current);
    audioRef.current?.resume();
    audioRef.current?.stopMusic();
    simRef.current = createGame({ spawn: false });
    setShowOver(false);
    setMonsterSeen(false);
    setThreat(0);
    setMode("menu");
  }, [setMode]);

  const toggleMute = useCallback(() => {
    setMuted((m) => {
      const next = !m;
      audioRef.current?.unlock();
      audioRef.current?.setMuted(next);
      try {
        localStorage.setItem(MUTE_KEY, next ? "1" : "0");
      } catch {
        /* private mode */
      }
      return next;
    });
  }, []);

  const act = useCallback((what: "left" | "right" | "jump" | "slide") => {
    const sim = simRef.current;
    if (!sim || modeRef.current !== "running") return;
    if (what === "left") sim.moveLeft();
    else if (what === "right") sim.moveRight();
    else if (what === "jump") sim.jump();
    else sim.slide();
  }, []);

  // Engine: renderer, audio, the one game loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const view = createView(canvas);
    const audio = createAudio();
    viewRef.current = view;
    audioRef.current = audio;
    simRef.current = createGame({ spawn: false });
    void view.modelReady.then(() => setLoaded(true));

    setTouch(window.matchMedia("(pointer: coarse)").matches);
    let storedBest = 0;
    try {
      storedBest = Number(localStorage.getItem(BEST_KEY) ?? 0) || 0;
      const m = localStorage.getItem(MUTE_KEY) === "1";
      setMuted(m);
      audio.setMuted(m);
    } catch {
      /* private mode */
    }
    setBest(storedBest);

    let raf = 0;
    let last = performance.now();
    let lastThreat = 0;
    const shown = { score: -1, coins: -1, dist: -1, speed: -1 };

    const handleEvents = (sim: Sim) => {
      for (const e of sim.drainEvents()) {
        view.onEvent(e, sim.state);
        audio.onEvent(e);
        if (e.type === "hit") {
          flashRef.current?.animate([{ opacity: 0.55 }, { opacity: 0 }], {
            duration: 450,
            easing: "ease-out",
          });
          if (navigator.vibrate) navigator.vibrate(60);
        } else if (e.type === "monsterAppear") setMonsterSeen(true);
        else if (e.type === "monsterVanish") setMonsterSeen(false);
        else if (e.type === "gameover") {
          const s = sim.state;
          const record = s.score > storedBest;
          if (record) {
            storedBest = s.score;
            try {
              localStorage.setItem(BEST_KEY, String(storedBest));
            } catch {
              /* private mode */
            }
            setBest(storedBest);
          }
          setResult({
            score: s.score,
            coins: s.coins,
            dist: Math.floor(s.dist),
            best: storedBest,
            record,
          });
          audio.stopMusic();
          modeRef.current = "over";
          setModeState("over");
          overTimer.current = setTimeout(() => setShowOver(true), 1300);
        }
      }
    };

    const advance = (dt: number) => {
      const sim = simRef.current;
      if (!sim) return;
      if (modeRef.current === "running") sim.step(dt);
      handleEvents(sim);
    };

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      const sim = simRef.current;
      if (!sim) return;
      advance(dt);
      const s = sim.state;
      const m = modeRef.current;
      audio.update(s, m === "running");
      view.render(s, dt, m);

      if (s.score !== shown.score && scoreRef.current) {
        shown.score = s.score;
        scoreRef.current.textContent = s.score.toLocaleString("en-US");
      }
      if (s.coins !== shown.coins && coinRef.current) {
        shown.coins = s.coins;
        coinRef.current.textContent = String(s.coins);
      }
      const d = Math.floor(s.dist);
      if (d !== shown.dist && distRef.current) {
        shown.dist = d;
        distRef.current.textContent = `${d.toLocaleString("en-US")} m`;
      }
      const kmh = Math.round(s.speed * 3.6);
      if (kmh !== shown.speed && speedRef.current) {
        shown.speed = kmh;
        speedRef.current.textContent = `${kmh} km/h`;
      }
      if (s.threat !== lastThreat) {
        lastThreat = s.threat;
        setThreat(s.threat);
      }
    };
    raf = requestAnimationFrame(frame);

    const onResize = () => view.resize();
    const onVisibility = () => {
      if (document.hidden && modeRef.current === "running") {
        audio.pause();
        modeRef.current = "paused";
        setModeState("paused");
      }
    };
    window.addEventListener("resize", onResize);
    window.addEventListener("orientationchange", onResize);
    document.addEventListener("visibilitychange", onVisibility);

    if (import.meta.env.DEV) {
      // Dev-only hooks for scripted checks: state, actions and a fixed-step fast-forward.
      (window as unknown as Record<string, unknown>)["__game"] = {
        get state() {
          return simRef.current?.state;
        },
        get sim() {
          return simRef.current;
        },
        mode: () => modeRef.current,
        audioLevel: () => audio.level(),
        /** Draw n frames without advancing the rules, so camera and effects settle. */
        frames(n: number) {
          const sim = simRef.current;
          const m = modeRef.current;
          if (sim) for (let i = 0; i < n; i++) view.render(sim.state, 1 / 30, m === "running" ? "over" : m);
        },
        simulate(seconds: number) {
          for (let t = 0; t < seconds; t += 1 / 60) advance(1 / 60);
        },
      };
    }

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("orientationchange", onResize);
      document.removeEventListener("visibilitychange", onVisibility);
      if (overTimer.current) clearTimeout(overTimer.current);
      audio.dispose();
      view.dispose();
      viewRef.current = null;
      audioRef.current = null;
    };
  }, []);

  // Keyboard
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      const m = modeRef.current;
      if (["arrowleft", "arrowright", "arrowup", "arrowdown", " "].includes(k)) e.preventDefault();
      if (e.repeat) return;
      if (k === "arrowleft" || k === "a") act("left");
      else if (k === "arrowright" || k === "d") act("right");
      else if (k === "arrowup" || k === " " || k === "w") act("jump");
      else if (k === "arrowdown" || k === "s") act("slide");
      else if (k === "p" || k === "escape") {
        if (m === "running") pause();
        else if (m === "paused") resume();
      } else if (k === "enter" && m === "menu") start();
      else if (k === "m") toggleMute();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [act, pause, resume, start, toggleMute]);

  // Swipes on the play field
  const swipe = useRef<{ x: number; y: number; done: boolean } | null>(null);
  const onPointerDown = (e: React.PointerEvent) => {
    swipe.current = { x: e.clientX, y: e.clientY, done: false };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const g = swipe.current;
    if (!g || g.done) return;
    const dx = e.clientX - g.x;
    const dy = e.clientY - g.y;
    if (Math.abs(dx) < SWIPE && Math.abs(dy) < SWIPE) return;
    g.done = true;
    if (Math.abs(dx) > Math.abs(dy)) act(dx > 0 ? "right" : "left");
    else act(dy > 0 ? "slide" : "jump");
  };
  const onPointerUp = () => {
    swipe.current = null;
  };

  const playing = mode === "running" || mode === "paused" || mode === "over";
  const danger = threat >= TUNING.MAX_THREAT - 1;

  return (
    <div className="fixed inset-0 touch-none overflow-hidden bg-background font-sans text-foreground select-none">
      <canvas
        ref={canvasRef}
        aria-label="Game view"
        className="block h-full w-full"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      />

      {/* Cinematic framing while the monster is in sight */}
      <div
        className={`vignette-danger pointer-events-none absolute inset-0 transition-opacity duration-700 ${
          playing && monsterSeen ? "opacity-100" : "opacity-0"
        } ${danger ? "animate-pulse" : ""}`}
      />
      <div
        className={`pointer-events-none absolute inset-x-0 top-0 h-[7vh] bg-black transition-transform duration-700 ${
          mode === "running" && monsterSeen ? "translate-y-0" : "-translate-y-full"
        }`}
      />
      <div
        className={`pointer-events-none absolute inset-x-0 bottom-0 h-[7vh] bg-black transition-transform duration-700 ${
          mode === "running" && monsterSeen ? "translate-y-0" : "translate-y-full"
        }`}
      />
      <div ref={flashRef} className="pointer-events-none absolute inset-0 bg-destructive opacity-0" />

      {/* HUD */}
      {playing && (
        <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-3 p-3 pt-[max(0.75rem,env(safe-area-inset-top))] sm:p-5">
          <div className="flex min-w-0 flex-col gap-2">
            <div className="hud-panel px-4 py-2">
              <div className="text-[0.65rem] font-semibold tracking-[0.2em] text-muted-foreground uppercase">
                Score
              </div>
              <span
                ref={scoreRef}
                data-testid="score"
                className="font-display text-3xl leading-none font-black text-primary tabular-nums sm:text-4xl"
              >
                0
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
              <div className="hud-panel flex items-center gap-2 px-3 py-1.5">
                <Coins className="size-5 text-primary" aria-hidden />
                <span ref={coinRef} data-testid="coins" className="text-lg font-bold tabular-nums">
                  0
                </span>
              </div>
              <div className="hud-panel px-3 py-1.5 text-sm font-semibold tabular-nums">
                <span ref={distRef} data-testid="distance">
                  0 m
                </span>
              </div>
              <div className="hud-panel px-3 py-1.5 text-sm font-semibold tabular-nums">
                <span ref={speedRef} data-testid="speed">
                  0 km/h
                </span>
              </div>
            </div>
          </div>

          <div className="flex shrink-0 flex-col items-end gap-2">
            <div className="pointer-events-auto flex gap-2">
              <IconButton label={muted ? "Sound on" : "Sound off"} onClick={toggleMute}>
                {muted ? <VolumeX className="size-5" /> : <Volume2 className="size-5" />}
              </IconButton>
              {mode === "running" && (
                <IconButton label="Pause" onClick={pause}>
                  <Pause className="size-5" />
                </IconButton>
              )}
            </div>
            <div
              className={`hud-panel flex items-center gap-1.5 px-3 py-1.5 ${danger ? "text-destructive" : ""}`}
              aria-label={`Monster danger ${threat} of ${TUNING.MAX_THREAT}`}
            >
              {Array.from({ length: TUNING.MAX_THREAT }, (_, i) => (
                <Skull
                  key={i}
                  className={`size-5 transition-all duration-300 ${
                    i < threat ? "scale-110 text-destructive" : "text-foreground/25"
                  }`}
                />
              ))}
            </div>
          </div>
        </div>
      )}

      {mode === "running" && monsterSeen && (
        <div className="pointer-events-none absolute inset-x-0 top-[22%] px-4 text-center">
          <p className="font-display animate-pulse text-base font-black tracking-[0.1em] text-destructive sm:tracking-[0.25em] uppercase text-shadow-strong sm:text-2xl">
            {danger ? "One more hit and it has you!" : "The beast is behind you!"}
          </p>
        </div>
      )}

      {/* Touch buttons */}
      {touch && mode === "running" && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-between p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <div className="pointer-events-auto flex gap-3">
            <PadButton label="Move left" onPress={() => act("left")}>
              <ArrowLeft className="size-7" />
            </PadButton>
            <PadButton label="Move right" onPress={() => act("right")}>
              <ArrowRight className="size-7" />
            </PadButton>
          </div>
          <div className="pointer-events-auto flex gap-3">
            <PadButton label="Slide" onPress={() => act("slide")}>
              <ArrowDown className="size-7" />
            </PadButton>
            <PadButton label="Jump" onPress={() => act("jump")}>
              <ArrowUp className="size-7" />
            </PadButton>
          </div>
        </div>
      )}

      {/* Main menu */}
      {mode === "menu" && (
        <div className="menu-scrim absolute inset-0 flex flex-col items-center justify-between overflow-y-auto px-6 py-[max(2rem,env(safe-area-inset-top))] text-center">
          <div className="mt-[4vh]">
            <p className="text-xs font-semibold tracking-[0.4em] text-primary uppercase">Endless mountain chase</p>
            <h1 className="font-display mt-2 text-5xl leading-[0.95] font-black text-foreground uppercase text-shadow-strong sm:text-7xl">
              Beast Valley
              <span className="block text-primary">Run</span>
            </h1>
            <p className="mx-auto mt-4 max-w-sm text-sm text-foreground/85 text-shadow-strong sm:text-base">
              Something huge is hunting you through the valley. Grab the gold, dodge what's in your
              way, and don't let it catch you.
            </p>
          </div>

          <div className="flex w-full max-w-sm flex-col items-center gap-4 pb-[4vh]">
            {best > 0 && (
              <p className="hud-panel px-4 py-1.5 text-sm font-semibold">
                Best score <span className="text-primary tabular-nums">{best.toLocaleString("en-US")}</span>
              </p>
            )}
            <button type="button" onClick={start} className="btn-gold w-full text-xl">
              <Play className="size-6 fill-current" aria-hidden />
              Start Game
            </button>
            <button type="button" onClick={toggleMute} className="btn-ghost">
              {muted ? <VolumeX className="size-5" aria-hidden /> : <Volume2 className="size-5" aria-hidden />}
              Sound {muted ? "off" : "on"}
            </button>
            <div className="hud-panel grid w-full grid-cols-2 gap-x-4 gap-y-1.5 px-4 py-3 text-left text-xs sm:text-sm">
              {(touch
                ? [
                    ["Swipe left / right", "Change lane"],
                    ["Swipe up", "Jump"],
                    ["Swipe down", "Slide"],
                    ["3 hits", "The beast gets you"],
                  ]
                : [
                    ["← →  or  A D", "Change lane"],
                    ["Space or ↑", "Jump"],
                    ["↓ or S", "Slide"],
                    ["P", "Pause"],
                  ]
              ).map(([key, what]) => (
                <div key={key} className="contents">
                  <span className="font-semibold text-primary">{key}</span>
                  <span className="text-foreground/85">{what}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Pause */}
      {mode === "paused" && (
        <Overlay>
          <h2 className="font-display text-4xl font-black uppercase">Paused</h2>
          <p className="mt-1 text-sm text-muted-foreground">The beast is waiting…</p>
          <div className="mt-6 flex flex-col gap-3">
            <button type="button" onClick={resume} className="btn-gold">
              <Play className="size-5 fill-current" aria-hidden />
              Resume
            </button>
            <button type="button" onClick={start} className="btn-ghost">
              <RotateCcw className="size-5" aria-hidden />
              Restart
            </button>
            <button type="button" onClick={toMenu} className="btn-ghost">
              <Home className="size-5" aria-hidden />
              Main Menu
            </button>
          </div>
        </Overlay>
      )}

      {/* Game over */}
      {mode === "over" && showOver && result && (
        <Overlay>
          <p className="text-xs font-semibold tracking-[0.4em] text-destructive uppercase">The beast caught you</p>
          <h2 className="font-display mt-1 text-5xl font-black uppercase">Game Over</h2>
          {result.record && (
            <p className="mt-2 text-sm font-bold tracking-widest text-primary uppercase">New best score!</p>
          )}
          <dl className="mt-5 grid grid-cols-2 gap-2 text-left">
            <Stat label="Score" value={result.score.toLocaleString("en-US")} big />
            <Stat label="Best" value={result.best.toLocaleString("en-US")} />
            <Stat label="Gold coins" value={String(result.coins)} />
            <Stat label="Distance" value={`${result.dist.toLocaleString("en-US")} m`} />
          </dl>
          <div className="mt-6 flex flex-col gap-3">
            <button type="button" onClick={start} className="btn-gold">
              <RotateCcw className="size-5" aria-hidden />
              Restart
            </button>
            <button type="button" onClick={toMenu} className="btn-ghost">
              <Home className="size-5" aria-hidden />
              Main Menu
            </button>
          </div>
        </Overlay>
      )}
    </div>
  );
}

function Overlay({ children }: { children: React.ReactNode }) {
  return (
    <div className="absolute inset-0 flex items-center justify-center bg-background/70 p-5 backdrop-blur-sm">
      <div className="hud-panel animate-in fade-in zoom-in-95 w-full max-w-sm p-6 text-center duration-300">
        {children}
      </div>
    </div>
  );
}

function Stat({ label, value, big }: { label: string; value: string; big?: boolean }) {
  return (
    <div className="rounded-lg bg-background/60 px-3 py-2">
      <dt className="text-[0.65rem] font-semibold tracking-[0.18em] text-muted-foreground uppercase">{label}</dt>
      <dd className={`font-display font-black tabular-nums ${big ? "text-2xl text-primary" : "text-xl"}`}>{value}</dd>
    </div>
  );
}

function IconButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="hud-panel flex size-11 items-center justify-center text-foreground transition-transform active:scale-90"
    >
      {children}
    </button>
  );
}

function PadButton({ label, onPress, children }: { label: string; onPress: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      onPointerDown={(e) => {
        e.preventDefault();
        onPress();
      }}
      className="flex size-16 items-center justify-center rounded-full border border-foreground/30 bg-background/45 text-foreground backdrop-blur-sm transition-transform active:scale-90 active:bg-primary active:text-primary-foreground"
    >
      {children}
    </button>
  );
}
