// Core Game Loop, Input Processing, Matter.js Physics integration, and Game State Management

const { Engine, World, Bodies, Composite, Events, Body } = Matter;

// Configuration
let gameWidth = 450;
let gameHeight = 700;
let warningLineY = 110;
let panicLineY = 228;
const DROP_HEIGHT = 55;
const COOLDOWN_DURATION = 750; // ms between drops

// Supabase Setup Configuration
const SUPABASE_URL = 'YOUR_SUPABASE_URL_HERE'; // User can fill this in
const SUPABASE_KEY = 'YOUR_SUPABASE_KEY_HERE'; // User can fill this in
let supabaseClient = null;

try {
    if (SUPABASE_URL !== 'YOUR_SUPABASE_URL_HERE' && SUPABASE_KEY !== 'YOUR_SUPABASE_KEY_HERE') {
        supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
    }
} catch(e) {
    console.warn("Supabase client creation failed:", e);
}

// Retrieve or generate User ID
let currentUserId = localStorage.getItem('neon_merge_user_id');
if (!currentUserId) {
    currentUserId = 'user_' + Math.random().toString(36).substring(2, 11) + '_' + Date.now();
    localStorage.setItem('neon_merge_user_id', currentUserId);
}

// Supabase Auth and Shop Variables
let sessionUser = null;
let coins = parseInt(localStorage.getItem('neon_merge_coins') || '0', 10);
let lastAwardedScoreThreshold = 0;
let currentAvatar = localStorage.getItem('neon_merge_current_avatar') || 'free-1';
let currentFrame = localStorage.getItem('neon_merge_current_frame') || 'frame-none';
let unlockedAvatars = JSON.parse(localStorage.getItem('neon_merge_unlocked_avatars') || '["free-1","free-2","free-3","free-4","free-5"]');
let unlockedFrames = JSON.parse(localStorage.getItem('neon_merge_unlocked_frames') || '["frame-none"]');

// Game variables
let engine;
let world;
let canvas;
let ctx;
let leftWall;
let rightWall;
let bottomWall;

let score = 0;
let highscore = 0;
let level = 1;
let lastMergeTime = 0;
let comboCount = 0;
let heartbeatCooldown = 0;
let gameState = 'start'; // 'start', 'playing', 'gameover'
let activeShape = null; // { tier, y, radius, isBomb, isSlowMo }
let nextShapeInfo = { tier: 0, isBomb: false, isSlowMo: false };
let dropGuideX = gameWidth / 2;
let lastDropTime = 0;
let isWarningActive = false;
let isHardDropping = false;
let warningTimer = 0; // accumulated danger time
let warningFlashTime = 0; // clock for rendering neon flash
let fusionQueue = [];
let detonationQueue = [];

// F2P Lives, Strike Gating, Slow-Mo and Pause state variables
let lives = parseInt(localStorage.getItem('neon_merge_lives') || '5', 10);
let lastLifeRegenTime = localStorage.getItem('neon_merge_last_regen') ? parseInt(localStorage.getItem('neon_merge_last_regen'), 10) : null;
let infiniteLivesUntil = localStorage.getItem('neon_merge_infinite_until') ? parseInt(localStorage.getItem('neon_merge_infinite_until'), 10) : 0;
let strikeCounter = 0;
let grantBonusItemNext = null; // can be 'star', 'slowmo', 'bomb', or null
let hasMergedThisDrop = false;
let dropTimeoutId = null;

// Slow-Mo variables
let isSlowMoActive = false;
let slowMoTimer = 0;

// Triple Score variables
let isTripleScoreActive = false;
let tripleScoreTimer = 0;

// Event System variables
let activeEvent = 'none'; // 'none', 'gravity', 'barrier', 'blackout'
let activeEventDuration = 0;
let eventTriggerTimer = 20.0 + Math.random() * 10.0;
let barrierBody = null;
let barrierDirection = 1;
let barrierY = 0;
let barrierSpeed = 0;

// Pause state variables
let isPaused = false;

// Load highscore on start
if (localStorage.getItem('neon_merge_highscore') !== null) {
    highscore = parseInt(localStorage.getItem('neon_merge_highscore'), 10);
}

function resizeCanvas() {
    if (!canvas) return;
    gameWidth = canvas.clientWidth || 450;
    gameHeight = canvas.clientHeight || 700;
    canvas.width = gameWidth;
    canvas.height = gameHeight;
    
    // Recalculate warning/panic lines
    warningLineY = gameHeight * 0.15;
    panicLineY = warningLineY + (gameHeight - warningLineY) * 0.2;
    
    // Update wall bodies dynamically
    if (world) {
        if (leftWall) Composite.remove(world, leftWall);
        if (rightWall) Composite.remove(world, rightWall);
        if (bottomWall) Composite.remove(world, bottomWall);
        
        const wallOptions = { 
            isStatic: true, 
            friction: 0.1, 
            restitution: 0.2 
        };
        
        leftWall = Bodies.rectangle(4, gameHeight / 2, 8, gameHeight, wallOptions);
        rightWall = Bodies.rectangle(gameWidth - 4, gameHeight / 2, 8, gameHeight, wallOptions);
        bottomWall = Bodies.rectangle(gameWidth / 2, gameHeight - 4, gameWidth, 8, wallOptions);
        
        Composite.add(world, [leftWall, rightWall, bottomWall]);
    }
    
    // Clamp dropGuideX to the new gameWidth
    clampDropGuide();
}

// Listen for orientation or resize changes
window.addEventListener('resize', () => {
    resizeCanvas();
});
window.addEventListener('orientationchange', () => {
    setTimeout(resizeCanvas, 100);
});

// Initialise Game Canvas and Matter.js Engine
function initGame() {
    canvas = document.getElementById('gameCanvas');
    ctx = canvas.getContext('2d');
    
    // Create Matter.js Engine
    engine = Engine.create({
        gravity: { x: 0, y: 1.0, scale: 0.001 } // natural falling gravity
    });
    world = engine.world;

    // Set dimensions and walls dynamically
    resizeCanvas();

    // Setup collision listener
    Events.on(engine, 'collisionStart', (event) => {
        const pairs = event.pairs;
        pairs.forEach(pair => {
            const bodyA = pair.bodyA;
            const bodyB = pair.bodyB;
            
            // Check if active shape collided with ground or other shapes
            if (activeShape && (bodyA === activeShape || bodyB === activeShape)) {
                const other = bodyA === activeShape ? bodyB : bodyA;
                if (other === bottomWall || other.gameType === 'shape' || other.isBomb || other.isAtombombe || other.isSlowMo || other.isStar || other.isLaserBarrier) {
                    lockActiveShape();
                }
            }
            
            if (bodyA.isStar || bodyB.isStar) {
                const starBody = bodyA.isStar ? bodyA : bodyB;
                if (!starBody.isDead) {
                    starBody.isDead = true;
                    triggerTripleScore(starBody.position.x, starBody.position.y);
                    Composite.remove(world, starBody);
                }
                return;
            }
            
            if (bodyA.isSlowMo || bodyB.isSlowMo) {
                const slowMoBody = bodyA.isSlowMo ? bodyA : bodyB;
                if (!slowMoBody.isDead) {
                    slowMoBody.isDead = true;
                    triggerSlowMotion(slowMoBody.position.x, slowMoBody.position.y);
                    Composite.remove(world, slowMoBody);
                }
                return;
            }
            
            if (bodyA.isAtombombe || bodyB.isAtombombe) {
                const atomBody = bodyA.isAtombombe ? bodyA : bodyB;
                if (!atomBody.isDead) {
                    atomBody.isDead = true;
                    detonationQueue.push(atomBody);
                }
                return;
            }
            
            if (bodyA.isBomb || bodyB.isBomb) {
                const bombBody = bodyA.isBomb ? bodyA : bodyB;
                if (!bombBody.isDead) {
                    bombBody.isDead = true;
                    detonationQueue.push(bombBody);
                }
                return;
            }
            
            if (bodyA.gameType === 'shape' && bodyB.gameType === 'shape') {
                if (bodyA.tier === bodyB.tier && !bodyA.isDead && !bodyB.isDead) {
                    bodyA.isDead = true;
                    bodyB.isDead = true;
                    
                    fusionQueue.push({
                        bodyA,
                        bodyB,
                        tier: bodyA.tier,
                        x: (bodyA.position.x + bodyB.position.x) / 2,
                        y: (bodyA.position.y + bodyB.position.y) / 2
                    });
                }
            }
        });
    });

    // Event listeners for inputs
    setupInputListeners();
    
    // Register UI stats
    updateStatsUI();

    // Start requestAnimationFrame loop
    requestAnimationFrame(updateLoop);
}

// Generate a random shape tier for player drops (restricted to small-medium shapes: 0 to 4)
function getRandomDropTier() {
    // Stufen: Cyan (0), Magenta (1), Yellow (2), Green (3), Orange (4)
    return Math.floor(Math.random() * 4); // 0 to 3 for better balance, 4 is rare
}

function generateNextShape() {
    if (grantBonusItemNext) {
        const itemType = grantBonusItemNext;
        grantBonusItemNext = null;
        if (itemType === 'bomb') {
            return { tier: 0, isBomb: true, isSlowMo: false, isStar: false };
        } else if (itemType === 'slowmo') {
            return { tier: 0, isBomb: false, isSlowMo: true, isStar: false };
        } else if (itemType === 'star') {
            return { tier: 0, isBomb: false, isSlowMo: false, isStar: true };
        }
    }
    return { tier: getRandomDropTier(), isBomb: false, isSlowMo: false, isStar: false };
}

function spawnActiveShape() {
    const now = Date.now();
    const spawnX = gameWidth / 2;
    const spawnY = DROP_HEIGHT;
    
    let radius = nextShapeInfo.isAtombombe ? 22 : ((nextShapeInfo.isBomb || nextShapeInfo.isSlowMo || nextShapeInfo.isStar) ? 20 : SHAPE_TIERS[nextShapeInfo.tier].radius);
    let newBody;
    
    if (nextShapeInfo.isAtombombe) {
        newBody = Bodies.circle(spawnX, spawnY, 22, {
            restitution: 0.1,
            friction: 0.1,
            density: 0.002
        });
        newBody.isAtombombe = true;
        newBody.circleRadius = 22;
    } else if (nextShapeInfo.isBomb) {
        newBody = Bodies.circle(spawnX, spawnY, 20, {
            restitution: 0.15,
            friction: 0.1,
            density: 0.0015
        });
        newBody.isBomb = true;
        newBody.circleRadius = 20;
    } else if (nextShapeInfo.isSlowMo) {
        newBody = Bodies.circle(spawnX, spawnY, 20, {
            restitution: 0.15,
            friction: 0.1,
            density: 0.0015
        });
        newBody.isSlowMo = true;
        newBody.circleRadius = 20;
    } else if (nextShapeInfo.isStar) {
        newBody = Bodies.circle(spawnX, spawnY, 20, {
            restitution: 0.15,
            friction: 0.1,
            density: 0.0015
        });
        newBody.isStar = true;
        newBody.circleRadius = 20;
    } else {
        const tierData = SHAPE_TIERS[nextShapeInfo.tier];
        newBody = Bodies.circle(spawnX, spawnY, tierData.radius, {
            restitution: 0.25 + Math.min((level - 1) * 0.03, 0.35),
            friction: 0.08,
            density: 0.001,
            collisionFilter: {
                group: 0,
                category: 0x0001,
                mask: 0x0001
            }
        });
        newBody.gameType = 'shape';
        newBody.tier = nextShapeInfo.tier;
    }
    
    newBody.radius = radius;
    newBody.y = spawnY;
    newBody.spawnTime = now;
    
    // Set activeShape to this Matter.js body
    activeShape = newBody;
    
    // Reset dropGuideX to middle of screen
    dropGuideX = spawnX;
    
    // Add to Matter.js world immediately
    Composite.add(world, activeShape);
    
    // Generate next shape configuration for the preview HUD
    nextShapeInfo = generateNextShape();
    
    // Draw preview of next shape in HUD
    const nextCanvas = document.getElementById('nextCanvas');
    if (nextCanvas) {
        if (nextShapeInfo.isAtombombe) {
            if (typeof drawNextAtombombePreview === 'function') {
                drawNextAtombombePreview(nextCanvas);
            }
        } else if (nextShapeInfo.isBomb) {
            if (typeof drawNextBombPreview === 'function') {
                drawNextBombPreview(nextCanvas);
            }
        } else if (nextShapeInfo.isSlowMo) {
            if (typeof drawNextSlowMoPreview === 'function') {
                drawNextSlowMoPreview(nextCanvas);
            }
        } else if (nextShapeInfo.isStar) {
            if (typeof drawNextStarPreview === 'function') {
                drawNextStarPreview(nextCanvas);
            }
        } else {
            if (typeof drawNextPreview === 'function') {
                drawNextPreview(nextCanvas, nextShapeInfo.tier);
            }
        }
    }
    
    // Force clamp mouse coordinate after spawning new shape
    clampDropGuide();
    
    // Reset hard dropping state
    isHardDropping = false;
}

