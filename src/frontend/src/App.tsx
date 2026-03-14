import React, { useRef, useEffect, useState, useCallback } from "react";

// ─── Types ────────────────────────────────────────────────────────────────────

interface Vec2 {
  x: number;
  y: number;
}

interface Player {
  pos: Vec2;
  vel: Vec2;
  radius: number;
  hp: number;
  maxHp: number;
  speed: number;
  fireRate: number; // ms between shots
  lastShot: number;
  damage: number;
  bulletRadius: number;
  mods: string[];
  shieldCooldown: number;
  shieldActive: boolean;
  shieldTimer: number;
}

interface Enemy {
  id: number;
  pos: Vec2;
  vel: Vec2;
  radius: number;
  hp: number;
  maxHp: number;
  speed: number;
  shape: "triangle" | "square" | "pentagon" | "hexagon";
  color: string;
  frozen: number; // ms remaining
}

interface Bullet {
  id: number;
  pos: Vec2;
  vel: Vec2;
  radius: number;
  damage: number;
  homing: boolean;
  life: number; // ms
}

interface Particle {
  id: number;
  pos: Vec2;
  vel: Vec2;
  radius: number;
  color: string;
  life: number;
  maxLife: number;
}

interface Mod {
  id: string;
  name: string;
  description: string;
  emoji: string;
  color: string;
  apply: (player: Player) => void;
}

interface GameState {
  player: Player;
  enemies: Enemy[];
  bullets: Bullet[];
  particles: Particle[];
  wave: number;
  score: number;
  phase: "playing" | "mod_select" | "game_over" | "start";
  lastTime: number;
  enemiesKilled: number;
  idCounter: number;
  xpOrbs: XpOrb[];
  stars: Star[];
}

interface XpOrb {
  id: number;
  pos: Vec2;
  life: number;
}

interface Star {
  x: number;
  y: number;
  r: number;
  brightness: number;
  twinkle: number;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const BASE_PLAYER: Omit<Player, "pos"> = {
  vel: { x: 0, y: 0 },
  radius: 16,
  hp: 100,
  maxHp: 100,
  speed: 220,
  fireRate: 400,
  lastShot: 0,
  damage: 20,
  bulletRadius: 5,
  mods: [],
  shieldCooldown: 0,
  shieldActive: false,
  shieldTimer: 0,
};

const ENEMY_SHAPES: Enemy["shape"][] = [
  "triangle",
  "square",
  "pentagon",
  "hexagon",
];
const ENEMY_COLORS = ["#ff4466", "#ff9944", "#cc44ff", "#44ccff", "#ffdd44"];

const ALL_MODS: Mod[] = [
  {
    id: "speed",
    name: "Speed Boost",
    emoji: "⚡",
    description: "Move 30% faster",
    color: "#ffdd44",
    apply: (p) => {
      p.speed *= 1.3;
    },
  },
  {
    id: "triple",
    name: "Triple Shot",
    emoji: "🔱",
    description: "Fire 3 bullets in a spread",
    color: "#44ccff",
    apply: (p) => {
      if (!p.mods.includes("triple")) p.mods.push("triple");
    },
  },
  {
    id: "rapid",
    name: "Rapid Fire",
    emoji: "🔥",
    description: "Fire rate doubled",
    color: "#ff6644",
    apply: (p) => {
      p.fireRate = Math.max(80, p.fireRate * 0.5);
    },
  },
  {
    id: "giant",
    name: "Giant Bullets",
    emoji: "💥",
    description: "Bullets are 2x bigger, deal more damage",
    color: "#cc44ff",
    apply: (p) => {
      p.bulletRadius *= 2;
      p.damage *= 1.5;
    },
  },
  {
    id: "homing",
    name: "Homing Bullets",
    emoji: "🎯",
    description: "Bullets curve toward enemies",
    color: "#ff44cc",
    apply: (p) => {
      if (!p.mods.includes("homing")) p.mods.push("homing");
    },
  },
  {
    id: "shield",
    name: "Shield",
    emoji: "🛡️",
    description: "Absorb 1 hit every 10 seconds",
    color: "#44ffcc",
    apply: (p) => {
      if (!p.mods.includes("shield")) p.mods.push("shield");
      p.shieldActive = true;
    },
  },
  {
    id: "freeze",
    name: "Freeze Aura",
    emoji: "❄️",
    description: "Nearby enemies slow down",
    color: "#aaddff",
    apply: (p) => {
      if (!p.mods.includes("freeze")) p.mods.push("freeze");
    },
  },
  {
    id: "double",
    name: "Double Damage",
    emoji: "⚔️",
    description: "All bullets deal 2x damage",
    color: "#ff4466",
    apply: (p) => {
      p.damage *= 2;
    },
  },
  {
    id: "vampire",
    name: "Vampire",
    emoji: "🩸",
    description: "Killing enemies restores HP",
    color: "#ee2244",
    apply: (p) => {
      if (!p.mods.includes("vampire")) p.mods.push("vampire");
    },
  },
  {
    id: "magnet",
    name: "Magnet",
    emoji: "🧲",
    description: "XP orbs auto-collected in large radius",
    color: "#88aaff",
    apply: (p) => {
      if (!p.mods.includes("magnet")) p.mods.push("magnet");
    },
  },
];

// ─── Helpers ──────────────────────────────────────────────────────────────────

function dist(a: Vec2, b: Vec2) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.sqrt(dx * dx + dy * dy);
}

function normalize(v: Vec2): Vec2 {
  const len = Math.sqrt(v.x * v.x + v.y * v.y);
  if (len === 0) return { x: 0, y: 0 };
  return { x: v.x / len, y: v.y / len };
}

