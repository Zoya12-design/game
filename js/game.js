"use strict";

const W = 320;
const VIEW_H = 200;
const HUD_H = 48;
const MAP_LAYOUT = [
  "##########################",
  "#P.........##...........##",
  "#.......a..##.e.....e...##",
  "#...##.#...##.........a.##",
  "#...####.e.##...e.......##",
  "#.h........##........h..##",
  "#.....e....##..###..##..##",
  "#..........##...........##",
  "###...#######.e...#...b.##",
  "#..........##...e.#.....##",
  "#.k........##.......r...##",
  "#....e.....##.....#...e.##",
  "#..........##..e..#.....##",
  "#...........D.....#e....##",
  "#.......h..##........h..##",
  "#..a.......##.ab........##",
  "#........e.##....e.....X##",
  "#..........###############",
  "##########################",
  "##########################",
];

const MAP_H = MAP_LAYOUT.length;
const MAP_W = MAP_LAYOUT[0].length;
const FOV_PLANE = 0.66;

const DIGITS = [
  "111101101101111",
  "110010010010111",
  "111001111100111",
  "111001111001111",
  "101101111001001",
  "111100111001111",
  "111100111101111",
  "111001010010010",
  "111101111101111",
  "111101111001111",
];

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d", { alpha: false });
const menuEl = document.getElementById("menu");
const pauseEl = document.getElementById("pause");
const endEl = document.getElementById("end");
const endTitle = document.getElementById("end-title");
const endBody = document.getElementById("end-body");
const toastEl = document.getElementById("toast");
const bestEl = document.getElementById("best");

canvas.width = W;
canvas.height = VIEW_H + HUD_H;
ctx.imageSmoothingEnabled = false;

const frameBuf = ctx.createImageData(W, VIEW_H);
const pix = frameBuf.data;
for (let i = 3; i < pix.length; i += 4) pix[i] = 255;
const zbuf = new Float64Array(W);

const keys = {};
let locked = false;
let state = "menu";
let paused = false;
let muted = false;
let clock = 0;
let toastTimer = 0;
let aimHot = false;
let hint = "";
let moving = false;

let grid = [];
let seen = [];
let doors = [];
let doorAt = [];
let enemies = [];
let pickups = [];
let projectiles = [];
let particles = [];
let exitCell = { x: 2, y: 2 };

let px = 1.5;
let py = 1.5;
let angle = 0.15;
let pitch = 0;
let health = 100;
let armor = 0;
let ammo = 28;
let hasKey = false;
let kills = 0;
let playTime = 0;
let invuln = 0;
let hurtFlash = 0;
let weaponKick = 0;
let muzzle = 0;
let fireCd = 0;
let fireQueued = false;
let walkPhase = 0;
let announcedClear = false;
let shake = 0;

let tex = {};

let marineSprite = null;
let marineSpriteReady = false;

function loadMarineSprite() {
  const image = new Image();
  image.onload = () => {
    const source = document.createElement("canvas");
    source.width = image.naturalWidth;
    source.height = image.naturalHeight;
    const sourceCtx = source.getContext("2d", { willReadFrequently: true });
    sourceCtx.drawImage(image, 0, 0);
    const frame = sourceCtx.getImageData(0, 0, source.width, source.height);
    const pixels = frame.data;

    // The supplied reference is a JPEG with a dark room behind the marine.
    // Fade only near-black/neutral pixels so the green armor and shotgun remain.
    for (let i = 0; i < pixels.length; i += 4) {
      const red = pixels[i];
      const green = pixels[i + 1];
      const blue = pixels[i + 2];
      const max = Math.max(red, green, blue);
      const min = Math.min(red, green, blue);
      const brightness = (red + green + blue) / 3;
      const saturation = max - min;
      if (brightness < 24) {
        pixels[i + 3] = 0;
      } else if (brightness < 78 && saturation < 24) {
        pixels[i + 3] = Math.round(255 * (brightness - 24) / 54);
      }
    }
    sourceCtx.putImageData(frame, 0, 0);
    marineSprite = source;
    marineSpriteReady = true;
  };
  image.onerror = () => {
    console.warn("Marine artwork could not be loaded.");
  };
  image.src = "598px-Doom3marine_f01.jpg";
}

function drawMarinePlayer() {
  if (!marineSpriteReady || !marineSprite) return;
  const bobX = Math.cos(walkPhase * 0.5) * (moving ? 2.5 : 0);
  const bobY = Math.sin(walkPhase) * (moving ? 2.5 : 0);
  const recoil = weaponKick * 3;
  const height = 178;
  const width = height * (marineSprite.width / marineSprite.height);
  const x = (W - width) / 2 + bobX;
  const y = VIEW_H - height + 5 + bobY + recoil;
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(marineSprite, x, y, width, height);
  ctx.restore();
}

function rng(seed) {
  let a = seed >>> 0;
  return function rand() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeCanvas(size, paint) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d", { willReadFrequently: true });
  g.clearRect(0, 0, size, size);
  paint(g, size);
  return { w: size, h: size, data: g.getImageData(0, 0, size, size).data };
}

function noise(g, size, amount, seed) {
  const rand = rng(seed);
  const img = g.getImageData(0, 0, size, size);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 10) continue;
    const n = (rand() * 2 - 1) * amount;
    d[i] = clamp8(d[i] + n);
    d[i + 1] = clamp8(d[i + 1] + n);
    d[i + 2] = clamp8(d[i + 2] + n);
  }
  g.putImageData(img, 0, 0);
}

function clamp8(v) {
  return v < 0 ? 0 : v > 255 ? 255 : v | 0;
}