function clampDropGuide() {
    if (!activeShape) return;
    const r = activeShape.radius;
    const padding = 10; // boundary padding
    dropGuideX = Math.max(r + padding, Math.min(dropGuideX, gameWidth - r - padding));
}

// Input bindings
let touchStartY = 0;
let mouseStartY = 0;
let isMouseDown = false;

function setupInputListeners() {
    // Mouse inputs
    canvas.addEventListener('mousedown', (e) => {
        if (gameState !== 'playing' || !activeShape) return;
        isMouseDown = true;
        const rect = canvas.getBoundingClientRect();
        const scaleY = gameHeight / rect.height;
        mouseStartY = (e.clientY - rect.top) * scaleY;
    });

    canvas.addEventListener('mousemove', (e) => {
        if (gameState !== 'playing' || !activeShape) return;
        const rect = canvas.getBoundingClientRect();
        const scaleX = gameWidth / rect.width;
        const scaleY = gameHeight / rect.height;
        const mouseX = (e.clientX - rect.left) * scaleX;
        dropGuideX = mouseX;
        clampDropGuide();
        
        // Track mouse dragging down for hard drop
        if (isMouseDown) {
            const mouseY = (e.clientY - rect.top) * scaleY;
            const deltaY = mouseY - mouseStartY;
            if (deltaY > 50 && !isHardDropping) {
                triggerHardDrop();
            }
        }
    });

    window.addEventListener('mouseup', () => {
        isMouseDown = false;
    });

    // Touch inputs
    canvas.addEventListener('touchstart', (e) => {
        if (gameState !== 'playing' || !activeShape) return;
        const rect = canvas.getBoundingClientRect();
        const scaleX = gameWidth / rect.width;
        const scaleY = gameHeight / rect.height;
        const touchX = (e.touches[0].clientX - rect.left) * scaleX;
        touchStartY = (e.touches[0].clientY - rect.top) * scaleY;
        dropGuideX = touchX;
        clampDropGuide();
        if (e.cancelable) e.preventDefault();
    }, { passive: false });

    canvas.addEventListener('touchmove', (e) => {
        if (gameState !== 'playing' || !activeShape) return;
        const rect = canvas.getBoundingClientRect();
        const scaleX = gameWidth / rect.width;
        const scaleY = gameHeight / rect.height;
        const touchX = (e.touches[0].clientX - rect.left) * scaleX;
        dropGuideX = touchX;
        clampDropGuide();
        
        // Detect touch swipe down (delta Y > 50px)
        const touchY = (e.touches[0].clientY - rect.top) * scaleY;
        const deltaY = touchY - touchStartY;
        if (deltaY > 50 && !isHardDropping) {
            triggerHardDrop();
        }
        
        if (e.cancelable) e.preventDefault();
    }, { passive: false });

    canvas.addEventListener('touchend', (e) => {
        if (e.cancelable) e.preventDefault();
    }, { passive: false });

    // Keyboard controls for extra accessibility
    window.addEventListener('keydown', (e) => {
        if (gameState !== 'playing' || !activeShape) return;
        const step = 20;
        if (e.key === 'ArrowLeft') {
            dropGuideX -= step;
            clampDropGuide();
        } else if (e.key === 'ArrowRight') {
            dropGuideX += step;
            clampDropGuide();
        } else if (e.key === ' ' || e.key === 'ArrowDown') {
            triggerHardDrop();
        }
    });
}

function triggerHardDrop() {
    if (gameState !== 'playing' || !activeShape || isHardDropping) return;
    isHardDropping = true;
}

let isLocking = false;

function lockActiveShape() {
    if (!activeShape || isLocking) return;
    isLocking = true;
    
    // Play sounds & effects based on drop speed
    if (isHardDropping) {
        if (typeof playHardDropImpactSound === 'function') {
            playHardDropImpactSound();
        } else if (typeof playDropSound === 'function') {
            playDropSound();
        }
        if (typeof triggerScreenShake === 'function') {
            triggerScreenShake(150, 6); // 150ms screen shake
        }
        isHardDropping = false;
    } else {
        if (typeof playDropSound === 'function') {
            playDropSound();
        }
    }
    
    // Set spawnTime to current time so game over checks work correctly
    activeShape.spawnTime = Date.now();
    
    // Reset drop tracking and set streak reset timer
    hasMergedThisDrop = false;
    if (dropTimeoutId) clearTimeout(dropTimeoutId);
    dropTimeoutId = setTimeout(() => {
        if (!hasMergedThisDrop) {
            strikeCounter = 0; // Streak broken!
        }
    }, 1500);
    
    // Release control
    const lockedBody = activeShape;
    activeShape = null;
    
    // Spawn next shape after a short delay (e.g., 200ms)
    setTimeout(() => {
        isLocking = false;
        if (gameState === 'playing') {
            spawnActiveShape();
        }
    }, 200);
}

// Processing shape merge queues safely after physics frame update
function processFusions() {
    if (fusionQueue.length === 0) return;

    // Deduplicate fusions sharing same bodies to prevent double merges in one frame
    const processedBodies = new Set();
    const activeFusions = [];

    for (let i = 0; i < fusionQueue.length; i++) {
        const fusion = fusionQueue[i];
        if (!processedBodies.has(fusion.bodyA.id) && !processedBodies.has(fusion.bodyB.id)) {
            processedBodies.add(fusion.bodyA.id);
            processedBodies.add(fusion.bodyB.id);
            activeFusions.push(fusion);
        }
    }
    
    fusionQueue = [];

    activeFusions.forEach(fusion => {
        // Remove old bodies from world
        Composite.remove(world, fusion.bodyA);
        Composite.remove(world, fusion.bodyB);

        const nextTier = fusion.tier + 1;
        const tierData = SHAPE_TIERS[nextTier];

        // Create new merged shape body
        const mergedBody = Bodies.circle(fusion.x, fusion.y, tierData.radius, {
            restitution: 0.3 + Math.min((level - 1) * 0.03, 0.35),
            friction: 0.08,
            density: 0.0012 // slightly heavier
        });
        
        mergedBody.gameType = 'shape';
        mergedBody.tier = nextTier;
        mergedBody.spawnTime = Date.now(); // reset spawn time so player isn't penalized instantly
        
        Composite.add(world, mergedBody);

        // Score update & Combo detection
        let points = SHAPE_TIERS[fusion.tier].score * 2;
        let comboBonus = 0;
        const now = Date.now();
        
        if (now - lastMergeTime < 1000) {
            comboCount++;
            comboBonus = comboCount * 15;
            
            if (comboCount >= 9) {
                points = SHAPE_TIERS[fusion.tier].score * 5;
                if (comboCount === 9) {
                    if (typeof triggerUltimateComboVisual === 'function') {
                        triggerUltimateComboVisual();
                    }
                    if (typeof playUltimateComboSound === 'function') {
                        playUltimateComboSound();
                    }
                    if (typeof triggerScreenShake === 'function') {
                        triggerScreenShake(300, 10);
                    }
                } else {
                    if (typeof playComboSound === 'function') {
                        playComboSound();
                    }
                }
            } else {
                if (typeof playComboSound === 'function') {
                    playComboSound();
                }
            }
            
            if (comboCount === 19) {
                nextShapeInfo = { tier: 0, isAtombombe: true };
            }
            
            // Spawn pixel combo explosion
            if (typeof spawnMergeParticles === 'function') {
                spawnMergeParticles(fusion.x, fusion.y, tierData.color, 25, true);
            }
        } else {
            comboCount = 0;
        }
        lastMergeTime = now;
        
        // Strike Gating system trigger
        hasMergedThisDrop = true;
        strikeCounter++;
        if (strikeCounter === 15) {
            grantBonusItemNext = 'star';
            if (typeof spawnComboPopup === 'function') {
                spawnComboPopup(fusion.x, fusion.y - 45, "★ TRIPLE STAR! ★", '#ffea00');
            }
        } else if (strikeCounter === 20) {
            grantBonusItemNext = 'slowmo';
            if (typeof spawnComboPopup === 'function') {
                spawnComboPopup(fusion.x, fusion.y - 45, "★ SLOW MOTION! ★", '#00a2ff');
            }
        } else if (strikeCounter === 30) {
            grantBonusItemNext = 'bomb';
            strikeCounter = 0;
            if (typeof spawnComboPopup === 'function') {
                spawnComboPopup(fusion.x, fusion.y - 45, "★ RAINBOW BOMB! ★", '#ff007f');
            }
        } else {
            if (typeof spawnComboPopup === 'function') {
                spawnComboPopup(fusion.x, fusion.y - 45, `STRIKE x${strikeCounter}`, '#ffea00');
            }
        }
        
        // Spawn circular points (will be multiplied by 10 in spawnMergeParticles)
        if (typeof spawnMergeParticles === 'function') {
            spawnMergeParticles(fusion.x, fusion.y, tierData.color, 8, false); // 8 circular points
        }
        
        // Floating Combo Texts (Score + Neon-Plopps + Combo-Zähler)
        const currentGainedScore = points + comboBonus;
        const finalGainedScore = isTripleScoreActive ? currentGainedScore * 3 : currentGainedScore;
        if (typeof spawnComboPopup === 'function') {
            // 1. Always spawn score text
            spawnComboPopup(fusion.x, fusion.y, `+${finalGainedScore}`, '#ffffff');
            
            // 2. Neon-Plopps based on merged tier
            let feedbackWord = "NICE!";
            if (nextTier >= 4) feedbackWord = "GREAT!";
            if (nextTier >= 7) feedbackWord = "ULTRA MERGE!";
            spawnComboPopup(fusion.x + 35, fusion.y - 12, feedbackWord, tierData.color);
            
            // 3. Combo-Zähler (COMBO x1, COMBO x2, usw.)
            if (comboCount > 0) {
                const comboText = `COMBO x${comboCount}`;
                let comboColor = tierData.color;
                if (comboCount >= 3) comboColor = '#ffea00';
                if (comboCount >= 6) comboColor = '#ff007f';
                
                spawnComboPopup(fusion.x - 35, fusion.y - 25, comboText, comboColor);
            }
        }

        // Enhanced Screen Shake on EVERY merge, scaling with tier and combo!
        const shakeDuration = 100 + nextTier * 25 + comboCount * 20;
        const shakeIntensity = 3.0 + nextTier * 1.0 + comboCount * 0.8;
        if (typeof triggerScreenShake === 'function') {
            triggerScreenShake(shakeDuration, shakeIntensity);
        }
        
        score += finalGainedScore;
        
        const earnedThresholds = Math.floor(score / 1000);
        const lastThresholds = Math.floor(lastAwardedScoreThreshold / 1000);
        if (earnedThresholds > lastThresholds) {
            const addedCoins = (earnedThresholds - lastThresholds) * 10;
            coins += addedCoins;
            lastAwardedScoreThreshold = score;
            localStorage.setItem('neon_merge_coins', coins);
            if (typeof syncShopStateToSupabase === 'function') {
                syncShopStateToSupabase();
            }
        }
        
        if (score > highscore) {
            highscore = score;
            localStorage.setItem('neon_merge_highscore', highscore);
        }

        // Level checking
        const targetLvl = Math.floor(score / 1000) + 1;
        if (targetLvl > level) {
            level = targetLvl;
            if (typeof triggerLevelUpVisual === 'function') {
                triggerLevelUpVisual();
            }
            if (typeof playNextTrack === 'function') {
                playNextTrack();
            }
            // Minimal speed-up: increase gravity y per level up
            if (engine) {
                engine.gravity.y = 1.0 + (level - 1) * 0.05;
            }
            // Update restitution of existing bodies
            const allBodies = Composite.allBodies(world);
            allBodies.forEach(b => {
                if (b.gameType === 'shape') {
                    const baseRest = b.tier === undefined ? 0.25 : 0.3;
                    Body.set(b, 'restitution', Math.min(baseRest + (level - 1) * 0.03, 0.6));
                }
            });
        }
        
        updateStatsUI();

        // Spawn visual explosion effects
        spawnMergeParticles(fusion.x, fusion.y, tierData.color, 15 + nextTier * 2);

        // Play pop sound
        playMergeSound(nextTier);

        // Gentle blast impulse to lift surrounding shapes slightly
        const bodies = Composite.allBodies(world);
        bodies.forEach(b => {
            if (b.gameType === 'shape' && b.id !== mergedBody.id) {
                const dx = b.position.x - fusion.x;
                const dy = b.position.y - fusion.y;
                const dist = Math.sqrt(dx * dx + dy * dy);
                const maxRange = 180;
                
                if (dist < maxRange) {
                    const forceMagnitude = (1 - dist / maxRange) * 0.005;
                    const angle = Math.atan2(dy, dx);
                    Body.applyForce(b, b.position, {
                        x: Math.cos(angle) * forceMagnitude,
                        y: Math.sin(angle) * forceMagnitude - 0.002 // slight upward pop
                    });
                }
            }
        });
    });
}

