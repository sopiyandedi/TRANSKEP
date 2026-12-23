// ==========================================
// FILE: particles.js
// DESKRIPSI: Particle Network Background Engine
// ENGINE: TRANSKEP Core v1.0.0 
// ==========================================

function initLoginParticles() {
  if (window.loginParticlesInitialized) return;
  const canvas = document.getElementById("loginParticleCanvas");
  if (!canvas) return;
  window.loginParticlesInitialized = true;

  const ctx = canvas.getContext("2d");

  function isAppAuthenticated() {
    try {
      return Boolean(
        document &&
        document.documentElement &&
        document.documentElement.classList &&
        document.documentElement.classList.contains('app-authenticated')
      );
    } catch (e) {
      return false;
    }
  }

  function syncParticleLayerVisibility(active) {
    if (canvas && canvas.style) {
      canvas.style.display = active ? '' : 'none';
    }
    const mainContent = (document && typeof document.getElementById === 'function')
      ? document.getElementById("main-content")
      : null;
    if (mainContent && mainContent.classList) {
      if (active) {
        if (typeof mainContent.classList.remove === 'function') {
          mainContent.classList.remove("bg-slate-950");
        }
      } else if (typeof mainContent.classList.add === 'function') {
        mainContent.classList.add("bg-slate-950");
      }
    }
  }

  let particlesArray = [];
  let animationFrameId = null;
  let lastFrameTime = 0;
  let lastModalCheck = 0;
  let modalOpenCached = false;
  let manuallyPaused = false;
  let canvasClearedWhileAuth = false;

  const IGNORED_OVERLAY_IDS = {
    'global-loader': true,
    'sidebar-overlay': true,
    'login-screen': true,
    'loginParticleCanvas': true
  };

  function isElementActuallyVisible(el) {
    if (!el) return false;
    if (el.id && IGNORED_OVERLAY_IDS[el.id]) return false;
    if (el.classList && el.classList.contains('hidden')) return false;
    if (typeof window.getComputedStyle === 'function') {
      const st = window.getComputedStyle(el);
      if (st) {
        if (st.display === 'none' || st.visibility === 'hidden') return false;
        const op = parseFloat(st.opacity);
        if (!isNaN(op) && op <= 0.05) return false;
      }
    }
    if (typeof el.getBoundingClientRect === 'function') {
      const rect = el.getBoundingClientRect();
      if (!rect || rect.width <= 0 || rect.height <= 0) return false;
    }
    return true;
  }

  function isAnyModalOpen() {
    try {
      const nodes = document.querySelectorAll('div.fixed.inset-0:not(.hidden), [id^="modal"].fixed:not(.hidden)');
      for (let i = 0; i < nodes.length; i++) {
        if (isElementActuallyVisible(nodes[i])) return true;
      }
      return false;
    } catch (e) {
      return false;
    }
  }

  function getNowMs(rafTs) {
    if (typeof rafTs === 'number' && !isNaN(rafTs)) return rafTs;
    if (typeof performance !== 'undefined' && typeof performance.now === 'function') return performance.now();
    return 0;
  }

  window.setParticlesPaused = function(paused) {
    manuallyPaused = !!paused;
    lastFrameTime = 0;
    lastModalCheck = 0;
    if (manuallyPaused || isAppAuthenticated()) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      canvasClearedWhileAuth = true;
      syncParticleLayerVisibility(false);
      if (animationFrameId && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(animationFrameId);
      }
      animationFrameId = null;
      return;
    }
    canvasClearedWhileAuth = false;
    syncParticleLayerVisibility(true);
    if (!document.hidden && !animationFrameId) {
      animationFrameId = requestAnimationFrame(animate);
    }
  };

  document.addEventListener("visibilitychange", function() {
    if (!document.hidden && !animationFrameId && !manuallyPaused && !isAppAuthenticated()) {
      lastFrameTime = 0;
      lastModalCheck = 0;
      canvasClearedWhileAuth = false;
      syncParticleLayerVisibility(true);
      animationFrameId = requestAnimationFrame(animate);
    }
  });
  
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;

  // Radius interaksi mouse
  let mouse = {
    x: null,
    y: null,
    radius: (canvas.height / 80) * (canvas.width / 80)
  };

  window.addEventListener("mousemove", function(event) {
    mouse.x = event.x;
    mouse.y = event.y;
  });

  window.addEventListener("mouseout", function() {
    mouse.x = undefined;
    mouse.y = undefined;
  });

  window.addEventListener("resize", function() {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    mouse.radius = (canvas.height / 80) * (canvas.width / 80);
    init();
  });

  class Particle {
    constructor(x, y, directionX, directionY, size, color) {
      this.x = x;
      this.y = y;
      this.directionX = directionX;
      this.directionY = directionY;
      this.size = size;
      this.color = color;
    }

    draw() {
      ctx.beginPath();
      ctx.arc(this.x, this.y, this.size, 0, Math.PI * 2, false);
      ctx.fillStyle = this.color;
      ctx.fill();
    }

    update(dt) {
      const step = (typeof dt === 'number' && dt > 0) ? dt : 1;

      // Pantulkan jika menyentuh pinggir layar
      if (this.x > canvas.width || this.x < 0) {
        this.directionX = -this.directionX;
      }
      if (this.y > canvas.height || this.y < 0) {
        this.directionY = -this.directionY;
      }

      let dx = mouse.x - this.x;
      let dy = mouse.y - this.y;
      let distance = Math.sqrt(dx * dx + dy * dy);

      // Efek Interaksi: Menghindar saat didekati kursor mouse
      if (distance < mouse.radius + this.size) {
        const push = 1.5 * step;
        if (mouse.x < this.x && this.x < canvas.width - this.size * 10) { this.x += push; }
        if (mouse.x > this.x && this.x > this.size * 10) { this.x -= push; }
        if (mouse.y < this.y && this.y < canvas.height - this.size * 10) { this.y += push; }
        if (mouse.y > this.y && this.y > this.size * 10) { this.y -= push; }
      }

      this.x += this.directionX * step;
      this.y += this.directionY * step;
      this.draw();
    }
  }

  function init() {
    particlesArray = [];
    // Mengatur kepadatan partikel berdasarkan ukuran layar (dibatasi maks 45 agar hemat CPU/GPU)
    let numberOfParticles = Math.min(45, Math.max(18, Math.floor((canvas.height * canvas.width) / 26000)));
    for (let i = 0; i < numberOfParticles; i++) {
      let size = (Math.random() * 2) + 1;
      let x = (Math.random() * ((canvas.width - size * 2) - (size * 2)) + size * 2);
      let y = (Math.random() * ((canvas.height - size * 2) - (size * 2)) + size * 2);
      let directionX = (Math.random() * 1.5) - 0.75;
      let directionY = (Math.random() * 1.5) - 0.75;
      let color = '#6366f1'; // Warna titik (Indigo-500 khas TRANSKEP)
      particlesArray.push(new Particle(x, y, directionX, directionY, size, color));
    }
  }

  function animate(now) {
    if (document.hidden || manuallyPaused || isAppAuthenticated()) {
      if ((manuallyPaused || isAppAuthenticated()) && !canvasClearedWhileAuth) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        canvasClearedWhileAuth = true;
        syncParticleLayerVisibility(false);
      }
      animationFrameId = null;
      lastFrameTime = 0;
      return;
    }
    animationFrameId = requestAnimationFrame(animate);

    const ts = getNowMs(now);
    if (ts < lastFrameTime || ts < lastModalCheck) {
      lastFrameTime = 0;
      lastModalCheck = 0;
    }
    canvasClearedWhileAuth = false;

    if (lastModalCheck === 0 || (ts - lastModalCheck) >= 200) {
      lastModalCheck = ts;
      modalOpenCached = isAnyModalOpen();
    }
    if (modalOpenCached) {
      lastFrameTime = 0;
      return;
    }

    // Normalisasi kecepatan ke patokan 60 FPS (16.667ms/frame) tanpa membatasi frame rate
    const dt = lastFrameTime === 0 ? 1 : Math.min(2, Math.max(0.25, (ts - lastFrameTime) / 16.667));
    lastFrameTime = ts;

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    for (let i = 0; i < particlesArray.length; i++) {
      particlesArray[i].update(dt);
    }
    connect();
  }

  // Fungsi menggambar garis penghubung antar titik
  function connect() {
    const maxDist = (canvas.width / 7) * (canvas.height / 7);
    let opacityValue = 1;
    for (let a = 0; a < particlesArray.length; a++) {
      for (let b = a + 1; b < particlesArray.length; b++) {
        let dx = particlesArray[a].x - particlesArray[b].x;
        let dy = particlesArray[a].y - particlesArray[b].y;
        let distance = (dx * dx) + (dy * dy);
        
        if (distance < maxDist) {
          opacityValue = 1 - (distance / 15000);
          if (opacityValue > 0.03) {
            ctx.strokeStyle = 'rgba(99, 102, 241,' + opacityValue + ')'; // Warna garis (Indigo-500)
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(particlesArray[a].x, particlesArray[a].y);
            ctx.lineTo(particlesArray[b].x, particlesArray[b].y);
            ctx.stroke();
          }
        }
      }
    }
  }

  init();
  if (isAppAuthenticated()) {
    canvasClearedWhileAuth = true;
    syncParticleLayerVisibility(false);
  } else {
    canvasClearedWhileAuth = false;
    syncParticleLayerVisibility(true);
    animationFrameId = requestAnimationFrame(animate);
  }
}

// TRANSKEP: Eksekusi Instan (0ms delay) tanpa menunggu event async
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initLoginParticles);
} else {
  initLoginParticles();
}
