// Custom Renderer for Neon Visuals, Glowing Canvas, and Particle Effects

// Definition of Neon Tiers
const SHAPE_TIERS = [
    { tier: 0, radius: 16, color: '#00f3ff', glow: '#00f3ff', symbol: 'circle', score: 2, name: 'Cyan Orb' },
    { tier: 1, radius: 24, color: '#ff007f', glow: '#ff007f', symbol: 'triangle', score: 4, name: 'Magenta Delta' },
    { tier: 2, radius: 32, color: '#ffea00', glow: '#ffea00', symbol: 'square', score: 8, name: 'Yellow Cube' },
    { tier: 3, radius: 40, color: '#39ff14', glow: '#39ff14', symbol: 'cross', score: 16, name: 'Green Cross' },
    { tier: 4, radius: 48, color: '#ff5f1f', glow: '#ff5f1f', symbol: 'star-5', score: 32, name: 'Orange Star' },
    { tier: 5, radius: 58, color: '#b026ff', glow: '#b026ff', symbol: 'diamond', score: 64, name: 'Purple Gem' },
    { tier: 6, radius: 68, color: '#ff3131', glow: '#ff3131', symbol: 'hexagon', score: 128, name: 'Red Hex' },
    { tier: 7, radius: 78, color: '#e0115f', glow: '#e0115f', symbol: 'star-4', score: 256, name: 'Ruby Flare' },
    { tier: 8, radius: 90, color: '#1f51ff', glow: '#1f51ff', symbol: 'concentric', score: 512, name: 'Blue Ring' },
    { tier: 9, radius: 104, color: '#ccff00', glow: '#ccff00', symbol: 'ring-split', score: 1024, name: 'Lime Halo' },
    { tier: 10, radius: 120, color: '#ffffff', glow: '#ffffff', symbol: 'infinity', score: 2048, name: 'Cosmic Singularity' }
];

let particles = [];
let levelUpBannerTime = 0;
let ultimateComboBannerTime = 0;
let comboPopups = [];
let screenShakeTime = 0;
let screenShakeIntensity = 0;
let isPanicModeActive = false;
let screenFlashAlpha = 0;

function triggerLevelUpVisual() {
    levelUpBannerTime = 2.0; // 2 seconds duration
}

function triggerUltimateComboVisual() {
    ultimateComboBannerTime = 2.0; // 2 seconds duration
}

function triggerScreenShake(durationMs, intensity) {
    screenShakeTime = durationMs;
    screenShakeIntensity = intensity;
    
    // Add physical canvas shaking to the DOM element for high-intensity actions
    if (intensity >= 5) {
        const canvas = document.getElementById('gameCanvas');
        if (canvas) {
            canvas.classList.remove('juice-shake');
            void canvas.offsetWidth; // Force layout recalculation to restart CSS keyframe animation
            canvas.classList.add('juice-shake');
            setTimeout(() => {
                canvas.classList.remove('juice-shake');
            }, Math.min(durationMs, 500));
        }
    }
}

function triggerScreenFlash() {
    screenFlashAlpha = 1.0;
}

function spawnComboPopup(x, y, text, color = '#ffea00') {
    comboPopups.push({
        x: x,
        y: y - 10,
        text: text,
        alpha: 1.0,
        vy: -1.2,
        color: color
    });
}

// Create Merge Particle Burst
function spawnMergeParticles(x, y, color, count = 20, isPixel = false) {
    // 10x particle multiplier for a massive visual upgrade!
    const particleMultiplier = 10;
    const finalCount = count * particleMultiplier;
    
    for (let i = 0; i < finalCount; i++) {
        const angle = Math.random() * Math.PI * 2;
        // Wuchtiges Wegspritzen: speed multiplied by 1.5x for high force
        const speed = (isPixel ? (5 + Math.random() * 12) : (4 + Math.random() * 10)) * 1.5;
        const shapes = ['dot', 'star', 'line'];
        const pShape = shapes[Math.floor(Math.random() * shapes.length)];
        
        particles.push({
            x: x,
            y: y,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            size: isPixel ? (3 + Math.random() * 5) : (2 + Math.random() * 4),
            color: color,
            alpha: 1.0,
            decay: isPixel ? (0.015 + Math.random() * 0.02) : (0.01 + Math.random() * 0.02),
            trail: [],
            isPixel: isPixel,
            shape: pShape,
            rot: Math.random() * Math.PI,
            rotSpeed: (Math.random() - 0.5) * 0.4
        });
    }
}

// Update particle animations
function updateParticles() {
    for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        
        p.trail.push({ x: p.x, y: p.y });
        if (p.trail.length > 5) p.trail.shift();
        
        p.x += p.vx;
        p.y += p.vy;
        p.vy += p.isPixel ? 0.05 : 0.08; // less gravity on pixels
        if (p.isPixel) {
            p.rot += p.rotSpeed;
            p.vx *= 0.97;
            p.vy *= 0.97;
        }
        p.alpha -= p.decay;
        p.size = Math.max(0.1, p.size - p.decay * 3); // shrinking size/radius over time
        
        if (p.alpha <= 0 || p.size <= 0.1) {
            particles.splice(i, 1);
        }
    }
}