function processDetonations() {
    if (detonationQueue.length === 0) return;
    
    const activeDetonations = [...detonationQueue];
    detonationQueue = [];
    
    activeDetonations.forEach(bombBody => {
        const bombX = bombBody.position.x;
        const bombY = bombBody.position.y;
        
        // Remove bomb from physical world
        Composite.remove(world, bombBody);
        
        if (bombBody.isAtombombe) {
            // 20x Ultimate Atombombe detonation!
            if (typeof playAtombombeSound === 'function') {
                playAtombombeSound();
            } else if (typeof playBombSound === 'function') {
                playBombSound();
            }
            if (typeof triggerScreenFlash === 'function') {
                triggerScreenFlash();
            }
            if (typeof triggerScreenShake === 'function') {
                triggerScreenShake(1000, 22); // extreme 1s shake
            }
            
            // Clear entire board
            const bodies = Composite.allBodies(world);
            let shapesDestroyed = 0;
            let scoreGained = 0;
            
            bodies.forEach(b => {
                if (b.gameType === 'shape' && !b.isDead) {
                    b.isDead = true;
                    Composite.remove(world, b);
                    shapesDestroyed++;
                    
                    const tierData = SHAPE_TIERS[b.tier];
                    if (tierData) {
                        scoreGained += tierData.score;
                        spawnMergeParticles(b.position.x, b.position.y, tierData.color, 4, false);
                    }
                }
            });
            
            // Massive score bonus
            const bonusPoints = 1500;
            const currentGained = scoreGained + bonusPoints;
            const finalGained = isTripleScoreActive ? currentGained * 3 : currentGained;
            score += finalGained;
            if (score > highscore) {
                highscore = score;
                localStorage.setItem('neon_merge_highscore', highscore);
            }
            updateStatsUI();
            
            if (typeof spawnComboPopup === 'function') {
                spawnComboPopup(bombX, bombY, `ARMAGEDDON +${finalGained}!`, '#ffea00');
            }
            
            // Spawn full screen white pixel explosion!
            if (typeof spawnMergeParticles === 'function') {
                spawnMergeParticles(gameWidth / 2, gameHeight / 2, '#ffffff', 80, true);
            }
            
            // Wipe queues
            fusionQueue = [];
            detonationQueue = [];
            
        } else {
            // Normal Bomb Detonation
            if (typeof playBombSound === 'function') {
                playBombSound();
            }
            
            // Destroy surrounding shapes in 100px radius
            const bodies = Composite.allBodies(world);
            let shapesDestroyed = 0;
            let scoreGained = 0;
            
            bodies.forEach(b => {
                if (b.gameType === 'shape' && !b.isDead) {
                    const dx = b.position.x - bombX;
                    const dy = b.position.y - bombY;
                    const dist = Math.sqrt(dx * dx + dy * dy);
                    
                    if (dist <= 100) {
                        b.isDead = true;
                        Composite.remove(world, b);
                        shapesDestroyed++;
                        
                        const tierData = SHAPE_TIERS[b.tier];
                        if (tierData) {
                            scoreGained += tierData.score;
                            // spawn circle particles for destroyed shape
                            spawnMergeParticles(b.position.x, b.position.y, tierData.color, 8, false);
                        }
                    }
                }
            });
            
            if (shapesDestroyed > 0) {
                const finalGained = isTripleScoreActive ? scoreGained * 3 : scoreGained;
                score += finalGained;
                if (score > highscore) {
                    highscore = score;
                    localStorage.setItem('neon_merge_highscore', highscore);
                }
                updateStatsUI();
                
                if (typeof spawnComboPopup === 'function') {
                    spawnComboPopup(bombX, bombY, `BLAST +${finalGained}!`, '#ff3131');
                }
            }
            
            // Spawn giant double pixel explosion (red and orange)
            if (typeof spawnMergeParticles === 'function') {
                spawnMergeParticles(bombX, bombY, '#ff3131', 35, true);
                spawnMergeParticles(bombX, bombY, '#ff5f1f', 20, true);
            }
        }
    });
}

function updateStatsUI() {
    const scoreVal = document.getElementById('scoreVal');
    const highVal = document.getElementById('highVal');
    const lvlVal = document.getElementById('lvlVal');
    const coinHUD = document.getElementById('coinCountHUD');
    if (scoreVal) scoreVal.textContent = score.toString().padStart(4, '0');
    if (highVal) highVal.textContent = highscore.toString().padStart(4, '0');
    if (lvlVal) lvlVal.textContent = level.toString().padStart(2, '0');
    if (coinHUD) coinHUD.textContent = coins.toString();
}

// Game over checker
function checkGameOver(deltaTime) {
    const bodies = Composite.allBodies(world);
    let topTrigger = false;
    let highestShapeTopY = gameHeight;
    const now = Date.now();

    bodies.forEach(b => {
        if (b.gameType === 'shape') {
            // Ignore currently falling/controlled shape
            if (b === activeShape) return;

            // Ignore shapes that were just spawned to give them time to fall
            if (now - b.spawnTime < 1200) return;

            const topBoundary = b.position.y - b.circleRadius;
            if (topBoundary < highestShapeTopY) {
                highestShapeTopY = topBoundary;
            }

            // Check if top boundary of circle goes above warning line
            if (topBoundary < warningLineY) {
                if (b.velocity.y > 0.8) return;
                topTrigger = true;
            }
        }
    });

    // Panic Mode state updates
    const wasPanic = isPanicModeActive;
    isPanicModeActive = (highestShapeTopY < panicLineY && gameState === 'playing');
    
    if (isPanicModeActive) {
        if (!wasPanic && typeof applyLowPassFilter === 'function') {
            applyLowPassFilter(true);
        }
        heartbeatCooldown -= deltaTime;
        if (heartbeatCooldown <= 0) {
            if (typeof playHeartbeatSound === 'function') {
                playHeartbeatSound();
            }
            // Pulse rate scales up closer to warning line
            const heightFactor = Math.max(0, Math.min(1, (highestShapeTopY - warningLineY) / (panicLineY - warningLineY)));
            heartbeatCooldown = 400 + heightFactor * 450;
        }
    } else {
        if (wasPanic && typeof applyLowPassFilter === 'function') {
            applyLowPassFilter(false);
        }
        heartbeatCooldown = 0;
    }

    const warningBar = document.getElementById('warningBar');

    // Dynamic warning limit starts scaling down from level 3 (from 1.5s down to 0.8s)
    let warningLimit = 1500;
    if (level >= 3) {
        warningLimit = Math.max(1500 - (level - 3) * 150, 800);
    }

    if (topTrigger) {
        isWarningActive = true;
        warningTimer += deltaTime;
        if (warningBar) warningBar.style.opacity = '1';
        
        if (warningTimer >= warningLimit) {
            triggerGameOver();
        }
    } else {
        isWarningActive = false;
        warningTimer = 0;
        if (warningBar) warningBar.style.opacity = '0';
    }
}

// Slow Motion trigger function
function triggerSlowMotion(x, y) {
    isSlowMoActive = true;
    window.isSlowMoActive = true; // Sync for render.js Matrix overlay
    slowMoTimer = 5.0; // 5 seconds duration
    
    if (typeof playSlowMoSound === 'function') {
        playSlowMoSound();
    } else if (typeof playComboSound === 'function') {
        playComboSound();
    }
    
    // Spawn blue Slow Motion particles
    if (typeof spawnMergeParticles === 'function') {
        spawnMergeParticles(x, y, '#00a2ff', 25, true);
    }
    if (typeof spawnComboPopup === 'function') {
        spawnComboPopup(x, y, "ZEITLUPE!", '#00a2ff');
    }
}

// Triple Score trigger function
function triggerTripleScore(x, y) {
    isTripleScoreActive = true;
    window.isTripleScoreActive = true; // Sync for render.js
    tripleScoreTimer = 7.0; // 7 seconds duration
    
    if (typeof playUltimateComboSound === 'function') {
        playUltimateComboSound();
    }
    
    // Spawn gold particles
    if (typeof spawnMergeParticles === 'function') {
        spawnMergeParticles(x, y, '#ffea00', 30, true);
    }
    if (typeof spawnComboPopup === 'function') {
        spawnComboPopup(x, y, "TRIPLE SCORE!", '#ffea00');
    }
}

// Pause game functions
function pauseGame() {
    if (gameState !== 'playing' || isPaused) return;
    isPaused = true;
    window.isPaused = true;
    
    // Dampen audio lowpass filter & duck volume to 20%
    if (typeof applyLowPassFilter === 'function') {
        applyLowPassFilter(true, 0.20);
    }
    
    // Pause overlays display
    const pauseOverlay = document.getElementById('pauseOverlay');
    if (pauseOverlay) {
        pauseOverlay.classList.remove('hidden');
        setTimeout(() => {
            pauseOverlay.style.opacity = '1';
        }, 50);
    }
    
    // Hide Pause Button during pause menu
    const pauseBtn = document.getElementById('pauseBtn');
    if (pauseBtn) pauseBtn.classList.add('hidden');
    
    updateAuthButtonsText();
}

function resumeGame() {
    if (!isPaused) return;
    isPaused = false;
    window.isPaused = false;
    
    // Restore audio lowpass filter & volume
    if (typeof applyLowPassFilter === 'function') {
        applyLowPassFilter(false);
    }
    
    // Hide Pause overlay
    const pauseOverlay = document.getElementById('pauseOverlay');
    if (pauseOverlay) {
        pauseOverlay.style.opacity = '0';
        setTimeout(() => {
            pauseOverlay.classList.add('hidden');
        }, 300);
    }
    
    // Show Pause Button again
    const pauseBtn = document.getElementById('pauseBtn');
    if (pauseBtn && gameState === 'playing') pauseBtn.classList.remove('hidden');
}

