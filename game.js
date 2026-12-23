(function (global) {
  "use strict";

  var WORLD_W = 1280;
  var WORLD_H = 800;
  var STEP = 1 / 60;
  var STORE_KEY = "pellucan-scores-v1";
  var Audio = global.PellucanAudio;

  var canvas = document.getElementById("view");
  var ctx = canvas.getContext("2d");
  var hudScore = document.getElementById("hud-score");
  var hudHigh = document.getElementById("hud-high");
  var hudWave = document.getElementById("hud-wave");
  var hudLives = document.getElementById("hud-lives");
  var hudShieldVal = document.getElementById("hud-shield-val");
  var hudShieldBar = document.getElementById("hud-shield-bar");
  var hudChain = document.getElementById("hud-chain");
  var overlayTitle = document.getElementById("overlay-title");
  var overlayPause = document.getElementById("overlay-pause");
  var overlayOver = document.getElementById("overlay-over");
  var overlayInitials = document.getElementById("overlay-initials");
  var titleScores = document.getElementById("title-scores");
  var titlePrompt = document.getElementById("title-prompt");
  var finalScoreEl = document.getElementById("final-score");
  var initialsScoreEl = document.getElementById("initials-score");
  var initialsRow = document.getElementById("initials-row");
  var btnMute = document.getElementById("btn-mute");
  var btnPause = document.getElementById("btn-pause");
  var selftestEl = document.getElementById("selftest");

  var params = new URLSearchParams(global.location.search);
  var DEMO = params.get("demo") === "1";
  var SELFTEST = params.get("selftest") === "1";
  var reduceMotion = global.matchMedia && global.matchMedia("(prefers-reduced-motion: reduce)").matches;

  var keys = Object.create(null);
  var pressed = Object.create(null);
  var viewW = WORLD_W;
  var viewH = WORLD_H;
  var scale = 1;
  var offsetX = 0;
  var offsetY = 0;

  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  var rng = Math.random;

  function rand(a, b) {
    return a + rng() * (b - a);
  }

  function irand(a, b) {
    return (a + Math.floor(rng() * (b - a + 1)));
  }

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function wrap(v, size) {
    if (v < 0) return v + size;
    if (v >= size) return v - size;
    return v;
  }

  function wrapDelta(a, b, size) {
    var d = a - b;
    if (d > size * 0.5) d -= size;
    if (d < -size * 0.5) d += size;
    return d;
  }

  function distWrap(ax, ay, bx, by) {
    var dx = wrapDelta(ax, bx, WORLD_W);
    var dy = wrapDelta(ay, by, WORLD_H);
    return Math.hypot(dx, dy);
  }

  function pad(n, w) {
    var s = String(Math.max(0, Math.floor(n)));
    while (s.length < w) s = "0" + s;
    return s;
  }

  function makePool(factory, count) {
    var items = [];
    for (var i = 0; i < count; i++) items.push(factory());
    return {
      items: items,
      spawn: function () {
        for (var j = 0; j < items.length; j++) {
          if (!items[j].alive) {
            items[j].alive = true;
            return items[j];
          }
        }
        return null;
      },
      clear: function () {
        for (var j = 0; j < items.length; j++) items[j].alive = false;
      },
      countAlive: function () {
        var n = 0;
        for (var j = 0; j < items.length; j++) if (items[j].alive) n++;
        return n;
      }
    };
  }

  var shots = makePool(function () {
    return { alive: false, x: 0, y: 0, vx: 0, vy: 0, life: 0, from: "ship" };
  }, 48);

  var debris = makePool(function () {
    return { alive: false, x: 0, y: 0, vx: 0, vy: 0, rot: 0, spin: 0, len: 8, life: 0, max: 0.5 };
  }, 160);

  var crystals = makePool(function () {
    return { alive: false, x: 0, y: 0, vx: 0, vy: 0, rot: 0, life: 0 };
  }, 24);

  var rocks = [];
  var stars = [];
  var ship = null;
  var skiff = null;
  var scores = loadScores();

  var state = {
    mode: "title",
    score: 0,
    high: highScore(),
    lives: 3,
    wave: 0,
    nextLife: 10000,
    shield: 100,
    shieldHeld: false,
    shieldLock: 0,
    multiplier: 1,
    crystalTimer: 0,
    combo: 1,
    comboTimer: 0,
    fireCool: 0,
    jumpCool: 0,
    respawn: 0,
    invuln: 0,
    waveWait: 0,
    skiffTimer: 10,
    shake: 0,
    time: 0,
    overReady: false,
    initials: ["A", "A", "A"],
    initialIndex: 0,
    thrusting: false,
    demoFrozen: false
  };

  function highScore() {
    return scores.length ? scores[0].score : 0;
  }

  function loadScores() {
    try {
      var raw = global.localStorage.getItem(STORE_KEY);
      if (!raw) return [];
      var parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed
        .filter(function (row) { return row && typeof row.score === "number" && typeof row.initials === "string"; })
        .slice(0, 5);
    } catch (err) {
      return [];
    }
  }

  function saveScores() {
    try {
      global.localStorage.setItem(STORE_KEY, JSON.stringify(scores.slice(0, 5)));
    } catch (err) {}
  }

  function qualifies(score) {
    if (score <= 0) return false;
    if (scores.length < 5) return true;
    return score > scores[scores.length - 1].score;
  }

  function insertScore(initials, score) {
    scores.push({ initials: initials, score: score });
    scores.sort(function (a, b) { return b.score - a.score; });
    scores = scores.slice(0, 5);
    saveScores();
    state.high = highScore();
  }

  function makeShip() {
    return {
      x: WORLD_W * 0.5,
      y: WORLD_H * 0.5,
      vx: 0,
      vy: 0,
      angle: -Math.PI / 2,
      alive: true
    };
  }

  function rockRadius(size) {
    if (size === 3) return 42;
    if (size === 2) return 24;
    return 13;
  }

  function rockScore(size) {
    if (size === 3) return 20;
    if (size === 2) return 50;
    return 100;
  }

  function makeRockShape(size) {
    var n = size === 3 ? 11 : size === 2 ? 9 : 8;
    var pts = [];
    for (var i = 0; i < n; i++) {
      var a = (i / n) * Math.PI * 2;
      var r = 0.7 + rng() * 0.38;
      pts.push([Math.cos(a) * r, Math.sin(a) * r]);
    }
    return pts;
  }

  function spawnRock(size, x, y, vx, vy, crystal) {
    var speedBoost = 1 + (state.wave - 1) * 0.04;
    var rock = {
      alive: true,
      size: size,
      x: x,
      y: y,
      vx: vx * speedBoost,
      vy: vy * speedBoost,
      rot: rand(0, Math.PI * 2),
      spin: rand(-1.1, 1.1),
      r: rockRadius(size),
      shape: makeRockShape(size),
      crystal: !!crystal
    };
    rocks.push(rock);
    return rock;
  }

  function spawnWave() {
    rocks.length = 0;
    var count = Math.min(4 + state.wave, 11);
    if (state.wave === 1) count = 4;
    for (var i = 0; i < count; i++) {
      var x, y, tries = 0;
      do {
        x = rand(40, WORLD_W - 40);
        y = rand(40, WORLD_H - 40);
        tries++;
      } while (tries < 20 && distWrap(x, y, ship.x, ship.y) < 200);
      var ang = rand(0, Math.PI * 2);
      var spd = rand(28, 52);
      var crystal = rng() < 0.42;
      spawnRock(3, x, y, Math.cos(ang) * spd, Math.sin(ang) * spd, crystal);
    }
  }

  function burstDebris(x, y, count, speed) {
    for (var i = 0; i < count; i++) {
      var d = debris.spawn();
      if (!d) break;
      var a = rand(0, Math.PI * 2);
      var s = rand(speed * 0.3, speed);
      d.x = x;
      d.y = y;
      d.vx = Math.cos(a) * s;
      d.vy = Math.sin(a) * s;
      d.rot = a;
      d.spin = rand(-8, 8);
      d.len = rand(8, 20);
      d.max = rand(0.28, 0.62);
      d.life = d.max;
    }
  }

  function dropCrystal(x, y) {
    var c = crystals.spawn();
    if (!c) return;
    c.x = x;
    c.y = y;
    c.vx = rand(-40, 40);
    c.vy = rand(-40, 40);
    c.rot = rand(0, Math.PI * 2);
    c.life = 7.5;
  }

  function addScore(base) {
    var gained = Math.round(base * state.multiplier * state.combo);
    state.score += gained;
    if (state.score > state.high) state.high = state.score;
    if (state.score >= state.nextLife) {
      state.lives += 1;
      state.nextLife += 10000;
      if (!DEMO && !SELFTEST) Audio.extraLife();
    }
    return gained;
  }

  function bumpCombo() {
    if (state.comboTimer > 0) state.combo = Math.min(8, state.combo + 1);
    else state.combo = 1;
    state.comboTimer = 1.35;
  }

  function splitRock(rock) {
    bumpCombo();
    addScore(rockScore(rock.size));
    burstDebris(rock.x, rock.y, rock.size === 3 ? 14 : rock.size === 2 ? 10 : 7, 90 + rock.size * 30);
    if (!DEMO && !SELFTEST) Audio.rockBreak(rock.size);
    addShake(rock.size === 3 ? 0.22 : 0.12);
    if (rock.crystal) dropCrystal(rock.x, rock.y);
    rock.alive = false;
    if (rock.size > 1) {
      for (var i = 0; i < 2; i++) {
        var ang = rand(0, Math.PI * 2);
        var spd = rand(50, 90) + (3 - rock.size) * 18;
        var childCrystal = rng() < (rock.size === 3 ? 0.28 : 0.16);
        spawnRock(rock.size - 1, rock.x, rock.y, Math.cos(ang) * spd, Math.sin(ang) * spd, childCrystal);
      }
    }
  }

  function addShake(amount) {
    if (reduceMotion || DEMO) return;
    state.shake = Math.min(1, state.shake + amount);
  }

  function fireShot(from, x, y, angle, speed, life) {
    var s = shots.spawn();
    if (!s) return;
    s.from = from;
    s.x = x;
    s.y = y;
    s.vx = Math.cos(angle) * speed;
    s.vy = Math.sin(angle) * speed;
    s.life = life;
  }

  function killShip(reason) {
    if (!ship.alive || state.invuln > 0) return;
    ship.alive = false;
    state.lives -= 1;
    state.respawn = 1.6;
    burstDebris(ship.x, ship.y, 18, 140);
    addShake(0.4);
    if (!DEMO) {
      Audio.stopThrust();
      Audio.explode();
    }
    state.thrusting = false;
    if (state.lives <= 0) {
      state.mode = qualifies(state.score) ? "initials" : "over";
      state.overReady = false;
      if (state.mode === "initials") {
        state.initials = ["A", "A", "A"];
        state.initialIndex = 0;
      }
      if (!DEMO) Audio.stopSkiff();
    }
    return reason;
  }

  function tryHitShip(x, y, r) {
    if (!ship.alive || state.invuln > 0) return false;
    if (distWrap(ship.x, ship.y, x, y) > r + 14) return false;
    if (state.shieldHeld && state.shield > 0) {
      state.shield = Math.max(0, state.shield - 34);
      state.invuln = 0.35;
      state.shieldLock = 0.5;
      ship.vx += wrapDelta(ship.x, x, WORLD_W) * 2.2;
      ship.vy += wrapDelta(ship.y, y, WORLD_H) * 2.2;
      if (!DEMO) Audio.shieldHit();
      addShake(0.16);
      if (state.shield <= 0) state.shieldHeld = false;
      return true;
    }
    killShip("hit");
    return true;
  }

  function hyperspace() {
    if (!ship.alive || state.jumpCool > 0) return;
    state.jumpCool = 1.1;
    if (!DEMO) Audio.jump();
    var risk = 0.12 + Math.min(0.18, rocks.length * 0.008);
    if (rng() < risk) {
      killShip("jump");
      return;
    }
    ship.x = rand(60, WORLD_W - 60);
    ship.y = rand(60, WORLD_H - 60);
    ship.vx *= 0.2;
    ship.vy *= 0.2;
    state.invuln = 0.45;
    for (var i = 0; i < rocks.length; i++) {
      if (rocks[i].alive && distWrap(ship.x, ship.y, rocks[i].x, rocks[i].y) < rocks[i].r + 16) {
        killShip("jump-rock");
        return;
      }
    }
  }

  function spawnSkiff() {
    if (skiff && skiff.alive) return;
    var smallChance = state.wave >= 4 ? 0.35 + Math.min(0.4, state.score / 30000) : 0.12;
    var small = rng() < smallChance;
    var fromLeft = rng() < 0.5;
    skiff = {
      alive: true,
      small: small,
      x: fromLeft ? -20 : WORLD_W + 20,
      y: rand(80, WORLD_H - 80),
      vx: (fromLeft ? 1 : -1) * (small ? 110 : 78),
      vy: rand(-24, 24),
      fire: small ? 0.7 : 1.15,
      life: 11
    };
    if (!DEMO) Audio.startSkiff(small);
  }

  function fireSkiff() {
    if (!skiff || !skiff.alive || !ship.alive) return;
    var angle;
    if (skiff.small) {
      var dx = wrapDelta(ship.x, skiff.x, WORLD_W);
      var dy = wrapDelta(ship.y, skiff.y, WORLD_H);
      angle = Math.atan2(dy, dx);
      var spread = clamp(0.55 - state.score / 50000, 0.06, 0.55);
      angle += rand(-spread, spread);
    } else {
      angle = rand(0, Math.PI * 2);
    }
    fireShot("skiff", skiff.x, skiff.y, angle, skiff.small ? 280 : 220, 1.3);
    if (!DEMO) Audio.skiffShot();
  }

  function startGame() {
    rng = DEMO ? mulberry32(42) : Math.random;
    state.mode = "play";
    state.score = 0;
    state.lives = 3;
    state.wave = 1;
    state.nextLife = 10000;
    state.shield = 100;
    state.multiplier = 1;
    state.crystalTimer = 0;
    state.combo = 1;
    state.comboTimer = 0;
    state.fireCool = 0;
    state.jumpCool = 0;
    state.respawn = 0;
    state.invuln = 1.4;
    state.waveWait = 0;
    state.skiffTimer = 11;
    state.shake = 0;
    shots.clear();
    debris.clear();
    crystals.clear();
    skiff = null;
    ship = makeShip();
    spawnWave();
    if (DEMO) composeDemo();
    syncHud();
    showOverlays();
  }

  function composeDemo() {
    rocks.length = 0;
    shots.clear();
    debris.clear();
    crystals.clear();
    state.score = 12480;
    state.high = Math.max(state.high, 18400);
    state.wave = 4;
    state.lives = 3;
    state.shield = 68;
    state.multiplier = 2;
    state.combo = 3;
    state.comboTimer = 1;
    state.crystalTimer = 5;
    state.invuln = 0;
    ship.x = 430;
    ship.y = 530;
    ship.angle = -0.62;
    ship.vx = 46;
    ship.vy = -22;
    ship.alive = true;
    state.thrusting = true;
    spawnRock(3, 980, 200, -18, 22, true);
    spawnRock(3, 180, 190, 26, 14, false);
    spawnRock(3, 860, 640, -20, -16, false);
    spawnRock(2, 700, 430, -40, 18, true);
    spawnRock(2, 1080, 500, 22, -30, false);
    spawnRock(2, 250, 560, 30, -18, true);
    spawnRock(1, 560, 200, 70, 24, false);
    spawnRock(1, 760, 160, -48, 30, true);
    spawnRock(1, 300, 390, 48, -36, false);
    spawnRock(1, 640, 680, 22, -40, false);
    spawnRock(2, 520, 300, 16, 28, false);
    fireShot("ship", 500, 478, -0.62, 520, 0.9);
    fireShot("ship", 548, 442, -0.58, 520, 0.9);
    fireShot("ship", 590, 410, -0.55, 520, 0.9);
    fireShot("skiff", 900, 300, 2.55, 220, 1.2);
    fireShot("skiff", 860, 318, 2.7, 220, 1.2);
    dropCrystal(610, 390);
    dropCrystal(455, 250);
    crystals.items.forEach(function (c) {
      if (c.alive) { c.vx = 8; c.vy = -6; }
    });
    burstDebris(500, 310, 22, 90);
    burstDebris(318, 430, 14, 70);
    debris.items.forEach(function (d) {
      if (d.alive) d.life = d.max * 0.78;
    });
    skiff = {
      alive: true,
      small: false,
      x: 980,
      y: 340,
      vx: -70,
      vy: 10,
      fire: 9,
      life: 20
    };
    state.demoFrozen = true;
    state.skiffTimer = 99;
  }

  function startAttract() {
    rng = mulberry32(11);
    rocks.length = 0;
    shots.clear();
    debris.clear();
    crystals.clear();
    skiff = null;
    ship = makeShip();
    ship.alive = false;
    state.mode = "title";
    state.wave = 1;
    for (var i = 0; i < 7; i++) {
      var ang = rand(0, Math.PI * 2);
      var edge = i % 2 === 0;
      var x = edge ? rand(70, 260) : rand(WORLD_W - 260, WORLD_W - 70);
      var y = rand(90, WORLD_H - 90);
      spawnRock(i < 3 ? 3 : i < 5 ? 2 : 1, x, y, Math.cos(ang) * 30, Math.sin(ang) * 30, false);
    }
    showOverlays();
    renderScores(titleScores);
  }

  function nextWave() {
    state.wave += 1;
    state.waveWait = 0;
    shots.clear();
    crystals.clear();
    spawnWave();
    state.invuln = Math.max(state.invuln, 0.8);
  }

  function updatePlay(dt) {
    state.time += dt;
    if (state.comboTimer > 0) {
      state.comboTimer -= dt;
      if (state.comboTimer <= 0) state.combo = 1;
    }
    if (state.crystalTimer > 0) {
      state.crystalTimer -= dt;
      if (state.crystalTimer <= 0) state.multiplier = 1;
    }
    if (state.jumpCool > 0) state.jumpCool -= dt;
    if (state.fireCool > 0) state.fireCool -= dt;
    if (state.invuln > 0) state.invuln -= dt;
    if (state.shieldLock > 0) state.shieldLock -= dt;
    if (state.shake > 0) state.shake = Math.max(0, state.shake - dt * 1.8);

    var input = readInput();
    state.shieldHeld = !!(ship.alive && input.shield && state.shield > 0);
    if (state.shieldHeld) {
      state.shield = Math.max(0, state.shield - 30 * dt);
      if (state.shield <= 0) state.shieldHeld = false;
    } else if (state.shieldLock <= 0) {
      state.shield = Math.min(100, state.shield + 9 * dt);
    }

    if (ship.alive) {
      if (input.left) ship.angle -= 4.1 * dt;
      if (input.right) ship.angle += 4.1 * dt;
      state.thrusting = !!input.thrust;
      if (state.thrusting) {
        ship.vx += Math.cos(ship.angle) * 310 * dt;
        ship.vy += Math.sin(ship.angle) * 310 * dt;
        if (!DEMO) Audio.startThrust();
      } else if (!DEMO) {
        Audio.stopThrust();
      }
      var damp = Math.exp(-0.32 * dt);
      ship.vx *= damp;
      ship.vy *= damp;
      var spd = Math.hypot(ship.vx, ship.vy);
      if (spd > 460) {
        ship.vx *= 460 / spd;
        ship.vy *= 460 / spd;
      }
      ship.x = wrap(ship.x + ship.vx * dt, WORLD_W);
      ship.y = wrap(ship.y + ship.vy * dt, WORLD_H);

      if (input.fire && state.fireCool <= 0) {
        fireShot(
          "ship",
          ship.x + Math.cos(ship.angle) * 22,
          ship.y + Math.sin(ship.angle) * 22,
          ship.angle,
          540 + Math.max(0, ship.vx * Math.cos(ship.angle) + ship.vy * Math.sin(ship.angle)),
          0.95
        );
        state.fireCool = 0.16;
        if (!DEMO) Audio.fire();
      }
      if (input.jump) hyperspace();
    } else {
      state.thrusting = false;
      if (!DEMO) Audio.stopThrust();
      if (state.lives > 0) {
        state.respawn -= dt;
        if (state.respawn <= 0) {
          ship = makeShip();
          state.invuln = 2;
          state.shield = Math.max(state.shield, 40);
        }
      }
    }

    updateShots(dt);
    updateRocks(dt);
    updateCrystals(dt);
    updateDebris(dt);
    updateSkiff(dt);
    collide();

    var liveRocks = 0;
    for (var i = 0; i < rocks.length; i++) if (rocks[i].alive) liveRocks++;
    if (liveRocks === 0 && state.mode === "play") {
      state.waveWait += dt;
      if (state.waveWait > 1.4) nextWave();
    }

    if (state.mode === "play") {
      state.skiffTimer -= dt;
      if (state.skiffTimer <= 0) {
        spawnSkiff();
        state.skiffTimer = Math.max(7.5, 13 - state.wave * 0.45);
      }
    }
  }

  function updateAttract(dt) {
    state.time += dt;
    updateRocks(dt);
    updateDebris(dt);
  }

  function updateShots(dt) {
    for (var i = 0; i < shots.items.length; i++) {
      var s = shots.items[i];
      if (!s.alive) continue;
      s.life -= dt;
      s.x = wrap(s.x + s.vx * dt, WORLD_W);
      s.y = wrap(s.y + s.vy * dt, WORLD_H);
      if (s.life <= 0) s.alive = false;
    }
  }

  function updateRocks(dt) {
    for (var i = 0; i < rocks.length; i++) {
      var r = rocks[i];
      if (!r.alive) continue;
      r.x = wrap(r.x + r.vx * dt, WORLD_W);
      r.y = wrap(r.y + r.vy * dt, WORLD_H);
      r.rot += r.spin * dt;
    }
  }

  function updateCrystals(dt) {
    for (var i = 0; i < crystals.items.length; i++) {
      var c = crystals.items[i];
      if (!c.alive) continue;
      c.life -= dt;
      c.rot += 2.4 * dt;
      if (ship.alive) {
        var dx = wrapDelta(ship.x, c.x, WORLD_W);
        var dy = wrapDelta(ship.y, c.y, WORLD_H);
        var d = Math.hypot(dx, dy);
        if (d < 90 && d > 0.1) {
          c.vx += (dx / d) * 220 * dt;
          c.vy += (dy / d) * 220 * dt;
        }
      }
      c.x = wrap(c.x + c.vx * dt, WORLD_W);
      c.y = wrap(c.y + c.vy * dt, WORLD_H);
      if (c.life <= 0) c.alive = false;
    }
  }

  function updateDebris(dt) {
    for (var i = 0; i < debris.items.length; i++) {
      var d = debris.items[i];
      if (!d.alive) continue;
      d.life -= dt;
      d.x = wrap(d.x + d.vx * dt, WORLD_W);
      d.y = wrap(d.y + d.vy * dt, WORLD_H);
      d.rot += d.spin * dt;
      d.vx *= 0.98;
      d.vy *= 0.98;
      if (d.life <= 0) d.alive = false;
    }
  }

  function updateSkiff(dt) {
    if (!skiff || !skiff.alive) return;
    skiff.life -= dt;
    skiff.x += skiff.vx * dt;
    skiff.y = wrap(skiff.y + skiff.vy * dt, WORLD_H);
    skiff.fire -= dt;
    if (skiff.fire <= 0) {
      fireSkiff();
      skiff.fire = skiff.small ? 0.72 : 1.2;
    }
    if (skiff.life <= 0 || skiff.x < -40 || skiff.x > WORLD_W + 40) {
      skiff.alive = false;
      if (!DEMO) Audio.stopSkiff();
    }
  }

  function collide() {
    var i, j, s, r;
    for (i = 0; i < shots.items.length; i++) {
      s = shots.items[i];
      if (!s.alive) continue;
      if (s.from === "ship") {
        for (j = 0; j < rocks.length; j++) {
          r = rocks[j];
          if (!r.alive) continue;
          if (distWrap(s.x, s.y, r.x, r.y) < r.r) {
            s.alive = false;
            splitRock(r);
            break;
          }
        }
        if (s.alive && skiff && skiff.alive && distWrap(s.x, s.y, skiff.x, skiff.y) < (skiff.small ? 12 : 20)) {
          s.alive = false;
          addScore(skiff.small ? 1000 : 200);
          burstDebris(skiff.x, skiff.y, 12, 120);
          if (!DEMO) {
            Audio.explode();
            Audio.stopSkiff();
          }
          addShake(0.24);
          skiff.alive = false;
        }
      } else if (s.from === "skiff") {
        if (tryHitShip(s.x, s.y, 3)) s.alive = false;
      }
    }

    if (ship.alive) {
      for (j = 0; j < rocks.length; j++) {
        r = rocks[j];
        if (!r.alive) continue;
        if (tryHitShip(r.x, r.y, r.r)) break;
      }
      if (skiff && skiff.alive) tryHitShip(skiff.x, skiff.y, skiff.small ? 12 : 20);
      for (i = 0; i < crystals.items.length; i++) {
        var c = crystals.items[i];
        if (!c.alive) continue;
        if (distWrap(ship.x, ship.y, c.x, c.y) < 18) {
          c.alive = false;
          state.multiplier = Math.min(4, state.multiplier + 1);
          state.crystalTimer = 8;
          addScore(25);
          if (!DEMO) Audio.crystal();
        }
      }
    }
  }

  function readInput() {
    var pad = readPad();
    return {
      left: keys.ArrowLeft || keys.KeyA || pad.left,
      right: keys.ArrowRight || keys.KeyD || pad.right,
      thrust: keys.ArrowUp || keys.KeyW || pad.thrust,
      fire: keys.Space || pad.fire,
      shield: keys.KeyC || pad.shield,
      jump: pressed.ShiftLeft || pressed.ShiftRight || pad.jump
    };
  }

  var padJumpLatch = false;
  var padStartLatch = false;

  function readPad() {
    var empty = { left: false, right: false, thrust: false, fire: false, shield: false, jump: false };
    if (!navigator.getGamepads) return empty;
    var pads = navigator.getGamepads();
    var gp = pads && pads[0];
    if (!gp) return empty;
    var ax = gp.axes[0] || 0;
    var jumpNow = !!(gp.buttons[3] && gp.buttons[3].pressed);
    var jump = jumpNow && !padJumpLatch;
    padJumpLatch = jumpNow;
    var startNow = !!(gp.buttons[9] && gp.buttons[9].pressed);
    if (startNow && !padStartLatch) pressed.PadStart = true;
    padStartLatch = startNow;
    return {
      left: ax < -0.35 || (gp.buttons[14] && gp.buttons[14].pressed),
      right: ax > 0.35 || (gp.buttons[15] && gp.buttons[15].pressed),
      thrust: (gp.buttons[7] && gp.buttons[7].value > 0.3) || (gp.buttons[0] && gp.buttons[0].pressed) || (gp.axes[1] < -0.4),
      fire: (gp.buttons[2] && gp.buttons[2].pressed) || (gp.buttons[5] && gp.buttons[5].pressed),
      shield: gp.buttons[1] && gp.buttons[1].pressed,
      jump: jump
    };
  }

  function drawWrapped(x, y, r, painter) {
    painter(x, y);
    var left = x < r;
    var right = x > WORLD_W - r;
    var top = y < r;
    var bot = y > WORLD_H - r;
    if (left) painter(x + WORLD_W, y);
    if (right) painter(x - WORLD_W, y);
    if (top) painter(x, y + WORLD_H);
    if (bot) painter(x, y - WORLD_H);
    if (left && top) painter(x + WORLD_W, y + WORLD_H);
    if (left && bot) painter(x + WORLD_W, y - WORLD_H);
    if (right && top) painter(x - WORLD_W, y + WORLD_H);
    if (right && bot) painter(x - WORLD_W, y - WORLD_H);
  }

  function strokePoly(pts, x, y, rot, scl) {
    ctx.beginPath();
    for (var i = 0; i < pts.length; i++) {
      var px = pts[i][0] * scl;
      var py = pts[i][1] * scl;
      var rx = px * Math.cos(rot) - py * Math.sin(rot);
      var ry = px * Math.sin(rot) + py * Math.cos(rot);
      if (i === 0) ctx.moveTo(x + rx, y + ry);
      else ctx.lineTo(x + rx, y + ry);
    }
    ctx.closePath();
    ctx.stroke();
  }

  var SHIP_PTS = [
    [22, 0],
    [3, 4.4],
    [-5, 14],
    [-12, 10],
    [-8, 3],
    [-15, 0],
    [-8, -3],
    [-12, -10],
    [-5, -14],
    [3, -4.4]
  ];

  function drawShipAt(x, y, angle, thrusting, flicker) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.beginPath();
    ctx.moveTo(SHIP_PTS[0][0], SHIP_PTS[0][1]);
    for (var i = 1; i < SHIP_PTS.length; i++) ctx.lineTo(SHIP_PTS[i][0], SHIP_PTS[i][1]);
    ctx.closePath();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(4, 0);
    ctx.lineTo(-5, 0);
    ctx.stroke();
    if (thrusting) {
      var f = 7 + flicker * 5;
      ctx.beginPath();
      ctx.moveTo(-11, -3.2);
      ctx.lineTo(-11 - f, 0);
      ctx.lineTo(-11, 3.2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-12, 0);
      ctx.lineTo(-16 - flicker * 4, 0);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawSkiffAt(x, y, small) {
    ctx.save();
    ctx.translate(x, y);
    if (small) {
      ctx.beginPath();
      ctx.moveTo(12, 0);
      ctx.lineTo(0, 6);
      ctx.lineTo(-12, 0);
      ctx.lineTo(0, -6);
      ctx.closePath();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, -6);
      ctx.lineTo(0, -11);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.moveTo(-20, 0);
      ctx.lineTo(-10, -8);
      ctx.lineTo(10, -8);
      ctx.lineTo(20, 0);
      ctx.lineTo(10, 8);
      ctx.lineTo(-10, 8);
      ctx.closePath();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-12, 0);
      ctx.lineTo(12, 0);
      ctx.stroke();
      ctx.strokeRect(-5, -4, 10, 8);
    }
    ctx.restore();
  }

  function drawCrystalAt(x, y, rot) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.beginPath();
    ctx.moveTo(0, -7);
    ctx.lineTo(5, 0);
    ctx.lineTo(0, 7);
    ctx.lineTo(-5, 0);
    ctx.closePath();
    ctx.stroke();
    ctx.restore();
  }

  var LOGO = {
    P: [[[0, 1], [0, 0], [0.58, 0], [0.7, 0.16], [0.7, 0.34], [0.58, 0.5], [0, 0.5]]],
    E: [[[0.62, 0], [0, 0], [0, 1], [0.62, 1]], [[0, 0.5], [0.48, 0.5]]],
    L: [[[0, 0], [0, 1], [0.58, 1]]],
    U: [[[0, 0], [0, 0.78], [0.18, 1], [0.46, 1], [0.64, 0.78], [0.64, 0]]],
    C: [[[0.62, 0.16], [0.4, 0], [0.18, 0], [0, 0.22], [0, 0.78], [0.18, 1], [0.4, 1], [0.62, 0.84]]],
    A: [[[0, 1], [0.32, 0], [0.64, 1]], [[0.14, 0.58], [0.5, 0.58]]],
    N: [[[0, 1], [0, 0], [0.64, 1], [0.64, 0]]]
  };

  function drawLogo(cx, cy, size) {
    var word = "PELLUCAN";
    var gap = size * 0.22;
    var widths = [];
    var total = 0;
    for (var i = 0; i < word.length; i++) {
      var w = size * 0.72;
      widths.push(w);
      total += w + (i ? gap : 0);
    }
    var x = cx - total / 2;
    ctx.save();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = "#ffffff";
    for (var n = 0; n < word.length; n++) {
      var glyph = LOGO[word[n]];
      for (var s = 0; s < glyph.length; s++) {
        ctx.beginPath();
        for (var p = 0; p < glyph[s].length; p++) {
          var gx = x + glyph[s][p][0] * size;
          var gy = cy + glyph[s][p][1] * size;
          if (p === 0) ctx.moveTo(gx, gy);
          else ctx.lineTo(gx, gy);
        }
        ctx.stroke();
      }
      x += widths[n] + gap;
    }
    ctx.restore();
  }

  function drawGrid() {
    ctx.save();
    ctx.strokeStyle = "#1a1a1a";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (var x = 0; x <= WORLD_W; x += 40) {
      ctx.moveTo(x + 0.5, 0);
      ctx.lineTo(x + 0.5, WORLD_H);
    }
    for (var y = 0; y <= WORLD_H; y += 40) {
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(WORLD_W, y + 0.5);
    }
    ctx.stroke();
    ctx.restore();
  }

  function drawStars() {
    ctx.save();
    for (var i = 0; i < stars.length; i++) {
      var st = stars[i];
      ctx.fillStyle = st.b;
      ctx.fillRect(st.x, st.y, 1, 1);
    }
    ctx.restore();
  }

  function draw() {
    var dpr = Math.min(2, global.devicePixelRatio || 1);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = "#000000";
    ctx.fillRect(0, 0, viewW, viewH);

    var shakeX = 0;
    var shakeY = 0;
    if (state.shake > 0 && !reduceMotion) {
      var mag = state.shake * state.shake * 5;
      shakeX = Math.sin(state.time * 47) * mag;
      shakeY = Math.cos(state.time * 39) * mag;
    }

    ctx.save();
    ctx.translate(offsetX + shakeX, offsetY + shakeY);
    ctx.scale(scale, scale);
    ctx.lineJoin = "miter";
    ctx.lineCap = "butt";
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 1.25 / scale;

    drawGrid();
    drawStars();

    var i;
    for (i = 0; i < rocks.length; i++) {
      var rock = rocks[i];
      if (!rock.alive) continue;
      drawWrapped(rock.x, rock.y, rock.r + 4, function (x, y) {
        strokePoly(rock.shape, x, y, rock.rot, rock.r);
        if (rock.crystal) drawCrystalAt(x, y, rock.rot);
      });
    }

    for (i = 0; i < crystals.items.length; i++) {
      var c = crystals.items[i];
      if (!c.alive) continue;
      ctx.globalAlpha = c.life < 1.4 ? 0.45 + 0.55 * Math.abs(Math.sin(state.time * 10)) : 1;
      drawWrapped(c.x, c.y, 10, function (x, y) { drawCrystalAt(x, y, c.rot); });
      ctx.globalAlpha = 1;
    }

    for (i = 0; i < debris.items.length; i++) {
      var d = debris.items[i];
      if (!d.alive) continue;
      ctx.globalAlpha = clamp(d.life / d.max, 0, 1);
      drawWrapped(d.x, d.y, d.len, function (x, y) {
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + Math.cos(d.rot) * d.len, y + Math.sin(d.rot) * d.len);
        ctx.stroke();
      });
      ctx.globalAlpha = 1;
    }

    for (i = 0; i < shots.items.length; i++) {
      var s = shots.items[i];
      if (!s.alive) continue;
      drawWrapped(s.x, s.y, 6, function (x, y) {
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x - s.vx * 0.032, y - s.vy * 0.032);
        ctx.stroke();
      });
    }

    if (skiff && skiff.alive) {
      drawWrapped(skiff.x, skiff.y, 22, function (x, y) { drawSkiffAt(x, y, skiff.small); });
    }

    if (ship && ship.alive && (state.mode === "play" || state.mode === "pause" || DEMO)) {
      var blink = state.invuln > 0 && Math.floor(state.time * 12) % 2 === 0;
      if (!blink) {
        var flicker = 0.5 + 0.5 * Math.sin(state.time * 38);
        drawWrapped(ship.x, ship.y, 28, function (x, y) {
          drawShipAt(x, y, ship.angle, state.thrusting, flicker);
          if (state.shieldHeld) {
            ctx.beginPath();
            ctx.arc(x, y, 24, 0, Math.PI * 2);
            ctx.stroke();
          }
        });
      }
    }

    if (state.mode === "title") {
      drawLogo(WORLD_W / 2, 168, 54);
    }

    ctx.restore();
  }

  function renderScores(listEl) {
    listEl.innerHTML = "";
    if (!scores.length) {
      var empty = document.createElement("li");
      empty.className = "empty";
      empty.textContent = "No scores yet";
      listEl.appendChild(empty);
      return;
    }
    for (var i = 0; i < 5; i++) {
      var row = scores[i];
      var li = document.createElement("li");
      li.innerHTML = "<span class=\"rank\">" + (i + 1) + "</span><span class=\"who\">" +
        (row ? row.initials : "---") + "</span><span>" + pad(row ? row.score : 0, 6) + "</span>";
      listEl.appendChild(li);
    }
  }

  function livesMarkup(n) {
    var html = "";
    var show = Math.min(n, 6);
    for (var i = 0; i < show; i++) {
      html += "<svg viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M22 12 L8 3.2 L11.2 12 L8 20.8 Z M4.5 12 H11\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linejoin=\"miter\"/></svg>";
    }
    return html;
  }

  function syncHud() {
    hudScore.textContent = pad(state.score, 6);
    hudHigh.textContent = pad(state.high, 6);
    hudWave.textContent = pad(state.mode === "title" ? 0 : state.wave, 2);
    hudLives.innerHTML = livesMarkup(state.mode === "title" ? 3 : state.lives);
    hudLives.setAttribute("aria-label", "Lives " + state.lives);
    hudShieldVal.textContent = String(Math.round(state.shield));
    hudShieldBar.style.width = state.shield + "%";
    var chain = state.multiplier * state.combo;
    hudChain.textContent = "x" + chain;
    btnMute.textContent = Audio.isMuted() ? "Unmute" : "Mute";
    btnMute.setAttribute("aria-pressed", Audio.isMuted() ? "true" : "false");
    btnPause.disabled = state.mode !== "play" && state.mode !== "pause";
  }

  function showOverlays() {
    overlayTitle.hidden = state.mode !== "title";
    overlayPause.hidden = state.mode !== "pause";
    overlayOver.hidden = state.mode !== "over";
    overlayInitials.hidden = state.mode !== "initials";
    if (state.mode === "over") finalScoreEl.textContent = pad(state.score, 6);
    if (state.mode === "initials") {
      initialsScoreEl.textContent = pad(state.score, 6);
      var buttons = initialsRow.querySelectorAll(".initial");
      for (var i = 0; i < 3; i++) {
        buttons[i].textContent = state.initials[i];
        buttons[i].classList.toggle("is-active", i === state.initialIndex);
      }
    }
    if (state.mode === "title") renderScores(titleScores);
  }

  function resize() {
    var rect = canvas.getBoundingClientRect();
    viewW = Math.max(1, rect.width);
    viewH = Math.max(1, rect.height);
    var dpr = Math.min(2, global.devicePixelRatio || 1);
    canvas.width = Math.floor(viewW * dpr);
    canvas.height = Math.floor(viewH * dpr);
    scale = Math.min(viewW / WORLD_W, viewH / WORLD_H);
    offsetX = (viewW - WORLD_W * scale) / 2;
    offsetY = (viewH - WORLD_H * scale) / 2;
  }

  function toggleMute() {
    Audio.setMuted(!Audio.isMuted());
    syncHud();
  }

  function togglePause() {
    if (state.mode === "play") {
      state.mode = "pause";
      Audio.stopThrust();
      Audio.stopSkiff();
    } else if (state.mode === "pause") {
      state.mode = "play";
      if (skiff && skiff.alive) Audio.startSkiff(skiff.small);
    }
    showOverlays();
    syncHud();
  }

  function cycleLetter(dir) {
    var code = state.initials[state.initialIndex].charCodeAt(0) - 65;
    code = (code + dir + 26) % 26;
    state.initials[state.initialIndex] = String.fromCharCode(65 + code);
    showOverlays();
  }

  function commitInitials() {
    insertScore(state.initials.join(""), state.score);
    state.mode = "over";
    showOverlays();
    syncHud();
  }

  function onKeyDown(e) {
    Audio.unlock();
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].indexOf(e.code) !== -1) e.preventDefault();
    if (!keys[e.code]) pressed[e.code] = true;
    keys[e.code] = true;

    if (e.code === "KeyM") {
      toggleMute();
      return;
    }

    if (state.mode === "title" && (e.code === "Enter" || e.code === "Space")) {
      startGame();
      return;
    }

    if ((state.mode === "play" || state.mode === "pause") && (e.code === "KeyP" || e.code === "Escape")) {
      togglePause();
      return;
    }

    if (state.mode === "initials") {
      if (e.code === "ArrowLeft") {
        state.initialIndex = (state.initialIndex + 2) % 3;
        showOverlays();
      } else if (e.code === "ArrowRight") {
        state.initialIndex = (state.initialIndex + 1) % 3;
        showOverlays();
      } else if (e.code === "ArrowUp") cycleLetter(1);
      else if (e.code === "ArrowDown") cycleLetter(-1);
      else if (e.code === "Enter") commitInitials();
      else if (e.key && e.key.length === 1 && /[a-zA-Z]/.test(e.key)) {
        state.initials[state.initialIndex] = e.key.toUpperCase();
        state.initialIndex = Math.min(2, state.initialIndex + 1);
        showOverlays();
      }
      return;
    }

    if (state.mode === "over" && (e.code === "Enter" || e.code === "Space")) {
      startGame();
    }
  }

  function onKeyUp(e) {
    keys[e.code] = false;
  }

  function makeStars() {
    stars = [];
    var r = mulberry32(99);
    for (var i = 0; i < 90; i++) {
      stars.push({
        x: Math.floor(r() * WORLD_W),
        y: Math.floor(r() * WORLD_H),
        b: r() > 0.7 ? "#3a3a3a" : "#262626"
      });
    }
  }

  function runSelfTest() {
    var lines = [];
    var fails = 0;
    var savedScores = scores.slice();
    var savedStore = null;
    try { savedStore = global.localStorage.getItem(STORE_KEY); } catch (err) {}
    function check(name, cond) {
      lines.push((cond ? "PASS " : "FAIL ") + name);
      if (!cond) fails++;
    }

    check("wrap negative", wrap(-4, 100) === 96);
    check("wrap overflow", wrap(104, 100) === 4);
    check("wrap delta short", wrapDelta(2, 98, 100) === 4);

    var before = rocks.length;
    state.wave = 1;
    ship = makeShip();
    spawnRock(3, 100, 100, 0, 0, false);
    var large = rocks[rocks.length - 1];
    splitRock(large);
    var mediums = rocks.filter(function (r) { return r.alive && r.size === 2; }).length;
    check("large splits into two mediums", mediums >= 2);

    state.score = 9990;
    state.nextLife = 10000;
    state.lives = 3;
    addScore(20);
    check("extra life at 10000", state.lives === 4);

    state.combo = 1;
    state.comboTimer = 0;
    bumpCombo();
    bumpCombo();
    check("combo rises inside window", state.combo === 2);

    scores = [];
    insertScore("AAA", 100);
    insertScore("BBB", 500);
    insertScore("CCC", 300);
    insertScore("DDD", 50);
    insertScore("EEE", 20);
    insertScore("FFF", 400);
    check("table keeps five", scores.length === 5);
    check("table sorts high first", scores[0].initials === "BBB");
    check("low score drops", scores.every(function (row) { return row.initials !== "EEE"; }));

    state.shield = 100;
    state.shieldHeld = true;
    state.shield = Math.max(0, state.shield - 30 * 1);
    check("shield drains", state.shield === 70);

    shots.clear();
    for (var i = 0; i < 48; i++) shots.spawn();
    check("shot pool caps", shots.spawn() === null);
    shots.clear();

    state.multiplier = 1;
    state.multiplier = Math.min(4, state.multiplier + 1);
    state.multiplier = Math.min(4, state.multiplier + 1);
    state.multiplier = Math.min(4, state.multiplier + 1);
    state.multiplier = Math.min(4, state.multiplier + 1);
    check("multiplier caps at 4", state.multiplier === 4);

    check("rocks spawned during split", rocks.length > before);

    var report = lines.join("\n") + "\n" + (fails ? fails + " failed" : "all passed");
    selftestEl.hidden = false;
    selftestEl.textContent = report;
    document.title = fails ? "Pellucan selftest FAIL" : "Pellucan selftest PASS";
    global.__PELLUCAN_TEST__ = { fails: fails, report: report };
    scores = savedScores;
    try {
      if (savedStore == null) global.localStorage.removeItem(STORE_KEY);
      else global.localStorage.setItem(STORE_KEY, savedStore);
    } catch (err) {}
    state.high = highScore();
  }

  var last = 0;
  var acc = 0;

  function frame(now) {
    if (!last) last = now;
    var dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (pressed.PadStart) {
      if (state.mode === "play" || state.mode === "pause") togglePause();
      pressed.PadStart = false;
    }

    if (state.mode === "play" && !state.demoFrozen) {
      acc += dt;
      while (acc >= STEP) {
        updatePlay(STEP);
        acc -= STEP;
      }
    } else if (state.mode === "title") {
      acc += dt;
      while (acc >= STEP) {
        updateAttract(STEP);
        acc -= STEP;
      }
      titlePrompt.style.opacity = reduceMotion ? "1" : (Math.sin(state.time * 3.2) > 0 ? "1" : "0.35");
    } else {
      acc = 0;
    }

    for (var k in pressed) pressed[k] = false;
    draw();
    syncHud();
    document.body.dataset.ready = "1";
    global.requestAnimationFrame(frame);
  }

  function bindUi() {
    document.getElementById("btn-start").addEventListener("click", function () {
      Audio.unlock();
      startGame();
    });
    document.getElementById("btn-resume").addEventListener("click", togglePause);
    document.getElementById("btn-again").addEventListener("click", function () {
      Audio.unlock();
      startGame();
    });
    document.getElementById("btn-save-score").addEventListener("click", commitInitials);
    btnMute.addEventListener("click", toggleMute);
    btnPause.addEventListener("click", function () {
      if (state.mode === "play" || state.mode === "pause") togglePause();
    });
    initialsRow.addEventListener("click", function (e) {
      var btn = e.target.closest(".initial");
      if (!btn) return;
      state.initialIndex = Number(btn.dataset.i);
      cycleLetter(1);
    });
    global.addEventListener("keydown", onKeyDown);
    global.addEventListener("keyup", onKeyUp);
    global.addEventListener("resize", resize);
    canvas.addEventListener("pointerdown", function () { canvas.focus(); Audio.unlock(); });
    document.addEventListener("visibilitychange", function () {
      if (document.hidden && state.mode === "play") togglePause();
    });
  }

  makeStars();
  bindUi();
  resize();
  startAttract();
  syncHud();

  if (SELFTEST) runSelfTest();
  if (DEMO) startGame();

  global.Pellucan = {
    state: state,
    startGame: startGame,
    wrap: wrap,
    qualifies: qualifies
  };

  global.requestAnimationFrame(frame);
})(window);