function buildTextures() {
  tex.brick = makeCanvas(64, (g) => {
    g.fillStyle = "#2a0c0c";
    g.fillRect(0, 0, 64, 64);
    g.fillStyle = "#7a241c";
    for (let row = 0; row < 8; row++) {
      const offset = row % 2 ? 16 : 0;
      for (let col = -1; col < 4; col++) {
        g.fillRect(col * 32 + offset + 1, row * 8 + 1, 30, 6);
      }
    }
    noise(g, 64, 18, 3);
  });

  tex.metal = makeCanvas(64, (g) => {
    g.fillStyle = "#6a6d72";
    g.fillRect(0, 0, 64, 64);
    g.fillStyle = "#3e4248";
    g.fillRect(4, 4, 56, 56);
    g.fillStyle = "#8e9298";
    g.fillRect(6, 6, 52, 8);
    g.fillStyle = "#2a2c30";
    for (let y = 18; y < 58; y += 12) g.fillRect(8, y, 48, 2);
    g.fillStyle = "#c4a06a";
    for (let y = 10; y < 60; y += 16) {
      g.fillRect(8, y, 3, 3);
      g.fillRect(53, y, 3, 3);
    }
    noise(g, 64, 14, 9);
  });

  tex.stone = makeCanvas(64, (g) => {
    g.fillStyle = "#4a3428";
    g.fillRect(0, 0, 64, 64);
    g.fillStyle = "#2a1c14";
    for (let i = 0; i < 5; i++) g.fillRect(0, i * 13, 64, 2);
    g.fillRect(20, 0, 2, 64);
    g.fillRect(44, 13, 2, 26);
    noise(g, 64, 16, 11);
  });

  tex.flesh = makeCanvas(64, (g) => {
    g.fillStyle = "#6e1a22";
    g.fillRect(0, 0, 64, 64);
    g.fillStyle = "#8f2430";
    g.beginPath();
    g.arc(20, 24, 14, 0, 7);
    g.arc(44, 40, 16, 0, 7);
    g.fill();
    g.fillStyle = "#3a0a10";
    g.fillRect(8, 8, 6, 10);
    g.fillRect(40, 16, 8, 5);
    g.fillRect(24, 46, 14, 6);
    noise(g, 64, 20, 21);
  });

  tex.door = makeCanvas(64, (g) => {
    g.fillStyle = "#5c584f";
    g.fillRect(0, 0, 64, 64);
    g.fillStyle = "#2c2a28";
    g.fillRect(6, 0, 4, 64);
    g.fillRect(54, 0, 4, 64);
    g.fillStyle = "#b01c1c";
    g.fillRect(0, 28, 64, 8);
    g.fillStyle = "#e8c56b";
    g.fillRect(28, 18, 8, 12);
    g.fillStyle = "#1a1a1a";
    g.fillRect(30, 22, 4, 4);
    noise(g, 64, 10, 4);
  });

  const impGfx = buildMonsterTextures("imp");
  const bruteGfx = buildMonsterTextures("brute");
  tex.imp = impGfx.walk;
  tex.impAtk = impGfx.atk;
  tex.impHurt = impGfx.hurt;
  tex.impFall = impGfx.fall;
  tex.impDead = impGfx.dead;
  tex.brute = bruteGfx.walk;
  tex.bruteAtk = bruteGfx.atk;
  tex.bruteHurt = bruteGfx.hurt;
  tex.bruteFall = bruteGfx.fall;
  tex.bruteDead = bruteGfx.dead;

  tex.portal = [0, 1, 2, 3].map((frame) =>
    makeCanvas(64, (g) => {
      g.fillStyle = "#1a0610";
      g.beginPath();
      g.arc(32, 32, 26, 0, 7);
      g.fill();
      g.strokeStyle = ["#ff4d1a", "#ffb000", "#ff2a6a", "#ffe38a"][frame];
      g.lineWidth = 4;
      g.beginPath();
      g.arc(32, 32, 16 + (frame % 2) * 4, 0, 7);
      g.stroke();
      g.fillStyle = "#fff1c4";
      g.beginPath();
      g.arc(32, 32, 5, 0, 7);
      g.fill();
    })
  );

  tex.key = makeCanvas(32, (g) => {
    g.fillStyle = "#c41818";
    g.fillRect(4, 8, 24, 16);
    g.fillStyle = "#ffe1b0";
    g.fillRect(8, 11, 10, 3);
    g.fillRect(8, 17, 16, 2);
  });
  tex.health = makeCanvas(32, (g) => {
    g.fillStyle = "#f4f4f4";
    g.fillRect(4, 4, 24, 24);
    g.fillStyle = "#1e9a3a";
    g.fillRect(13, 7, 6, 18);
    g.fillRect(7, 13, 18, 6);
  });
  tex.armor = makeCanvas(32, (g) => {
    g.fillStyle = "#2a6ec4";
    g.fillRect(8, 6, 16, 20);
    g.fillStyle = "#8ec4ff";
    g.fillRect(8, 6, 16, 5);
    g.fillStyle = "#12375f";
    g.fillRect(13, 14, 6, 8);
  });
  tex.ammo = makeCanvas(32, (g) => {
    g.fillStyle = "#d4a017";
    g.fillRect(6, 8, 6, 16);
    g.fillRect(14, 10, 6, 14);
    g.fillRect(22, 8, 6, 16);
    g.fillStyle = "#6b4a10";
    g.fillRect(6, 8, 6, 4);
    g.fillRect(14, 10, 6, 3);
    g.fillRect(22, 8, 6, 4);
  });
  tex.spark = makeCanvas(16, (g) => {
    g.fillStyle = "#ffe38a";
    g.beginPath();
    g.arc(8, 8, 5, 0, 7);
    g.fill();
    g.fillStyle = "#ff6a00";
    g.beginPath();
    g.arc(8, 8, 2, 0, 7);
    g.fill();
  });
  tex.blood = makeCanvas(16, (g) => {
    g.fillStyle = "#9a1010";
    g.beginPath();
    g.arc(8, 8, 6, 0, 7);
    g.fill();
  });
}

function buildMonsterTextures(kind) {
  const paint = (mode, frame) => makeCanvas(96, (g) => drawMonster(g, kind, mode, frame));
  return {
    walk: [paint("walk", 0), paint("walk", 1)],
    atk: paint("atk", 0),
    hurt: paint("hurt", 0),
    fall: paint("fall", 0),
    dead: paint("dead", 0),
  };
}

function drawMonster(g, kind, mode, frame) {
  const brute = kind === "brute";
  const skin = brute ? "#3ee0ff" : "#d6ff32";
  const shade = brute ? "#1288aa" : "#7aaa10";
  const cloth = brute ? "#ff2f8a" : "#163000";
  const eye = brute ? "#ffe14a" : "#ffffff";
  const parts = [];
  const add = (x, y, w, h, color) => parts.push({ x, y, w, h, color });
  const leg = frame ? 10 : -10;
  const lean = mode === "hurt" ? 4 : 0;

  if (mode === "dead" || mode === "fall") {
    const y0 = mode === "dead" ? 62 : 48;
    add(10, y0 + 10, 70, 16, shade);
    add(14, y0 + 12, 62, 12, skin);
    add(68, y0, 20, 18, skin);
    add(72, y0 + 4, 7, 7, eye);
    add(80, y0 + 4, 7, 7, eye);
    add(74, y0 + 6, 3, 3, "#14080c");
    add(82, y0 + 6, 3, 3, "#14080c");
    add(8, y0 + 18, 16, 8, shade);
    add(26, y0 + 20, 18, 8, shade);
    add(46, y0 + 6, 18, 6, brute ? "#d8dbe2" : "#ff5a1a");
  } else {
    add(30 + (frame ? 0 : leg), 66, 12, 28, shade);
    add(54 + (frame ? leg : 0), 66, 12, 28, shade);
    add(32 + (frame ? 0 : leg), 66, 8, 24, skin);
    add(56 + (frame ? leg : 0), 66, 8, 24, skin);
    add(28, 36 + lean, brute ? 44 : 38, 34, shade);
    add(30, 38 + lean, brute ? 40 : 34, 28, skin);
    add(32, 52 + lean, brute ? 36 : 30, 10, cloth);
    if (mode === "atk") {
      add(8, 40 + lean, 22, 12, skin);
      add(66, 34 + lean, 22, 12, skin);
      add(78, 30 + lean, 14, 8, brute ? "#d8dbe2" : "#ff5a1a");
      add(84, 26 + lean, 8, 8, brute ? "#ff2f8a" : "#ffe14a");
    } else {
      add(12, 42 + lean + (frame ? 4 : 0), 18, 12, skin);
      add(66, 40 + lean + (frame ? 0 : 4), 16, 12, skin);
      add(76, 38 + lean, 16, 8, brute ? "#c8ccd4" : "#ff4a14");
      add(86, 36 + lean, 8, 8, brute ? "#ff2f8a" : "#ffe14a");
      add(78, 39 + lean, 10, 3, brute ? "#8e93a0" : "#7a1c08");
    }
    add(brute ? 26 : 30, 8 + lean, brute ? 44 : 36, 32, shade);
    add(brute ? 28 : 32, 10 + lean, brute ? 40 : 32, 26, skin);
    add(22, 2 + lean, 10, 18, "#1a1024");
    add(brute ? 64 : 60, 2 + lean, 10, 18, "#1a1024");
    add(brute ? 32 : 36, 18 + lean, 10, 10, eye);
    add(brute ? 52 : 52, 18 + lean, 10, 10, eye);
    add(brute ? 36 : 40, 22 + lean, 4, 4, "#14080c");
    add(brute ? 56 : 56, 22 + lean, 4, 4, "#14080c");
    add(40, 30 + lean, 16, mode === "atk" ? 6 : 3, "#2a0610");
  }

  for (const part of parts) {
    g.fillStyle = "#14080c";
    g.fillRect(part.x - 2, part.y - 2, part.w + 4, part.h + 4);
  }
  for (const part of parts) {
    g.fillStyle = part.color;
    g.fillRect(part.x, part.y, part.w, part.h);
  }
}