// F2P Lives system update and countdown regeneration
function updateLivesSystem() {
    const now = Date.now();
    const hasInfinite = now < infiniteLivesUntil;
    
    // Check life regeneration
    if (lives < 5 && !hasInfinite) {
        if (!lastLifeRegenTime) {
            lastLifeRegenTime = now;
            localStorage.setItem('neon_merge_last_regen', lastLifeRegenTime);
        }
        
        const regenInterval = 30 * 60 * 1000; // 30 minutes in ms
        let timeElapsed = now - lastLifeRegenTime;
        
        if (timeElapsed >= regenInterval) {
            const livesToRegen = Math.floor(timeElapsed / regenInterval);
            lives = Math.min(5, lives + livesToRegen);
            localStorage.setItem('neon_merge_lives', lives);
            
            if (lives >= 5) {
                lastLifeRegenTime = null;
                localStorage.removeItem('neon_merge_last_regen');
            } else {
                lastLifeRegenTime = lastLifeRegenTime + (livesToRegen * regenInterval);
                localStorage.setItem('neon_merge_last_regen', lastLifeRegenTime);
            }
        }
    } else {
        if (lives >= 5 || hasInfinite) {
            lastLifeRegenTime = null;
            localStorage.removeItem('neon_merge_last_regen');
        }
    }
    
    // Update UI Elements
    const livesCountVal = document.getElementById('livesCountVal');
    const livesCountdownVal = document.getElementById('livesCountdownVal');
    const startBtn = document.getElementById('startBtn');
    const restartBtn = document.getElementById('restartBtn');
    
    if (hasInfinite) {
        if (livesCountVal) livesCountVal.textContent = "∞";
        if (livesCountdownVal) {
            const remainingMs = infiniteLivesUntil - now;
            const hours = Math.floor(remainingMs / (3600 * 1000));
            const mins = Math.floor((remainingMs % (3600 * 1000)) / (60 * 1000));
            const secs = Math.floor((remainingMs % (60 * 1000)) / 1000);
            livesCountdownVal.textContent = `(${hours}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')})`;
            livesCountdownVal.className = "text-[10px] text-neonGreen font-semibold font-orbitron";
        }
        
        if (startBtn) {
            startBtn.disabled = false;
            startBtn.style.opacity = '1';
            startBtn.style.pointerEvents = 'auto';
        }
        if (restartBtn) {
            restartBtn.disabled = false;
            restartBtn.style.opacity = '1';
            restartBtn.style.pointerEvents = 'auto';
        }
    } else {
        if (livesCountVal) livesCountVal.textContent = lives;
        if (livesCountdownVal) {
            if (lives < 5 && lastLifeRegenTime) {
                const regenInterval = 30 * 60 * 1000;
                const nextRegenTime = lastLifeRegenTime + regenInterval;
                const remainingMs = Math.max(0, nextRegenTime - now);
                const mins = Math.floor(remainingMs / (60 * 1000));
                const secs = Math.floor((remainingMs % (60 * 1000)) / 1000);
                livesCountdownVal.textContent = `(${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')})`;
                livesCountdownVal.className = "text-[10px] text-gray-400 font-semibold font-orbitron";
            } else {
                livesCountdownVal.textContent = "";
            }
        }
        
        // If 0 lives, lock game starts
        if (lives <= 0) {
            if (startBtn) {
                startBtn.disabled = true;
                startBtn.style.opacity = '0.5';
                startBtn.style.pointerEvents = 'none';
            }
            if (restartBtn) {
                restartBtn.disabled = true;
                restartBtn.style.opacity = '0.5';
                restartBtn.style.pointerEvents = 'none';
            }
        } else {
            if (startBtn) {
                startBtn.disabled = false;
                startBtn.style.opacity = '1';
                startBtn.style.pointerEvents = 'auto';
            }
            if (restartBtn) {
                restartBtn.disabled = false;
                restartBtn.style.opacity = '1';
                restartBtn.style.pointerEvents = 'auto';
            }
        }
    }
}

// Purchase and Monetisation functions for lives
function buyRefillLives() {
    if (lives >= 5) {
        alert("Deine Leben sind bereits voll!");
        return;
    }
    const price = 150;
    if (coins >= price) {
        coins -= price;
        lives = 5;
        lastLifeRegenTime = null;
        localStorage.removeItem('neon_merge_last_regen');
        saveShopState();
        updateLivesSystem();
        renderShopItems();
        alert("Leben erfolgreich voll aufgeladen!");
    } else {
        alert("Nicht genug Neon-Coins!");
    }
}

function buyInfiniteLives() {
    const durationMs = 2 * 60 * 60 * 1000; // 2 hours
    const price = 1.49;
    const now = Date.now();
    
    if (infiniteLivesUntil > now) {
        infiniteLivesUntil += durationMs;
    } else {
        infiniteLivesUntil = now + durationMs;
    }
    
    localStorage.setItem('neon_merge_infinite_until', infiniteLivesUntil);
    lastLifeRegenTime = null;
    localStorage.removeItem('neon_merge_last_regen');
    
    saveShopState();
    updateLivesSystem();
    renderShopItems();
    alert(`Premium-Kauf erfolgreich! Unendliche Leben freigeschaltet für 2 Stunden. (Simulierter Checkout: € ${price})`);
}

// Social Features: send / request lives from friends
async function sendLifeToFriend(friendId) {
    console.log(`Sende ein Leben an Freund mit ID: ${friendId}`);
    if (supabaseClient) {
        try {
            const { error } = await supabaseClient.from('social_actions').insert({
                sender_id: currentUserId,
                receiver_id: friendId,
                action_type: 'send_life',
                created_at: new Date().toISOString()
            });
            if (error) throw error;
            alert("Leben erfolgreich an Freund gesendet!");
        } catch(e) {
            console.warn("Konnte Leben nicht an Freund senden:", e);
            alert(`Leben an Freund (${friendId}) gesendet! (Lokal simuliert)`);
        }
    } else {
        alert(`Leben an Freund (${friendId}) gesendet! (Lokal simuliert)`);
    }
}

async function requestLifeFromFriend(friendId) {
    console.log(`Fordere ein Leben von Freund mit ID: ${friendId} an`);
    if (supabaseClient) {
        try {
            const { error } = await supabaseClient.from('social_actions').insert({
                sender_id: currentUserId,
                receiver_id: friendId,
                action_type: 'request_life',
                created_at: new Date().toISOString()
            });
            if (error) throw error;
            alert("Anfrage für ein Leben wurde an Freund gesendet!");
        } catch(e) {
            console.warn("Konnte Anfrage nicht senden:", e);
            alert(`Anfrage für ein Leben an Freund (${friendId}) gesendet! (Lokal simuliert)`);
        }
    } else {
        alert(`Anfrage für ein Leben an Freund (${friendId}) gesendet! (Lokal simuliert)`);
    }
}

// Login-Gating helper for social features
function checkLoginGate(buttonElement, featureName) {
    if (!sessionUser) {
        if (buttonElement) {
            buttonElement.classList.add('animate-pulse', 'border-red-500', 'text-red-500');
            setTimeout(() => {
                buttonElement.classList.remove('animate-pulse', 'border-red-500', 'text-red-500');
            }, 1000);
        }
        alert(`Bitte logge dich zuerst ein, um ${featureName} zu nutzen!`);
        showSettingsOverlay();
        const tabShopAccount = document.getElementById('tabShopAccount');
        if (tabShopAccount) {
            tabShopAccount.click();
        }
        return false;
    }
    return true;
}

// Update login button texts based on sessionUser presence
function updateAuthButtonsText() {
    const loginText = sessionUser ? (sessionUser.user_metadata?.full_name || sessionUser.email || 'ACCOUNT') : 'LOGIN / ANMELDEN';
    
    const startLoginBtnText = document.getElementById('startLoginBtnText');
    if (startLoginBtnText) {
        startLoginBtnText.textContent = loginText;
    }
    
    const pauseLoginBtnText = document.getElementById('pauseLoginBtnText');
    if (pauseLoginBtnText) {
        pauseLoginBtnText.textContent = loginText;
    }
}

function triggerGameOver() {
    gameState = 'gameover';
    playGameOverSound();

    // Clean up active event on game over
    endActiveEvent();

    // Disable panic mode sounds/vignettes
    isPanicModeActive = false;
    if (typeof applyLowPassFilter === 'function') {
        applyLowPassFilter(false);
    }

    // Hide Pause Button in HUD on game over
    const pauseBtn = document.getElementById('pauseBtn');
    if (pauseBtn) pauseBtn.classList.add('hidden');

    // F2P Lives system reduction
    const now = Date.now();
    if (now >= infiniteLivesUntil) {
        lives = Math.max(0, lives - 1);
        localStorage.setItem('neon_merge_lives', lives);
        
        if (lives < 5 && !lastLifeRegenTime) {
            lastLifeRegenTime = now;
            localStorage.setItem('neon_merge_last_regen', lastLifeRegenTime);
        }
        
        saveShopState(); // Also syncs state to Supabase
    }
    updateLivesSystem();

    const gameOverOverlay = document.getElementById('gameOverOverlay');
    const finalScore = document.getElementById('finalScore');
    const finalLevel = document.getElementById('finalLevel');
    const finalRecord = document.getElementById('finalRecord');
    const newRecordMsg = document.getElementById('newRecordMsg');

    if (finalScore) finalScore.textContent = score;
    if (finalLevel) finalLevel.textContent = level;
    if (finalRecord) finalRecord.textContent = highscore;

    if (score >= highscore && score > 0) {
        if (newRecordMsg) newRecordMsg.classList.remove('hidden');
    } else {
        if (newRecordMsg) newRecordMsg.classList.add('hidden');
    }

    // Reset Submit score button UI
    const submitScoreBtn = document.getElementById('submitScoreBtn');
    const playerNameInput = document.getElementById('playerNameInput');
    if (submitScoreBtn) {
        submitScoreBtn.disabled = false;
        submitScoreBtn.textContent = 'SCORE SPEICHERN';
    }
    if (playerNameInput) {
        playerNameInput.disabled = false;
        playerNameInput.value = localStorage.getItem('neon_merge_player_name') || '';
    }

    // Load leaderboard
    currentLeaderboardTab = 'worldwide';
    loadLeaderboard();

    if (gameOverOverlay) {
        gameOverOverlay.classList.remove('hidden');
        setTimeout(() => {
            gameOverOverlay.style.opacity = '1';
        }, 50);
    }

    if (!sessionUser && !localStorage.getItem('neon_merge_seen_retention')) {
        localStorage.setItem('neon_merge_seen_retention', 'true');
        setTimeout(() => {
            if (typeof showRetentionOverlay === 'function') {
                showRetentionOverlay();
            }
        }, 800);
    }
}

// Reset physics world and game stats
function resetGame() {
    if (lives <= 0 && Date.now() >= infiniteLivesUntil) {
        alert("Keine Leben mehr! Bitte lade sie im Shop auf.");
        return;
    }

    // Show Pause Button in HUD
    const pauseBtn = document.getElementById('pauseBtn');
    if (pauseBtn) pauseBtn.classList.remove('hidden');
    isPaused = false;
    window.isPaused = false;

    // Clear all dynamic physics bodies
    const bodies = Composite.allBodies(world);
    bodies.forEach(b => {
        if (b.gameType === 'shape' || b.isBomb || b.isAtombombe || b.isSlowMo || b.isStar || b.isLaserBarrier) {
            Composite.remove(world, b);
        }
    });

    // Reset Triple Score & Gating variables
    isTripleScoreActive = false;
    window.isTripleScoreActive = false;
    tripleScoreTimer = 0;
    strikeCounter = 0;
    grantBonusItemNext = null;

    // Reset events
    endActiveEvent();

    score = 0;
    level = 1;
    lastAwardedScoreThreshold = 0;
    if (engine) {
        engine.gravity.y = 1.0;
        engine.gravity.x = 0;
    }
    lastMergeTime = 0;
    comboCount = 0;
    warningTimer = 0;
    isWarningActive = false;
    fusionQueue = [];
    detonationQueue = [];
    updateStatsUI();

    const gameOverOverlay = document.getElementById('gameOverOverlay');
    if (gameOverOverlay) {
        gameOverOverlay.style.opacity = '0';
        setTimeout(() => {
            gameOverOverlay.classList.add('hidden');
        }, 500);
    }

    gameState = 'playing';
    nextShapeInfo = generateNextShape();
    spawnActiveShape();
}

// RequestAnimationFrame core update loop
let lastFrameTime = performance.now();