function randomEdgePos(w: number, h: number): Vec2 {
  const side = Math.floor(Math.random() * 4);
  switch (side) {
    case 0:
      return { x: Math.random() * w, y: -30 };
    case 1:
      return { x: w + 30, y: Math.random() * h };
    case 2:
      return { x: Math.random() * w, y: h + 30 };
    default:
      return { x: -30, y: Math.random() * h };
  }
}

function spawnEnemies(
  wave: number,
  w: number,
  h: number,
  idStart: number,
): Enemy[] {
  const count = 3 + wave * 2 + Math.floor(wave / 3);
  const enemies: Enemy[] = [];
  for (let i = 0; i < count; i++) {
    const tier = Math.min(Math.floor(wave / 3), 3);
    const hp = (20 + wave * 8) * (1 + tier * 0.3);
    enemies.push({
      id: idStart + i,
      pos: randomEdgePos(w, h),
      vel: { x: 0, y: 0 },
      radius: 12 + tier * 3,
      hp,
      maxHp: hp,
      speed: 60 + wave * 5 + Math.random() * 20,
      shape: ENEMY_SHAPES[Math.floor(Math.random() * ENEMY_SHAPES.length)],
      color: ENEMY_COLORS[Math.floor(Math.random() * ENEMY_COLORS.length)],
      frozen: 0,
    });
  }
  return enemies;
}

function pickMods(_existing: string[]): Mod[] {
  const shuffled = [...ALL_MODS].sort(() => Math.random() - 0.5);
  return shuffled.slice(0, 3);
}

function createStars(w: number, h: number): Star[] {
  return Array.from({ length: 200 }, () => ({
    x: Math.random() * w,
    y: Math.random() * h,
    r: Math.random() * 1.5 + 0.3,
    brightness: Math.random(),
    twinkle: Math.random() * Math.PI * 2,
  }));
}

// ─── Drawing helpers ──────────────────────────────────────────────────────────

function drawShape(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  sides: number,
  rotation = 0,
) {
  ctx.beginPath();
  for (let i = 0; i < sides; i++) {
    const angle = rotation + (i / sides) * Math.PI * 2;
    const px = x + Math.cos(angle) * r;
    const py = y + Math.sin(angle) * r;
    i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
  }
  ctx.closePath();
}