function loadLevel() {
  grid = MAP_LAYOUT.map((row) => row.split(""));
  seen = Array.from({ length: MAP_H }, () => Array(MAP_W).fill(0));
  doors = [];
  doorAt = Array.from({ length: MAP_H }, () => Array(MAP_W).fill(null));
  enemies = [];
  pickups = [];
  projectiles = [];
  particles = [];
  hasKey = false;
  health = 100;
  armor = 0;
  ammo = 28;
  kills = 0;
  playTime = 0;
  invuln = 0;
  hurtFlash = 0;
  weaponKick = 0;
  muzzle = 0;
  fireCd = 0;
  fireQueued = false;
  announcedClear = false;
  shake = 0;
  pitch = 0;
  angle = 0.12;
  walkPhase = 0;

  for (let y = 0; y < MAP_H; y++) {
    for (let x = 0; x < MAP_W; x++) {
      const ch = grid[y][x];
      if (ch === "P") {
        px = x + 0.5;
        py = y + 0.5;
        grid[y][x] = ".";
      } else if (ch === "e" || ch === "b") {
        const brute = ch === "b";
        enemies.push({
          x: x + 0.5,
          y: y + 0.5,
          kind: brute ? "brute" : "imp",
          hp: brute ? 78 : 36,
          radius: brute ? 0.38 : 0.28,
          speed: brute ? 2.15 : 1.45,
          alive: true,
          hurt: 0,
          cooldown: 0.3 + Math.random() * 1.2,
          windup: 0,
          wander: Math.random() * 2,
          wanderAngle: Math.random() * Math.PI * 2,
          phase: Math.random() * 10,
          side: Math.random() < 0.5 ? -1 : 1,
          spotted: false,
        });
        grid[y][x] = ".";
      } else if (ch === "a" || ch === "h" || ch === "r" || ch === "k") {
        const kind = { a: "ammo", h: "health", r: "armor", k: "key" }[ch];
        pickups.push({ x: x + 0.5, y: y + 0.5, kind, taken: false, phase: Math.random() * 6 });
        grid[y][x] = ".";
      } else if (ch === "X") {
        exitCell = { x, y };
        grid[y][x] = ".";
      } else if (ch === "D") {
        const door = { x, y, open: 0, opening: false, locked: true };
        doors.push(door);
        doorAt[y][x] = door;
      }
    }
  }
}

function isWallCell(mx, my) {
  if (mx < 0 || my < 0 || mx >= MAP_W || my >= MAP_H) return true;
  const c = grid[my][mx];
  if (c === "#") return true;
  if (c === "D") {
    const door = doorAt[my][mx];
    return !door || door.open < 0.82;
  }
  return false;
}

function circleBlocked(x, y, radius) {
  const x0 = Math.floor(x - radius);
  const x1 = Math.floor(x + radius);
  const y0 = Math.floor(y - radius);
  const y1 = Math.floor(y + radius);
  for (let yy = y0; yy <= y1; yy++) {
    for (let xx = x0; xx <= x1; xx++) {
      if (!isWallCell(xx, yy)) continue;
      const cx = Math.max(xx, Math.min(x, xx + 1));
      const cy = Math.max(yy, Math.min(y, yy + 1));
      const dx = x - cx;
      const dy = y - cy;
      if (dx * dx + dy * dy < radius * radius) return true;
    }
  }
  return false;
}

function tryMove(x, y, dx, dy, radius) {
  let nx = x + dx;
  let ny = y + dy;
  if (!circleBlocked(nx, y, radius)) x = nx;
  if (!circleBlocked(x, ny, radius)) y = ny;
  return { x, y };
}

function clearRay(x0, y0, x1, y1) {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const dist = Math.hypot(dx, dy);
  const steps = Math.max(1, Math.ceil(dist / 0.1));
  for (let i = 1; i < steps; i++) {
    const x = x0 + (dx * i) / steps;
    const y = y0 + (dy * i) / steps;
    if (isWallCell(x | 0, y | 0)) return false;
  }
  return true;
}

function refreshBest() {
  const best = loadBest();
  bestEl.textContent = best ? `BEST CLEAR  ${formatTime(best)}` : "NO CLEARS YET";
}

function loadBest() {
  try {
    return Number(localStorage.getItem("inferno-best") || 0) || 0;
  } catch {
    return 0;
  }
}

function saveBest(time) {
  try {
    const best = loadBest();
    if (!best || time < best) localStorage.setItem("inferno-best", String(time));
  } catch {
    /* storage unavailable */
  }
}

function formatTime(time) {
  const m = (time / 60) | 0;
  const s = time % 60 | 0;
  return `${m}:${s < 10 ? "0" : ""}${s}`;
}

function showPanel(name) {
  menuEl.classList.toggle("hidden", name !== "menu");
  pauseEl.classList.toggle("hidden", name !== "pause");
  endEl.classList.toggle("hidden", name !== "end");
}

function toast(message) {
  toastEl.textContent = message;
  toastEl.classList.add("show");
  toastTimer = 1.7;
}

let audioCtx = null;
let noiseBuf = null;

function ensureAudio() {
  try {
    if (!audioCtx) audioCtx = new AudioContext();
    if (audioCtx.state === "suspended") audioCtx.resume();
  } catch {
    audioCtx = null;
  }
}