function updateLoop(timestamp) {
    const elapsed = timestamp - lastFrameTime;
    lastFrameTime = timestamp;

    // Convert elapsed to seconds (clamped to prevent physics jumps on lag spikes)
    const dt = Math.min(elapsed, 30); 

    // Update F2P Lives system countdown and statuses
    updateLivesSystem();

    if (gameState === 'playing' && !isPaused) {
        // Ensure gravity x is 0 unless gravity shift event is active
        if (engine && activeEvent !== 'gravity') {
            engine.gravity.x = 0;
        }

        // Handle Slow Motion timer
        if (isSlowMoActive) {
            slowMoTimer -= dt / 1000;
            if (slowMoTimer <= 0) {
                isSlowMoActive = false;
                window.isSlowMoActive = false;
                if (engine) {
                    engine.gravity.y = 1.0 + (level - 1) * 0.05;
                }
            }
        }

        // Handle Triple Score timer and particle rain
        if (isTripleScoreActive) {
            tripleScoreTimer -= dt / 1000;
            if (tripleScoreTimer <= 0) {
                isTripleScoreActive = false;
                window.isTripleScoreActive = false;
            }
            if (Math.random() < 0.15 && typeof particles !== 'undefined') {
                particles.push({
                    x: Math.random() * gameWidth,
                    y: 0,
                    vx: (Math.random() - 0.5) * 1,
                    vy: 2 + Math.random() * 2,
                    size: 1.5 + Math.random() * 2,
                    color: '#ffea00',
                    alpha: 0.8,
                    decay: 0.01 + Math.random() * 0.015,
                    trail: [],
                    isPixel: true,
                    rot: Math.random() * Math.PI,
                    rotSpeed: (Math.random() - 0.5) * 0.1
                });
            }
        }

        // Every 10 Levels Event System
        if (activeEvent === 'none') {
            if (level >= 10) {
                eventTriggerTimer -= dt / 1000;
                if (eventTriggerTimer <= 0) {
                    const pool = ['gravity'];
                    if (level >= 20) pool.push('barrier');
                    if (level >= 30) pool.push('blackout');
                    
                    activeEvent = pool[Math.floor(Math.random() * pool.length)];
                    activeEventDuration = 6.0;
                    window.activeEvent = activeEvent;
                    window.activeEventDuration = activeEventDuration;
                    
                    if (activeEvent === 'gravity') {
                        if (engine) engine.gravity.x = Math.random() < 0.5 ? 0.3 : -0.3;
                    } else if (activeEvent === 'barrier') {
                        const barrierWidth = gameWidth / 3;
                        barrierY = warningLineY + 120 + Math.random() * (gameHeight - warningLineY - 260);
                        barrierDirection = Math.random() < 0.5 ? 1 : -1;
                        barrierSpeed = 1.8 + Math.random() * 1.5;
                        
                        const startX = barrierDirection === 1 ? -barrierWidth / 2 : gameWidth + barrierWidth / 2;
                        barrierBody = Bodies.rectangle(startX, barrierY, barrierWidth, 12, {
                            isStatic: true,
                            label: 'laser_barrier'
                        });
                        barrierBody.isLaserBarrier = true;
                        barrierBody.circleRadius = 0;
                        Composite.add(world, barrierBody);
                    } else if (activeEvent === 'blackout') {
                        window.isBlackoutActive = true;
                        document.getElementById('headerHUD')?.classList.add('opacity-0');
                        document.getElementById('statsBar')?.classList.add('opacity-0');
                        document.getElementById('profileBar')?.classList.add('opacity-0');
                    }
                }
            }
        } else {
            activeEventDuration -= dt / 1000;
            window.activeEventDuration = activeEventDuration;
            
            if (activeEvent === 'barrier' && barrierBody) {
                const speedScale = dt / 16.666;
                const newX = barrierBody.position.x + barrierDirection * barrierSpeed * speedScale;
                Body.setPosition(barrierBody, { x: newX, y: barrierY });
            }
            
            if (activeEventDuration <= 0) {
                endActiveEvent();
            }
        }

        // Handle active shape falling
        if (activeShape) {
            let fallSpeed = isHardDropping ? 25 : (1.2 + (level - 1) * 0.45);
            // Apply slow-mo multiplier only if we are NOT hard dropping
            if (isSlowMoActive && !isHardDropping) {
                fallSpeed *= 0.5;
            }
            const dy = fallSpeed * (dt / 16.666);
            const nextY = activeShape.position.y + dy;
            
            // Move body using Body.setPosition and keep velocity updated
            Body.setPosition(activeShape, { x: dropGuideX, y: nextY });
            Body.setVelocity(activeShape, { x: 0, y: fallSpeed });
            activeShape.y = nextY;
            
            // Fallback safety boundary check
            if (nextY >= gameHeight - activeShape.radius - 12) {
                lockActiveShape();
            }
        }

        // Run Matter.js physics step (slowing down the whole physics engine during slow-mo)
        const physicsDt = isSlowMoActive ? dt * 0.5 : dt;
        Engine.update(engine, physicsDt);
        
        // Handle physical fusions & detonations
        processFusions();
        processDetonations();
        
        // Game over timing
        checkGameOver(dt);
        
        // Flash warning trigger increment
        if (isWarningActive) {
            warningFlashTime += dt * 0.001;
        } else {
            warningFlashTime = 0;
        }
    }

    // Render screen
    const bodies = Composite.allBodies(world);
    const dtSeconds = !isPaused ? dt * 0.001 : 0;
    drawGame(ctx, gameWidth, gameHeight, bodies.filter(b => b !== activeShape), activeShape, dropGuideX, warningLineY, isWarningActive, warningFlashTime, dtSeconds);

    requestAnimationFrame(updateLoop);
}

// Bind UI triggers
window.addEventListener('DOMContentLoaded', () => {
    // Initialise audio on interaction
    const initAudioHandler = () => {
        initAudio();
        window.removeEventListener('click', initAudioHandler);
        window.removeEventListener('touchstart', initAudioHandler);
    };
    window.addEventListener('click', initAudioHandler);
    window.addEventListener('touchstart', initAudioHandler);

    const startBtn = document.getElementById('startBtn');
    const startOverlay = document.getElementById('startOverlay');
    const restartBtn = document.getElementById('restartBtn');

    if (startBtn && startOverlay) {
        startBtn.addEventListener('click', () => {
            // Wake up AudioContext immediately on user gesture before the timeout!
            if (typeof initAudio === 'function') {
                initAudio();
            }
            startOverlay.style.opacity = '0';
            setTimeout(() => {
                startOverlay.classList.add('hidden');
                gameState = 'playing';
                
                // Show Pause button in HUD
                const pauseBtn = document.getElementById('pauseBtn');
                if (pauseBtn) pauseBtn.classList.remove('hidden');
                isPaused = false;
                
                initGame();
                spawnActiveShape();
                if (typeof startMusic === 'function') {
                    startMusic();
                }
            }, 500);
        });
    }

    if (restartBtn) {
        restartBtn.addEventListener('click', () => {
            resetGame();
        });
    }

    // Leaderboard Tabs Click Handlers
    const tabWorldwide = document.getElementById('tabWorldwide');
    const tabFriends = document.getElementById('tabFriends');
    if (tabWorldwide && tabFriends) {
        tabWorldwide.addEventListener('click', () => {
            currentLeaderboardTab = 'worldwide';
            updateLeaderboardTabClasses();
            loadLeaderboard();
        });
        tabFriends.addEventListener('click', () => {
            currentLeaderboardTab = 'friends';
            updateLeaderboardTabClasses();
            loadLeaderboard();
        });
    }

    // HUD Leaderboard Click Handlers
    const hudLeaderboardBtn = document.getElementById('hudLeaderboardBtn');
    const closeHUDLeaderboardBtn = document.getElementById('closeHUDLeaderboardBtn');
    const hudTabWorldwide = document.getElementById('hudTabWorldwide');
    const hudTabFriends = document.getElementById('hudTabFriends');
    
    if (hudLeaderboardBtn) {
        hudLeaderboardBtn.addEventListener('click', () => {
            if (checkLoginGate(hudLeaderboardBtn, "die Rangliste")) {
                showHUDLeaderboardOverlay();
            }
        });
    }
    if (closeHUDLeaderboardBtn) {
        closeHUDLeaderboardBtn.addEventListener('click', () => {
            hideHUDLeaderboardOverlay();
        });
    }
    if (hudTabWorldwide && hudTabFriends) {
        hudTabWorldwide.addEventListener('click', () => {
            currentLeaderboardTab = 'worldwide';
            updateLeaderboardTabClasses();
            loadLeaderboard();
        });
        hudTabFriends.addEventListener('click', () => {
            currentLeaderboardTab = 'friends';
            updateLeaderboardTabClasses();
            loadLeaderboard();
        });
    }

    // Submit Score
    const submitScoreBtn = document.getElementById('submitScoreBtn');
    if (submitScoreBtn) {
        submitScoreBtn.addEventListener('click', submitScore);
    }

    // Invite Button (copies invite link)
    const inviteBtn = document.getElementById('inviteBtn');
    if (inviteBtn) {
        inviteBtn.addEventListener('click', () => {
            const inviteUrl = window.location.origin + window.location.pathname + '?invite=' + currentUserId;
            navigator.clipboard.writeText(inviteUrl).then(() => {
                const originalText = inviteBtn.textContent;
                inviteBtn.textContent = 'KOPIERT!';
                inviteBtn.classList.add('text-neonGreen', 'border-neonGreen');
                setTimeout(() => {
                    inviteBtn.textContent = originalText;
                    inviteBtn.classList.remove('text-neonGreen', 'border-neonGreen');
                }, 1500);
            }).catch(err => {
                console.warn("Could not copy link to clipboard: ", err);
            });
        });
    }

    // Social Sharing
    const shareWA = document.getElementById('shareWA');
    const shareTG = document.getElementById('shareTG');
    
    function getShareText() {
        const inviteUrl = window.location.origin + window.location.pathname + '?invite=' + currentUserId;
        return `Ich habe Level ${level} mit ${score} Punkten in Ninety Nox' Neon Merge geschafft. Du hast keine Chance. ${inviteUrl}`;
    }

    if (shareWA) {
        shareWA.addEventListener('click', () => {
            const url = `https://api.whatsapp.com/send?text=${encodeURIComponent(getShareText())}`;
            window.open(url, '_blank');
        });
    }

    if (shareTG) {
        shareTG.addEventListener('click', () => {
            const inviteUrl = window.location.origin + window.location.pathname + '?invite=' + currentUserId;
            const text = `Ich habe Level ${level} mit ${score} Punkten in Ninety Nox' Neon Merge geschafft. Du hast keine Chance.`;
            const url = `https://t.me/share/url?url=${encodeURIComponent(inviteUrl)}&text=${encodeURIComponent(text)}`;
            window.open(url, '_blank');
        });
    }

    // Settings Toggle Listener
    const settingsToggle = document.getElementById('settingsToggle');
    const closeSettingsBtn = document.getElementById('closeSettingsBtn');
    if (settingsToggle) {
        settingsToggle.addEventListener('click', () => {
            showSettingsOverlay();
        });
    }
    if (closeSettingsBtn) {
        closeSettingsBtn.addEventListener('click', () => {
            hideSettingsOverlay();
        });
    }

    // Settings Overlay Main Tabs
    const tabShopAccount = document.getElementById('tabShopAccount');
    const tabShopAudio = document.getElementById('tabShopAudio');
    const tabShopStore = document.getElementById('tabShopStore');
    
    const shopContentAccount = document.getElementById('shopContentAccount');
    const shopContentAudio = document.getElementById('shopContentAudio');
    const shopContentStore = document.getElementById('shopContentStore');

    function selectMainTab(activeTab, activeContent) {
        [tabShopAccount, tabShopAudio, tabShopStore].forEach(tab => {
            if (tab) {
                tab.className = "flex-1 py-2 text-gray-400 hover:text-white text-xs font-bold";
            }
        });
        [shopContentAccount, shopContentAudio, shopContentStore].forEach(content => {
            if (content) content.classList.add('hidden');
        });
        
        if (activeTab) {
            activeTab.className = "flex-1 py-2 text-neonCyan border-b-2 border-neonCyan text-xs font-bold";
        }
        if (activeContent) {
            activeContent.classList.remove('hidden');
        }
    }

    if (tabShopAccount) {
        tabShopAccount.addEventListener('click', () => selectMainTab(tabShopAccount, shopContentAccount));
    }
    if (tabShopAudio) {
        tabShopAudio.addEventListener('click', () => selectMainTab(tabShopAudio, shopContentAudio));
    }
    if (tabShopStore) {
        tabShopStore.addEventListener('click', () => {
            selectMainTab(tabShopStore, shopContentStore);
            renderShopItems();
        });
    }

    // Shop Sub-Tabs
    const btnSubTabAvatars = document.getElementById('btnSubTabAvatars');
    const btnSubTabFrames = document.getElementById('btnSubTabFrames');
    const btnSubTabMusic = document.getElementById('btnSubTabMusic');

    const shopSubAvatars = document.getElementById('shopSubAvatars');
    const shopSubFrames = document.getElementById('shopSubFrames');
    const shopSubMusic = document.getElementById('shopSubMusic');

    function selectSubTab(activeBtn, activeSub) {
        [btnSubTabAvatars, btnSubTabFrames, btnSubTabMusic].forEach(btn => {
            if (btn) {
                btn.className = "px-2.5 py-1 rounded text-gray-400 hover:text-white border border-white/5";
            }
        });
        [shopSubAvatars, shopSubFrames, shopSubMusic].forEach(sub => {
            if (sub) sub.classList.add('hidden');
        });

        if (activeBtn) {
            activeBtn.className = "px-2.5 py-1 rounded bg-neonCyan/15 text-neonCyan border border-neonCyan/20";
        }
        if (activeSub) {
            activeSub.classList.remove('hidden');
        }
    }

    if (btnSubTabAvatars) {
        btnSubTabAvatars.addEventListener('click', () => selectSubTab(btnSubTabAvatars, shopSubAvatars));
    }
    if (btnSubTabFrames) {
        btnSubTabFrames.addEventListener('click', () => selectSubTab(btnSubTabFrames, shopSubFrames));
    }
    if (btnSubTabMusic) {
        btnSubTabMusic.addEventListener('click', () => selectSubTab(btnSubTabMusic, shopSubMusic));
    }

    // Music control in audio tab
    const btnNextSong = document.getElementById('btnNextSong');
    if (btnNextSong) {
        btnNextSong.addEventListener('click', () => {
            playNextTrack();
        });
    }

    // Volume Slider
    const volumeSlider = document.getElementById('volumeSlider');
    if (volumeSlider) {
        // Load slider position
        volumeSlider.value = Math.round(musicVolume * 100);
        volumeSlider.addEventListener('input', (e) => {
            const vol = parseFloat(e.target.value) / 100;
            if (typeof setMusicVolume === 'function') {
                setMusicVolume(vol);
            }
        });
    }

    // Retention Warning Overlays Close
    const closeRetentionBtn = document.getElementById('closeRetentionBtn');
    if (closeRetentionBtn) {
        closeRetentionBtn.addEventListener('click', () => {
            hideRetentionOverlay();
        });
    }

    // Authentication Buttons
    const btnGoogleLogin = document.getElementById('btnGoogleLogin');
    const retentionGoogleBtn = document.getElementById('retentionGoogleBtn');
    const btnAppleLogin = document.getElementById('btnAppleLogin');
    const retentionAppleBtn = document.getElementById('retentionAppleBtn');
    const btnLogout = document.getElementById('btnLogout');

    if (btnGoogleLogin) btnGoogleLogin.addEventListener('click', () => loginWithProvider('google'));
    if (retentionGoogleBtn) retentionGoogleBtn.addEventListener('click', () => loginWithProvider('google'));
    if (btnAppleLogin) btnAppleLogin.addEventListener('click', () => loginWithProvider('apple'));
    if (retentionAppleBtn) retentionAppleBtn.addEventListener('click', () => loginWithProvider('apple'));
    if (btnLogout) btnLogout.addEventListener('click', logoutUser);

    // Bind lives shop purchase buttons
    const btnRefillLives = document.getElementById('btnRefillLives');
    const btnInfiniteLives = document.getElementById('btnInfiniteLives');
    if (btnRefillLives) {
        btnRefillLives.addEventListener('click', buyRefillLives);
    }
    if (btnInfiniteLives) {
        btnInfiniteLives.addEventListener('click', buyInfiniteLives);
    }

    // Bind Pause System Buttons
    const pauseBtn = document.getElementById('pauseBtn');
    const resumeBtn = document.getElementById('resumeBtn');
    const mainMenuBtn = document.getElementById('mainMenuBtn');

    if (pauseBtn) {
        pauseBtn.addEventListener('click', () => {
            if (gameState === 'playing') {
                if (isPaused) {
                    resumeGame();
                } else {
                    pauseGame();
                }
            }
        });
    }
    if (resumeBtn) {
        resumeBtn.addEventListener('click', resumeGame);
    }
    if (mainMenuBtn) {
        mainMenuBtn.addEventListener('click', () => {
            if (confirm("Möchtest du die aktuelle Runde wirklich beenden und zum Hauptmenü zurückkehren?")) {
                gameState = 'start';
                isPaused = false;
                window.isPaused = false;
                
                // Hide pause overlay
                const pauseOverlay = document.getElementById('pauseOverlay');
                if (pauseOverlay) {
                    pauseOverlay.style.opacity = '0';
                    pauseOverlay.classList.add('hidden');
                }
                
                // Show start overlay
                const startOverlay = document.getElementById('startOverlay');
                if (startOverlay) {
                    startOverlay.classList.remove('hidden');
                    startOverlay.style.opacity = '1';
                }
                
                if (typeof applyLowPassFilter === 'function') {
                    applyLowPassFilter(false);
                }
                if (bgMusic && typeof bgMusic.pause === 'function') {
                    bgMusic.pause();
                }
                musicStarted = false;
                
                const bodies = Composite.allBodies(world);
                bodies.forEach(b => {
                    if (b.gameType === 'shape' || b.isBomb || b.isAtombombe || b.isSlowMo) {
                        Composite.remove(world, b);
                    }
                });
                activeShape = null;
                
                const pauseBtnHUD = document.getElementById('pauseBtn');
                if (pauseBtnHUD) pauseBtnHUD.classList.add('hidden');
            }
        });
    }

    // Bind Start and Pause menu Login Buttons
    const startLoginBtn = document.getElementById('startLoginBtn');
    const pauseLoginBtn = document.getElementById('pauseLoginBtn');
    const handleLoginClick = () => {
        showSettingsOverlay();
        const tabShopAccount = document.getElementById('tabShopAccount');
        if (tabShopAccount) {
            tabShopAccount.click();
        }
    };
    if (startLoginBtn) startLoginBtn.addEventListener('click', handleLoginClick);
    if (pauseLoginBtn) pauseLoginBtn.addEventListener('click', handleLoginClick);

    // Bind Start and Pause menu Gated Social Buttons
    const startLeaderboardBtn = document.getElementById('startLeaderboardBtn');
    const startFriendsBtn = document.getElementById('startFriendsBtn');
    const pauseLeaderboardBtn = document.getElementById('pauseLeaderboardBtn');
    const pauseFriendsBtn = document.getElementById('pauseFriendsBtn');

    if (startLeaderboardBtn) {
        startLeaderboardBtn.addEventListener('click', () => {
            if (checkLoginGate(startLeaderboardBtn, "die Rangliste")) {
                showHUDLeaderboardOverlay();
            }
        });
    }
    if (startFriendsBtn) {
        startFriendsBtn.addEventListener('click', () => {
            if (checkLoginGate(startFriendsBtn, "Freunde-Features")) {
                currentLeaderboardTab = 'friends';
                showHUDLeaderboardOverlay();
            }
        });
    }
    if (pauseLeaderboardBtn) {
        pauseLeaderboardBtn.addEventListener('click', () => {
            if (checkLoginGate(pauseLeaderboardBtn, "die Rangliste")) {
                showHUDLeaderboardOverlay();
            }
        });
    }
    if (pauseFriendsBtn) {
        pauseFriendsBtn.addEventListener('click', () => {
            if (checkLoginGate(pauseFriendsBtn, "Freunde-Features")) {
                currentLeaderboardTab = 'friends';
                showHUDLeaderboardOverlay();
            }
        });
    }

    // Initial setup
    updateHUDAvatar();
    checkAuthSession();
    updateStatsUI();
    updateAuthButtonsText();
});

