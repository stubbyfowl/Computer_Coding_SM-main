// Ember Line — Meteor Defense
// Steer an interceptor. Shoot down 25 meteors. Large bodies fragment.
// Chain consecutive kills for multiplied telemetry. The line must hold.

(function(){
  "use strict";

  var stage = document.getElementById('stage');
  var canvas = document.getElementById('game');
  var ctx = canvas.getContext('2d');
  var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  var scoreVal = document.getElementById('score-val');
  var waveVal = document.getElementById('wave-val');
  var livesIcons = document.getElementById('lives-icons');
  var progressFill = document.getElementById('progress-fill');
  var progressCaptionNum = document.getElementById('progress-caption-num');
  var comboDisplay = document.getElementById('combo-display');
  var comboValEl = document.getElementById('combo-val');
  var waveAnnounce = document.getElementById('wave-announce');
  var waveName = document.getElementById('wave-name');
  var waveEyebrow = document.getElementById('wave-eyebrow');

  var overlay = document.getElementById('overlay');
  var startCard = document.getElementById('start-card');
  var winCard = document.getElementById('win-card');
  var loseCard = document.getElementById('lose-card');
  var startBtn = document.getElementById('start-btn');
  var winBtn = document.getElementById('win-btn');
  var loseBtn = document.getElementById('lose-btn');

  var WIN_KILL = 25;
  var START_LIVES = 5;
  var COMBO_WINDOW = 1.8;
  var FIRE_INTERVAL = 0.17;
  var WAVE_NAMES = [
    'First Contact',
    'Escalation Protocol',
    'Atmospheric Breach',
    'Terminal Velocity',
    'Final Descent',
    'Event Horizon'
  ];

  var dpr = Math.min(window.devicePixelRatio || 1, 2);
  var W = 0, H = 0;

  function resize(){
    W = stage.clientWidth;
    H = stage.clientHeight;
    canvas.width = Math.floor(W * dpr);
    canvas.height = Math.floor(H * dpr);
    canvas.style.width = W + 'px';
    canvas.style.height = H + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  window.addEventListener('resize', resize);
  resize();

  // ---------- state ----------
  var state = 'start';
  var score = 0;
  var kills = 0;
  var lives = START_LIVES;
  var elapsed = 0;
  var lastTime = 0;
  var spawnTimer = 0;
  var shakeT = 0, shakeMag = 0;
  var invulnT = 0;

  var combo = 0;
  var comboTimer = 0;
  var maxCombo = 0;
  var currentWave = 1;
  var waveAnnounceT = 0;
  var flashAlpha = 0;
  var highScore = parseInt(localStorage.getItem('ember-line-high') || '0', 10);

  var keys = { left:false, right:false, fire:false };
  var pointerActive = false;
  var pointerX = null;
  var shootHeld = false;
  var fireCooldown = 0;

  var ship = { x: 0, y: 0, w: 40, h: 30, speed: 460 };
  var bullets = [];
  var meteors = [];
  var particles = [];
  var stars = [];
  var scorePopups = [];
  var trail = [];

  function lerp(a,b,t){ return a+(b-a)*t; }
  function clamp(v,a,b){ return Math.max(a,Math.min(b,v)); }

  function initStars(){
    stars = [];
    var layers = [
      { n: 40, speed: 12, size: [0.6,1.2], alpha: 0.35 },
      { n: 28, speed: 26, size: [1,1.8], alpha: 0.55 },
      { n: 16, speed: 46, size: [1.4,2.4], alpha: 0.8 },
    ];
    for(var li=0;li<layers.length;li++){
      var layer = layers[li];
      for(var i=0;i<layer.n;i++){
        stars.push({
          x: Math.random()*2000,
          y: Math.random()*2000,
          speed: layer.speed,
          r: layer.size[0] + Math.random()*(layer.size[1]-layer.size[0]),
          a: layer.alpha * (0.6 + Math.random()*0.4),
        });
      }
    }
  }
  initStars();

  function getWave(){ return Math.min(Math.floor(kills/5)+1, 6); }

  function resetGame(){
    score = 0; kills = 0; lives = START_LIVES; elapsed = 0; spawnTimer = 0;
    bullets = []; meteors = []; particles = []; scorePopups = []; trail = [];
    ship.x = W/2; ship.y = H - 64;
    shakeT = 0; invulnT = 0; flashAlpha = 0;
    combo = 0; comboTimer = 0; maxCombo = 0;
    currentWave = 1; waveAnnounceT = 0;
    updateHUD();
  }

  function updateHUD(){
    scoreVal.textContent = score;
    var wave = getWave();
    waveVal.textContent = wave;
    var pct = clamp(kills / WIN_KILL, 0, 1);
    progressFill.style.width = (pct*100).toFixed(1) + '%';
    progressCaptionNum.textContent = Math.min(kills,WIN_KILL) + ' / ' + WIN_KILL;

    livesIcons.innerHTML = '';
    for(var i=0;i<START_LIVES;i++){
      var svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
      svg.setAttribute('viewBox','0 0 16 16');
      svg.setAttribute('class','life-icon');
      var active = i < lives;
      svg.innerHTML = '<path d="M8 1 L10.2 5.6 L15 6.3 L11.5 9.6 L12.4 14.4 L8 12 L3.6 14.4 L4.5 9.6 L1 6.3 L5.8 5.6 Z" fill="'+(active? '#9dfff0':'rgba(139,147,184,0.22)')+'" stroke="'+(active? '#4fe0d0':'#2c3357')+'" stroke-width="0.6"/>';
      livesIcons.appendChild(svg);
    }

    if(comboDisplay){
      if(combo >= 2){
        comboDisplay.classList.add('active');
        comboDisplay.classList.toggle('hot', combo >= 5);
        comboValEl.textContent = 'x' + combo;
      } else {
        comboDisplay.classList.remove('active');
        comboDisplay.classList.remove('hot');
      }
    }

    var hsEls = document.querySelectorAll('.high-score-val');
    for(var h=0;h<hsEls.length;h++) hsEls[h].textContent = highScore;
  }

  function showWaveAnnounce(num){
    if(!waveAnnounce) return;
    var name = WAVE_NAMES[Math.min(num-1, WAVE_NAMES.length-1)];
    if(waveEyebrow) waveEyebrow.textContent = 'Wave ' + num;
    waveName.textContent = name;
    waveAnnounce.classList.remove('show');
    void waveAnnounce.offsetWidth;
    waveAnnounce.classList.add('show');
  }
  if(waveAnnounce){
    waveAnnounce.addEventListener('animationend', function(){
      waveAnnounce.classList.remove('show');
    });
  }

  // ---------- input ----------
  window.addEventListener('keydown', function(e){
    if(e.code === 'ArrowLeft' || e.code === 'KeyA') keys.left = true;
    if(e.code === 'ArrowRight' || e.code === 'KeyD') keys.right = true;
    if(e.code === 'Space'){ keys.fire = true; e.preventDefault(); }
    if(e.code === 'Enter' && state !== 'playing') startGame();
  });
  window.addEventListener('keyup', function(e){
    if(e.code === 'ArrowLeft' || e.code === 'KeyA') keys.left = false;
    if(e.code === 'ArrowRight' || e.code === 'KeyD') keys.right = false;
    if(e.code === 'Space') keys.fire = false;
  });

  function pointerToX(clientX){
    var rect = canvas.getBoundingClientRect();
    return clientX - rect.left;
  }
  canvas.addEventListener('pointerdown', function(e){
    pointerActive = true; shootHeld = true;
    pointerX = pointerToX(e.clientX);
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', function(e){
    if(pointerActive) pointerX = pointerToX(e.clientX);
  });
  window.addEventListener('pointerup', function(){ pointerActive = false; shootHeld = false; });
  canvas.addEventListener('pointercancel', function(){ pointerActive = false; shootHeld = false; });

  startBtn.addEventListener('click', startGame);
  winBtn.addEventListener('click', startGame);
  loseBtn.addEventListener('click', startGame);

  function startGame(){
    resetGame();
    state = 'playing';
    overlay.classList.add('hidden');
    showWaveAnnounce(1);
  }

  function showOverlay(which){
    startCard.style.display = which==='start' ? '' : 'none';
    winCard.style.display = which==='win' ? '' : 'none';
    loseCard.style.display = which==='lose' ? '' : 'none';
    overlay.classList.remove('hidden');
  }

  // ---------- entities ----------
  function spawnMeteor(ox, oy, or, ovy, ovx, isSplit){
    var t = clamp(kills / WIN_KILL, 0, 1);
    var radius = or || (16 + Math.random()*26);
    var speedBase = lerp(78, 210, t);
    var speed = ovy || (speedBase * lerp(1.25, 0.8, clamp((radius-16)/26, 0, 1)));
    meteors.push({
      x: ox != null ? ox : (Math.random()*(W-60)+30),
      y: oy != null ? oy : -40,
      r: radius,
      vy: speed,
      vx: ovx != null ? ovx : ((Math.random()-0.5)*20),
      rot: Math.random()*Math.PI*2,
      rotSpeed: (Math.random()-0.5)*2,
      hp: radius > 34 ? 2 : 1,
      hue: 12 + Math.random()*18,
      split: !!isSplit
    });
  }

  function fireBullet(){
    bullets.push({ x: ship.x, y: ship.y - ship.h*0.5, vy: -620 });
    if(!reduceMotion) spawnParticles(ship.x, ship.y-ship.h*0.5, 2, [157,223,240], 60, 0.15);
  }

  function spawnParticles(x,y,count,color,speed,life){
    for(var i=0;i<count;i++){
      var a = Math.random()*Math.PI*2;
      var s = speed*(0.4+Math.random()*0.6);
      particles.push({
        x:x, y:y, vx: Math.cos(a)*s, vy: Math.sin(a)*s,
        life: life*(0.7+Math.random()*0.6), t:0,
        cr: color[0], cg: color[1], cb: color[2],
        size: 1.5+Math.random()*2.5
      });
    }
  }

  function spawnScorePopup(x, y, points, chain){
    var text = chain >= 2 ? '+' + points + '  x' + chain : '+' + points;
    scorePopups.push({ x:x, y:y, text:text, t:0, life:1.0, big: chain >= 3 });
  }

  function triggerShake(mag){
    if(reduceMotion) return;
    shakeMag = Math.max(shakeMag, mag);
    shakeT = 0.35;
  }

  // ---------- update ----------
  function update(dt){
    elapsed += dt;

    // ship
    var dir = 0;
    if(keys.left) dir -= 1;
    if(keys.right) dir += 1;
    if(dir !== 0){
      ship.x += dir * ship.speed * dt;
      pointerActive = false;
    }
    if(pointerActive && pointerX !== null){
      ship.x += (pointerX - ship.x) * Math.min(1, dt*14);
    }
    ship.x = clamp(ship.x, ship.w*0.6, W - ship.w*0.6);
    ship.y = H - 64;

    // exhaust trail
    if(!reduceMotion && Math.random() < 0.7){
      trail.push({
        x: ship.x + (Math.random()-0.5)*6,
        y: ship.y + ship.h*0.3,
        r: 1.5 + Math.random()*2,
        t: 0, life: 0.25 + Math.random()*0.18,
        vx: (Math.random()-0.5)*8,
        vy: 20 + Math.random()*30
      });
    }

    // firing
    fireCooldown -= dt;
    if((keys.fire || shootHeld) && fireCooldown <= 0){
      fireBullet();
      fireCooldown = FIRE_INTERVAL;
    }

    // combo decay
    if(comboTimer > 0){
      comboTimer -= dt;
      if(comboTimer <= 0){ combo = 0; updateHUD(); }
    }

    // spawn
    var t = clamp(kills / WIN_KILL, 0, 1);
    var spawnInterval = lerp(1.25, 0.42, t);
    spawnTimer -= dt;
    if(spawnTimer <= 0){
      spawnMeteor();
      spawnTimer = spawnInterval * (0.8 + Math.random()*0.4);
    }

    // bullets
    for(var i=bullets.length-1;i>=0;i--){
      bullets[i].y += bullets[i].vy*dt;
      if(bullets[i].y < -20) bullets.splice(i,1);
    }

    // meteors movement + ground/ship collision
    for(var i=meteors.length-1;i>=0;i--){
      var m = meteors[i];
      m.y += m.vy*dt;
      m.x += m.vx*dt;
      m.rot += m.rotSpeed*dt;
      if(m.x < m.r){ m.x = m.r; m.vx *= -1; }
      if(m.x > W-m.r){ m.x = W-m.r; m.vx *= -1; }

      if(m.y - m.r > H){
        meteors.splice(i,1);
        combo = 0; comboTimer = 0;
        loseLife();
        continue;
      }
      if(invulnT <= 0){
        var dx = m.x-ship.x, dy = m.y-ship.y;
        if(dx*dx+dy*dy < (m.r + ship.w*0.4)*(m.r + ship.w*0.4)){
          meteors.splice(i,1);
          spawnParticles(m.x,m.y,18,[255,190,92],140,0.5);
          triggerShake(10);
          combo = 0; comboTimer = 0;
          loseLife();
        }
      }
    }

    // bullet-meteor hits
    for(var i=meteors.length-1;i>=0;i--){
      var m = meteors[i];
      for(var j=bullets.length-1;j>=0;j--){
        var b = bullets[j];
        var dx = m.x-b.x, dy = m.y-b.y;
        if(dx*dx+dy*dy < (m.r+4)*(m.r+4)){
          bullets.splice(j,1);
          m.hp--;
          spawnParticles(b.x,b.y,6,[255,190,92],90,0.3);
          if(m.hp <= 0){
            // fragment large meteors
            if(!m.split && m.r > 28){
              var childR = m.r * 0.52;
              spawnMeteor(m.x - 10, m.y, childR, m.vy*0.9, -35 - Math.random()*20, true);
              spawnMeteor(m.x + 10, m.y, childR, m.vy*0.9,  35 + Math.random()*20, true);
            }
            meteors.splice(i,1);
            spawnParticles(m.x,m.y,24,[255,190,92],160,0.55);

            combo++;
            comboTimer = COMBO_WINDOW;
            if(combo > maxCombo) maxCombo = combo;
            kills++;
            var points = Math.max(1, combo);
            score += points;
            spawnScorePopup(m.x, m.y, points, combo);

            if(combo >= 3 && !reduceMotion) flashAlpha = 0.10;
            if(combo >= 5 && !reduceMotion) flashAlpha = 0.18;

            var newWave = getWave();
            if(newWave > currentWave){
              currentWave = newWave;
              showWaveAnnounce(newWave);
            }
            updateHUD();
            if(kills >= WIN_KILL) win();
          }
          break;
        }
      }
    }

    // particles
    for(var i=particles.length-1;i>=0;i--){
      var p = particles[i];
      p.t += dt;
      if(p.t > p.life){ particles.splice(i,1); continue; }
      p.x += p.vx*dt; p.y += p.vy*dt;
      p.vx *= 0.94; p.vy *= 0.94;
    }

    // score popups
    for(var i=scorePopups.length-1;i>=0;i--){
      scorePopups[i].t += dt;
      if(scorePopups[i].t > scorePopups[i].life) scorePopups.splice(i,1);
    }

    // trail
    for(var i=trail.length-1;i>=0;i--){
      var p = trail[i];
      p.t += dt;
      if(p.t > p.life){ trail.splice(i,1); continue; }
      p.x += p.vx*dt; p.y += p.vy*dt;
    }

    // stars
    for(var i=0;i<stars.length;i++){
      var s = stars[i];
      s.y += s.speed*dt;
      if(s.y > H+10){ s.y = -10; s.x = Math.random()*W; }
      if(s.x > W+10) s.x = 0;
    }

    if(shakeT>0){ shakeT -= dt; if(shakeT<=0) shakeMag=0; }
    if(invulnT>0) invulnT -= dt;
    if(flashAlpha > 0) flashAlpha = Math.max(0, flashAlpha - dt*0.8);
  }

  function loseLife(){
    lives--;
    invulnT = 1.0;
    triggerShake(6);
    updateHUD();
    if(lives <= 0) lose();
  }

  function saveHigh(){
    if(score > highScore){
      highScore = score;
      try{ localStorage.setItem('ember-line-high', String(highScore)); }catch(e){}
    }
  }

  function win(){
    state = 'win';
    saveHigh();
    document.getElementById('win-score').textContent = score;
    document.getElementById('win-time').textContent = Math.round(elapsed) + 's';
    document.getElementById('win-lives').textContent = lives;
    var wc = document.getElementById('win-combo');
    if(wc) wc.textContent = maxCombo > 1 ? 'x' + maxCombo : '--';
    updateHUD();
    showOverlay('win');
  }
  function lose(){
    state = 'lose';
    saveHigh();
    document.getElementById('lose-score').textContent = score;
    document.getElementById('lose-wave').textContent = waveVal.textContent;
    updateHUD();
    showOverlay('lose');
  }

  // ---------- render ----------
  function drawStars(){
    ctx.save();
    for(var i=0;i<stars.length;i++){
      var s = stars[i];
      ctx.globalAlpha = s.a;
      ctx.fillStyle = '#cfe0ff';
      ctx.beginPath();
      ctx.arc(s.x % W, s.y % H, s.r, 0, Math.PI*2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawTrail(){
    ctx.save();
    for(var i=0;i<trail.length;i++){
      var p = trail[i];
      var a = 1 - p.t/p.life;
      ctx.globalAlpha = a * 0.55;
      var lum = 45 + 25*a;
      ctx.fillStyle = 'hsl(' + lerp(15,30,a) + ',95%,' + lum + '%)';
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r * a, 0, Math.PI*2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawShip(){
    ctx.save();
    ctx.translate(ship.x, ship.y);
    if(invulnT>0 && Math.floor(invulnT*14)%2===0) ctx.globalAlpha = 0.35;
    ctx.shadowColor = '#4fe0d0';
    ctx.shadowBlur = 16;
    ctx.fillStyle = '#9dfff0';
    ctx.beginPath();
    ctx.moveTo(0, -ship.h*0.6);
    ctx.lineTo(ship.w*0.5, ship.h*0.5);
    ctx.lineTo(0, ship.h*0.28);
    ctx.lineTo(-ship.w*0.5, ship.h*0.5);
    ctx.closePath();
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#ffbe5c';
    var flick = 0.6 + Math.random()*0.4;
    ctx.beginPath();
    ctx.moveTo(-ship.w*0.16, ship.h*0.42);
    ctx.lineTo(ship.w*0.16, ship.h*0.42);
    ctx.lineTo(0, ship.h*(0.42+0.5*flick));
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawBullets(){
    ctx.save();
    for(var i=0;i<bullets.length;i++){
      var b = bullets[i];
      ctx.globalAlpha = 0.22;
      ctx.fillStyle = '#4fe0d0';
      ctx.fillRect(b.x-1.5, b.y, 3, 18);
      ctx.globalAlpha = 1;
      ctx.shadowColor = '#4fe0d0';
      ctx.shadowBlur = 10;
      ctx.fillStyle = '#9dfff0';
      ctx.fillRect(b.x-2, b.y-9, 4, 14);
      ctx.shadowBlur = 0;
    }
    ctx.restore();
  }

  function drawMeteors(){
    ctx.save();
    for(var i=0;i<meteors.length;i++){
      var m = meteors[i];
      ctx.save();
      ctx.translate(m.x, m.y);
      ctx.rotate(m.rot);
      var grad = ctx.createRadialGradient(-m.r*0.3,-m.r*0.3,m.r*0.1, 0,0,m.r);
      grad.addColorStop(0, 'hsl('+m.hue+', 90%, 68%)');
      grad.addColorStop(0.55, 'hsl('+(m.hue-4)+', 85%, 46%)');
      grad.addColorStop(1, 'hsl('+(m.hue-8)+', 70%, 22%)');
      ctx.fillStyle = grad;
      ctx.shadowColor = 'hsl('+m.hue+',90%,55%)';
      ctx.shadowBlur = 18;
      ctx.beginPath();
      var spikes = 7;
      for(var k=0;k<spikes;k++){
        var a = (k/spikes)*Math.PI*2;
        var rr = m.r * (0.82 + 0.18*Math.sin(k*2.1+m.x));
        if(k===0) ctx.moveTo(Math.cos(a)*rr, Math.sin(a)*rr);
        else ctx.lineTo(Math.cos(a)*rr, Math.sin(a)*rr);
      }
      ctx.closePath();
      ctx.fill();
      // reentry trail for fast meteors
      if(m.vy > 120){
        ctx.shadowBlur = 0;
        ctx.globalAlpha = 0.22;
        ctx.fillStyle = 'hsl('+m.hue+',80%,50%)';
        ctx.beginPath();
        ctx.moveTo(-m.r*0.25, -m.r);
        ctx.lineTo(m.r*0.25, -m.r);
        ctx.lineTo(0, -m.r - m.vy*0.12);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }
    ctx.restore();
  }

  function drawParticles(){
    ctx.save();
    for(var i=0;i<particles.length;i++){
      var p = particles[i];
      var a = 1 - p.t/p.life;
      ctx.globalAlpha = Math.max(0,a);
      ctx.fillStyle = 'rgb('+p.cr+','+p.cg+','+p.cb+')';
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size*(0.5+a*0.5), 0, Math.PI*2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawScorePopups(){
    if(!scorePopups.length) return;
    ctx.save();
    ctx.textAlign = 'center';
    for(var i=0;i<scorePopups.length;i++){
      var p = scorePopups[i];
      var a = 1 - p.t/p.life;
      ctx.globalAlpha = a;
      ctx.font = (p.big ? 'bold 18px' : '13px') + " 'Arial Narrow', Arial, sans-serif";
      ctx.fillStyle = p.big ? '#ff4d6d' : '#ffbe5c';
      if(p.big){ ctx.shadowColor = '#ff4d6d'; ctx.shadowBlur = 12; }
      ctx.fillText(p.text, p.x, p.y - p.t*60);
      ctx.shadowBlur = 0;
    }
    ctx.restore();
  }

  function drawGroundLine(){
    ctx.save();
    var grad = ctx.createLinearGradient(0,H-6,0,H);
    grad.addColorStop(0, 'rgba(255,106,53,0)');
    grad.addColorStop(1, 'rgba(255,106,53,0.5)');
    ctx.fillStyle = grad;
    ctx.fillRect(0,H-6,W,6);
    if(lives <= 2 && lives > 0){
      var pulse = 0.12 + 0.10*Math.sin(elapsed*4);
      ctx.fillStyle = 'rgba(255,77,109,'+pulse+')';
      ctx.fillRect(0,H-8,W,8);
    }
    ctx.restore();
  }

  function render(){
    ctx.clearRect(0,0,W,H);
    ctx.save();
    if(shakeT > 0){
      var mag = shakeMag * (shakeT/0.35);
      ctx.translate((Math.random()-0.5)*mag, (Math.random()-0.5)*mag);
    }
    drawStars();
    drawGroundLine();
    drawTrail();
    drawMeteors();
    drawBullets();
    drawParticles();
    drawScorePopups();
    drawShip();
    // screen flash
    if(flashAlpha > 0.005){
      ctx.globalAlpha = flashAlpha;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0,0,W,H);
    }
    ctx.restore();
  }

  function frame(ts){
    if(!lastTime) lastTime = ts;
    var dt = (ts - lastTime)/1000;
    lastTime = ts;
    dt = Math.min(dt, 0.05);
    if(state === 'playing') update(dt);
    render();
    requestAnimationFrame(frame);
  }

  ship.x = W/2; ship.y = H-64;
  updateHUD();
  requestAnimationFrame(frame);
})();