function tone(freq, dur, type, volume, slide) {
  if (!audioCtx || muted) return;
  const t = audioCtx.currentTime;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), t + dur);
  gain.gain.setValueAtTime(volume, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
  osc.connect(gain);
  gain.connect(audioCtx.destination);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

function gunshot() {
  if (!audioCtx || muted) return;
  if (!noiseBuf) {
    const len = (audioCtx.sampleRate * 0.18) | 0;
    noiseBuf = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 1.5;
  }
  const src = audioCtx.createBufferSource();
  src.buffer = noiseBuf;
  src.playbackRate.value = 0.85 + Math.random() * 0.3;
  const filter = audioCtx.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = 1400;
  const gain = audioCtx.createGain();
  gain.gain.value = 0.45;
  src.connect(filter);
  filter.connect(gain);
  gain.connect(audioCtx.destination);
  src.start();
  tone(160, 0.08, "square", 0.04, -90);
}

function burst(x, y, count, sprite, speed) {
  for (let i = 0; i < count; i++) {
    if (particles.length > 90) particles.shift();
    const a = Math.random() * Math.PI * 2;
    const s = speed * (0.35 + Math.random());
    particles.push({
      x,
      y,
      vx: Math.cos(a) * s,
      vy: Math.sin(a) * s,
      life: 0.2 + Math.random() * 0.35,
      tex: sprite,
    });
  }
}

function damageEnemy(enemy, amount) {
  if (!enemy.alive || state !== "play") return;
  enemy.hp -= amount;
  enemy.hurt = 0.18;
  enemy.spotted = true;
  burst(enemy.x, enemy.y, 5, tex.blood, 2.2);
  if (enemy.hp <= 0) {
    enemy.alive = false;
    enemy.diedAt = clock;
    kills += 1;
    shake = Math.max(shake, 0.45);
    tone(220, 0.18, "sawtooth", 0.05, -160);
    burst(enemy.x, enemy.y, 10, tex.blood, 3);
    if (!announcedClear && enemies.every((e) => !e.alive)) {
      announcedClear = true;
      toast("ALL DEMONS SLAIN");
    }
  } else {
    tone(140 + Math.random() * 40, 0.06, "square", 0.04, -40);
  }
}

function damagePlayer(amount) {
  if (invuln > 0 || state !== "play") return;
  let left = amount;
  if (armor > 0) {
    const absorbed = Math.min(armor, Math.ceil(amount * 0.55));
    armor -= absorbed;
    left -= absorbed;
  }
  health -= left;
  invuln = 0.55;
  hurtFlash = 0.42;
  shake = 1;
  tone(150, 0.16, "sawtooth", 0.06, -80);
  if (health <= 0) {
    health = 0;
    die();
  }
}

function rayEnemy(dir, maxDist, radiusScale) {
  let best = null;
  let bestT = maxDist;
  for (const enemy of enemies) {
    if (!enemy.alive) continue;
    const ex = enemy.x - px;
    const ey = enemy.y - py;
    const t = ex * dir.x + ey * dir.y;
    if (t < 0.25 || t >= bestT) continue;
    const perp = Math.abs(ex * dir.y - ey * dir.x);
    if (perp > enemy.radius * radiusScale) continue;
    if (!clearRay(px, py, px + dir.x * t, py + dir.y * t)) continue;
    best = enemy;
    bestT = t;
  }
  return best;
}

function shoot() {
  if (fireCd > 0 || state !== "play") return;
  if (ammo <= 0) {
    const dir = { x: Math.cos(angle), y: Math.sin(angle) };
    const enemy = rayEnemy(dir, 1.15, 1.4);
    fireCd = 0.34;
    weaponKick = 0.7;
    tone(90, 0.07, "square", 0.05, 40);
    if (enemy) damageEnemy(enemy, 22);
    else toast("OUT OF SHELLS");
    return;
  }
  ammo -= 1;
  fireCd = 0.48;
  weaponKick = 1;
  muzzle = 0.06;
  shake = Math.max(shake, 0.55);
  gunshot();
  const origin = angle - 0.09;
  let hit = false;
  for (let i = 0; i < 7; i++) {
    const a = origin + (i * 0.18) / 6 + (Math.random() - 0.5) * 0.015;
    const enemy = rayEnemy({ x: Math.cos(a), y: Math.sin(a) }, 14, 1);
    if (enemy) {
      damageEnemy(enemy, 12);
      hit = true;
    }
  }
  if (!hit) {
    const wall = marchWall(angle, 14);
    if (wall) burst(wall.x, wall.y, 3, tex.spark, 1.2);
  }
}

function marchWall(dirAngle, maxDist) {
  const dx = Math.cos(dirAngle);
  const dy = Math.sin(dirAngle);
  for (let t = 0.3; t < maxDist; t += 0.08) {
    const x = px + dx * t;
    const y = py + dy * t;
    if (isWallCell(x | 0, y | 0)) return { x: px + dx * (t - 0.05), y: py + dy * (t - 0.05) };
  }
  return null;
}

function tryUse() {
  let nearest = null;
  let nearestDist = 1.45;
  for (const door of doors) {
    if (door.open >= 1) continue;
    const dist = Math.hypot(door.x + 0.5 - px, door.y + 0.5 - py);
    if (dist < nearestDist) {
      nearest = door;
      nearestDist = dist;
    }
  }
  if (!nearest) return;
  if (nearest.locked && !hasKey) {
    toast("THE SEAL NEEDS THE RED KEY");
    tone(70, 0.12, "square", 0.05, -20);
    return;
  }
  nearest.locked = false;
  nearest.opening = true;
  tone(110, 0.28, "square", 0.05, -70);
  toast("SEAL BROKEN");
}

function updatePlayer(dt) {
  let forward = 0;
  let strafe = 0;
  if (keys.KeyW) forward += 1;
  if (keys.KeyS) forward -= 1;
  if (keys.KeyD) strafe += 1;
  if (keys.KeyA) strafe -= 1;
  if (keys.ArrowLeft) angle -= dt * 1.7;
  if (keys.ArrowRight) angle += dt * 1.7;
  if (keys.ArrowUp) pitch = Math.min(70, pitch + dt * 90);
  if (keys.ArrowDown) pitch = Math.max(-70, pitch - dt * 90);

  const len = Math.hypot(forward, strafe);
  moving = len > 0;
  if (moving) {
    forward /= len;
    strafe /= len;
    walkPhase += dt * (keys.ShiftLeft || keys.ShiftRight ? 12 : 8);
    const speed = (keys.ShiftLeft || keys.ShiftRight ? 4.25 : 2.75) * (forward < 0 ? 0.8 : 1);
    const dx = (Math.cos(angle) * forward - Math.sin(angle) * strafe) * speed * dt;
    const dy = (Math.sin(angle) * forward + Math.cos(angle) * strafe) * speed * dt;
    const moved = tryMove(px, py, dx, dy, 0.2);
    px = moved.x;
    py = moved.y;
  }

  if (fireQueued) {
    fireQueued = false;
    shoot();
  }

  hint = "";
  for (const door of doors) {
    if (door.open >= 1) continue;
    if (Math.hypot(door.x + 0.5 - px, door.y + 0.5 - py) < 1.45) {
      hint = door.locked && !hasKey ? "NEED THE RED KEY" : "E  OPEN THE SEAL";
    }
  }

  if (Math.hypot(exitCell.x + 0.5 - px, exitCell.y + 0.5 - py) < 0.42) win();
}

function updateDoors(dt) {
  for (const door of doors) {
    if (!door.opening || door.open >= 1) continue;
    door.open = Math.min(1, door.open + dt * 0.9);
  }
}

function updatePickups() {
  for (const item of pickups) {
    if (item.taken) continue;
    if (Math.hypot(item.x - px, item.y - py) > 0.48) continue;
    if (item.kind === "ammo") {
      if (ammo >= 99) continue;
      ammo = Math.min(99, ammo + 8);
      toast("SHELLS +8");
      tone(520, 0.07, "square", 0.04, 80);
    } else if (item.kind === "health") {
      if (health >= 100) continue;
      health = Math.min(100, health + 25);
      toast("HEALTH +25");
      tone(440, 0.08, "square", 0.04, 120);
    } else if (item.kind === "armor") {
      if (armor >= 100) continue;
      armor = Math.min(100, armor + 50);
      toast("ARMOR +50");
      tone(300, 0.1, "square", 0.04, 80);
    } else if (item.kind === "key") {
      hasKey = true;
      toast("RED KEYCARD");
      tone(660, 0.08, "square", 0.05, 0);
      tone(880, 0.12, "square", 0.05, 0);
    }
    item.taken = true;
  }
}

function updateEnemies(dt) {
  for (const enemy of enemies) {
    if (!enemy.alive) continue;
    enemy.hurt = Math.max(0, enemy.hurt - dt);
    enemy.cooldown -= dt;
    const dx = px - enemy.x;
    const dy = py - enemy.y;
    const dist = Math.hypot(dx, dy) || 0.0001;
    const see = dist < (enemy.kind === "brute" ? 11 : 8.5) && clearRay(enemy.x, enemy.y, px, py);

    if (enemy.windup > 0) {
      enemy.windup -= dt;
      if (enemy.windup <= 0) enemyStrike(enemy, dist);
      continue;
    }

    if (see) {
      if (!enemy.spotted) {
        enemy.spotted = true;
        tone(enemy.kind === "brute" ? 70 : 180, 0.12, "sawtooth", 0.03, -30);
      }
      const meleeRange = enemy.kind === "brute" ? 0.95 : 0.75;
      if (dist < meleeRange && enemy.cooldown <= 0) {
        enemy.windup = enemy.kind === "brute" ? 0.28 : 0.16;
      } else if (enemy.kind === "imp" && dist < 6.4 && dist > 1.5 && enemy.cooldown <= 0) {
        enemy.windup = 0.32;
      } else {
        let mx;
        let my;
        if (enemy.kind === "imp" && dist < 4.8 && dist > 2) {
          mx = (-dy / dist) * enemy.side;
          my = (dx / dist) * enemy.side;
          mx += (dx / dist) * 0.25;
          my += (dy / dist) * 0.25;
          if (Math.random() < dt * 0.6) enemy.side *= -1;
        } else {
          mx = dx / dist;
          my = dy / dist;
        }
        const step = tryMove(enemy.x, enemy.y, mx * enemy.speed * dt, my * enemy.speed * dt, enemy.radius);
        enemy.x = step.x;
        enemy.y = step.y;
      }
    } else {
      enemy.wander -= dt;
      if (enemy.wander <= 0) {
        enemy.wander = 1 + Math.random() * 2.2;
        enemy.wanderAngle = Math.random() * Math.PI * 2;
      }
      const step = tryMove(
        enemy.x,
        enemy.y,
        Math.cos(enemy.wanderAngle) * enemy.speed * 0.45 * dt,
        Math.sin(enemy.wanderAngle) * enemy.speed * 0.45 * dt,
        enemy.radius
      );
      if (step.x === enemy.x && step.y === enemy.y) enemy.wander = 0;
      enemy.x = step.x;
      enemy.y = step.y;
    }
  }

  for (let i = 0; i < enemies.length; i++) {
    const a = enemies[i];
    if (!a.alive) continue;
    for (let j = i + 1; j < enemies.length; j++) {
      const b = enemies[j];
      if (!b.alive) continue;
      const dx = a.x - b.x;
      const dy = a.y - b.y;
      const dist = Math.hypot(dx, dy);
      const min = a.radius + b.radius;
      if (dist > 0 && dist < min) {
        const push = ((min - dist) * 0.5) / dist;
        const ax = tryMove(a.x, a.y, dx * push, dy * push, a.radius);
        const bx = tryMove(b.x, b.y, -dx * push, -dy * push, b.radius);
        a.x = ax.x;
        a.y = ax.y;
        b.x = bx.x;
        b.y = bx.y;
      }
    }
  }
}

function enemyStrike(enemy, dist) {
  if (!enemy.alive || state !== "play") return;
  if (enemy.kind === "brute") {
    enemy.cooldown = 0.95;
    if (dist < 1.25 && clearRay(enemy.x, enemy.y, px, py)) damagePlayer(18);
    tone(80, 0.1, "square", 0.04, -30);
    return;
  }
  enemy.cooldown = 1.45;
  if (dist < 6.8 && clearRay(enemy.x, enemy.y, px, py)) {
    const dx = px - enemy.x;
    const dy = py - enemy.y;
    const d = Math.hypot(dx, dy) || 1;
    projectiles.push({
      x: enemy.x + (dx / d) * 0.35,
      y: enemy.y + (dy / d) * 0.35,
      vx: (dx / d) * 3.7,
      vy: (dy / d) * 3.7,
      life: 2.4,
    });
    tone(260, 0.09, "square", 0.03, -80);
  }
}

function updateProjectiles(dt) {
  const next = [];
  for (const shot of projectiles) {
    let dead = false;
    const steps = 4;
    for (let i = 0; i < steps; i++) {
      shot.x += (shot.vx * dt) / steps;
      shot.y += (shot.vy * dt) / steps;
      shot.life -= dt / steps;
      if (shot.life <= 0 || isWallCell(shot.x | 0, shot.y | 0)) {
        dead = true;
        break;
      }
      if (Math.hypot(shot.x - px, shot.y - py) < 0.3) {
        damagePlayer(12);
        dead = true;
        break;
      }
    }
    if (dead) burst(shot.x, shot.y, 4, tex.spark, 1.6);
    else next.push(shot);
    if (state !== "play") return;
  }
  projectiles = next;
}

function updateParticles(dt) {
  const next = [];
  for (const p of particles) {
    p.life -= dt;
    if (p.life <= 0) continue;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vx *= 0.92;
    p.vy *= 0.92;
    next.push(p);
  }
  particles = next;
}

function revealMap() {
  for (let a = 0; a < Math.PI * 2; a += 0.18) {
    let x = px;
    let y = py;
    for (let i = 0; i < 26; i++) {
      x += Math.cos(a) * 0.4;
      y += Math.sin(a) * 0.4;
      const mx = x | 0;
      const my = y | 0;
      if (mx < 0 || my < 0 || mx >= MAP_W || my >= MAP_H) break;
      seen[my][mx] = 1;
      if (isWallCell(mx, my)) break;
    }
  }
}

function update(dt) {
  if (toastTimer > 0) {
    toastTimer -= dt;
    if (toastTimer <= 0) toastEl.classList.remove("show");
  }
  if (state !== "play" || paused) return;
  playTime += dt;
  fireCd = Math.max(0, fireCd - dt);
  invuln = Math.max(0, invuln - dt);
  hurtFlash = Math.max(0, hurtFlash - dt);
  weaponKick = Math.max(0, weaponKick - dt * 3.2);
  muzzle = Math.max(0, muzzle - dt);
  shake = Math.max(0, shake - dt * 2.4);
  updatePlayer(dt);
  if (state !== "play") return;
  updateDoors(dt);
  updatePickups();
  updateEnemies(dt);
  if (state !== "play") return;
  updateProjectiles(dt);
  updateParticles(dt);
  revealMap();
}

function win() {
  if (state !== "play") return;
  state = "won";
  saveBest(playTime);
  refreshBest();
  unlockPointer();
  endTitle.textContent = "GATE CLOSED";
  fillEnd([
    `Time ${formatTime(playTime)}`,
    `Demons slain ${kills}/${enemies.length}`,
    `Best ${formatTime(loadBest())}`,
  ]);
  showPanel("end");
  tone(523, 0.12, "square", 0.05, 0);
  tone(659, 0.14, "square", 0.05, 0);
  tone(784, 0.2, "square", 0.05, 0);
}

function die() {
  if (state === "dead") return;
  state = "dead";
  unlockPointer();
  endTitle.textContent = "YOU DIED";
  fillEnd([`You lasted ${formatTime(playTime)}`, `${kills} demons slain`, "The gate is still open."]);
  showPanel("end");
  tone(90, 0.4, "sawtooth", 0.06, -50);
}

function fillEnd(lines) {
  endBody.replaceChildren();
  for (const line of lines) {
    const p = document.createElement("p");
    p.textContent = line;
    endBody.appendChild(p);
  }
}

function startGame() {
  ensureAudio();
  loadLevel();
  state = "play";
  paused = false;
  showPanel(null);
  toast("FIND THE RED KEY");
  const lock = canvas.requestPointerLock();
  if (lock && lock.catch) lock.catch(() => {});
}

function pauseGame() {
  if (paused || state !== "play") return;
  paused = true;
  clearKeys();
  showPanel("pause");
}

function resumeGame() {
  if (state !== "play") return;
  ensureAudio();
  paused = false;
  showPanel(null);
  const lock = canvas.requestPointerLock();
  if (lock && lock.catch) lock.catch(() => {});
}

function backToMenu() {
  paused = false;
  state = "menu";
  loadLevel();
  unlockPointer();
  showPanel("menu");
  refreshBest();
}

function unlockPointer() {
  if (document.pointerLockElement) document.exitPointerLock();
}

function clearKeys() {
  for (const key of Object.keys(keys)) keys[key] = false;
}

function wallTexture(mapX, mapY) {
  if (mapX < 0 || mapY < 0 || mapX >= MAP_W || mapY >= MAP_H) return tex.brick;
  const c = grid[mapY][mapX];
  if (c === "D") return tex.door;
  return [tex.brick, tex.metal, tex.stone, tex.flesh][(mapX * 3 + mapY * 5) & 3];
}

function renderWorld() {
  const dirX = Math.cos(angle);
  const dirY = Math.sin(angle);
  const planeX = -dirY * FOV_PLANE;
  const planeY = dirX * FOV_PLANE;
  const horizon = VIEW_H / 2 + pitch;
  aimHot = false;

  for (let y = 0; y < VIEW_H; y++) {
    const band = ((y * 13) & 7) - 3;
    let r;
    let g;
    let b;
    if (y < horizon) {
      const t = horizon <= 0 ? 1 : y / horizon;
      r = 14 + t * 52 + band;
      g = 3 + t * 8;
      b = 6 + t * 8;
    } else {
      const span = Math.max(1, VIEW_H - horizon);
      const t = (y - horizon) / span;
      r = 34 - t * 22 + band * 0.4;
      g = 16 - t * 10;
      b = 12 - t * 8;
    }
    r = clamp8(r);
    g = clamp8(g);
    b = clamp8(b);
    const row = y * W * 4;
    for (let x = 0; x < W; x++) {
      const i = row + x * 4;
      pix[i] = r;
      pix[i + 1] = g;
      pix[i + 2] = b;
    }
  }

  for (let x = 0; x < W; x++) {
    const cameraX = (2 * x) / W - 1;
    const rayDirX = dirX + planeX * cameraX;
    const rayDirY = dirY + planeY * cameraX;
    let mapX = px | 0;
    let mapY = py | 0;
    const deltaX = rayDirX === 0 ? 1e30 : Math.abs(1 / rayDirX);
    const deltaY = rayDirY === 0 ? 1e30 : Math.abs(1 / rayDirY);
    let stepX;
    let stepY;
    let sideX;
    let sideY;
    if (rayDirX < 0) {
      stepX = -1;
      sideX = (px - mapX) * deltaX;
    } else {
      stepX = 1;
      sideX = (mapX + 1 - px) * deltaX;
    }
    if (rayDirY < 0) {
      stepY = -1;
      sideY = (py - mapY) * deltaY;
    } else {
      stepY = 1;
      sideY = (mapY + 1 - py) * deltaY;
    }
    let side = 0;
    for (let i = 0; i < 48; i++) {
      if (sideX < sideY) {
        sideX += deltaX;
        mapX += stepX;
        side = 0;
      } else {
        sideY += deltaY;
        mapY += stepY;
        side = 1;
      }
      if (isWallCell(mapX, mapY)) break;
    }
    let perp;
    if (side === 0) perp = (mapX - px + (1 - stepX) / 2) / (rayDirX || 1e-6);
    else perp = (mapY - py + (1 - stepY) / 2) / (rayDirY || 1e-6);
    if (perp < 0.05) perp = 0.05;
    zbuf[x] = perp;

    const lineH = VIEW_H / perp;
    let texHit = side === 0 ? py + perp * rayDirY : px + perp * rayDirX;
    texHit -= Math.floor(texHit);
    let texX = (texHit * 64) | 0;
    if (side === 0 && rayDirX > 0) texX = 63 - texX;
    if (side === 1 && rayDirY < 0) texX = 63 - texX;
    if (texX < 0) texX = 0;
    if (texX > 63) texX = 63;
    const door = mapY >= 0 && mapY < MAP_H && mapX >= 0 && mapX < MAP_W ? doorAt[mapY][mapX] : null;
    if (door) texX = (texX + (door.open * 40) | 0) & 63;

    const texture = wallTexture(mapX, mapY);
    const y0 = horizon - lineH / 2;
    const drawStart = Math.max(0, y0 | 0);
    const drawEnd = Math.min(VIEW_H - 1, (horizon + lineH / 2) | 0);
    const step = 64 / lineH;
    let texPos = (drawStart - horizon + lineH / 2) * step;
    let shade = 1 / (1 + perp * perp * 0.045);
    if (side === 1) shade *= 0.7;
    const fog = Math.min(0.78, perp / 11);

    for (let y = drawStart; y <= drawEnd; y++) {
      const texY = texPos & 63;
      texPos += step;
      const ti = (texY * 64 + texX) * 4;
      const rr = texture.data[ti];
      const gg = texture.data[ti + 1];
      const bb = texture.data[ti + 2];
      const lit = shade * (1 - fog);
      const i = (y * W + x) * 4;
      pix[i] = clamp8(rr * lit + 16 * fog);
      pix[i + 1] = clamp8(gg * lit + 2 * fog);
      pix[i + 2] = clamp8(bb * lit + 4 * fog);
    }
  }

  renderSprites(dirX, dirY, planeX, planeY, horizon);
  ctx.putImageData(frameBuf, 0, 0);
}

function renderSprites(dirX, dirY, planeX, planeY, horizon) {
  const sprites = [];
  for (const enemy of enemies) {
    const frame = ((clock * 6 + enemy.phase) | 0) & 1;
    const brute = enemy.kind === "brute";
    let sprite;
    let scale = brute ? 1.18 : 1;
    if (!enemy.alive) {
      const since = clock - (enemy.diedAt || clock);
      sprite = since < 0.22 ? (brute ? tex.bruteFall : tex.impFall) : brute ? tex.bruteDead : tex.impDead;
    } else if (enemy.hurt > 0) {
      sprite = brute ? tex.bruteHurt : tex.impHurt;
    } else if (enemy.windup > 0) {
      sprite = brute ? tex.bruteAtk : tex.impAtk;
    } else {
      sprite = brute ? tex.brute[frame] : tex.imp[frame];
    }
    sprites.push({
      x: enemy.x,
      y: enemy.y,
      tex: sprite,
      scale,
      vMove: 0,
      hurt: enemy.alive ? enemy.hurt : 0,
      aim: enemy.alive,
      floor: true,
    });
  }
  sprites.push({
    x: exitCell.x + 0.5,
    y: exitCell.y + 0.5,
    tex: tex.portal[((clock * 6) | 0) % 4],
    scale: 0.9,
    vMove: 0,
    hurt: 0,
    aim: false,
  });
  for (const item of pickups) {
    if (item.taken) continue;
    const sprite = { ammo: tex.ammo, health: tex.health, armor: tex.armor, key: tex.key }[item.kind];
    sprites.push({
      x: item.x,
      y: item.y,
      tex: sprite,
      scale: item.kind === "key" ? 0.42 : 0.38,
      vMove: Math.sin(clock * 3 + item.phase) * 28,
      hurt: 0,
      aim: false,
    });
  }
  for (const shot of projectiles) {
    sprites.push({ x: shot.x, y: shot.y, tex: tex.spark, scale: 0.32, vMove: 0, hurt: 0, aim: false, maxH: 42 });
  }
  for (const p of particles) {
    sprites.push({ x: p.x, y: p.y, tex: p.tex, scale: 0.18, vMove: 0, hurt: 0, aim: false, maxH: 28 });
  }

  const invDet = 1 / (planeX * dirY - dirX * planeY);
  for (const sprite of sprites) {
    const sx = sprite.x - px;
    const sy = sprite.y - py;
    sprite.dist = sx * sx + sy * sy;
    sprite.tx = invDet * (dirY * sx - dirX * sy);
    sprite.ty = invDet * (-planeY * sx + planeX * sy);
  }
  sprites.sort((a, b) => b.dist - a.dist);

  for (const sprite of sprites) {
    if (sprite.ty < 0.08) continue;
    if (!sprite.aim && sprite.dist < 0.07) continue;
    const screenX = ((W / 2) * (1 + sprite.tx / sprite.ty)) | 0;
    let spriteH = Math.abs((VIEW_H / sprite.ty) * sprite.scale) | 0;
    if (sprite.maxH) spriteH = Math.min(spriteH, sprite.maxH);
    else spriteH = Math.min(spriteH, (VIEW_H * 1.2) | 0);
    if (spriteH < 1) continue;
    const spriteW = spriteH;
    const vShift = (sprite.vMove / sprite.ty) | 0;
    let drawStartY;
    let drawEndY;
    if (sprite.floor) {
      drawEndY = (horizon + VIEW_H / sprite.ty / 2 + vShift) | 0;
      drawStartY = drawEndY - spriteH;
    } else {
      drawStartY = ((-spriteH / 2 + horizon + vShift) | 0);
      drawEndY = ((spriteH / 2 + horizon + vShift) | 0);
    }
    let drawStartX = ((-spriteW / 2 + screenX) | 0);
    let drawEndX = (spriteW / 2 + screenX) | 0;
    if (sprite.aim && Math.abs(screenX - W / 2) < spriteW * 0.22 && sprite.ty < zbuf[(W / 2) | 0]) {
      aimHot = true;
    }
    const clipX0 = Math.max(0, drawStartX);
    const clipX1 = Math.min(W - 1, drawEndX);
    const clipY0 = Math.max(0, drawStartY);
    const clipY1 = Math.min(VIEW_H - 1, drawEndY);
    const fog = sprite.floor ? Math.min(0.22, sprite.ty / 22) : Math.min(0.75, sprite.ty / 12);
    const data = sprite.tex.data;
    const tw = sprite.tex.w;
    const th = sprite.tex.h;
    for (let x = clipX0; x <= clipX1; x++) {
      if (sprite.ty >= zbuf[x]) continue;
      const texX = Math.min(tw - 1, Math.max(0, (((x - drawStartX) * tw) / spriteW) | 0));
      for (let y = clipY0; y <= clipY1; y++) {
        const texY = Math.min(th - 1, Math.max(0, (((y - drawStartY) * th) / spriteH) | 0));
        const ti = (texY * tw + texX) * 4;
        const a = data[ti + 3];
        if (a < 128) continue;
        let r = data[ti];
        let g = data[ti + 1];
        let b = data[ti + 2];
        if (sprite.hurt > 0) {
          r = 255;
          g = 255;
          b = 255;
        }
        const lit = sprite.floor ? Math.max(0.82, 1 - fog) : 1 - fog;
        const i = (y * W + x) * 4;
        pix[i] = clamp8(r * lit + 16 * fog);
        pix[i + 1] = clamp8(g * lit + 2 * fog);
        pix[i + 2] = clamp8(b * lit + 4 * fog);
      }
    }
  }
}

function drawDigits(text, x, y, scale, color) {
  ctx.fillStyle = color;
  for (const ch of text) {
    if (ch === " ") {
      x += 4 * scale;
      continue;
    }
    if (ch === ":") {
      ctx.fillRect(x + scale, y + scale, scale, scale);
      ctx.fillRect(x + scale, y + 3 * scale, scale, scale);
      x += 3 * scale;
      continue;
    }
    const glyph = DIGITS[ch.charCodeAt(0) - 48];
    if (!glyph) {
      x += 4 * scale;
      continue;
    }
    for (let i = 0; i < 15; i++) {
      if (glyph[i] === "1") {
        ctx.fillRect(x + (i % 3) * scale, y + ((i / 3) | 0) * scale, scale, scale);
      }
    }
    x += 4 * scale;
  }
}

function drawFace(x, y) {
  ctx.fillStyle = "#2d3b22";
  ctx.fillRect(x + 2, y, 22, 8);
  ctx.fillStyle = hurtFlash > 0 ? "#c4473a" : "#d7a36a";
  ctx.fillRect(x + 4, y + 7, 18, 16);
  ctx.fillStyle = "#161616";
  const eyeH = health < 30 ? 2 : 4;
  ctx.fillRect(x + 7, y + 11, 3, eyeH);
  ctx.fillRect(x + 15, y + 11, 3, eyeH);
  ctx.fillStyle = health < 30 ? "#6d1818" : "#7a2e22";
  if (hurtFlash > 0) ctx.fillRect(x + 8, y + 17, 9, 4);
  else ctx.fillRect(x + 9, y + 18, 7, 2);
}

function drawWeapon() {
  const gunH = Math.round(VIEW_H * 0.36);
  const bobX = Math.cos(walkPhase * 0.5) * (moving ? 4 : 0);
  const bobY = Math.sin(walkPhase) * (moving ? 5 : 0);
  const kick = weaponKick * 16;
  const x = (W / 2 - 75 + bobX + kick * 0.35) | 0;
  const y = (VIEW_H - gunH + bobY + kick) | 0;

  // Keep the marine visible behind the weapon: shoulders, chest armor and sleeves.
  drawMarineBody(x, y);

  if (ammo <= 0) {
    drawFist(x + 22, y + 14);
    drawFist(x + 88, y + 10);
    return;
  }

  // Twin barrels and front sight.
  gunRect(x + 78, y + 8, 43, 10, "#343a42", "#8c969f");
  gunRect(x + 78, y + 21, 43, 10, "#252a31", "#737d87");
  ctx.fillStyle = "#111820";
  ctx.fillRect(x + 114, y + 10, 7, 6);
  ctx.fillRect(x + 114, y + 23, 7, 6);
  ctx.fillStyle = "#c5ccd4";
  ctx.fillRect(x + 84, y + 10, 28, 2);
  ctx.fillRect(x + 84, y + 23, 28, 2);

  // Receiver, ejection port, trigger guard and stock.
  gunRect(x + 48, y + 27, 75, 22, "#555e68", "#aeb7c1");
  gunRect(x + 92, y + 31, 18, 8, "#171c22", "#737d87");
  ctx.fillStyle = "#d3a34f";
  ctx.fillRect(x + 96, y + 33, 9, 2);
  gunRect(x + 26, y + 37, 34, 18, "#75401f", "#c17a3b");
  gunRect(x + 18, y + 43, 18, 12, "#4b2918", "#986039");
  gunRect(x + 62, y + 47, 18, 22, "#242930", "#59616b");
  ctx.fillStyle = "#d0a15b";
  ctx.fillRect(x + 69, y + 50, 3, 7);
  ctx.fillStyle = "#171b20";
  ctx.fillRect(x + 70, y + 57, 2, 5);

  // Fore-end grip and the player's hands.
  gunRect(x + 76, y + 39, 26, 13, "#6b3a20", "#b66d32");
  ctx.fillStyle = "#3b2117";
  for (let i = 0; i < 4; i++) ctx.fillRect(x + 80 + i * 5, y + 42, 2, 7);
  gunRect(x + 47, y + 49, 25, 17, "#d69a70", "#f0c39e");
  gunRect(x + 89, y + 49, 26, 17, "#d69a70", "#f0c39e");
  ctx.fillStyle = "#9b6044";
  ctx.fillRect(x + 52, y + 61, 16, 3);
  ctx.fillRect(x + 94, y + 61, 16, 3);
  ctx.fillStyle = "#f4d2b1";
  ctx.fillRect(x + 53, y + 51, 14, 3);
  ctx.fillRect(x + 95, y + 51, 14, 3);

  // Small metal details give the weapon a readable pixel-art silhouette.
  ctx.fillStyle = "#e1b85f";
  ctx.fillRect(x + 58, y + 31, 3, 3);
  ctx.fillRect(x + 116, y + 34, 3, 3);
  ctx.fillStyle = "#111820";
  ctx.fillRect(x + 64, y + 35, 18, 2);

  if (muzzle > 0) {
    ctx.fillStyle = "rgba(255, 126, 20, 0.35)";
    ctx.fillRect(x + 112, y - 5, 25, 35);
    ctx.fillStyle = "#fff6c8";
    ctx.fillRect(x + 117, y - 1, 17, 24);
    ctx.fillStyle = "#ff9e18";
    ctx.fillRect(x + 120, y + 3, 12, 16);
    ctx.fillStyle = "#fff";
    ctx.fillRect(x + 124, y + 7, 5, 8);
  }
}

function drawMarineBody(x, y) {
  // Rear silhouette and chest plate.
  gunRect(x - 5, y + 43, 42, 27, "#202a20", "#46533b");
  gunRect(x + 108, y + 43, 42, 27, "#202a20", "#46533b");
  gunRect(x + 25, y + 49, 88, 27, "#263126", "#59664a");
  gunRect(x + 45, y + 47, 48, 29, "#4b5546", "#879078");
  ctx.fillStyle = "#1a211b";
  ctx.fillRect(x + 51, y + 54, 36, 15);
  ctx.fillStyle = "#c59a45";
  ctx.fillRect(x + 65, y + 52, 9, 3);
  ctx.fillRect(x + 65, y + 70, 9, 3);

  // Armored shoulders and sleeves remain visible on both sides of the shotgun.
  gunRect(x - 11, y + 39, 30, 23, "#34432f", "#71805a");
  gunRect(x + 119, y + 39, 30, 23, "#34432f", "#71805a");
  gunRect(x + 5, y + 53, 42, 17, "#3d4937", "#778367");
  gunRect(x + 103, y + 53, 42, 17, "#3d4937", "#778367");
  ctx.fillStyle = "#b78b3d";
  ctx.fillRect(x - 4, y + 45, 13, 3);
  ctx.fillRect(x + 128, y + 45, 13, 3);
  ctx.fillStyle = "#202820";
  ctx.fillRect(x + 12, y + 63, 25, 4);
  ctx.fillRect(x + 112, y + 63, 25, 4);
}

function gunRect(x, y, w, h, fill, hi) {
  ctx.fillStyle = "#14080c";
  ctx.fillRect(x - 1, y - 1, w + 2, h + 2);
  ctx.fillStyle = fill;
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = hi;
  ctx.fillRect(x, y, w, Math.max(2, (h / 3) | 0));
}

function drawFist(x, y) {
  gunRect(x, y + 10, 28, 36, "#e7b48a", "#f6d7b8");
  ctx.fillStyle = "#a86b42";
  ctx.fillRect(x + 4, y + 28, 20, 3);
  ctx.fillRect(x + 4, y + 34, 20, 3);
}

function drawMinimap() {
  const scale = 2;
  const ox = W - MAP_W * scale - 3;
  const oy = 3;
  ctx.fillStyle = "rgba(0,0,0,0.55)";
  ctx.fillRect(ox - 1, oy - 1, MAP_W * scale + 2, MAP_H * scale + 2);
  for (let y = 0; y < MAP_H; y++) {
    for (let x = 0; x < MAP_W; x++) {
      if (!seen[y][x]) continue;
      const c = grid[y][x];
      if (c === "#") ctx.fillStyle = "#6a2420";
      else if (c === "D") ctx.fillStyle = doorAt[y][x] && doorAt[y][x].open > 0.8 ? "#2a2420" : "#e0b03a";
      else ctx.fillStyle = "#1a1412";
      ctx.fillRect(ox + x * scale, oy + y * scale, scale, scale);
    }
  }
  if (seen[exitCell.y][exitCell.x]) {
    ctx.fillStyle = "#ff4ad8";
    ctx.fillRect(ox + exitCell.x * scale, oy + exitCell.y * scale, scale, scale);
  }
  for (const item of pickups) {
    if (item.taken || item.kind !== "key") continue;
    const mx = item.x | 0;
    const my = item.y | 0;
    if (!seen[my][mx]) continue;
    ctx.fillStyle = "#ff3030";
    ctx.fillRect(ox + mx * scale, oy + my * scale, scale, scale);
  }
  for (const enemy of enemies) {
    if (!enemy.alive) continue;
    const mx = enemy.x | 0;
    const my = enemy.y | 0;
    if (!seen[my] || !seen[my][mx]) continue;
    ctx.fillStyle = enemy.kind === "brute" ? "#ff8a2a" : "#ff4040";
    ctx.fillRect(ox + enemy.x * scale - 0.5, oy + enemy.y * scale - 0.5, 2, 2);
  }
  ctx.fillStyle = "#f2f2f2";
  ctx.fillRect(ox + px * scale - 1, oy + py * scale - 1, 2, 2);
}

function drawHud() {
  const y = VIEW_H;
  ctx.fillStyle = "#140806";
  ctx.fillRect(0, y, W, HUD_H);
  ctx.fillStyle = "#8a241c";
  ctx.fillRect(0, y, W, 2);

  ctx.font = "8px monospace";
  ctx.fillStyle = "#e8c56b";
  ctx.textAlign = "left";
  ctx.fillText("AMMO", 8, y + 12);
  drawDigits(String(ammo).padStart(3, " "), 8, y + 16, 3, ammo > 0 ? "#f0d060" : "#aa3333");

  drawFace(112, y + 8);
  const hpColor = health > 50 ? "#7dcc6a" : health > 25 ? "#e89a3c" : clock * 6 % 2 < 1 ? "#ff4040" : "#ffd0d0";
  drawDigits(String(Math.max(0, health | 0)).padStart(3, " "), 142, y + 18, 3, hpColor);

  ctx.fillStyle = "#8eb7e8";
  ctx.font = "8px monospace";
  ctx.fillText("ARMOR", 214, y + 12);
  drawDigits(String(armor | 0).padStart(3, " "), 214, y + 16, 2, "#9ec7f5");

  ctx.fillStyle = hasKey ? "#e02020" : "#3a2424";
  ctx.fillRect(292, y + 16, 18, 12);
  ctx.fillStyle = hasKey ? "#ffe1b0" : "#5a4040";
  ctx.fillRect(295, y + 18, 8, 3);
  ctx.fillRect(295, y + 23, 12, 2);

  ctx.fillStyle = "#b09090";
  ctx.font = "8px monospace";
  ctx.fillText(`E1M1  ${formatTime(playTime)}  K${kills}`, 8, y + 44);
}

function drawOverlayBits() {
  const aimY = VIEW_H / 2;
  ctx.fillStyle = aimHot ? "#ff2a2a" : "#f4efe4";
  ctx.fillRect(W / 2 - 7, aimY, 3, 1);
  ctx.fillRect(W / 2 + 4, aimY, 3, 1);
  ctx.fillRect(W / 2, aimY - 7, 1, 3);
  ctx.fillRect(W / 2, aimY + 4, 1, 3);

  if (hint && state === "play" && !paused) {
    ctx.font = "8px monospace";
    ctx.fillStyle = "#ffe7a2";
    ctx.textAlign = "center";
    ctx.fillText(hint, W / 2, Math.min(VIEW_H - 12, aimY + 16));
    ctx.textAlign = "left";
  }
  if (state === "play" && !paused && !locked) {
    ctx.font = "8px monospace";
    ctx.fillStyle = "#fff6ea";
    ctx.textAlign = "center";
    ctx.fillText("CLICK TO AIM", W / 2, 12);
    ctx.textAlign = "left";
  }
  if (hurtFlash > 0) {
    ctx.fillStyle = `rgba(140, 0, 0, ${Math.min(0.4, hurtFlash)})`;
    ctx.fillRect(0, 0, W, VIEW_H);
  }
}

function render() {
  renderWorld();
  // Render the first-person weapon/arms only; the supplied full-body JPG is a flat
  // background image, not a transparent or animated 3D player model.
  drawWeapon();
  drawMinimap();
  drawOverlayBits();
  drawHud();
  if (shake > 0.02) {
    const mag = shake * 4;
    canvas.style.transform = `translate(${(Math.random() - 0.5) * mag}px, ${(Math.random() - 0.5) * mag}px)`;
  } else if (canvas.style.transform) {
    canvas.style.transform = "";
  }
}

function bindInput() {
  window.addEventListener("keydown", (e) => {
    if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.code)) e.preventDefault();
    if (e.repeat) return;
    keys[e.code] = true;
    if (e.code === "Enter" && state === "menu") startGame();
    else if (e.code === "Enter" && (state === "dead" || state === "won")) startGame();
    else if (e.code === "KeyE" && state === "play" && !paused) tryUse();
    else if (e.code === "Space" && state === "play" && !paused) fireQueued = true;
    else if (e.code === "KeyM") {
      muted = !muted;
      try {
        localStorage.setItem("inferno-mute", muted ? "1" : "0");
      } catch {
        /* ignore */
      }
      toast(muted ? "SOUND OFF" : "SOUND ON");
    } else if (e.code === "Escape" && state === "play") {
      if (paused) resumeGame();
      else pauseGame();
    }
  });

  window.addEventListener("keyup", (e) => {
    keys[e.code] = false;
  });

  window.addEventListener("blur", () => {
    clearKeys();
    if (state === "play") pauseGame();
  });

  canvas.addEventListener("mousedown", (e) => {
    e.preventDefault();
    if (state !== "play" || paused) return;
    if (document.pointerLockElement !== canvas) {
      const lock = canvas.requestPointerLock();
      if (lock && lock.catch) lock.catch(() => {});
      return;
    }
    fireQueued = true;
  });

  canvas.addEventListener("contextmenu", (e) => e.preventDefault());

  document.addEventListener("mousemove", (e) => {
    if (!locked || state !== "play" || paused) return;
    angle += e.movementX * 0.003;
    pitch = Math.max(-70, Math.min(70, pitch - e.movementY * 0.28));
  });

  document.addEventListener("pointerlockchange", () => {
    locked = document.pointerLockElement === canvas;
  });

  document.getElementById("enter").addEventListener("click", startGame);
  document.getElementById("resume").addEventListener("click", resumeGame);
  document.getElementById("restart").addEventListener("click", startGame);
  document.getElementById("quit").addEventListener("click", backToMenu);
  document.getElementById("again").addEventListener("click", startGame);
  document.getElementById("to-menu").addEventListener("click", backToMenu);
}

let last = 0;
function frame(now) {
  try {
    if (!last) last = now;
    let dt = (now - last) / 1000;
    last = now;
    if (dt > 0.05) dt = 0.05;
    clock += dt;
    if (state === "menu") angle += dt * 0.18;
    update(dt);
    render();
  } catch (err) {
    console.error(err);
  }
  requestAnimationFrame(frame);
}

try {
  muted = localStorage.getItem("inferno-mute") === "1";
} catch {
  muted = false;
}

buildTextures();
loadLevel();
bindInput();
refreshBest();
showPanel("menu");
requestAnimationFrame(frame);