// Overlay management
function showSettingsOverlay() {
    pauseGame();
    const el = document.getElementById('settingsOverlay');
    if (el) {
        el.classList.remove('hidden');
        setTimeout(() => el.style.opacity = '1', 50);
    }
}

function hideSettingsOverlay() {
    const el = document.getElementById('settingsOverlay');
    if (el) {
        el.style.opacity = '0';
        setTimeout(() => el.classList.add('hidden'), 300);
    }
}

function showRetentionOverlay() {
    const el = document.getElementById('retentionOverlay');
    if (el) {
        el.classList.remove('hidden');
        setTimeout(() => el.style.opacity = '1', 50);
    }
}

function hideRetentionOverlay() {
    const el = document.getElementById('retentionOverlay');
    if (el) {
        el.style.opacity = '0';
        setTimeout(() => el.classList.add('hidden'), 300);
    }
}

function showHUDLeaderboardOverlay() {
    const el = document.getElementById('hudLeaderboardOverlay');
    if (el) {
        el.classList.remove('hidden');
        setTimeout(() => el.style.opacity = '1', 50);
        updateLeaderboardTabClasses();
        loadLeaderboard();
    }
}

function hideHUDLeaderboardOverlay() {
    const el = document.getElementById('hudLeaderboardOverlay');
    if (el) {
        el.style.opacity = '0';
        setTimeout(() => el.classList.add('hidden'), 300);
    }
}

function updateLeaderboardTabClasses() {
    const tabWorldwide = document.getElementById('tabWorldwide');
    const tabFriends = document.getElementById('tabFriends');
    const hudTabWorldwide = document.getElementById('hudTabWorldwide');
    const hudTabFriends = document.getElementById('hudTabFriends');
    
    const activeClass = "px-2 py-0.5 border border-neonCyan text-neonCyan rounded-md bg-neonCyan/10 text-[10px] font-bold";
    const inactiveClass = "px-2 py-0.5 border border-white/10 text-gray-400 hover:text-white rounded-md text-[10px] font-bold";
    
    if (currentLeaderboardTab === 'worldwide') {
        if (tabWorldwide) tabWorldwide.className = activeClass;
        if (tabFriends) tabFriends.className = inactiveClass;
        if (hudTabWorldwide) hudTabWorldwide.className = activeClass;
        if (hudTabFriends) hudTabFriends.className = inactiveClass;
    } else {
        if (tabWorldwide) tabWorldwide.className = inactiveClass;
        if (tabFriends) tabFriends.className = activeClass;
        if (hudTabWorldwide) hudTabWorldwide.className = inactiveClass;
        if (hudTabFriends) hudTabFriends.className = activeClass;
    }
}

// Database & Local Backup Leaderboard Logic
let currentLeaderboardTab = 'worldwide';

async function loadLeaderboard() {
    const listContainers = [
        document.getElementById('leaderboardList'),
        document.getElementById('hudLeaderboardList')
    ].filter(el => el !== null);
    
    if (listContainers.length === 0) return;
    
    listContainers.forEach(listContainer => {
        listContainer.innerHTML = '<div class="text-center text-gray-500 py-4 font-orbitron animate-pulse">Lädt...</div>';
    });

    let list = [];

    if (supabaseClient) {
        try {
            if (currentLeaderboardTab === 'worldwide') {
                const { data, error } = await supabaseClient
                    .from('scores')
                    .select('*')
                    .order('score', { ascending: false })
                    .limit(10);
                if (error) throw error;
                list = data || [];
            } else {
                const { data: f1, error: err1 } = await supabaseClient
                    .from('friendships')
                    .select('user_id_2')
                    .eq('user_id_1', currentUserId);
                const { data: f2, error: err2 } = await supabaseClient
                    .from('friendships')
                    .select('user_id_1')
                    .eq('user_id_2', currentUserId);
                if (err1 || err2) throw (err1 || err2);
                
                const friendIds = new Set();
                friendIds.add(currentUserId);
                if (f1) f1.forEach(f => friendIds.add(f.user_id_2));
                if (f2) f2.forEach(f => friendIds.add(f.user_id_1));
                
                const { data, error } = await supabaseClient
                    .from('scores')
                    .select('*')
                    .in('id', Array.from(friendIds))
                    .order('score', { ascending: false })
                    .limit(10);
                if (error) throw error;
                list = data || [];
            }
        } catch(e) {
            console.error("Supabase fetch failed, falling back to local storage:", e);
            list = getLocalScores(currentLeaderboardTab);
        }
    } else {
        list = getLocalScores(currentLeaderboardTab);
    }

    renderLeaderboardList(list);
}

function getLeaderboardAvatarHtml(avatar, frame) {
    const avClass = avatar || 'free-1';
    const frClass = frame || 'frame-none';
    
    let innerHtml = '';
    if (avClass.startsWith('free-')) {
        innerHtml = `<div class="w-full h-full avatar-free-${avClass.split('-')[1]}"></div>`;
    } else {
        innerHtml = `<div class="w-full h-full avatar-premium avatar-prem-${avClass.split('-')[1]}"></div>`;
    }
    
    return `
        <div class="w-7 h-7 rounded-full flex items-center justify-center bg-darkBg relative ${frClass}">
            <div class="w-5.5 h-5.5 rounded-full overflow-hidden">
                ${innerHtml}
            </div>
        </div>
    `;
}

function renderLeaderboardList(list) {
    const listContainers = [
        document.getElementById('leaderboardList'),
        document.getElementById('hudLeaderboardList')
    ].filter(el => el !== null);
    
    if (listContainers.length === 0) return;
    
    listContainers.forEach(listContainer => {
        if (list.length === 0) {
            listContainer.innerHTML = '<div class="text-center text-gray-500 py-4 font-orbitron">Keine Einträge</div>';
            return;
        }

        listContainer.innerHTML = '';
        list.forEach((item, index) => {
            const row = document.createElement('div');
            row.className = `flex justify-between items-center py-1 border-b border-white/5 font-semibold text-xs ${item.id === currentUserId ? 'text-neonCyan font-bold' : 'text-gray-300'}`;
            
            let rankColor = 'text-gray-400';
            if (index === 0) rankColor = 'text-neonYellow font-bold';
            else if (index === 1) rankColor = 'text-gray-200 font-bold';
            else if (index === 2) rankColor = 'text-neonOrange font-bold';

            row.innerHTML = `
                <div class="flex items-center gap-2">
                    <span class="${rankColor} w-4 text-right">${index + 1}.</span>
                    ${getLeaderboardAvatarHtml(item.avatar, item.frame)}
                    <span class="truncate max-w-[120px] font-orbitron">${escapeHtml(item.player_name || 'Anonymous')}</span>
                </div>
                <div class="flex items-center gap-3">
                    <span class="text-[9px] text-neonGreen font-bold">Lvl ${item.level}</span>
                    <span class="text-white font-orbitron">${item.score}</span>
                </div>
            `;
            listContainer.appendChild(row);
        });
    });
}

