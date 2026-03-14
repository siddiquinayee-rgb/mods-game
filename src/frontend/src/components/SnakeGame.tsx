import { Button } from "@/components/ui/button";
import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";

// ─── Types ──────────────────────────────────────────────────────────────────

type Point = { x: number; y: number };
type Direction = "UP" | "DOWN" | "LEFT" | "RIGHT";
type GameStatus = "idle" | "playing" | "gameover";

// ─── Constants ───────────────────────────────────────────────────────────────

const GRID_SIZE = 20;
const BASE_INTERVAL = 150; // ms
const SCORE_PER_FOOD = 10;
const CANVAS_SIZE = 480;

// Canvas literal colors (CSS vars can't be used in canvas 2D API)
const COLOR_BG = "#0d0d18";
const COLOR_GRID = "rgba(130, 255, 150, 0.05)";
const COLOR_SNAKE_BODY = "#39e879";
const COLOR_SNAKE_HEAD = "#a8ffca";
const COLOR_SNAKE_OUTLINE = "rgba(57, 232, 121, 0.3)";
const COLOR_FOOD = "#ff4db8";
const COLOR_FOOD_GLOW = "rgba(255, 77, 184, 0.5)";

// ─── Helpers ─────────────────────────────────────────────────────────────────

function randomFood(snake: Point[]): Point {
  let pos: Point;
  do {
    pos = {
      x: Math.floor(Math.random() * GRID_SIZE),
      y: Math.floor(Math.random() * GRID_SIZE),
    };
  } while (snake.some((s) => s.x === pos.x && s.y === pos.y));
  return pos;
}

function getInterval(score: number): number {
  return Math.max(60, BASE_INTERVAL - Math.floor(score / 30) * 10);
}

// ─── Component ───────────────────────────────────────────────────────────────