// Draw a single geometric symbol inside a circle
function drawSymbol(ctx, x, y, size, type, color, angle = 0) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.strokeStyle = color;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    
    ctx.beginPath();
    
    switch (type) {
        case 'circle':
            ctx.arc(0, 0, size * 0.4, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            break;
            
        case 'triangle':
            ctx.moveTo(0, -size * 0.5);
            ctx.lineTo(size * 0.45, size * 0.3);
            ctx.lineTo(-size * 0.45, size * 0.3);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
            break;
            
        case 'square':
            ctx.rect(-size * 0.35, -size * 0.35, size * 0.7, size * 0.7);
            ctx.fill();
            ctx.stroke();
            break;
            
        case 'cross':
            ctx.moveTo(-size * 0.4, 0);
            ctx.lineTo(size * 0.4, 0);
            ctx.moveTo(0, -size * 0.4);
            ctx.lineTo(0, size * 0.4);
            ctx.stroke();
            break;
            
        case 'star-5':
            for (let i = 0; i < 5; i++) {
                const angleOuter = (i * 2 * Math.PI / 5) - Math.PI / 2;
                const angleInner = ((i * 2 + 1) * Math.PI / 5) - Math.PI / 2;
                ctx.lineTo(Math.cos(angleOuter) * size * 0.5, Math.sin(angleOuter) * size * 0.5);
                ctx.lineTo(Math.cos(angleInner) * size * 0.22, Math.sin(angleInner) * size * 0.22);
            }
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
            break;
            
        case 'diamond':
            ctx.moveTo(0, -size * 0.5);
            ctx.lineTo(size * 0.35, 0);
            ctx.lineTo(0, size * 0.5);
            ctx.lineTo(-size * 0.35, 0);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
            break;
            
        case 'hexagon':
            for (let i = 0; i < 6; i++) {
                const a = i * Math.PI / 3;
                ctx.lineTo(Math.cos(a) * size * 0.45, Math.sin(a) * size * 0.45);
            }
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
            break;
            
        case 'star-4':
            for (let i = 0; i < 4; i++) {
                const angleOuter = (i * Math.PI / 2) - Math.PI / 2;
                const angleInner = (i * Math.PI / 2 + Math.PI / 4) - Math.PI / 2;
                ctx.lineTo(Math.cos(angleOuter) * size * 0.5, Math.sin(angleOuter) * size * 0.5);
                ctx.lineTo(Math.cos(angleInner) * size * 0.15, Math.sin(angleInner) * size * 0.15);
            }
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
            break;
            
        case 'concentric':
            ctx.arc(0, 0, size * 0.45, 0, Math.PI * 2);
            ctx.stroke();
            ctx.beginPath();
            ctx.arc(0, 0, size * 0.2, 0, Math.PI * 2);
            ctx.stroke();
            break;
            
        case 'ring-split':
            ctx.arc(0, 0, size * 0.45, 0, Math.PI * 2);
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(-size * 0.45, 0);
            ctx.lineTo(size * 0.45, 0);
            ctx.stroke();
            break;
            
        case 'infinity':
            // Draw dual loops for infinity symbol
            const offset = size * 0.22;
            const radius = size * 0.22;
            ctx.beginPath();
            ctx.arc(-offset, 0, radius, -Math.PI / 6, 7 * Math.PI / 6, false);
            ctx.arc(offset, 0, radius, 5 * Math.PI / 6, 13 * Math.PI / 6, false);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
            break;
    }
    
    ctx.restore();
}