function getLocalScores(tab) {
    let scores = [];
    try {
        const stored = localStorage.getItem('neon_merge_local_scores');
        if (stored) {
            scores = JSON.parse(stored);
        }
    } catch(e) {
        console.warn(e);
    }
    
    // For friends tab, filter to player's own local records
    if (tab === 'friends') {
        scores = scores.filter(s => s.id === currentUserId);
    }
    
    scores.sort((a, b) => b.score - a.score);
    return scores.slice(0, 10);
}

function saveLocalScore(name, score, level) {
    try {
        const stored = localStorage.getItem('neon_merge_local_scores');
        let scores = stored ? JSON.parse(stored) : [];
        scores.push({
            id: currentUserId,
            player_name: name,
            score: score,
            level: level,
            avatar: currentAvatar,
            frame: currentFrame,
            created_at: new Date().toISOString()
        });
        scores.sort((a, b) => b.score - a.score);
        scores = scores.slice(0, 50); // limit local storage history size
        localStorage.setItem('neon_merge_local_scores', JSON.stringify(scores));
    } catch(e) {
        console.warn(e);
    }
}

async function saveFriendship(inviteId) {
    if (!supabaseClient) return;
    try {
        await supabaseClient.from('friendships').upsert([
            { user_id_1: currentUserId, user_id_2: inviteId },
            { user_id_1: inviteId, user_id_2: currentUserId }
        ], { ignoreDuplicates: true });
        console.log("Friendship link established with:", inviteId);
    } catch(e) {
        console.warn("Failed to establish Supabase friendship:", e);
    }
}

async function submitScore() {
    const input = document.getElementById('playerNameInput');
    const btn = document.getElementById('submitScoreBtn');
    if (!input || !btn) return;

    const name = input.value.trim().substring(0, 16);
    if (!name) return;

    localStorage.setItem('neon_merge_player_name', name);
    btn.disabled = true;
    btn.textContent = 'SPEICHERT...';

    // Store locally as backup always
    saveLocalScore(name, score, level);

    if (supabaseClient && sessionUser) {
        try {
            const { error } = await supabaseClient.from('scores').upsert({
                id: sessionUser.id,
                player_name: name,
                score: score,
                level: level,
                avatar: currentAvatar,
                frame: currentFrame,
                created_at: new Date().toISOString()
            });
            if (error) throw error;
            btn.textContent = 'GESPEICHERT!';
        } catch(e) {
            console.error("Failed to upload score:", e);
            btn.textContent = 'NUR LOKAL GESPEICHERT';
        }
    } else {
        btn.textContent = 'GESPEICHERT (LOKAL)';
    }

    loadLeaderboard();
}

function saveShopState() {
    localStorage.setItem('neon_merge_coins', coins);
    localStorage.setItem('neon_merge_current_avatar', currentAvatar);
    localStorage.setItem('neon_merge_current_frame', currentFrame);
    localStorage.setItem('neon_merge_unlocked_avatars', JSON.stringify(unlockedAvatars));
    localStorage.setItem('neon_merge_unlocked_frames', JSON.stringify(unlockedFrames));
    updateStatsUI();
    updateHUDAvatar();
    syncShopStateToSupabase();
}

async function syncShopStateToSupabase() {
    if (!supabaseClient || !sessionUser) return;
    try {
        await supabaseClient.from('profiles').upsert({
            id: sessionUser.id,
            player_name: localStorage.getItem('neon_merge_player_name') || 'Anonymer Spieler',
            coins: coins,
            unlocked_avatars: unlockedAvatars,
            unlocked_frames: unlockedFrames,
            unlocked_tracks: unlockedTracks,
            current_avatar: currentAvatar,
            current_frame: currentFrame,
            updated_at: new Date().toISOString()
        });
    } catch(e) {
        console.warn("Failed to sync shop state to Supabase:", e);
    }
}

async function loadShopStateFromSupabase() {
    if (!supabaseClient || !sessionUser) return;
    try {
        const { data, error } = await supabaseClient
            .from('profiles')
            .select('*')
            .eq('id', sessionUser.id)
            .single();
        if (error && error.code !== 'PGRST116') throw error;
        if (data) {
            coins = data.coins !== undefined ? data.coins : coins;
            unlockedAvatars = data.unlocked_avatars || unlockedAvatars;
            unlockedFrames = data.unlocked_frames || unlockedFrames;
            unlockedTracks = data.unlocked_tracks || unlockedTracks;
            currentAvatar = data.current_avatar || currentAvatar;
            currentFrame = data.current_frame || currentFrame;
            
            localStorage.setItem('neon_merge_coins', coins);
            localStorage.setItem('neon_merge_unlocked_avatars', JSON.stringify(unlockedAvatars));
            localStorage.setItem('neon_merge_unlocked_frames', JSON.stringify(unlockedFrames));
            localStorage.setItem('neon_merge_current_avatar', currentAvatar);
            localStorage.setItem('neon_merge_current_frame', currentFrame);
            localStorage.setItem('neon_merge_unlocked_tracks', JSON.stringify(unlockedTracks));
            
            updateHUDAvatar();
            updateStatsUI();
            if (typeof updateHUDTrackLabel === 'function') updateHUDTrackLabel();
        }
    } catch(e) {
        console.warn("Failed to load shop state from Supabase:", e);
    }
}

// Authentication flow
async function loginWithProvider(provider) {
    if (!supabaseClient) {
        alert("Supabase ist nicht konfiguriert (SUPABASE_URL / KEY fehlen)!");
        return;
    }
    try {
        const { error } = await supabaseClient.auth.signInWithOAuth({
            provider: provider,
            options: {
                redirectTo: window.location.origin + window.location.pathname
            }
        });
        if (error) throw error;
    } catch(e) {
        console.error("Auth login failed:", e);
    }
}

async function logoutUser() {
    if (!supabaseClient) return;
    try {
        await supabaseClient.auth.signOut();
        sessionUser = null;
        localStorage.removeItem('neon_merge_user_id');
        location.reload();
    } catch(e) {
        console.error("Auth logout failed:", e);
    }
}

async function checkAuthSession() {
    if (!supabaseClient) return;
    try {
        const { data: { session }, error } = await supabaseClient.auth.getSession();
        if (session && session.user) {
            sessionUser = session.user;
            currentUserId = session.user.id;
            
            const nameEl = document.getElementById('userAccountName');
            const statusEl = document.getElementById('userAccountStatus');
            const googleBtn = document.getElementById('btnGoogleLogin');
            const appleBtn = document.getElementById('btnAppleLogin');
            const logoutBtn = document.getElementById('btnLogout');
            
            if (nameEl) nameEl.textContent = session.user.user_metadata.full_name || session.user.email || 'Registrierter Spieler';
            if (statusEl) statusEl.textContent = "Eingeloggt mit Supabase";
            if (googleBtn) googleBtn.classList.add('hidden');
            if (appleBtn) appleBtn.classList.add('hidden');
            if (logoutBtn) logoutBtn.classList.remove('hidden');
            
            await loadShopStateFromSupabase();
            updateAuthButtonsText();
        }
    } catch(e) {
        console.warn("Auth session check failed:", e);
    }
}

function updateHUDAvatar() {
    // 1. Settings Menu Avatar Update
    const frameEl = document.getElementById('currentAvatarFrame');
    const picEl = document.getElementById('currentAvatarPic');
    if (frameEl && picEl) {
        frameEl.className = "w-12 h-12 rounded-full flex items-center justify-center bg-darkBg relative " + currentFrame;
        picEl.className = "w-10 h-10 flex items-center justify-center text-xs font-bold font-orbitron rounded-full overflow-hidden";
        picEl.innerHTML = '';
        
        if (currentAvatar.startsWith('free-')) {
            const num = currentAvatar.split('-')[1];
            const avatarDiv = document.createElement('div');
            avatarDiv.className = `w-full h-full avatar-free-${num}`;
            picEl.appendChild(avatarDiv);
        } else if (currentAvatar.startsWith('prem-')) {
            const num = currentAvatar.split('-')[1];
            const avatarDiv = document.createElement('div');
            avatarDiv.className = `w-full h-full avatar-premium avatar-prem-${num}`;
            picEl.appendChild(avatarDiv);
        }
    }

    // 2. HUD Permanent Mini Profile Update
    const hudFrameEl = document.getElementById('hudProfileFrame');
    const hudPicEl = document.getElementById('hudProfilePic');
    const hudNameEl = document.getElementById('hudProfileName');
    
    if (hudFrameEl && hudPicEl) {
        hudFrameEl.className = "w-8 h-8 rounded-full flex items-center justify-center bg-darkBg relative " + currentFrame;
        hudPicEl.className = "w-6 h-6 flex items-center justify-center text-[10px] font-bold font-orbitron rounded-full overflow-hidden";
        hudPicEl.innerHTML = '';
        
        if (currentAvatar.startsWith('free-')) {
            const num = currentAvatar.split('-')[1];
            const avatarDiv = document.createElement('div');
            avatarDiv.className = `w-full h-full avatar-free-${num}`;
            hudPicEl.appendChild(avatarDiv);
        } else if (currentAvatar.startsWith('prem-')) {
            const num = currentAvatar.split('-')[1];
            const avatarDiv = document.createElement('div');
            avatarDiv.className = `w-full h-full avatar-premium avatar-prem-${num}`;
            hudPicEl.appendChild(avatarDiv);
        }
    }
    
    if (hudNameEl) {
        const nameEl = document.getElementById('userAccountName');
        hudNameEl.textContent = nameEl ? nameEl.textContent : 'Anonymer Spieler';
    }
}

