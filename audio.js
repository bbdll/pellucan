(function (global) {
  "use strict";

  var ctx = null;
  var master = null;
  var muted = false;
  var thrustNodes = null;
  var skiffNodes = null;

  function ensure() {
    if (ctx) return ctx;
    var AC = global.AudioContext || global.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.22;
    master.connect(ctx.destination);
    return ctx;
  }

  function unlock() {
    var audio = ensure();
    if (audio && audio.state === "suspended") audio.resume();
  }

  function setMuted(next) {
    muted = !!next;
    if (master) master.gain.setTargetAtTime(muted ? 0 : 0.22, ctx.currentTime, 0.02);
    if (muted) {
      stopThrust();
      stopSkiff();
    }
  }

  function isMuted() {
    return muted;
  }

  function envGain(duration, peak) {
    var g = ctx.createGain();
    var now = ctx.currentTime;
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(peak, now + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    g.connect(master);
    return g;
  }

  function tone(freq, duration, type, peak, slideTo) {
    if (!ensure() || muted) return;
    var osc = ctx.createOscillator();
    osc.type = type || "square";
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, ctx.currentTime + duration);
    osc.connect(envGain(duration, peak || 0.18));
    osc.start();
    osc.stop(ctx.currentTime + duration + 0.02);
  }

  function noiseBurst(duration, peak, hpFreq) {
    if (!ensure() || muted) return;
    var length = Math.max(1, Math.floor(ctx.sampleRate * duration));
    var buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    var data = buffer.getChannelData(0);
    for (var i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
    var src = ctx.createBufferSource();
    src.buffer = buffer;
    var filter = ctx.createBiquadFilter();
    filter.type = "highpass";
    filter.frequency.value = hpFreq || 400;
    src.connect(filter);
    filter.connect(envGain(duration, peak || 0.2));
    src.start();
  }

  function fire() {
    tone(920, 0.07, "square", 0.12, 380);
  }

  function crystal() {
    tone(1240, 0.09, "triangle", 0.14, 1680);
  }

  function shieldHit() {
    tone(160, 0.12, "triangle", 0.16, 90);
    noiseBurst(0.08, 0.08, 200);
  }

  function jump() {
    tone(240, 0.18, "sawtooth", 0.1, 720);
  }

  function extraLife() {
    tone(520, 0.1, "square", 0.12);
    setTimeout(function () { tone(780, 0.14, "square", 0.12); }, 90);
  }

  function rockBreak(size) {
    if (size >= 3) {
      noiseBurst(0.28, 0.26, 120);
      tone(90, 0.22, "sawtooth", 0.1, 40);
    } else if (size === 2) {
      noiseBurst(0.18, 0.2, 240);
      tone(150, 0.14, "square", 0.08, 70);
    } else {
      noiseBurst(0.12, 0.16, 500);
      tone(240, 0.1, "square", 0.07, 110);
    }
  }

  function explode() {
    noiseBurst(0.42, 0.28, 80);
    tone(70, 0.36, "sawtooth", 0.14, 32);
  }

  function skiffShot() {
    tone(480, 0.08, "square", 0.1, 220);
  }

  function startThrust() {
    if (!ensure() || muted || thrustNodes) return;
    var length = Math.floor(ctx.sampleRate * 0.4);
    var buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    var data = buffer.getChannelData(0);
    for (var i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
    var src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    var filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 280;
    var gain = ctx.createGain();
    gain.gain.value = 0.07;
    src.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    src.start();
    thrustNodes = { src: src, gain: gain };
  }

  function stopThrust() {
    if (!thrustNodes) return;
    try { thrustNodes.src.stop(); } catch (err) {}
    thrustNodes = null;
  }

  function startSkiff(small) {
    if (!ensure() || muted) return;
    stopSkiff();
    var oscA = ctx.createOscillator();
    var oscB = ctx.createOscillator();
    var gain = ctx.createGain();
    oscA.type = "square";
    oscB.type = "square";
    oscA.frequency.value = small ? 640 : 420;
    oscB.frequency.value = small ? 648 : 428;
    gain.gain.value = 0.035;
    oscA.connect(gain);
    oscB.connect(gain);
    gain.connect(master);
    oscA.start();
    oscB.start();
    skiffNodes = { oscA: oscA, oscB: oscB };
  }

  function stopSkiff() {
    if (!skiffNodes) return;
    try { skiffNodes.oscA.stop(); skiffNodes.oscB.stop(); } catch (err) {}
    skiffNodes = null;
  }

  global.PellucanAudio = {
    unlock: unlock,
    setMuted: setMuted,
    isMuted: isMuted,
    fire: fire,
    crystal: crystal,
    shieldHit: shieldHit,
    jump: jump,
    extraLife: extraLife,
    rockBreak: rockBreak,
    explode: explode,
    skiffShot: skiffShot,
    startThrust: startThrust,
    stopThrust: stopThrust,
    startSkiff: startSkiff,
    stopSkiff: stopSkiff
  };
})(window);