function drawGame(ctx, width, height, bodies, activeShape, dropX, warningLineY, isWarningActive, warningFlashTime, dtSeconds = 0.016) {
    // Clear screen with custom background gradient (to enhance retro feel)
    ctx.fillStyle = '#050508';
    ctx.fillRect(0, 0, width, height);
    
    // Draw background grid lines (retro synth grid)
    if (!window.isBlackoutActive) {
        ctx.strokeStyle = 'rgba(255,255,255,0.015)';
        ctx.lineWidth = 1;
        for (let x = 0; x < width; x += 30) {
            ctx.beginPath();
            ctx.moveTo(x, 0);
            ctx.lineTo(x, height);
            ctx.stroke();
        }
        for (let y = 0; y < height; y += 30) {
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.lineTo(width, y);
            ctx.stroke();
        }
    }

    // Save context for Screen Shake
    ctx.save();
    if (screenShakeTime > 0) {
        screenShakeTime -= dtSeconds * 1000;
        const dx = (Math.random() - 0.5) * screenShakeIntensity;
        const dy = (Math.random() - 0.5) * screenShakeIntensity;
        ctx.translate(dx, dy);
    }

    // Draw Panic Vignette
    if (isPanicModeActive && !window.isBlackoutActive) {
        ctx.save();
        const pulse = 0.5 + Math.sin(Date.now() * 0.012) * 0.3;
        const grad = ctx.createRadialGradient(width/2, height/2, width/3, width/2, height/2, width * 0.8);
        grad.addColorStop(0, 'rgba(0,0,0,0)');
        grad.addColorStop(1, `rgba(255, 0, 0, ${0.35 * pulse})`);
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, width, height);
        ctx.restore();
    }

    // 1. Draw Drop Guide Line if there's an active shape
    if (activeShape && !window.isBlackoutActive) {
        ctx.save();
        ctx.strokeStyle = activeShape.isAtombombe ? 'rgba(255, 234, 0, 0.45)' : (activeShape.isBomb ? 'rgba(255, 49, 49, 0.3)' : 'rgba(0, 243, 255, 0.15)');
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 6]);
        ctx.beginPath();
        ctx.moveTo(dropX, activeShape.y);
        ctx.lineTo(dropX, height);
        ctx.stroke();
        ctx.restore();
    }

    // 2. Draw warning boundary line
    if (!window.isBlackoutActive) {
        ctx.save();
        let warningOpacity = 0.2;
        let warningLineWidth = 2;
        
        if (isPanicModeActive) {
            const t = Date.now() * 0.006;
            const pulse = Math.pow(Math.max(0, Math.sin(t)), 4) + Math.pow(Math.max(0, Math.sin(t - 0.45)), 4) * 0.5;
            warningOpacity = 0.35 + pulse * 0.65;
            warningLineWidth = 2.0 + pulse * 3.5;
        } else if (isWarningActive) {
            warningOpacity = 0.4 + Math.sin(warningFlashTime * 15) * 0.4;
        }
        
        ctx.strokeStyle = `rgba(255, 0, 127, ${warningOpacity})`;
        ctx.lineWidth = warningLineWidth;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(0, warningLineY);
        ctx.lineTo(width, warningLineY);
        ctx.stroke();
        
        // Draw text overlay if danger or panic is active
        if (isWarningActive || isPanicModeActive) {
            ctx.fillStyle = `rgba(255, 0, 127, ${warningOpacity})`;
            ctx.font = 'bold 11px Orbitron';
            ctx.fillText(isPanicModeActive ? 'PANIC MODE' : 'DANGER ZONE', 15, warningLineY - 8);
        }
        ctx.restore();
    }

    // 3. Draw Game Container Borders
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.lineWidth = 8;
    ctx.beginPath();
    // left wall, right wall, bottom wall
    ctx.moveTo(4, 0);
    ctx.lineTo(4, height - 4);
    ctx.lineTo(width - 4, height - 4);
    ctx.lineTo(width - 4, 0);
    ctx.stroke();
    ctx.restore();

    // 4. Draw physics shape bodies
    bodies.forEach(body => {
        if (body.isAtombombe) {
            const { x, y } = body.position;
            ctx.save();
            ctx.translate(x, y);
            ctx.rotate(body.angle);
            
            const pulse = 1.0 + Math.sin(Date.now() * 0.015) * 0.12;
            ctx.shadowBlur = 18 * pulse;
            ctx.shadowColor = '#ffea00'; // Neon yellow
            
            // Black fill
            ctx.fillStyle = '#050508';
            ctx.beginPath();
            ctx.arc(0, 0, body.circleRadius, 0, Math.PI * 2);
            ctx.fill();
            
            // Neon yellow stroke
            ctx.strokeStyle = '#ffea00';
            ctx.lineWidth = 4;
            ctx.beginPath();
            ctx.arc(0, 0, body.circleRadius - 2, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
            
            // Nuclear symbol
            drawNuclearSymbol(ctx, x, y, body.circleRadius, '#ffea00', body.angle);
        } else if (body.isBomb) {
            const { x, y } = body.position;
            const r = body.circleRadius;
            
            ctx.save();
            ctx.translate(x, y);
            ctx.rotate(body.angle);
            
            const pulse = 1.0 + Math.sin(Date.now() * 0.012) * 0.12;
            
            // Draw curved fuse
            ctx.beginPath();
            ctx.strokeStyle = '#a0522d'; // brown fuse wire
            ctx.lineWidth = 3;
            ctx.moveTo(0, -r);
            ctx.quadraticCurveTo(r * 0.4, -r * 1.4, r * 0.8, -r * 1.3);
            ctx.stroke();
            
            // Get rotating HSL values
            const hue = (Date.now() * 0.15) % 360;
            const rainbowColor = `hsl(${hue}, 100%, 55%)`;
            const rainbowBgColor = `hsla(${hue}, 100%, 55%, 0.15)`;
            
            // Draw bomb cap
            ctx.fillStyle = '#111';
            ctx.strokeStyle = rainbowColor;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.rect(-r * 0.25, -r - 4, r * 0.5, 5);
            ctx.fill();
            ctx.stroke();
            
            // Draw main bomb body
            ctx.shadowBlur = 18 * pulse;
            ctx.shadowColor = rainbowColor;
            ctx.fillStyle = rainbowBgColor;
            ctx.strokeStyle = rainbowColor;
            ctx.lineWidth = 4;
            ctx.beginPath();
            ctx.arc(0, 0, r, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            
            // Draw bomb symbol/emoji inside bomb
            ctx.fillStyle = '#ffffff';
            ctx.font = `bold ${r * 0.9}px Orbitron`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('💣', 0, 0);
            
            ctx.restore();
            
            // Spawn sparking particles from fuse end in global space
            const cos = Math.cos(body.angle);
            const sin = Math.sin(body.angle);
            const fuseX = x + (r * 0.8 * cos - (-r * 1.3) * sin);
            const fuseY = y + (r * 0.8 * sin + (-r * 1.3) * cos);
            
            if (Math.random() < 0.6) {
                particles.push({
                    x: fuseX,
                    y: fuseY,
                    vx: (Math.random() - 0.5) * 3,
                    vy: (Math.random() - 0.5) * 3 - 1,
                    size: 2 + Math.random() * 3,
                    color: rainbowColor,
                    alpha: 1.0,
                    decay: 0.08 + Math.random() * 0.08,
                    trail: [],
                    isPixel: true,
                    rot: Math.random() * Math.PI,
                    rotSpeed: (Math.random() - 0.5) * 0.3
                });
            }
        } else if (body.isSlowMo) {
            const { x, y } = body.position;
            const r = body.circleRadius;
            
            ctx.save();
            ctx.translate(x, y);
            ctx.rotate(body.angle);
            
            const pulse = 1.0 + Math.sin(Date.now() * 0.012) * 0.1;
            ctx.shadowBlur = 12 * pulse;
            ctx.shadowColor = '#00a2ff';
            ctx.fillStyle = 'rgba(0, 162, 255, 0.12)';
            ctx.strokeStyle = '#00a2ff';
            ctx.lineWidth = 4;
            
            ctx.beginPath();
            ctx.arc(0, 0, r, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            
            ctx.restore();
            
            drawHourglass(ctx, x, y, r, '#00a2ff', body.angle);
            
            if (Math.random() < 0.2) {
                particles.push({
                    x: x + (Math.random() - 0.5) * r,
                    y: y + (Math.random() - 0.5) * r,
                    vx: (Math.random() - 0.5) * 1.5,
                    vy: (Math.random() - 0.5) * 1.5 - 0.5,
                    size: 1.5 + Math.random() * 2,
                    color: '#00f3ff',
                    alpha: 0.8,
                    decay: 0.05 + Math.random() * 0.05,
                    trail: [],
                    isPixel: true,
                    rot: Math.random() * Math.PI,
                    rotSpeed: (Math.random() - 0.5) * 0.2
                });
            }
        } else if (body.isStar) {
            const { x, y } = body.position;
            const r = body.circleRadius;
            
            ctx.save();
            ctx.translate(x, y);
            ctx.rotate(body.angle);
            
            const pulse = 1.0 + Math.sin(Date.now() * 0.01) * 0.12;
            ctx.shadowBlur = 15 * pulse;
            ctx.shadowColor = '#ffea00';
            ctx.fillStyle = 'rgba(255, 234, 0, 0.12)';
            ctx.strokeStyle = '#ffea00';
            ctx.lineWidth = 4;
            
            ctx.beginPath();
            ctx.arc(0, 0, r, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            
            ctx.restore();
            
            drawStarSymbol(ctx, x, y, r, '#ffea00', body.angle);
            
            if (Math.random() < 0.2) {
                particles.push({
                    x: x + (Math.random() - 0.5) * r,
                    y: y + (Math.random() - 0.5) * r,
                    vx: (Math.random() - 0.5) * 1.5,
                    vy: (Math.random() - 0.5) * 1.5 - 0.5,
                    size: 1.5 + Math.random() * 2,
                    color: '#ffea00',
                    alpha: 0.8,
                    decay: 0.05 + Math.random() * 0.05,
                    trail: [],
                    isPixel: true,
                    rot: Math.random() * Math.PI,
                    rotSpeed: (Math.random() - 0.5) * 0.2
                });
            }
        } else if (body.isLaserBarrier) {
            const { x, y } = body.position;
            const w = width / 3;
            const h = 12;
            
            ctx.save();
            ctx.translate(x, y);
            ctx.rotate(body.angle);
            
            const pulse = 1.0 + Math.sin(Date.now() * 0.015) * 0.15;
            ctx.shadowBlur = 20 * pulse;
            ctx.shadowColor = '#ff3131';
            ctx.fillStyle = 'rgba(255, 49, 49, 0.2)';
            ctx.strokeStyle = '#ff3131';
            ctx.lineWidth = 3.5;
            
            ctx.beginPath();
            ctx.rect(-w / 2, -h / 2, w, h);
            ctx.fill();
            ctx.stroke();
            
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(-w / 2 + 5, 0);
            ctx.lineTo(w / 2 - 5, 0);
            ctx.stroke();
            
            ctx.restore();
        } else if (body.gameType === 'shape') {
            const { x, y } = body.position;
            const tierData = SHAPE_TIERS[body.tier];
            if (!tierData) return;
            
            ctx.save();
            ctx.translate(x, y);
            
            // Set dynamic glowing neon parameters
            ctx.shadowBlur = 12 + (body.tier * 1.5);
            ctx.shadowColor = tierData.glow;
            
            // Neon outer circle fill (semi-transparent)
            ctx.fillStyle = `rgba(${hexToRgb(tierData.color)}, 0.04)`;
            ctx.beginPath();
            ctx.arc(0, 0, body.circleRadius, 0, Math.PI * 2);
            ctx.fill();
            
            // Neon outer circle stroke
            ctx.strokeStyle = tierData.color;
            ctx.lineWidth = 3.5;
            ctx.beginPath();
            ctx.arc(0, 0, body.circleRadius - 1.5, 0, Math.PI * 2);
            ctx.stroke();
            
            ctx.restore(); // Clear shadow blur for inner drawing, ensuring performance
            
            // Draw inner geometrical symbol rotated with physics body angle
            drawSymbol(ctx, x, y, body.circleRadius, tierData.symbol, tierData.color, body.angle);
        }
    });

    // 5. Draw Active Shape at the top (before release)
    if (activeShape) {
        if (activeShape.isAtombombe) {
            ctx.save();
            ctx.translate(dropX, activeShape.y);
            const pulse = 1.0 + Math.sin(Date.now() * 0.015) * 0.1;
            ctx.shadowBlur = 15 * pulse;
            ctx.shadowColor = '#ffea00';
            
            ctx.fillStyle = '#050508';
            ctx.beginPath();
            ctx.arc(0, 0, activeShape.radius, 0, Math.PI * 2);
            ctx.fill();
            
            ctx.strokeStyle = '#ffea00';
            ctx.lineWidth = 3.5;
            ctx.beginPath();
            ctx.arc(0, 0, activeShape.radius - 1.5, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
            
            drawNuclearSymbol(ctx, dropX, activeShape.y, activeShape.radius, '#ffea00', 0);
        } else if (activeShape.isBomb) {
            ctx.save();
            ctx.translate(dropX, activeShape.y);
            const r = activeShape.radius;
            const pulse = 1.0 + Math.sin(Date.now() * 0.012) * 0.12;
            const hue = (Date.now() * 0.15) % 360;
            const rainbowColor = `hsl(${hue}, 100%, 55%)`;
            const rainbowBgColor = `hsla(${hue}, 100%, 55%, 0.15)`;
            
            // Draw curved fuse
            ctx.beginPath();
            ctx.strokeStyle = '#a0522d';
            ctx.lineWidth = 3;
            ctx.moveTo(0, -r);
            ctx.quadraticCurveTo(r * 0.4, -r * 1.4, r * 0.8, -r * 1.3);
            ctx.stroke();
            
            // Draw bomb cap
            ctx.fillStyle = '#111';
            ctx.strokeStyle = rainbowColor;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.rect(-r * 0.25, -r - 4, r * 0.5, 5);
            ctx.fill();
            ctx.stroke();
            
            // Draw main bomb body
            ctx.shadowBlur = 14 * pulse;
            ctx.shadowColor = rainbowColor;
            ctx.fillStyle = rainbowBgColor;
            ctx.strokeStyle = rainbowColor;
            ctx.lineWidth = 4;
            ctx.beginPath();
            ctx.arc(0, 0, r, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            
            // Draw icon inside
            ctx.fillStyle = '#ffffff';
            ctx.font = `bold ${r * 0.9}px Orbitron`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('💣', 0, 0);
            
            ctx.restore();
            
            // Spawn sparks
            const fuseX = dropX + r * 0.8;
            const fuseY = activeShape.y - r * 1.3;
            if (Math.random() < 0.6) {
                particles.push({
                    x: fuseX,
                    y: fuseY,
                    vx: (Math.random() - 0.5) * 3,
                    vy: (Math.random() - 0.5) * 3 - 1,
                    size: 2 + Math.random() * 3,
                    color: rainbowColor,
                    alpha: 1.0,
                    decay: 0.08 + Math.random() * 0.08,
                    trail: [],
                    isPixel: true,
                    rot: Math.random() * Math.PI,
                    rotSpeed: (Math.random() - 0.5) * 0.3
                });
            }
        } else if (activeShape.isSlowMo) {
            ctx.save();
            ctx.translate(dropX, activeShape.y);
            const r = activeShape.radius;
            const pulse = 1.0 + Math.sin(Date.now() * 0.012) * 0.1;
            
            ctx.shadowBlur = 12 * pulse;
            ctx.shadowColor = '#00a2ff';
            ctx.fillStyle = 'rgba(0, 162, 255, 0.12)';
            ctx.strokeStyle = '#00a2ff';
            ctx.lineWidth = 3.5;
            
            ctx.beginPath();
            ctx.arc(0, 0, r, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            
            ctx.restore();
            
            drawHourglass(ctx, dropX, activeShape.y, r, '#00a2ff', 0);
            
            // Emit sand sparks
            if (Math.random() < 0.3) {
                particles.push({
                    x: dropX + (Math.random() - 0.5) * r,
                    y: activeShape.y + (Math.random() - 0.5) * r,
                    vx: (Math.random() - 0.5) * 1.5,
                    vy: (Math.random() - 0.5) * 1.5 - 0.5,
                    size: 1.5 + Math.random() * 2,
                    color: '#00f3ff',
                    alpha: 0.8,
                    decay: 0.05 + Math.random() * 0.05,
                    trail: [],
                    isPixel: true,
                    rot: Math.random() * Math.PI,
                    rotSpeed: (Math.random() - 0.5) * 0.2
                });
            }
        } else if (activeShape.isStar) {
            ctx.save();
            ctx.translate(dropX, activeShape.y);
            const r = activeShape.radius;
            const pulse = 1.0 + Math.sin(Date.now() * 0.01) * 0.1;
            
            ctx.shadowBlur = 15 * pulse;
            ctx.shadowColor = '#ffea00';
            ctx.fillStyle = 'rgba(255, 234, 0, 0.12)';
            ctx.strokeStyle = '#ffea00';
            ctx.lineWidth = 3.5;
            
            ctx.beginPath();
            ctx.arc(0, 0, r, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            
            ctx.restore();
            
            drawStarSymbol(ctx, dropX, activeShape.y, r, '#ffea00', 0);
            
            // Emit sand/golden sparks
            if (Math.random() < 0.3) {
                particles.push({
                    x: dropX + (Math.random() - 0.5) * r,
                    y: activeShape.y + (Math.random() - 0.5) * r,
                    vx: (Math.random() - 0.5) * 1.5,
                    vy: (Math.random() - 0.5) * 1.5 - 0.5,
                    size: 1.5 + Math.random() * 2,
                    color: '#ffea00',
                    alpha: 0.8,
                    decay: 0.05 + Math.random() * 0.05,
                    trail: [],
                    isPixel: true,
                    rot: Math.random() * Math.PI,
                    rotSpeed: (Math.random() - 0.5) * 0.2
                });
            }
        } else {
            ctx.save();
            ctx.translate(dropX, activeShape.y);
            const activeTier = SHAPE_TIERS[activeShape.tier];
            if (activeTier) {
                ctx.shadowBlur = 10;
                ctx.shadowColor = activeTier.glow;
                
                ctx.fillStyle = `rgba(${hexToRgb(activeTier.color)}, 0.04)`;
                ctx.beginPath();
                ctx.arc(0, 0, activeShape.radius, 0, Math.PI * 2);
                ctx.fill();
                
                ctx.strokeStyle = activeTier.color;
                ctx.lineWidth = 3.5;
                ctx.beginPath();
                ctx.arc(0, 0, activeShape.radius - 1.5, 0, Math.PI * 2);
                ctx.stroke();
                
                ctx.restore();
                
                drawSymbol(ctx, dropX, activeShape.y, activeShape.radius, activeTier.symbol, activeTier.color, 0);
            } else {
                ctx.restore();
            }
        }
    }

    // 6. Draw particle pop effects
    updateParticles();
    particles.forEach(p => {
        ctx.save();
        ctx.globalAlpha = p.alpha;
        ctx.shadowBlur = p.isPixel ? 14 : 8;
        ctx.shadowColor = p.color;
        ctx.fillStyle = p.color;
        ctx.strokeStyle = p.color;
        
        if (p.isPixel) {
            ctx.translate(p.x, p.y);
            ctx.rotate(p.rot);
            ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size);
        } else if (p.shape === 'star') {
            // Draw a tiny 4-pointed neon star
            ctx.translate(p.x, p.y);
            ctx.rotate(p.rot);
            ctx.beginPath();
            ctx.moveTo(0, -p.size * 1.5);
            ctx.lineTo(p.size * 0.4, -p.size * 0.4);
            ctx.lineTo(p.size * 1.5, 0);
            ctx.lineTo(p.size * 0.4, p.size * 0.4);
            ctx.lineTo(0, p.size * 1.5);
            ctx.lineTo(-p.size * 0.4, p.size * 0.4);
            ctx.lineTo(-p.size * 1.5, 0);
            ctx.lineTo(-p.size * 0.4, -p.size * 0.4);
            ctx.closePath();
            ctx.fill();
        } else if (p.shape === 'line') {
            // Draw a streak line particle
            ctx.lineWidth = p.size * 0.7;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(p.x - p.vx * 1.8, p.y - p.vy * 1.8);
            ctx.stroke();
        } else {
            // Draw circular dot (with tail if it has a trail)
            if (p.trail && p.trail.length > 1) {
                ctx.lineWidth = p.size;
                ctx.lineCap = 'round';
                ctx.beginPath();
                ctx.moveTo(p.trail[0].x, p.trail[0].y);
                for (let t = 1; t < p.trail.length; t++) {
                    ctx.lineTo(p.trail[t].x, p.trail[t].y);
                }
                ctx.stroke();
            } else {
                ctx.beginPath();
                ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
                ctx.fill();
            }
        }
        
        ctx.restore();
    });

    // 7. Update and Draw Combo Popups
    for (let i = comboPopups.length - 1; i >= 0; i--) {
        const pop = comboPopups[i];
        pop.y += pop.vy;
        pop.alpha -= dtSeconds * 1.25; // fade out over 0.8s
        if (pop.alpha <= 0) {
            comboPopups.splice(i, 1);
            continue;
        }
        ctx.save();
        ctx.globalAlpha = pop.alpha;
        ctx.shadowBlur = 10;
        ctx.shadowColor = pop.color;
        
        ctx.font = '900 20px Orbitron';
        ctx.textAlign = 'center';
        
        // Draw outline for premium legibility
        ctx.strokeStyle = '#050508';
        ctx.lineWidth = 4.5;
        ctx.strokeText(pop.text, pop.x, pop.y);
        
        ctx.fillStyle = pop.color === '#ffffff' ? '#ffffff' : pop.color;
        ctx.fillText(pop.text, pop.x, pop.y);
        ctx.restore();
    }

    // 8. Draw Level Up Banner
    if (levelUpBannerTime > 0) {
        levelUpBannerTime -= dtSeconds;
        ctx.save();
        ctx.shadowBlur = 25;
        ctx.shadowColor = '#39ff14'; // bright green neon
        ctx.fillStyle = '#ffffff';
        ctx.font = 'black 38px Orbitron';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        
        // pulsing scale effect
        const scale = 1.0 + Math.sin(levelUpBannerTime * 12) * 0.08;
        ctx.translate(width / 2, height / 2 - 80);
        ctx.scale(scale, scale);
        
        ctx.fillText('LEVEL UP!', 0, 0);
        ctx.restore();
    }

    // Restore Screen Shake context
    ctx.restore();

    // 9. Draw Ultimate Combo Banner
    if (ultimateComboBannerTime > 0) {
        ultimateComboBannerTime -= dtSeconds;
        ctx.save();
        ctx.shadowBlur = 25;
        ctx.shadowColor = '#ff007f'; // deep magenta neon
        ctx.fillStyle = '#ffffff';
        ctx.font = 'black 30px Orbitron';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const scale = 1.0 + Math.sin(ultimateComboBannerTime * 14) * 0.08;
        ctx.translate(width / 2, height / 2 - 80);
        ctx.scale(scale, scale);
        ctx.fillText('ULTIMATE COMBO!', 0, 0);
        ctx.restore();
    }

    // Blue Matrix-Vibe Filter for Slow Motion
    if (window.isSlowMoActive) {
        ctx.save();
        ctx.fillStyle = 'rgba(0, 100, 255, 0.08)';
        ctx.fillRect(0, 0, width, height);
        ctx.restore();
    }

    // Gold-Vibe Filter for Triple Score Mode
    if (window.isTripleScoreActive) {
        ctx.save();
        ctx.fillStyle = 'rgba(255, 234, 0, 0.06)';
        ctx.fillRect(0, 0, width, height);
        ctx.restore();
    }

    // 9.5 Draw Event Banners
    if (window.activeEvent && window.activeEvent !== 'none') {
        let drawBanner = true;
        let bannerText = "";
        let bannerColor = "#ff007f";
        
        if (window.activeEvent === 'gravity') {
            bannerText = "GRAVITY SHIFT!";
            bannerColor = '#ff5f1f'; // orange neon
        } else if (window.activeEvent === 'barrier') {
            bannerText = "BARRIER ACTIVE!";
            bannerColor = '#ff3131'; // neon red
        } else if (window.activeEvent === 'blackout') {
            bannerText = "BLACKOUT!";
            bannerColor = '#b026ff'; // neon purple
            if (window.activeEventDuration < 4.0) {
                drawBanner = false;
            }
        }
        
        if (drawBanner) {
            ctx.save();
            const pulse = 1.0 + Math.sin(Date.now() * 0.015) * 0.1;
            ctx.shadowBlur = 20;
            ctx.shadowColor = bannerColor;
            ctx.fillStyle = '#ffffff';
            ctx.font = 'black 32px Orbitron';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.translate(width / 2, height / 2 - 130);
            ctx.scale(pulse, pulse);
            
            // Draw background bar behind text
            ctx.fillStyle = 'rgba(5, 5, 8, 0.85)';
            ctx.strokeStyle = bannerColor;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.rect(-width / 2, -30, width, 60);
            ctx.fill();
            ctx.stroke();
            
            ctx.fillStyle = bannerColor;
            ctx.fillText(bannerText, 0, 0);
            ctx.restore();
        }
    }

    // 10. Draw Screen Flash overlay
    if (screenFlashAlpha > 0) {
        screenFlashAlpha -= dtSeconds * 1.5;
        ctx.save();
        ctx.fillStyle = `rgba(255, 255, 255, ${Math.max(0, screenFlashAlpha)})`;
        ctx.fillRect(0, 0, width, height);
        ctx.restore();
    }
}

// Utility: convert hex to RGB values for transparent fills
function hexToRgb(hex) {
    const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
    return result ? 
        `${parseInt(result[1], 16)}, ${parseInt(result[2], 16)}, ${parseInt(result[3], 16)}` 
        : '255, 255, 255';
}

// Draw the mini preview image in the HUD
function drawNextPreview(canvas, nextTierIndex) {
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    
    const tierData = SHAPE_TIERS[nextTierIndex];
    if (!tierData) return;
    
    const cx = w / 2;
    const cy = h / 2;
    // Scale preview size down to fit box
    const previewRadius = Math.min(tierData.radius, 14);
    
    ctx.save();
    ctx.shadowBlur = 6;
    ctx.shadowColor = tierData.glow;
    
    ctx.strokeStyle = tierData.color;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(cx, cy, previewRadius - 1, 0, Math.PI * 2);
    ctx.stroke();
    
    ctx.restore();
    
    drawSymbol(ctx, cx, cy, previewRadius, tierData.symbol, tierData.color, 0);
}

function drawNextBombPreview(canvas) {
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    
    const cx = w / 2;
    const cy = h / 2;
    const r = 12; // scaled down radius
    
    ctx.save();
    ctx.translate(cx, cy);
    
    const hue = (Date.now() * 0.15) % 360;
    const rainbowColor = `hsl(${hue}, 100%, 55%)`;
    const rainbowBgColor = `hsla(${hue}, 100%, 55%, 0.15)`;
    
    // Draw curved fuse
    ctx.beginPath();
    ctx.strokeStyle = '#a0522d';
    ctx.lineWidth = 2.0;
    ctx.moveTo(0, -r);
    ctx.quadraticCurveTo(r * 0.4, -r * 1.4, r * 0.8, -r * 1.3);
    ctx.stroke();
    
    // Draw bomb cap
    ctx.fillStyle = '#111';
    ctx.strokeStyle = rainbowColor;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.rect(-r * 0.25, -r - 3, r * 0.5, 4);
    ctx.fill();
    ctx.stroke();
    
    // Draw main bomb body
    ctx.shadowBlur = 8;
    ctx.shadowColor = rainbowColor;
    ctx.fillStyle = rainbowBgColor;
    ctx.strokeStyle = rainbowColor;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    
    // Draw emoji/text inside bomb
    ctx.fillStyle = '#ffffff';
    ctx.font = `bold ${r * 0.95}px Orbitron`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('💣', 0, 0);
    
    ctx.restore();
}

function drawNuclearSymbol(ctx, x, y, radius, color, angle) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.fillStyle = color;
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    
    // Central core dot
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.18, 0, Math.PI * 2);
    ctx.fill();
    
    // 3 blades
    const bladeRadius = radius * 0.65;
    const innerRadius = radius * 0.28;
    for (let i = 0; i < 3; i++) {
        const startAngle = i * (Math.PI * 2 / 3) - Math.PI / 6;
        const endAngle = startAngle + (Math.PI / 3);
        ctx.beginPath();
        ctx.arc(0, 0, bladeRadius, startAngle, endAngle);
        ctx.arc(0, 0, innerRadius, endAngle, startAngle, true);
        ctx.closePath();
        ctx.fill();
    }
    ctx.restore();
}

function drawNextAtombombePreview(canvas) {
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    
    const cx = w / 2;
    const cy = h / 2;
    const previewRadius = 14;
    
    ctx.save();
    ctx.shadowBlur = 10;
    ctx.shadowColor = '#ffea00';
    
    ctx.fillStyle = '#050508';
    ctx.beginPath();
    ctx.arc(cx, cy, previewRadius, 0, Math.PI * 2);
    ctx.fill();
    
    ctx.strokeStyle = '#ffea00';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(cx, cy, previewRadius - 1, 0, Math.PI * 2);
    ctx.stroke();
    
    ctx.restore();
    
    drawNuclearSymbol(ctx, cx, cy, previewRadius, '#ffea00', 0);
}

function drawHourglass(ctx, x, y, radius, color, angle) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.strokeStyle = color;
    ctx.fillStyle = 'rgba(0, 162, 255, 0.25)';
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    
    // Top & Bottom bars
    ctx.beginPath();
    ctx.moveTo(-radius * 0.45, -radius * 0.55);
    ctx.lineTo(radius * 0.45, -radius * 0.55);
    ctx.moveTo(-radius * 0.45, radius * 0.55);
    ctx.lineTo(radius * 0.45, radius * 0.55);
    ctx.stroke();
    
    // Glass bulbs
    ctx.beginPath();
    ctx.moveTo(-radius * 0.35, -radius * 0.5);
    ctx.lineTo(radius * 0.35, -radius * 0.5);
    ctx.quadraticCurveTo(radius * 0.05, -radius * 0.1, radius * 0.05, 0);
    ctx.quadraticCurveTo(radius * 0.05, radius * 0.1, radius * 0.35, radius * 0.5);
    ctx.lineTo(-radius * 0.35, radius * 0.5);
    ctx.quadraticCurveTo(-radius * 0.05, radius * 0.1, -radius * 0.05, 0);
    ctx.quadraticCurveTo(-radius * 0.05, -radius * 0.1, -radius * 0.35, -radius * 0.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    
    // Sand inside glass
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    // bottom sand pile
    ctx.moveTo(-radius * 0.2, radius * 0.45);
    ctx.lineTo(radius * 0.2, radius * 0.45);
    ctx.quadraticCurveTo(0, radius * 0.15, -radius * 0.2, radius * 0.45);
    ctx.fill();
    
    // falling sand line
    ctx.beginPath();
    ctx.moveTo(0, -radius * 0.1);
    ctx.lineTo(0, radius * 0.3);
    ctx.lineWidth = 1.5;
    ctx.stroke();
    
    ctx.restore();
}

function drawNextSlowMoPreview(canvas) {
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    
    const cx = w / 2;
    const cy = h / 2;
    const previewRadius = 14;
    
    ctx.save();
    ctx.shadowBlur = 10;
    ctx.shadowColor = '#00a2ff';
    
    ctx.fillStyle = '#050508';
    ctx.beginPath();
    ctx.arc(cx, cy, previewRadius, 0, Math.PI * 2);
    ctx.fill();
    
    ctx.strokeStyle = '#00a2ff';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(cx, cy, previewRadius - 1, 0, Math.PI * 2);
    ctx.stroke();
    
    ctx.restore();
    
    drawHourglass(ctx, cx, cy, previewRadius, '#00a2ff', 0);
}

function drawStarSymbol(ctx, x, y, radius, color, angle) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.strokeStyle = color;
    ctx.fillStyle = 'rgba(255, 234, 0, 0.25)';
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    
    ctx.beginPath();
    for (let i = 0; i < 5; i++) {
        const angleOuter = (i * 2 * Math.PI / 5) - Math.PI / 2;
        const angleInner = ((i * 2 + 1) * Math.PI / 5) - Math.PI / 2;
        ctx.lineTo(Math.cos(angleOuter) * radius * 0.6, Math.sin(angleOuter) * radius * 0.6);
        ctx.lineTo(Math.cos(angleInner) * radius * 0.25, Math.sin(angleInner) * radius * 0.25);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
}

function drawNextStarPreview(canvas) {
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    
    const cx = w / 2;
    const cy = h / 2;
    const previewRadius = 14;
    
    ctx.save();
    ctx.shadowBlur = 10;
    ctx.shadowColor = '#ffea00';
    
    ctx.fillStyle = '#050508';
    ctx.beginPath();
    ctx.arc(cx, cy, previewRadius, 0, Math.PI * 2);
    ctx.fill();
    
    ctx.strokeStyle = '#ffea00';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(cx, cy, previewRadius - 1, 0, Math.PI * 2);
    ctx.stroke();
    
    ctx.restore();
    
    drawStarSymbol(ctx, cx, cy, previewRadius, '#ffea00', 0);
}