function renderShopItems() {
    const avatarsContainer = document.getElementById('shopSubAvatars');
    const framesContainer = document.getElementById('shopSubFrames');
    const musicContainer = document.getElementById('shopSubMusic');
    
    const shopCoinVal = document.getElementById('shopCoinVal');
    if (shopCoinVal) shopCoinVal.textContent = coins;
    
    // 1. Render Avatars
    if (avatarsContainer) {
        avatarsContainer.innerHTML = '';
        
        for (let i = 1; i <= 5; i++) {
            const avatarId = `free-${i}`;
            const itemDiv = document.createElement('div');
            itemDiv.className = `flex flex-col items-center p-2 rounded-xl border bg-darkCard/40 transition-all ${currentAvatar === avatarId ? 'border-neonCyan shadow-neonCyan/10' : 'border-white/5'}`;
            
            const previewWrapper = document.createElement('div');
            previewWrapper.className = "w-10 h-10 flex items-center justify-center rounded-full mb-1";
            const avatarPreview = document.createElement('div');
            avatarPreview.className = `w-8 h-8 avatar-free-${i}`;
            previewWrapper.appendChild(avatarPreview);
            itemDiv.appendChild(previewWrapper);
            
            const nameSpan = document.createElement('span');
            nameSpan.className = "text-[9px] text-gray-400 font-semibold mb-1 truncate max-w-[80px]";
            nameSpan.textContent = `Vektor ${i}`;
            itemDiv.appendChild(nameSpan);
            
            const actionBtn = document.createElement('button');
            if (currentAvatar === avatarId) {
                actionBtn.className = "px-2 py-0.5 bg-neonCyan/20 text-neonCyan rounded text-[9px] font-bold";
                actionBtn.textContent = "AKTIV";
            } else {
                actionBtn.className = "px-2 py-0.5 bg-white/5 hover:bg-white/10 text-white rounded text-[9px] font-bold";
                actionBtn.textContent = "WÄHLEN";
                actionBtn.addEventListener('click', () => {
                    currentAvatar = avatarId;
                    saveShopState();
                    renderShopItems();
                });
            }
            itemDiv.appendChild(actionBtn);
            avatarsContainer.appendChild(itemDiv);
        }
        
        for (let i = 0; i < 30; i++) {
            const avatarId = `prem-${i}`;
            const isUnlocked = unlockedAvatars.indexOf(avatarId) !== -1;
            const price = 100;
            
            const itemDiv = document.createElement('div');
            itemDiv.className = `flex flex-col items-center p-2 rounded-xl border bg-darkCard/40 transition-all ${currentAvatar === avatarId ? 'border-neonCyan shadow-neonCyan/10' : 'border-white/5'}`;
            
            const previewWrapper = document.createElement('div');
            previewWrapper.className = "w-10 h-10 flex items-center justify-center rounded-full mb-1";
            const avatarPreview = document.createElement('div');
            avatarPreview.className = `w-8 h-8 avatar-premium avatar-prem-${i}`;
            previewWrapper.appendChild(avatarPreview);
            itemDiv.appendChild(previewWrapper);
            
            const nameSpan = document.createElement('span');
            nameSpan.className = "text-[9px] text-gray-400 font-semibold mb-1 truncate max-w-[80px]";
            nameSpan.textContent = `Cyber #${i + 1}`;
            itemDiv.appendChild(nameSpan);
            
            const actionBtn = document.createElement('button');
            if (currentAvatar === avatarId) {
                actionBtn.className = "px-2 py-0.5 bg-neonCyan/20 text-neonCyan rounded text-[9px] font-bold";
                actionBtn.textContent = "AKTIV";
            } else if (isUnlocked) {
                actionBtn.className = "px-2 py-0.5 bg-white/5 hover:bg-white/10 text-white rounded text-[9px] font-bold";
                actionBtn.textContent = "WÄHLEN";
                actionBtn.addEventListener('click', () => {
                    currentAvatar = avatarId;
                    saveShopState();
                    renderShopItems();
                });
            } else {
                actionBtn.className = "px-2 py-0.5 bg-neonYellow/20 hover:bg-neonYellow/30 text-neonYellow border border-neonYellow/30 rounded text-[9px] font-bold flex items-center gap-0.5";
                actionBtn.innerHTML = `🪙${price}`;
                actionBtn.addEventListener('click', () => {
                    if (coins >= price) {
                        coins -= price;
                        unlockedAvatars.push(avatarId);
                        currentAvatar = avatarId;
                        saveShopState();
                        renderShopItems();
                    } else {
                        alert("Nicht genug Neon-Coins!");
                    }
                });
            }
            itemDiv.appendChild(actionBtn);
            avatarsContainer.appendChild(itemDiv);
        }
    }
    
    // 2. Render Frames
    if (framesContainer) {
        framesContainer.innerHTML = '';
        const frameItems = [
            { id: 'frame-none', name: 'Kein Rahmen', price: 0 },
            { id: 'frame-cyan', name: 'Cyan Glow', price: 150 },
            { id: 'frame-gold', name: 'Gold Ring', price: 250 },
            { id: 'frame-pulse-red', name: 'Pulse Alarm', price: 350 },
            { id: 'frame-rainbow-rgb', name: 'Rainbow RGB', price: 600 },
            { id: 'frame-neon-matrix', name: 'Matrix Elite', price: 0, realPrice: 1.99 },
            { id: 'frame-cyber-glow', name: 'Cyber Overlord', price: 0, realPrice: 2.99 }
        ];
        
        frameItems.forEach(frame => {
            const isUnlocked = unlockedFrames.indexOf(frame.id) !== -1;
            const itemDiv = document.createElement('div');
            itemDiv.className = `flex flex-col items-center p-2.5 rounded-xl border bg-darkCard/40 transition-all ${currentFrame === frame.id ? 'border-neonCyan shadow-neonCyan/10' : 'border-white/5'}`;
            
            const previewFrame = document.createElement('div');
            previewFrame.className = `w-10 h-10 rounded-full flex items-center justify-center bg-darkBg relative ${frame.id}`;
            const avatarInner = document.createElement('div');
            avatarInner.className = "w-8 h-8 rounded-full overflow-hidden";
            
            if (currentAvatar.startsWith('free-')) {
                avatarInner.className += ` avatar-free-${currentAvatar.split('-')[1]}`;
            } else {
                avatarInner.className += ` avatar-premium avatar-prem-${currentAvatar.split('-')[1]}`;
            }
            previewFrame.appendChild(avatarInner);
            itemDiv.appendChild(previewFrame);
            
            const nameSpan = document.createElement('span');
            nameSpan.className = "text-[10px] text-gray-300 font-bold mt-1.5 mb-1";
            nameSpan.textContent = frame.name;
            itemDiv.appendChild(nameSpan);
            
            const actionBtn = document.createElement('button');
            if (currentFrame === frame.id) {
                actionBtn.className = "px-3 py-0.5 bg-neonCyan/20 text-neonCyan rounded text-[9px] font-bold";
                actionBtn.textContent = "AUSGERÜSTET";
            } else if (isUnlocked) {
                actionBtn.className = "px-3 py-0.5 bg-white/5 hover:bg-white/10 text-white rounded text-[9px] font-bold";
                actionBtn.textContent = "AUSWÄHLEN";
                actionBtn.addEventListener('click', () => {
                    currentFrame = frame.id;
                    saveShopState();
                    renderShopItems();
                });
            } else if (frame.realPrice !== undefined) {
                // Echtgeld: markanter grüner Button mit Euro/Dollar-Zeichen
                actionBtn.className = "px-3 py-0.5 bg-green-500 hover:bg-green-600 text-white rounded text-[9px] font-bold shadow-[0_0_6px_rgba(34,197,94,0.4)] transition-all";
                actionBtn.textContent = `€ ${frame.realPrice.toFixed(2)}`;
                actionBtn.addEventListener('click', () => {
                    alert(`Premium-Kauf erfolgreich! Rahmen "${frame.name}" wurde freigeschaltet. (Simulierter Checkout: € ${frame.realPrice})`);
                    unlockedFrames.push(frame.id);
                    currentFrame = frame.id;
                    saveShopState();
                    renderShopItems();
                });
            } else {
                // Neon Coins: gelber Button mit Coin-Icon
                actionBtn.className = "px-3 py-0.5 bg-neonYellow/20 hover:bg-neonYellow/30 text-neonYellow border border-neonYellow/30 rounded text-[9px] font-bold flex items-center justify-center gap-0.5";
                actionBtn.innerHTML = `🪙 ${frame.price}`;
                actionBtn.addEventListener('click', () => {
                    if (coins >= frame.price) {
                        coins -= frame.price;
                        unlockedFrames.push(frame.id);
                        currentFrame = frame.id;
                        saveShopState();
                        renderShopItems();
                    } else {
                        alert("Nicht genug Neon-Coins!");
                    }
                });
            }
            itemDiv.appendChild(actionBtn);
            framesContainer.appendChild(itemDiv);
        });
    }
    
    // 3. Render Music Tracks (renders both settings menu playlist and shop sub-tab list)
    const musicContainers = [
        document.getElementById('shopSubMusic'),
        document.getElementById('audioTabPlaylist')
    ].filter(el => el !== null);
    
    musicContainers.forEach(container => {
        container.innerHTML = '';
        TRACK_METADATA.forEach((track, index) => {
            const isUnlocked = unlockedTracks.indexOf(index) !== -1;
            const itemRow = document.createElement('div');
            itemRow.className = `flex justify-between items-center p-2 rounded-lg border bg-darkCard/40 ${currentTrackIndex === index ? 'border-neonCyan' : 'border-white/5'}`;
            
            const infoDiv = document.createElement('div');
            infoDiv.className = "flex flex-col max-w-[180px]";
            const titleSpan = document.createElement('span');
            titleSpan.className = "font-bold text-xs text-white truncate";
            titleSpan.textContent = track.title;
            
            const descSpan = document.createElement('span');
            descSpan.className = "text-[9px] font-semibold";
            if (isUnlocked) {
                descSpan.className += " text-neonGreen";
                descSpan.textContent = "Freigeschaltet";
            } else if (track.realPrice !== undefined) {
                descSpan.className += " text-neonMagenta";
                descSpan.textContent = `Premium Pack - €${track.realPrice.toFixed(2)}`;
            } else {
                descSpan.className += " text-gray-500";
                descSpan.textContent = `Gesperrt`;
            }
            
            infoDiv.appendChild(titleSpan);
            infoDiv.appendChild(descSpan);
            itemRow.appendChild(infoDiv);
            
            const actionBtn = document.createElement('button');
            if (currentTrackIndex === index) {
                actionBtn.className = "px-3 py-1 bg-neonCyan/20 text-neonCyan border border-neonCyan/30 rounded text-[10px] font-bold";
                actionBtn.textContent = "AKTIV";
            } else if (isUnlocked) {
                actionBtn.className = "px-3 py-1 bg-white/5 hover:bg-white/10 text-white border border-white/10 rounded text-[10px] font-bold";
                actionBtn.textContent = "WÄHLEN";
                actionBtn.addEventListener('click', () => {
                    currentTrackIndex = index;
                    if (bgMusic) {
                        bgMusic.src = PLAYLIST[index];
                        bgMusic.loop = true;
                        if (soundEnabled && !bgMusic.paused) {
                            bgMusic.play().then(() => initMusicRouting()).catch(e => console.warn(e));
                        }
                    }
                    updateHUDTrackLabel();
                    renderShopItems();
                });
            } else if (track.realPrice !== undefined) {
                // Echtgeld: markanter grüner Button mit Euro/Dollar-Zeichen
                actionBtn.className = "px-3 py-1 bg-green-500 hover:bg-green-600 text-white rounded text-[10px] font-bold shadow-[0_0_8px_rgba(34,197,94,0.4)] transition-all";
                actionBtn.textContent = `€ ${track.realPrice.toFixed(2)}`;
                actionBtn.addEventListener('click', () => {
                    alert(`Premium-Kauf erfolgreich! "${track.title}" wurde freigeschaltet. (Simulierter Checkout: € ${track.realPrice})`);
                    unlockedTracks.push(index);
                    localStorage.setItem('neon_merge_unlocked_tracks', JSON.stringify(unlockedTracks));
                    renderShopItems();
                });
            } else {
                // Neon Coins: gelber Button mit Coin-Icon
                actionBtn.className = "px-3 py-1 bg-neonYellow/20 hover:bg-neonYellow/30 text-neonYellow border border-neonYellow/30 rounded text-[10px] font-bold flex items-center gap-0.5";
                actionBtn.innerHTML = `🪙 ${track.price}`;
                actionBtn.addEventListener('click', () => {
                    if (coins >= track.price) {
                        coins -= track.price;
                        unlockedTracks.push(index);
                        localStorage.setItem('neon_merge_unlocked_tracks', JSON.stringify(unlockedTracks));
                        saveShopState();
                        renderShopItems();
                    } else {
                        alert("Nicht genug Neon-Coins!");
                    }
                });
            }
            itemRow.appendChild(actionBtn);
            container.appendChild(itemRow);
        });
    });
}

function escapeHtml(text) {
    const map = {
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#039;'
    };
    return text.replace(/[&<>"']/g, function(m) { return map[m]; });
}

// Process URL invite parameter
(async function processInvite() {
    const urlParams = new URLSearchParams(window.location.search);
    const inviteId = urlParams.get('invite');
    if (inviteId && inviteId !== currentUserId) {
        if (supabaseClient) {
            await saveFriendship(inviteId);
        } else {
            const interval = setInterval(async () => {
                if (supabaseClient) {
                    clearInterval(interval);
                    await saveFriendship(inviteId);
                }
            }, 500);
            setTimeout(() => clearInterval(interval), 5000);
        }
    }
    if (inviteId) {
        const cleanUrl = window.location.protocol + "//" + window.location.host + window.location.pathname;
        window.history.replaceState({ path: cleanUrl }, '', cleanUrl);
    }
})();

function endActiveEvent() {
    if (activeEvent === 'gravity') {
        if (engine) engine.gravity.x = 0;
    } else if (activeEvent === 'barrier') {
        if (barrierBody) {
            Composite.remove(world, barrierBody);
            barrierBody = null;
        }
    } else if (activeEvent === 'blackout') {
        window.isBlackoutActive = false;
        document.getElementById('headerHUD')?.classList.remove('opacity-0');
        document.getElementById('statsBar')?.classList.remove('opacity-0');
        document.getElementById('profileBar')?.classList.remove('opacity-0');
    }
    activeEvent = 'none';
    window.activeEvent = 'none';
    eventTriggerTimer = 20.0 + Math.random() * 10.0;
}