function shapeToSides(shape: Enemy["shape"]) {
  return { triangle: 3, square: 4, pentagon: 5, hexagon: 6 }[shape];
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const gsRef = useRef<GameState | null>(null);
  const keysRef = useRef<Set<string>>(new Set());
  const joystickRef = useRef<{
    active: boolean;
    x: number;
    y: number;
    dx: number;
    dy: number;
  }>({ active: false, x: 0, y: 0, dx: 0, dy: 0 });
  const rafRef = useRef<number>(0);
  const timeRef = useRef<number>(0);

  const [uiPhase, setUiPhase] = useState<
    "playing" | "mod_select" | "game_over" | "start"
  >("start");
  const [uiWave, setUiWave] = useState(1);
  const [uiScore, setUiScore] = useState(0);
  const [uiHp, setUiHp] = useState(100);
  const [uiMaxHp, setUiMaxHp] = useState(100);
  const [uiMods, setUiMods] = useState<string[]>([]);
  const [currentModChoices, setCurrentModChoices] = useState<Mod[]>([]);
  const [gameOverData, setGameOverData] = useState({
    score: 0,
    wave: 1,
    mods: [] as string[],
  });
  const [shieldUp, setShieldUp] = useState(false);

  const initGame = useCallback((w: number, h: number) => {
    const player: Player = {
      ...BASE_PLAYER,
      pos: { x: w / 2, y: h / 2 },
      hp: 100,
      maxHp: 100,
      speed: 220,
      fireRate: 400,
      damage: 20,
      bulletRadius: 5,
      mods: [],
    };
    gsRef.current = {
      player,
      enemies: spawnEnemies(1, w, h, 1),
      bullets: [],
      particles: [],
      xpOrbs: [],
      wave: 1,
      score: 0,
      phase: "playing",
      lastTime: 0,
      enemiesKilled: 0,
      idCounter: 1000,
      stars: createStars(w, h),
    };
  }, []);

  const startGame = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    initGame(canvas.width, canvas.height);
    setUiPhase("playing");
    setUiWave(1);
    setUiScore(0);
    setUiHp(100);
    setUiMaxHp(100);
    setUiMods([]);
    setShieldUp(false);
  }, [initGame]);

  // Game loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
      if (gsRef.current) {
        gsRef.current.stars = createStars(canvas.width, canvas.height);
      }
    };
    resize();
    window.addEventListener("resize", resize);

    const onKeyDown = (e: KeyboardEvent) => {
      keysRef.current.add(e.key.toLowerCase());
      const prevent = ["arrowup", "arrowdown", "arrowleft", "arrowright", " "];
      if (prevent.includes(e.key.toLowerCase())) e.preventDefault();
    };
    const onKeyUp = (e: KeyboardEvent) =>
      keysRef.current.delete(e.key.toLowerCase());
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);

    // Touch joystick
    const onTouchStart = (e: TouchEvent) => {
      const t = e.touches[0];
      if (t.clientX < canvas.width * 0.5) {
        joystickRef.current = {
          active: true,
          x: t.clientX,
          y: t.clientY,
          dx: 0,
          dy: 0,
        };
      }
    };
    const onTouchMove = (e: TouchEvent) => {
      e.preventDefault();
      const t = e.touches[0];
      const j = joystickRef.current;
      if (j.active) {
        const dx = t.clientX - j.x;
        const dy = t.clientY - j.y;
        const len = Math.sqrt(dx * dx + dy * dy);
        const maxR = 60;
        j.dx = len > maxR ? dx / len : dx / maxR;
        j.dy = len > maxR ? dy / len : dy / maxR;
      }
    };
    const onTouchEnd = () => {
      joystickRef.current = { active: false, x: 0, y: 0, dx: 0, dy: 0 };
    };
    canvas.addEventListener("touchstart", onTouchStart, { passive: true });
    canvas.addEventListener("touchmove", onTouchMove, { passive: false });
    canvas.addEventListener("touchend", onTouchEnd);

    let lastTs = 0;

    const loop = (ts: number) => {
      rafRef.current = requestAnimationFrame(loop);
      const dt = Math.min((ts - lastTs) / 1000, 0.05);
      lastTs = ts;
      timeRef.current = ts;

      const gs = gsRef.current;
      const W = canvas.width;
      const H = canvas.height;

      // ── Clear ──
      ctx.clearRect(0, 0, W, H);

      // ── Draw Background ──
      const bg = ctx.createRadialGradient(
        W / 2,
        H / 2,
        0,
        W / 2,
        H / 2,
        Math.max(W, H) * 0.8,
      );
      bg.addColorStop(0, "#0a0a1a");
      bg.addColorStop(1, "#050508");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      if (!gs || gs.phase !== "playing") return;

      // ── Stars ──
      for (const star of gs.stars) {
        star.twinkle += dt * 2;
        const alpha = 0.3 + 0.5 * Math.sin(star.twinkle) * star.brightness;
        ctx.beginPath();
        ctx.arc(star.x, star.y, star.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(200,220,255,${alpha})`;
        ctx.fill();
      }

      // ── Grid ──
      ctx.strokeStyle = "rgba(80,100,200,0.06)";
      ctx.lineWidth = 1;
      const gridSize = 60;
      for (let gx = 0; gx < W; gx += gridSize) {
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, H);
        ctx.stroke();
      }
      for (let gy = 0; gy < H; gy += gridSize) {
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(W, gy);
        ctx.stroke();
      }

      const p = gs.player;

      // ── Player movement ──
      const keys = keysRef.current;
      let mx = 0;
      let my = 0;
      if (keys.has("w") || keys.has("arrowup")) my -= 1;
      if (keys.has("s") || keys.has("arrowdown")) my += 1;
      if (keys.has("a") || keys.has("arrowleft")) mx -= 1;
      if (keys.has("d") || keys.has("arrowright")) mx += 1;
      const j = joystickRef.current;
      if (j.active) {
        mx += j.dx;
        my += j.dy;
      }
      const mlen = Math.sqrt(mx * mx + my * my);
      if (mlen > 0) {
        mx /= mlen;
        my /= mlen;
      }
      p.pos.x = Math.max(
        p.radius,
        Math.min(W - p.radius, p.pos.x + mx * p.speed * dt),
      );
      p.pos.y = Math.max(
        p.radius,
        Math.min(H - p.radius, p.pos.y + my * p.speed * dt),
      );

      // ── Freeze aura ──
      const hasFreezeAura = p.mods.includes("freeze");
      const freezeRadius = 150;

      // ── Enemy update ──
      for (const e of gs.enemies) {
        if (hasFreezeAura && dist(p.pos, e.pos) < freezeRadius) {
          e.frozen = Math.max(e.frozen, 200);
        }
        if (e.frozen > 0) {
          e.frozen -= dt * 1000;
        }
        const spd = e.frozen > 0 ? e.speed * 0.2 : e.speed;
        const dir = normalize({ x: p.pos.x - e.pos.x, y: p.pos.y - e.pos.y });
        e.vel.x = dir.x * spd;
        e.vel.y = dir.y * spd;
        e.pos.x += e.vel.x * dt;
        e.pos.y += e.vel.y * dt;
      }

      // ── Homing bullets ──
      const hasHoming = p.mods.includes("homing");

      // ── Bullet update ──
      for (const b of gs.bullets) {
        if (hasHoming && gs.enemies.length > 0) {
          let nearest = gs.enemies[0];
          let nearDist = dist(b.pos, gs.enemies[0].pos);
          for (const e of gs.enemies) {
            const d = dist(b.pos, e.pos);
            if (d < nearDist) {
              nearest = e;
              nearDist = d;
            }
          }
          const homingDir = normalize({
            x: nearest.pos.x - b.pos.x,
            y: nearest.pos.y - b.pos.y,
          });
          b.vel.x += homingDir.x * 400 * dt;
          b.vel.y += homingDir.y * 400 * dt;
          const bspd = Math.sqrt(b.vel.x * b.vel.x + b.vel.y * b.vel.y);
          const maxBSpd = 500;
          if (bspd > maxBSpd) {
            b.vel.x = (b.vel.x / bspd) * maxBSpd;
            b.vel.y = (b.vel.y / bspd) * maxBSpd;
          }
        }
        b.pos.x += b.vel.x * dt;
        b.pos.y += b.vel.y * dt;
        b.life -= dt * 1000;
      }
      gs.bullets = gs.bullets.filter(
        (b) =>
          b.life > 0 &&
          b.pos.x > -50 &&
          b.pos.x < W + 50 &&
          b.pos.y > -50 &&
          b.pos.y < H + 50,
      );

      // ── Auto fire ──
      const hasTriple = p.mods.includes("triple");
      if (ts - p.lastShot > p.fireRate && gs.enemies.length > 0) {
        let nearest = gs.enemies[0];
        let nearDist = dist(p.pos, gs.enemies[0].pos);
        for (const e of gs.enemies) {
          const d = dist(p.pos, e.pos);
          if (d < nearDist) {
            nearest = e;
            nearDist = d;
          }
        }
        const fireDir = normalize({
          x: nearest.pos.x - p.pos.x,
          y: nearest.pos.y - p.pos.y,
        });
        const bspeed = 420;
        const makeBullet = (angleOffset: number): Bullet => {
          const angle = Math.atan2(fireDir.y, fireDir.x) + angleOffset;
          return {
            id: gs.idCounter++,
            pos: { x: p.pos.x, y: p.pos.y },
            vel: { x: Math.cos(angle) * bspeed, y: Math.sin(angle) * bspeed },
            radius: p.bulletRadius,
            damage: p.damage,
            homing: hasHoming,
            life: 2000,
          };
        };
        gs.bullets.push(makeBullet(0));
        if (hasTriple) {
          gs.bullets.push(makeBullet(-0.22));
          gs.bullets.push(makeBullet(0.22));
        }
        p.lastShot = ts;
      }

      // ── Collision: bullets vs enemies ──
      const deadEnemyIds = new Set<number>();
      for (const b of gs.bullets) {
        for (const e of gs.enemies) {
          if (deadEnemyIds.has(e.id)) continue;
          if (dist(b.pos, e.pos) < b.radius + e.radius) {
            e.hp -= b.damage;
            b.life = 0;
            // Hit particles
            for (let i = 0; i < 6; i++) {
              const angle = Math.random() * Math.PI * 2;
              const spd = 80 + Math.random() * 120;
              gs.particles.push({
                id: gs.idCounter++,
                pos: { x: e.pos.x, y: e.pos.y },
                vel: { x: Math.cos(angle) * spd, y: Math.sin(angle) * spd },
                radius: 2 + Math.random() * 3,
                color: e.color,
                life: 300 + Math.random() * 200,
                maxLife: 500,
              });
            }
            if (e.hp <= 0) {
              deadEnemyIds.add(e.id);
              gs.score += 10 * gs.wave;
              gs.enemiesKilled++;
              if (p.mods.includes("vampire")) {
                p.hp = Math.min(p.maxHp, p.hp + 8);
              }
              // Death explosion
              for (let i = 0; i < 20; i++) {
                const angle = Math.random() * Math.PI * 2;
                const spd = 50 + Math.random() * 200;
                gs.particles.push({
                  id: gs.idCounter++,
                  pos: { x: e.pos.x, y: e.pos.y },
                  vel: { x: Math.cos(angle) * spd, y: Math.sin(angle) * spd },
                  radius: 3 + Math.random() * 5,
                  color: e.color,
                  life: 500 + Math.random() * 500,
                  maxLife: 1000,
                });
              }
              // XP orb
              gs.xpOrbs.push({
                id: gs.idCounter++,
                pos: { x: e.pos.x, y: e.pos.y },
                life: 8000,
              });
            }
            break;
          }
        }
      }
      gs.enemies = gs.enemies.filter((e) => !deadEnemyIds.has(e.id));

      // ── XP orbs ──
      const magnetRadius = p.mods.includes("magnet") ? 250 : 40;
      gs.xpOrbs = gs.xpOrbs.filter((orb) => {
        orb.life -= dt * 1000;
        const d = dist(orb.pos, p.pos);
        if (d < magnetRadius) {
          return false;
        }
        return orb.life > 0;
      });

      // ── Shield regen ──
      if (p.mods.includes("shield") && !p.shieldActive) {
        p.shieldTimer += dt * 1000;
        if (p.shieldTimer >= 10000) {
          p.shieldActive = true;
          p.shieldTimer = 0;
          setShieldUp(true);
        }
      }

      // ── Collision: enemies vs player ──
      for (const e of gs.enemies) {
        if (dist(p.pos, e.pos) < p.radius + e.radius - 4) {
          if (p.shieldActive) {
            p.shieldActive = false;
            p.shieldTimer = 0;
            setShieldUp(false);
            // Bounce enemy back
            const awayDir = normalize({
              x: e.pos.x - p.pos.x,
              y: e.pos.y - p.pos.y,
            });
            e.pos.x += awayDir.x * 30;
            e.pos.y += awayDir.y * 30;
          } else {
            p.hp -= 12 * dt * 60;
            if (p.hp <= 0) {
              p.hp = 0;
              gs.phase = "game_over";
              setGameOverData({
                score: gs.score,
                wave: gs.wave,
                mods: [...p.mods],
              });
              setUiPhase("game_over");
            }
          }
        }
      }

      // ── Particles update ──
      for (const part of gs.particles) {
        part.pos.x += part.vel.x * dt;
        part.pos.y += part.vel.y * dt;
        part.vel.x *= 0.92;
        part.vel.y *= 0.92;
        part.life -= dt * 1000;
      }
      gs.particles = gs.particles.filter((p) => p.life > 0);

      // ── Wave complete ──
      if (gs.enemies.length === 0 && gs.phase === "playing") {
        const choices = pickMods(p.mods);
        gs.phase = "mod_select";
        setCurrentModChoices(choices);
        setUiPhase("mod_select");
      }

      // ── Draw XP orbs ──
      for (const orb of gs.xpOrbs) {
        const pulse = 0.7 + 0.3 * Math.sin(ts * 0.005 + orb.id);
        ctx.beginPath();
        ctx.arc(orb.pos.x, orb.pos.y, 5 * pulse, 0, Math.PI * 2);
        ctx.fillStyle = "#aaff44";
        ctx.shadowColor = "#aaff44";
        ctx.shadowBlur = 8;
        ctx.fill();
        ctx.shadowBlur = 0;
      }

      // ── Draw Particles ──
      for (const part of gs.particles) {
        const alpha = part.life / part.maxLife;
        ctx.beginPath();
        ctx.arc(part.pos.x, part.pos.y, part.radius * alpha, 0, Math.PI * 2);
        ctx.fillStyle = part.color;
        ctx.globalAlpha = alpha;
        ctx.shadowColor = part.color;
        ctx.shadowBlur = 6;
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.shadowBlur = 0;
      }

      // ── Draw Bullets ──
      for (const b of gs.bullets) {
        const grd = ctx.createRadialGradient(
          b.pos.x,
          b.pos.y,
          0,
          b.pos.x,
          b.pos.y,
          b.radius * 2,
        );
        grd.addColorStop(0, "rgba(255,255,120,1)");
        grd.addColorStop(0.5, "rgba(255,180,50,0.8)");
        grd.addColorStop(1, "rgba(255,100,0,0)");
        ctx.beginPath();
        ctx.arc(b.pos.x, b.pos.y, b.radius * 1.5, 0, Math.PI * 2);
        ctx.fillStyle = grd;
        ctx.shadowColor = "#ffcc44";
        ctx.shadowBlur = 12;
        ctx.fill();
        ctx.shadowBlur = 0;
      }

      // ── Draw Enemies ──
      const rotTime = ts * 0.001;
      for (const e of gs.enemies) {
        const sides = shapeToSides(e.shape);
        const rotation = rotTime * (e.id % 2 === 0 ? 1 : -1) * 0.8;

        // Glow
        ctx.shadowColor = e.color;
        ctx.shadowBlur = e.frozen > 0 ? 20 : 14;

        // Body
        drawShape(ctx, e.pos.x, e.pos.y, e.radius, sides, rotation);
        const grad = ctx.createRadialGradient(
          e.pos.x,
          e.pos.y,
          0,
          e.pos.x,
          e.pos.y,
          e.radius,
        );
        grad.addColorStop(0, `${e.color}cc`);
        grad.addColorStop(1, `${e.color}44`);
        ctx.fillStyle = e.frozen > 0 ? "rgba(150,220,255,0.7)" : grad;
        ctx.fill();
        ctx.strokeStyle = e.frozen > 0 ? "#aaddff" : e.color;
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.shadowBlur = 0;

        // HP bar
        const hpRatio = e.hp / e.maxHp;
        const barW = e.radius * 2;
        const barX = e.pos.x - e.radius;
        const barY = e.pos.y - e.radius - 10;
        ctx.fillStyle = "rgba(0,0,0,0.5)";
        ctx.fillRect(barX, barY, barW, 4);
        ctx.fillStyle =
          hpRatio > 0.5 ? "#44ff88" : hpRatio > 0.25 ? "#ffcc44" : "#ff4444";
        ctx.fillRect(barX, barY, barW * hpRatio, 4);
      }

      // ── Draw Freeze Aura ──
      if (hasFreezeAura) {
        ctx.beginPath();
        ctx.arc(p.pos.x, p.pos.y, freezeRadius, 0, Math.PI * 2);
        ctx.strokeStyle = "rgba(150,200,255,0.15)";
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.fillStyle = "rgba(150,200,255,0.04)";
        ctx.fill();
      }

      // ── Draw Player ──
      // Shield ring
      if (p.shieldActive) {
        ctx.beginPath();
        ctx.arc(p.pos.x, p.pos.y, p.radius + 8, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(68,255,200,${0.5 + 0.4 * Math.sin(ts * 0.004)})`;
        ctx.lineWidth = 3;
        ctx.shadowColor = "#44ffcc";
        ctx.shadowBlur = 16;
        ctx.stroke();
        ctx.shadowBlur = 0;
      }

      // Player body with glow
      const playerGlow = ctx.createRadialGradient(
        p.pos.x,
        p.pos.y,
        0,
        p.pos.x,
        p.pos.y,
        p.radius,
      );
      playerGlow.addColorStop(0, "rgba(100,255,180,0.9)");
      playerGlow.addColorStop(0.6, "rgba(50,200,120,0.7)");
      playerGlow.addColorStop(1, "rgba(20,120,80,0.4)");
      ctx.beginPath();
      ctx.arc(p.pos.x, p.pos.y, p.radius, 0, Math.PI * 2);
      ctx.fillStyle = playerGlow;
      ctx.shadowColor = "#44ff88";
      ctx.shadowBlur = 20;
      ctx.fill();

      // Player ring
      ctx.beginPath();
      ctx.arc(p.pos.x, p.pos.y, p.radius, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(100,255,180,0.9)";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.shadowBlur = 0;

      // Direction indicator
      if (gs.enemies.length > 0) {
        let nearest = gs.enemies[0];
        let nearDist = dist(p.pos, gs.enemies[0].pos);
        for (const e of gs.enemies) {
          const d = dist(p.pos, e.pos);
          if (d < nearDist) {
            nearest = e;
            nearDist = d;
          }
        }
        const aimDir = normalize({
          x: nearest.pos.x - p.pos.x,
          y: nearest.pos.y - p.pos.y,
        });
        ctx.beginPath();
        ctx.moveTo(
          p.pos.x + aimDir.x * (p.radius + 4),
          p.pos.y + aimDir.y * (p.radius + 4),
        );
        ctx.lineTo(
          p.pos.x + aimDir.x * (p.radius + 14),
          p.pos.y + aimDir.y * (p.radius + 14),
        );
        ctx.strokeStyle = "rgba(100,255,180,0.7)";
        ctx.lineWidth = 3;
        ctx.stroke();
      }

      // ── Update React UI ──
      setUiHp(Math.max(0, p.hp));
      setUiMaxHp(p.maxHp);
      setUiScore(gs.score);
      setUiWave(gs.wave);
      setUiMods([...p.mods]);

      // ── Virtual Joystick (draw) ──
      if (j.active) {
        ctx.globalAlpha = 0.3;
        ctx.beginPath();
        ctx.arc(j.x, j.y, 60, 0, Math.PI * 2);
        ctx.fillStyle = "#44ff88";
        ctx.fill();
        ctx.globalAlpha = 0.6;
        ctx.beginPath();
        ctx.arc(j.x + j.dx * 60, j.y + j.dy * 60, 25, 0, Math.PI * 2);
        ctx.fillStyle = "#44ff88";
        ctx.fill();
        ctx.globalAlpha = 1;
      }
    };

    rafRef.current = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(rafRef.current);
      window.removeEventListener("resize", resize);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      canvas.removeEventListener("touchstart", onTouchStart);
      canvas.removeEventListener("touchmove", onTouchMove);
      canvas.removeEventListener("touchend", onTouchEnd);
    };
  }, []);

  const handleModSelect = (mod: Mod) => {
    const gs = gsRef.current;
    if (!gs) return;
    mod.apply(gs.player);
    gs.player.mods.push(mod.id);
    // Deduplicate
    gs.player.mods = [...new Set(gs.player.mods)];
    gs.wave++;
    const canvas = canvasRef.current;
    if (canvas) {
      gs.enemies = spawnEnemies(
        gs.wave,
        canvas.width,
        canvas.height,
        gs.idCounter,
      );
      gs.idCounter += 100;
    }
    gs.phase = "playing";
    setUiPhase("playing");
  };

  const activeMods = ALL_MODS.filter((m) => uiMods.includes(m.id));

  return (
    <div
      className="relative w-screen h-screen overflow-hidden bg-black"
      style={{ fontFamily: "'Bricolage Grotesque', sans-serif" }}
    >
      {/* Canvas */}
      <canvas ref={canvasRef} className="block w-full h-full" />

      {/* HUD */}
      {uiPhase === "playing" && (
        <div className="absolute inset-0 pointer-events-none">
          {/* Health bar */}
          <div
            className="absolute top-4 left-4 flex flex-col gap-1"
            style={{ minWidth: 160 }}
          >
            <div className="flex items-center gap-2">
              <span
                style={{
                  color: "#44ff88",
                  fontSize: 12,
                  textShadow: "0 0 8px #44ff8899",
                  letterSpacing: 2,
                  fontWeight: 700,
                }}
              >
                HP
              </span>
              <span style={{ color: "#44ff88", fontSize: 12 }}>
                {Math.round(uiHp)}/{uiMaxHp}
              </span>
            </div>
            <div
              style={{
                width: 160,
                height: 8,
                background: "rgba(0,0,0,0.6)",
                border: "1px solid rgba(68,255,136,0.3)",
                borderRadius: 4,
              }}
            >
              <div
                style={{
                  width: `${(uiHp / uiMaxHp) * 100}%`,
                  height: "100%",
                  background:
                    uiHp / uiMaxHp > 0.5
                      ? "#44ff88"
                      : uiHp / uiMaxHp > 0.25
                        ? "#ffcc44"
                        : "#ff4444",
                  borderRadius: 4,
                  transition: "width 0.1s",
                  boxShadow: `0 0 8px ${uiHp / uiMaxHp > 0.5 ? "#44ff88" : uiHp / uiMaxHp > 0.25 ? "#ffcc44" : "#ff4444"}`,
                }}
              />
            </div>
          </div>

          {/* Wave */}
          <div className="absolute top-4 left-1/2 -translate-x-1/2 text-center">
            <div
              style={{
                color: "#44ccff",
                fontSize: 11,
                letterSpacing: 4,
                textTransform: "uppercase",
                textShadow: "0 0 10px #44ccff88",
              }}
            >
              WAVE
            </div>
            <div
              style={{
                color: "#fff",
                fontSize: 28,
                fontWeight: 800,
                textShadow: "0 0 20px #44ccff",
                lineHeight: 1,
              }}
            >
              {uiWave}
            </div>
          </div>

          {/* Score */}
          <div className="absolute top-4 right-4 text-right">
            <div
              style={{
                color: "#ffcc44",
                fontSize: 11,
                letterSpacing: 4,
                textTransform: "uppercase",
                textShadow: "0 0 10px #ffcc4488",
              }}
            >
              SCORE
            </div>
            <div
              style={{
                color: "#fff",
                fontSize: 22,
                fontWeight: 800,
                textShadow: "0 0 15px #ffcc44",
              }}
            >
              {uiScore.toLocaleString()}
            </div>
          </div>

          {/* Active Mods */}
          {activeMods.length > 0 && (
            <div className="absolute bottom-4 left-1/2 -translate-x-1/2 flex gap-2 items-center">
              {activeMods.map((m) => (
                <div
                  key={m.id}
                  title={m.name}
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: 8,
                    background: "rgba(0,0,0,0.7)",
                    border: `1px solid ${m.color}66`,
                    boxShadow: `0 0 8px ${m.color}44`,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontSize: 18,
                  }}
                >
                  {m.emoji}
                </div>
              ))}
            </div>
          )}

          {/* Shield recharge hint */}
          {uiMods.includes("shield") && !shieldUp && (
            <div
              className="absolute bottom-16 right-4"
              style={{ color: "rgba(68,255,200,0.6)", fontSize: 11 }}
            >
              🛡️ RECHARGING...
            </div>
          )}
        </div>
      )}

      {/* START SCREEN */}
      {uiPhase === "start" && (
        <div
          className="absolute inset-0 flex flex-col items-center justify-center"
          style={{ background: "rgba(0,0,0,0.85)" }}
        >
          <div style={{ textAlign: "center", maxWidth: 480 }}>
            {/* Title */}
            <div
              style={{
                fontSize: 11,
                letterSpacing: 8,
                color: "#44ccff",
                marginBottom: 8,
                textShadow: "0 0 12px #44ccff",
              }}
            >
              SURVIVAL SHOOTER
            </div>
            <h1
              style={{
                fontSize: "clamp(48px, 10vw, 80px)",
                fontWeight: 900,
                color: "#fff",
                textShadow: "0 0 30px #44ff88, 0 0 60px #44ff8866",
                lineHeight: 1,
                marginBottom: 4,
              }}
            >
              MODS
            </h1>
            <h1
              style={{
                fontSize: "clamp(48px, 10vw, 80px)",
                fontWeight: 900,
                color: "#44ff88",
                textShadow: "0 0 30px #44ff88",
                lineHeight: 1,
                marginBottom: 32,
              }}
            >
              GAME
            </h1>

            <div
              style={{
                color: "rgba(200,220,255,0.7)",
                fontSize: 14,
                lineHeight: 1.8,
                marginBottom: 40,
              }}
            >
              <div>Survive waves of enemies</div>
              <div>Choose powerful mods to evolve</div>
              <div
                style={{
                  marginTop: 12,
                  color: "rgba(150,180,255,0.6)",
                  fontSize: 12,
                }}
              >
                WASD / Arrow Keys to move · Auto-aim & fire
              </div>
            </div>

            <button
              type="button"
              data-ocid="game.primary_button"
              onClick={startGame}
              style={{
                padding: "14px 48px",
                background: "linear-gradient(135deg, #44ff88, #44ccff)",
                color: "#050510",
                border: "none",
                borderRadius: 8,
                fontSize: 18,
                fontWeight: 800,
                cursor: "pointer",
                letterSpacing: 2,
                boxShadow:
                  "0 0 30px rgba(68,255,136,0.5), 0 4px 20px rgba(0,0,0,0.4)",
                transition: "transform 0.1s, box-shadow 0.1s",
              }}
              onMouseEnter={(e) => {
                (e.target as HTMLElement).style.transform = "scale(1.05)";
              }}
              onMouseLeave={(e) => {
                (e.target as HTMLElement).style.transform = "scale(1)";
              }}
            >
              START GAME
            </button>

            <div
              style={{
                marginTop: 40,
                display: "flex",
                flexWrap: "wrap",
                gap: 8,
                justifyContent: "center",
              }}
            >
              {ALL_MODS.slice(0, 6).map((m) => (
                <div
                  key={m.id}
                  style={{
                    padding: "4px 10px",
                    borderRadius: 20,
                    background: "rgba(0,0,0,0.5)",
                    border: `1px solid ${m.color}44`,
                    fontSize: 12,
                    color: m.color,
                  }}
                >
                  {m.emoji} {m.name}
                </div>
              ))}
              <div
                style={{
                  padding: "4px 10px",
                  borderRadius: 20,
                  background: "rgba(0,0,0,0.5)",
                  border: "1px solid rgba(255,255,255,0.15)",
                  fontSize: 12,
                  color: "rgba(255,255,255,0.4)",
                }}
              >
                +4 more mods...
              </div>
            </div>
          </div>

          <div
            style={{
              position: "absolute",
              bottom: 16,
              color: "rgba(120,140,160,0.5)",
              fontSize: 11,
            }}
          >
            © {new Date().getFullYear()}. Built with love using{" "}
            <a
              href={`https://caffeine.ai?utm_source=caffeine-footer&utm_medium=referral&utm_content=${encodeURIComponent(window.location.hostname)}`}
              target="_blank"
              rel="noreferrer"
              style={{ color: "rgba(68,200,255,0.6)", textDecoration: "none" }}
            >
              caffeine.ai
            </a>
          </div>
        </div>
      )}

      {/* MOD SELECT SCREEN */}
      {uiPhase === "mod_select" && (
        <div
          className="absolute inset-0 flex flex-col items-center justify-center"
          style={{ background: "rgba(0,0,8,0.88)" }}
        >
          <div
            style={{
              textAlign: "center",
              maxWidth: 700,
              width: "100%",
              padding: "0 16px",
            }}
          >
            <div
              style={{
                fontSize: 10,
                letterSpacing: 6,
                color: "#ffcc44",
                marginBottom: 6,
                textShadow: "0 0 10px #ffcc44",
              }}
            >
              WAVE {uiWave} COMPLETE
            </div>
            <h2
              style={{
                fontSize: "clamp(24px,6vw,40px)",
                fontWeight: 800,
                color: "#fff",
                marginBottom: 6,
                textShadow: "0 0 20px rgba(255,255,255,0.3)",
              }}
            >
              Choose Your Upgrade
            </h2>
            <p
              style={{
                color: "rgba(150,180,220,0.7)",
                fontSize: 13,
                marginBottom: 32,
              }}
            >
              Pick 1 of 3 mods to enhance your build
            </p>

            <div
              style={{
                display: "flex",
                gap: 16,
                justifyContent: "center",
                flexWrap: "wrap",
              }}
            >
              {currentModChoices.map((mod, i) => (
                <button
                  key={mod.id}
                  type="button"
                  data-ocid={`mod.card.${i + 1}` as any}
                  onClick={() => handleModSelect(mod)}
                  style={{
                    width: 180,
                    padding: "24px 16px",
                    background: "rgba(0,0,0,0.7)",
                    border: `1px solid ${mod.color}55`,
                    borderRadius: 16,
                    cursor: "pointer",
                    textAlign: "center",
                    transition:
                      "transform 0.15s, box-shadow 0.15s, border-color 0.15s",
                    boxShadow: `0 0 20px ${mod.color}22`,
                    color: "#fff",
                    fontFamily: "inherit",
                  }}
                  onMouseEnter={(e) => {
                    const el = e.currentTarget as HTMLElement;
                    el.style.transform = "translateY(-6px) scale(1.04)";
                    el.style.boxShadow = `0 0 40px ${mod.color}55, 0 8px 30px rgba(0,0,0,0.5)`;
                    el.style.borderColor = `${mod.color}cc`;
                  }}
                  onMouseLeave={(e) => {
                    const el = e.currentTarget as HTMLElement;
                    el.style.transform = "translateY(0) scale(1)";
                    el.style.boxShadow = `0 0 20px ${mod.color}22`;
                    el.style.borderColor = `${mod.color}55`;
                  }}
                >
                  <div style={{ fontSize: 40, marginBottom: 12 }}>
                    {mod.emoji}
                  </div>
                  <div
                    style={{
                      fontSize: 15,
                      fontWeight: 700,
                      color: mod.color,
                      marginBottom: 8,
                      textShadow: `0 0 10px ${mod.color}`,
                    }}
                  >
                    {mod.name}
                  </div>
                  <div
                    style={{
                      fontSize: 12,
                      color: "rgba(180,200,220,0.7)",
                      lineHeight: 1.5,
                    }}
                  >
                    {mod.description}
                  </div>
                  {/* Already have badge */}
                  {uiMods.includes(mod.id) && (
                    <div
                      style={{
                        marginTop: 10,
                        fontSize: 10,
                        letterSpacing: 1.5,
                        color: mod.color,
                        opacity: 0.7,
                      }}
                    >
                      ALREADY ACTIVE
                    </div>
                  )}
                </button>
              ))}
            </div>

            <div
              style={{
                marginTop: 32,
                fontSize: 12,
                color: "rgba(120,140,160,0.5)",
              }}
            >
              Score: {uiScore.toLocaleString()} · Wave {uiWave} cleared
            </div>
          </div>
        </div>
      )}

      {/* GAME OVER SCREEN */}
      {uiPhase === "game_over" && (
        <div
          className="absolute inset-0 flex flex-col items-center justify-center"
          style={{ background: "rgba(0,0,0,0.9)" }}
        >
          <div
            style={{ textAlign: "center", maxWidth: 480, padding: "0 24px" }}
          >
            <div
              style={{
                fontSize: 10,
                letterSpacing: 6,
                color: "#ff4466",
                marginBottom: 8,
                textShadow: "0 0 10px #ff4466",
              }}
            >
              GAME OVER
            </div>
            <h2
              style={{
                fontSize: "clamp(36px,8vw,64px)",
                fontWeight: 900,
                color: "#fff",
                textShadow: "0 0 30px rgba(255,68,102,0.5)",
                marginBottom: 32,
              }}
            >
              You Fell
            </h2>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "1fr 1fr",
                gap: 16,
                marginBottom: 32,
              }}
            >
              <div
                style={{
                  background: "rgba(255,255,255,0.05)",
                  border: "1px solid rgba(255,255,255,0.1)",
                  borderRadius: 12,
                  padding: "16px 20px",
                }}
              >
                <div
                  style={{
                    fontSize: 10,
                    letterSpacing: 3,
                    color: "rgba(180,200,220,0.5)",
                    marginBottom: 4,
                  }}
                >
                  SCORE
                </div>
                <div
                  style={{
                    fontSize: 28,
                    fontWeight: 800,
                    color: "#ffcc44",
                    textShadow: "0 0 15px #ffcc44",
                  }}
                >
                  {gameOverData.score.toLocaleString()}
                </div>
              </div>
              <div
                style={{
                  background: "rgba(255,255,255,0.05)",
                  border: "1px solid rgba(255,255,255,0.1)",
                  borderRadius: 12,
                  padding: "16px 20px",
                }}
              >
                <div
                  style={{
                    fontSize: 10,
                    letterSpacing: 3,
                    color: "rgba(180,200,220,0.5)",
                    marginBottom: 4,
                  }}
                >
                  WAVE
                </div>
                <div
                  style={{
                    fontSize: 28,
                    fontWeight: 800,
                    color: "#44ccff",
                    textShadow: "0 0 15px #44ccff",
                  }}
                >
                  {gameOverData.wave}
                </div>
              </div>
            </div>

            {gameOverData.mods.length > 0 && (
              <div style={{ marginBottom: 32 }}>
                <div
                  style={{
                    fontSize: 10,
                    letterSpacing: 3,
                    color: "rgba(180,200,220,0.5)",
                    marginBottom: 12,
                  }}
                >
                  MODS COLLECTED
                </div>
                <div
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    gap: 8,
                    justifyContent: "center",
                  }}
                >
                  {ALL_MODS.filter((m) => gameOverData.mods.includes(m.id)).map(
                    (m) => (
                      <div
                        key={m.id}
                        style={{
                          padding: "6px 14px",
                          borderRadius: 20,
                          background: "rgba(0,0,0,0.5)",
                          border: `1px solid ${m.color}55`,
                          fontSize: 13,
                          color: m.color,
                          boxShadow: `0 0 8px ${m.color}33`,
                        }}
                      >
                        {m.emoji} {m.name}
                      </div>
                    ),
                  )}
                </div>
              </div>
            )}

            {gameOverData.mods.length === 0 && (
              <div
                style={{
                  color: "rgba(180,200,220,0.4)",
                  fontSize: 13,
                  marginBottom: 32,
                }}
              >
                No mods collected — try surviving a wave!
              </div>
            )}

            <button
              type="button"
              data-ocid="game.primary_button"
              onClick={startGame}
              style={{
                padding: "14px 48px",
                background: "linear-gradient(135deg, #44ff88, #44ccff)",
                color: "#050510",
                border: "none",
                borderRadius: 8,
                fontSize: 16,
                fontWeight: 800,
                cursor: "pointer",
                letterSpacing: 2,
                boxShadow:
                  "0 0 30px rgba(68,255,136,0.4), 0 4px 20px rgba(0,0,0,0.4)",
                transition: "transform 0.1s",
              }}
              onMouseEnter={(e) => {
                (e.target as HTMLElement).style.transform = "scale(1.05)";
              }}
              onMouseLeave={(e) => {
                (e.target as HTMLElement).style.transform = "scale(1)";
              }}
            >
              PLAY AGAIN
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