export default function SnakeGame() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  // Game loop refs (mutable, no re-render)
  const snakeRef = useRef<Point[]>([{ x: 10, y: 10 }]);
  const dirRef = useRef<Direction>("RIGHT");
  const nextDirRef = useRef<Direction>("RIGHT");
  const foodRef = useRef<Point>(randomFood([{ x: 10, y: 10 }]));
  const frameRef = useRef<number>(0);
  const lastTimeRef = useRef<number>(0);
  const intervalRef = useRef<number>(BASE_INTERVAL);

  // React state (triggers re-renders for UI)
  const [score, setScore] = useState(0);
  const [highScore, setHighScore] = useState(() => {
    try {
      return Number.parseInt(localStorage.getItem("snakeHighScore") ?? "0", 10);
    } catch {
      return 0;
    }
  });
  const [gameStatus, setGameStatus] = useState<GameStatus>("idle");
  const [canvasSize, setCanvasSize] = useState(CANVAS_SIZE);

  // ─── Responsive canvas ───────────────────────────────────────────────────

  useEffect(() => {
    function handleResize() {
      const vw = window.innerWidth;
      const size = Math.min(CANVAS_SIZE, vw - 32);
      setCanvasSize(size);
    }
    handleResize();
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  // ─── Draw ────────────────────────────────────────────────────────────────

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const cs = canvas.width / GRID_SIZE;

    // Background
    ctx.fillStyle = COLOR_BG;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Grid
    ctx.strokeStyle = COLOR_GRID;
    ctx.lineWidth = 0.5;
    for (let i = 0; i <= GRID_SIZE; i++) {
      ctx.beginPath();
      ctx.moveTo(i * cs, 0);
      ctx.lineTo(i * cs, canvas.height);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i * cs);
      ctx.lineTo(canvas.width, i * cs);
      ctx.stroke();
    }

    // Food with glow
    const food = foodRef.current;
    const fx = food.x * cs + cs / 2;
    const fy = food.y * cs + cs / 2;
    const fr = cs * 0.38;
    const foodGrad = ctx.createRadialGradient(fx, fy, 0, fx, fy, fr * 2);
    foodGrad.addColorStop(0, COLOR_FOOD);
    foodGrad.addColorStop(0.5, COLOR_FOOD);
    foodGrad.addColorStop(1, "transparent");
    ctx.fillStyle = COLOR_FOOD_GLOW;
    ctx.beginPath();
    ctx.arc(fx, fy, fr * 1.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = COLOR_FOOD;
    ctx.beginPath();
    ctx.arc(fx, fy, fr, 0, Math.PI * 2);
    ctx.fill();
    // inner highlight
    ctx.fillStyle = "rgba(255,255,255,0.4)";
    ctx.beginPath();
    ctx.arc(fx - fr * 0.25, fy - fr * 0.25, fr * 0.3, 0, Math.PI * 2);
    ctx.fill();

    // Snake
    const snake = snakeRef.current;
    snake.forEach((seg, i) => {
      const isHead = i === 0;
      const x = seg.x * cs;
      const y = seg.y * cs;
      const pad = cs * 0.08;
      const r = cs * 0.3;

      // Glow effect for head
      if (isHead) {
        ctx.fillStyle = COLOR_SNAKE_OUTLINE;
        ctx.beginPath();
        ctx.roundRect(x - pad, y - pad, cs + pad * 2, cs + pad * 2, r + 2);
        ctx.fill();
      }

      ctx.fillStyle = isHead ? COLOR_SNAKE_HEAD : COLOR_SNAKE_BODY;
      ctx.beginPath();
      ctx.roundRect(x + pad, y + pad, cs - pad * 2, cs - pad * 2, r);
      ctx.fill();

      // Inner shine
      if (isHead) {
        ctx.fillStyle = "rgba(255,255,255,0.2)";
        ctx.beginPath();
        ctx.roundRect(
          x + pad + 2,
          y + pad + 2,
          (cs - pad * 2) * 0.4,
          (cs - pad * 2) * 0.4,
          r,
        );
        ctx.fill();
      }
    });
  }, []);

  // ─── Game loop ───────────────────────────────────────────────────────────

  const gameLoop = useCallback(
    (timestamp: number) => {
      if (timestamp - lastTimeRef.current >= intervalRef.current) {
        lastTimeRef.current = timestamp;

        const dir = nextDirRef.current;
        dirRef.current = dir;
        const head = snakeRef.current[0];

        const newHead: Point = {
          x: head.x + (dir === "RIGHT" ? 1 : dir === "LEFT" ? -1 : 0),
          y: head.y + (dir === "DOWN" ? 1 : dir === "UP" ? -1 : 0),
        };

        // Wall collision
        if (
          newHead.x < 0 ||
          newHead.x >= GRID_SIZE ||
          newHead.y < 0 ||
          newHead.y >= GRID_SIZE
        ) {
          setGameStatus("gameover");
          return;
        }

        // Self collision
        if (
          snakeRef.current.some((s) => s.x === newHead.x && s.y === newHead.y)
        ) {
          setGameStatus("gameover");
          return;
        }

        const ateFood =
          newHead.x === foodRef.current.x && newHead.y === foodRef.current.y;

        const newSnake = [newHead, ...snakeRef.current];
        if (!ateFood) newSnake.pop();

        snakeRef.current = newSnake;

        if (ateFood) {
          foodRef.current = randomFood(newSnake);
          setScore((prev) => {
            const next = prev + SCORE_PER_FOOD;
            intervalRef.current = getInterval(next);
            setHighScore((h) => {
              const newHigh = Math.max(h, next);
              try {
                localStorage.setItem("snakeHighScore", String(newHigh));
              } catch {}
              return newHigh;
            });
            return next;
          });
        }
      }

      draw();
      frameRef.current = requestAnimationFrame(gameLoop);
    },
    [draw],
  );

  // ─── Start / reset ───────────────────────────────────────────────────────

  const startGame = useCallback(() => {
    const initSnake: Point[] = [{ x: 10, y: 10 }];
    snakeRef.current = initSnake;
    dirRef.current = "RIGHT";
    nextDirRef.current = "RIGHT";
    foodRef.current = randomFood(initSnake);
    lastTimeRef.current = 0;
    intervalRef.current = BASE_INTERVAL;
    setScore(0);
    setGameStatus("playing");
  }, []);

  // ─── Game loop effect ────────────────────────────────────────────────────

  useEffect(() => {
    if (gameStatus === "playing") {
      frameRef.current = requestAnimationFrame(gameLoop);
    } else {
      cancelAnimationFrame(frameRef.current);
      if (gameStatus === "gameover" || gameStatus === "idle") draw();
    }
    return () => cancelAnimationFrame(frameRef.current);
  }, [gameStatus, gameLoop, draw]);

  // ─── Keyboard input ──────────────────────────────────────────────────────

  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      const cur = dirRef.current;

      if (gameStatus === "idle" || gameStatus === "gameover") {
        if (e.key === "Enter" || e.key === " ") startGame();
        return;
      }

      const map: Record<string, Direction> = {
        ArrowUp: "UP",
        ArrowDown: "DOWN",
        ArrowLeft: "LEFT",
        ArrowRight: "RIGHT",
        w: "UP",
        s: "DOWN",
        a: "LEFT",
        d: "RIGHT",
        W: "UP",
        S: "DOWN",
        A: "LEFT",
        D: "RIGHT",
      };

      const newDir = map[e.key];
      if (!newDir) return;

      const opposites: Record<Direction, Direction> = {
        UP: "DOWN",
        DOWN: "UP",
        LEFT: "RIGHT",
        RIGHT: "LEFT",
      };

      if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key)) {
        e.preventDefault();
      }

      if (newDir !== opposites[cur]) {
        nextDirRef.current = newDir;
      }
    },
    [gameStatus, startGame],
  );

  useEffect(() => {
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [handleKeyDown]);

  // Auto-focus canvas
  useEffect(() => {
    canvasRef.current?.focus();
  }, []);

  // ─── Touch / swipe ───────────────────────────────────────────────────────

  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  const handleTouchStart = useCallback((e: React.TouchEvent) => {
    const t = e.touches[0];
    touchStartRef.current = { x: t.clientX, y: t.clientY };
  }, []);

  const handleTouchEnd = useCallback(
    (e: React.TouchEvent) => {
      if (!touchStartRef.current) return;
      const t = e.changedTouches[0];
      const dx = t.clientX - touchStartRef.current.x;
      const dy = t.clientY - touchStartRef.current.y;

      if (gameStatus === "idle" || gameStatus === "gameover") {
        startGame();
        return;
      }

      const cur = dirRef.current;
      const opposites: Record<Direction, Direction> = {
        UP: "DOWN",
        DOWN: "UP",
        LEFT: "RIGHT",
        RIGHT: "LEFT",
      };

      let newDir: Direction | null = null;
      if (Math.abs(dx) > Math.abs(dy)) {
        newDir = dx > 0 ? "RIGHT" : "LEFT";
      } else if (Math.abs(dy) > 10) {
        newDir = dy > 0 ? "DOWN" : "UP";
      }

      if (newDir && newDir !== opposites[cur]) {
        nextDirRef.current = newDir;
      }
    },
    [gameStatus, startGame],
  );

  // ─── Draw idle/gameover frames ───────────────────────────────────────────

  useEffect(() => {
    draw();
  }, [draw]);

  // ─── Render ──────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-background flex flex-col items-center justify-between px-4 py-6">
      {/* Header */}
      <header className="w-full max-w-lg flex items-center justify-between">
        <h1
          className="text-2xl font-extrabold tracking-widest uppercase neon-green flicker"
          style={{ fontFamily: "'Bricolage Grotesque', sans-serif" }}
        >
          🐍 SNAK<span style={{ color: "oklch(0.72 0.28 340)" }}>E</span>
        </h1>
        <div
          className="text-xs font-mono tracking-widest uppercase"
          style={{
            color: "oklch(0.55 0.04 140)",
            fontFamily: "'JetBrains Mono', monospace",
          }}
        >
          Hi: <span style={{ color: "oklch(0.72 0.28 340)" }}>{highScore}</span>
        </div>
      </header>

      {/* Score panel */}
      <div
        data-ocid="game.panel"
        className="w-full max-w-lg flex items-center justify-center gap-8 py-3"
      >
        <div className="text-center">
          <div
            className="text-xs uppercase tracking-widest mb-1"
            style={{
              color: "oklch(0.55 0.04 140)",
              fontFamily: "'JetBrains Mono', monospace",
            }}
          >
            Score
          </div>
          <div
            className="text-3xl font-bold tabular-nums neon-green"
            style={{
              fontFamily: "'JetBrains Mono', monospace",
              color: "oklch(0.82 0.22 140)",
            }}
          >
            {score}
          </div>
        </div>
        <div
          className="h-8 w-px"
          style={{ background: "oklch(0.22 0.03 270)" }}
        />
        <div className="text-center">
          <div
            className="text-xs uppercase tracking-widest mb-1"
            style={{
              color: "oklch(0.55 0.04 140)",
              fontFamily: "'JetBrains Mono', monospace",
            }}
          >
            Best
          </div>
          <div
            className="text-3xl font-bold tabular-nums"
            style={{
              fontFamily: "'JetBrains Mono', monospace",
              color: "oklch(0.72 0.28 340)",
            }}
          >
            {highScore}
          </div>
        </div>
      </div>

      {/* Canvas area */}
      <main
        ref={containerRef}
        className="relative select-none"
        style={{ width: canvasSize, height: canvasSize }}
      >
        {/* Border glow */}
        <div
          className="absolute inset-0 rounded-md pointer-events-none pulse-glow"
          style={{
            border: "1px solid oklch(0.82 0.22 140 / 0.5)",
            borderRadius: 6,
          }}
        />

        {/* Scanline overlay */}
        <div className="scanlines absolute inset-0 rounded-md pointer-events-none z-10" />

        <canvas
          ref={canvasRef}
          data-ocid="game.canvas_target"
          width={canvasSize}
          height={canvasSize}
          tabIndex={0}
          className="block rounded-md outline-none"
          style={{ imageRendering: "pixelated" }}
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
        />

        {/* Overlays */}
        <AnimatePresence>
          {gameStatus === "idle" && (
            <motion.div
              key="idle"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              transition={{ duration: 0.3 }}
              className="absolute inset-0 flex flex-col items-center justify-center gap-6 rounded-md z-20"
              style={{
                background: "rgba(13, 13, 24, 0.88)",
                backdropFilter: "blur(2px)",
              }}
            >
              <motion.div
                initial={{ y: -10, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                transition={{ delay: 0.1 }}
                className="text-center"
              >
                <div
                  className="text-5xl font-extrabold tracking-widest uppercase neon-green mb-1"
                  style={{ fontFamily: "'Bricolage Grotesque', sans-serif" }}
                >
                  SNAKE
                </div>
                <div
                  className="text-xs tracking-widest uppercase"
                  style={{
                    color: "oklch(0.55 0.04 140)",
                    fontFamily: "'JetBrains Mono', monospace",
                  }}
                >
                  Classic Arcade
                </div>
              </motion.div>

              {highScore > 0 && (
                <div
                  className="text-sm tracking-widest"
                  style={{
                    color: "oklch(0.72 0.28 340)",
                    fontFamily: "'JetBrains Mono', monospace",
                  }}
                >
                  BEST: {highScore}
                </div>
              )}

              <motion.div
                initial={{ y: 10, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                transition={{ delay: 0.2 }}
              >
                <Button
                  data-ocid="game.primary_button"
                  onClick={startGame}
                  className="px-8 py-3 text-sm font-bold tracking-widest uppercase"
                  style={{
                    background: "oklch(0.82 0.22 140)",
                    color: "oklch(0.1 0.01 270)",
                    fontFamily: "'Bricolage Grotesque', sans-serif",
                    boxShadow: "0 0 20px oklch(0.82 0.22 140 / 0.5)",
                  }}
                >
                  Press Enter / Start
                </Button>
              </motion.div>

              <div
                className="text-xs text-center leading-relaxed"
                style={{
                  color: "oklch(0.4 0.03 270)",
                  fontFamily: "'JetBrains Mono', monospace",
                }}
              >
                ↑↓←→ or WASD to move
                <br />
                Swipe on mobile
              </div>
            </motion.div>
          )}

          {gameStatus === "gameover" && (
            <motion.div
              key="gameover"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              transition={{ duration: 0.3 }}
              className="absolute inset-0 flex flex-col items-center justify-center gap-5 rounded-md z-20"
              style={{
                background: "rgba(13, 13, 24, 0.92)",
                backdropFilter: "blur(3px)",
              }}
            >
              <motion.div
                initial={{ y: -10, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                transition={{ delay: 0.1 }}
                className="text-center"
              >
                <div
                  className="text-4xl font-extrabold tracking-widest uppercase mb-2"
                  style={{
                    fontFamily: "'Bricolage Grotesque', sans-serif",
                    color: "oklch(0.72 0.28 340)",
                    textShadow:
                      "0 0 10px oklch(0.72 0.28 340 / 0.8), 0 0 30px oklch(0.72 0.28 340 / 0.4)",
                  }}
                >
                  GAME OVER
                </div>
                <div
                  className="text-sm tracking-widest"
                  style={{
                    color: "oklch(0.55 0.04 140)",
                    fontFamily: "'JetBrains Mono', monospace",
                  }}
                >
                  YOU SCORED
                </div>
              </motion.div>

              <motion.div
                initial={{ scale: 0.8, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ delay: 0.15, type: "spring" }}
                className="text-center"
              >
                <div
                  className="text-6xl font-bold tabular-nums neon-green"
                  style={{
                    fontFamily: "'JetBrains Mono', monospace",
                    color: "oklch(0.82 0.22 140)",
                  }}
                >
                  {score}
                </div>
                {score >= highScore && score > 0 && (
                  <div
                    className="text-xs tracking-widest uppercase mt-1"
                    style={{
                      color: "oklch(0.85 0.22 80)",
                      fontFamily: "'JetBrains Mono', monospace",
                    }}
                  >
                    ✦ New High Score!
                  </div>
                )}
              </motion.div>

              <motion.div
                initial={{ y: 10, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                transition={{ delay: 0.25 }}
              >
                <Button
                  data-ocid="game.primary_button"
                  onClick={startGame}
                  className="px-8 py-3 text-sm font-bold tracking-widest uppercase"
                  style={{
                    background: "oklch(0.82 0.22 140)",
                    color: "oklch(0.1 0.01 270)",
                    fontFamily: "'Bricolage Grotesque', sans-serif",
                    boxShadow: "0 0 20px oklch(0.82 0.22 140 / 0.5)",
                  }}
                >
                  Play Again
                </Button>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      {/* Footer */}
      <footer className="text-center mt-4">
        <p
          className="text-xs tracking-widest"
          style={{
            color: "oklch(0.35 0.03 270)",
            fontFamily: "'JetBrains Mono', monospace",
          }}
        >
          © {new Date().getFullYear()} · Built with ♥ using{" "}
          <a
            href={`https://caffeine.ai?utm_source=caffeine-footer&utm_medium=referral&utm_content=${encodeURIComponent(window.location.hostname)}`}
            target="_blank"
            rel="noopener noreferrer"
            style={{ color: "oklch(0.82 0.22 140)" }}
          >
            caffeine.ai
          </a>
        </p>
      </footer>
    </div>
  );
}
