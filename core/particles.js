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

  const mainContent = document.getElementById("main-content");
  if (mainContent) {
    mainContent.classList.remove("bg-slate-950");
  }
  const ctx = canvas.getContext("2d");
  
  let particlesArray = [];
  let animationFrameId = null;
  let lastFrameTime = 0;
  let lastModalCheck = 0;
  let modalOpenCached = false;
  let manuallyPaused = false;

  function isAnyModalOpen() {
    try {
      return !!document.querySelector('[id^="modal"].fixed:not(.hidden)');
    } catch (e) {
      return false;
    }
  }

  window.setParticlesPaused = function(paused) {
    manuallyPaused = !!paused;
    if (!manuallyPaused && !document.hidden && !animationFrameId) {
      animationFrameId = requestAnimationFrame(animate);
    }
  };

  document.addEventListener("visibilitychange", function() {
    if (!document.hidden && !animationFrameId) {
      lastFrameTime = 0;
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

    update() {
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
        if (mouse.x < this.x && this.x < canvas.width - this.size * 10) { this.x += 1.5; }
        if (mouse.x > this.x && this.x > this.size * 10) { this.x -= 1.5; }
        if (mouse.y < this.y && this.y < canvas.height - this.size * 10) { this.y += 1.5; }
        if (mouse.y > this.y && this.y > this.size * 10) { this.y -= 1.5; }
      }

      this.x += this.directionX;
      this.y += this.directionY;
      this.draw();
    }
  }

  function init() {
    particlesArray = [];
    // Mengatur kepadatan partikel berdasarkan ukuran layar (dibatasi maks 45 agar hemat CPU/GPU)
    let numberOfParticles = Math.min(45, Math.max(18, Math.floor((canvas.height * canvas.width) / 26000)));
    for (let i = 0; i < numberOfParticles; i++) {
      let size = (Math.random() * 2) + 1;
      let x = (Math.random() * ((innerWidth - size * 2) - (size * 2)) + size * 2);
      let y = (Math.random() * ((innerHeight - size * 2) - (size * 2)) + size * 2);
      let directionX = (Math.random() * 1.5) - 0.75;
      let directionY = (Math.random() * 1.5) - 0.75;
      let color = '#6366f1'; // Warna titik (Indigo-500 khas TRANSKEP)
      particlesArray.push(new Particle(x, y, directionX, directionY, size, color));
    }
  }

  function animate(now) {
    if (document.hidden) {
      animationFrameId = null;
      return;
    }
    animationFrameId = requestAnimationFrame(animate);

    const ts = typeof now === 'number' ? now : Date.now();
    if (manuallyPaused) return;

    if (ts - lastModalCheck > 300) {
      lastModalCheck = ts;
      modalOpenCached = isAnyModalOpen();
    }
    if (modalOpenCached) return;

    // Batasi ke ~30 FPS agar tidak berebut GPU dengan ketikan/scroll form
    if (ts - lastFrameTime < 33) return;
    lastFrameTime = ts;

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    for (let i = 0; i < particlesArray.length; i++) {
      particlesArray[i].update();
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
  animate();
}

// TRANSKEP: Eksekusi Instan (0ms delay) tanpa menunggu event async
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initLoginParticles);
} else {
  initLoginParticles();
}
