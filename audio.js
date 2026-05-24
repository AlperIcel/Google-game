// Web Audio API Synthesizer for high-juice physical feedback

let audioCtx = null;
let soundEnabled = true;
let musicVolume = parseFloat(localStorage.getItem('neon_merge_music_volume') || '0.4');

const PLAYLIST = [
    './Musik/loop.mp3',
    './Musik/loop1.mp3',
    './Musik/loop3.mp3',
    './Musik/loop4.mp3',
    './Musik/loop5.mp3',
    './Musik/loop6.mp3',
    './Musik/loop7.mp3'
];

const TRACK_METADATA = [
    { title: "Ninety Nox - Intro Loop", price: 0, file: "loop.mp3" },
    { title: "Ninety Nox - Dark Mode", price: 150, file: "loop1.mp3" },
    { title: "Ninety Nox - Synthwave Cruise", price: 250, file: "loop3.mp3" },
    { title: "Ninety Nox - Club Dumper", price: 350, file: "loop4.mp3" },
    { title: "Ninety Nox - Hyper Drive", price: 450, file: "loop5.mp3" },
    { title: "Ninety Nox - Midnight Ride", price: 550, file: "loop6.mp3" },
    { title: "Ninety Nox - Retro Rave", price: 650, file: "loop7.mp3" },
    { title: "Ninety Nox - Platinum Edition", price: 0, realPrice: 1.99, file: "loop.mp3" },
    { title: "Ninety Nox - Cyberpunk Core", price: 0, realPrice: 2.99, file: "loop1.mp3" }
];

let unlockedTracks = [0];
try {
    const savedTracks = localStorage.getItem('neon_merge_unlocked_tracks');
    if (savedTracks) {
        unlockedTracks = JSON.parse(savedTracks);
    }
} catch(e) {
    console.warn("Failed loading unlocked tracks:", e);
}

function unlockTrack(index) {
    if (unlockedTracks.indexOf(index) === -1) {
        unlockedTracks.push(index);
        localStorage.setItem('neon_merge_unlocked_tracks', JSON.stringify(unlockedTracks));
        return true;
    }
    return false;
}

let currentTrackIndex = 0;
let bgMusic = null;
let musicStarted = false;

// Load initial sound setting from localStorage
if (localStorage.getItem('neon_merge_sound') !== null) {
    soundEnabled = localStorage.getItem('neon_merge_sound') === 'true';
}

function initAudio() {
    if (!audioCtx) {
        audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    }
    if (audioCtx.state === 'suspended') {
        audioCtx.resume();
    }
}

let musicSourceNode = null;
let musicLowPassFilter = null;

function initMusicRouting() {
    if (!audioCtx) initAudio();
    if (!musicSourceNode && bgMusic) {
        try {
            musicSourceNode = audioCtx.createMediaElementSource(bgMusic);
            musicLowPassFilter = audioCtx.createBiquadFilter();
            musicLowPassFilter.type = 'lowpass';
            musicLowPassFilter.frequency.value = 22000; // open
            
            musicSourceNode.connect(musicLowPassFilter);
            musicLowPassFilter.connect(audioCtx.destination);
        } catch(e) {
            console.warn("Routing exception (safe to ignore if already routed):", e);
        }
    }
}

function startMusic() {
    if (musicStarted) return;
    musicStarted = true;
    
    // Ensure AudioContext is initialized/resumed on user gesture
    initAudio();
    
    if (unlockedTracks.indexOf(currentTrackIndex) === -1) {
        currentTrackIndex = unlockedTracks[0] || 0;
    }
    
    bgMusic = new Audio(PLAYLIST[currentTrackIndex]);
    bgMusic.loop = true;
    bgMusic.volume = musicVolume;
    bgMusic.muted = !soundEnabled;
    
    bgMusic.play().then(() => {
        initMusicRouting();
        updateHUDTrackLabel();
    }).catch(err => {
        console.warn("Autoplay blocked, retrying on interaction:", err);
        musicStarted = false;
    });
}

function playNextTrack() {
    if (!bgMusic) {
        startMusic();
        return;
    }
    if (unlockedTracks.length === 0) unlockedTracks = [0];
    
    const currentPos = unlockedTracks.indexOf(currentTrackIndex);
    const nextPos = (currentPos + 1) % unlockedTracks.length;
    currentTrackIndex = unlockedTracks[nextPos];
    
    bgMusic.src = PLAYLIST[currentTrackIndex];
    bgMusic.loop = true;
    bgMusic.muted = !soundEnabled;
    
    if (soundEnabled) {
        bgMusic.play().then(() => {
            initMusicRouting();
            updateHUDTrackLabel();
        }).catch(e => console.warn(e));
    } else {
        updateHUDTrackLabel();
    }
}

function playHardDropImpactSound() {
    if (!soundEnabled) return;
    initAudio();
    try {
        const now = audioCtx.currentTime;
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        
        osc.type = 'sine';
        osc.frequency.setValueAtTime(80, now);
        osc.frequency.exponentialRampToValueAtTime(30, now + 0.25);
        
        gain.gain.setValueAtTime(0.6, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
        
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        
        osc.start();
        osc.stop(now + 0.25);
    } catch(e) {
        console.warn(e);
    }
}

function updateHUDTrackLabel() {
    const label = document.getElementById('currentTrackLabel');
    if (label) {
        const meta = TRACK_METADATA[currentTrackIndex];
        label.textContent = meta ? meta.title : "Kein Song";
    }
}

function toggleSound() {
    soundEnabled = !soundEnabled;
    localStorage.setItem('neon_merge_sound', soundEnabled);
    updateVolumeIcon();
    
    if (bgMusic) {
        bgMusic.muted = !soundEnabled;
        if (soundEnabled && bgMusic.paused) {
            bgMusic.play().catch(e => console.warn(e));
        }
    }
    
    if (soundEnabled) {
        initAudio();
        // Play a small confirmation beep
        playSynthBeep(440, 0.08, 'sine', 0.1);
    }
}

function updateVolumeIcon() {
    const volumeOn = document.getElementById('volumeOnIcon');
    const volumeOff = document.getElementById('volumeOffIcon');
    if (volumeOn && volumeOff) {
        if (soundEnabled) {
            volumeOn.classList.remove('hidden');
            volumeOff.classList.add('hidden');
        } else {
            volumeOn.classList.add('hidden');
            volumeOff.classList.remove('hidden');
        }
    }
}

// Helper: play a simple synth note
function playSynthBeep(frequency, duration, type = 'sine', volume = 0.2) {
    if (!soundEnabled) return;
    initAudio();
    
    try {
        const osc = audioCtx.createOscillator();
        const gainNode = audioCtx.createGain();
        
        osc.type = type;
        osc.frequency.value = frequency;
        
        gainNode.gain.setValueAtTime(volume, audioCtx.currentTime);
        gainNode.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration);
        
        osc.connect(gainNode);
        gainNode.connect(audioCtx.destination);
        
        osc.start();
        osc.stop(audioCtx.currentTime + duration);
    } catch (e) {
        console.warn("Audio error:", e);
    }
}

// 1. Drop Sound: short high-pitch "tick"
function playDropSound() {
    if (!soundEnabled) return;
    initAudio();
    
    try {
        const now = audioCtx.currentTime;
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        
        osc.type = 'sine';
        osc.frequency.setValueAtTime(600, now);
        osc.frequency.exponentialRampToValueAtTime(250, now + 0.08);
        
        gain.gain.setValueAtTime(0.12, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
        
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        
        osc.start();
        osc.stop(now + 0.08);
    } catch (e) {
        console.warn(e);
    }
}

// 2. Merge Sound: deep retro synth "Pop" (changes frequency/depth based on shape tier)
let lastMergeTimeForAudio = 0;
let audioComboCount = 0;

function playMergeSound(tier = 1) {
    if (!soundEnabled) return;
    initAudio();
    
    try {
        const nowTime = Date.now();
        if (nowTime - lastMergeTimeForAudio < 1000) {
            audioComboCount++;
        } else {
            audioComboCount = 0;
        }
        lastMergeTimeForAudio = nowTime;

        const pitchFactor = Math.min(2.5, 1.0 + audioComboCount * 0.15);
        const now = audioCtx.currentTime;
        
        // Base frequency decreases as tier increases (bigger shapes = deeper pops)
        const baseFreq = Math.max(160 - (tier * 12), 65) * pitchFactor;
        const targetFreq = baseFreq * 2.2;
        const duration = 0.18 + (tier * 0.02); // slightly longer for bigger shapes
        
        // Create nodes
        const osc1 = audioCtx.createOscillator(); // Main body
        const osc2 = audioCtx.createOscillator(); // Sub harmonic
        const noise = audioCtx.createOscillator(); // Crackle
        
        const gain1 = audioCtx.createGain();
        const gain2 = audioCtx.createGain();
        
        // Osc 1 settings (Triangle for warmth)
        osc1.type = 'triangle';
        osc1.frequency.setValueAtTime(baseFreq, now);
        osc1.frequency.exponentialRampToValueAtTime(targetFreq, now + duration);
        
        // Osc 2 settings (Sine for low punch)
        osc2.type = 'sine';
        osc2.frequency.setValueAtTime(baseFreq * 0.5, now);
        osc2.frequency.linearRampToValueAtTime(baseFreq * 0.7, now + duration * 0.5);
        
        // Gain envelopes
        gain1.gain.setValueAtTime(0.3, now);
        gain1.gain.exponentialRampToValueAtTime(0.001, now + duration);
        
        gain2.gain.setValueAtTime(0.4, now);
        gain2.gain.exponentialRampToValueAtTime(0.001, now + duration * 0.8);
        
        // Connections
        osc1.connect(gain1);
        osc2.connect(gain2);
        
        gain1.connect(audioCtx.destination);
        gain2.connect(audioCtx.destination);
        
        osc1.start();
        osc2.start();
        osc1.stop(now + duration);
        osc2.stop(now + duration);
        
        // Tiny noise burst for "Pop" attack
        playNoiseBurst(0.03, 0.15);
        
    } catch (e) {
        console.warn(e);
    }
}

// Noise burst for mechanical clicks/pops
function playNoiseBurst(duration, volume) {
    try {
        const bufferSize = audioCtx.sampleRate * duration;
        const buffer = audioCtx.createBuffer(1, bufferSize, audioCtx.sampleRate);
        const data = buffer.getChannelData(0);
        
        // Fill buffer with random noise
        for (let i = 0; i < bufferSize; i++) {
            data[i] = Math.random() * 2 - 1;
        }
        
        const noiseNode = audioCtx.createBufferSource();
        noiseNode.buffer = buffer;
        
        const filter = audioCtx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.value = 1000;
        
        const gainNode = audioCtx.createGain();
        gainNode.gain.setValueAtTime(volume, audioCtx.currentTime);
        gainNode.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration);
        
        noiseNode.connect(filter);
        filter.connect(gainNode);
        gainNode.connect(audioCtx.destination);
        
        noiseNode.start();
        noiseNode.stop(audioCtx.currentTime + duration);
    } catch (e) {
        // Fallback if buffer creation fails
    }
}

function playComboSound() {
    if (!soundEnabled) return;
    initAudio();
    try {
        const now = audioCtx.currentTime;
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        
        osc.type = 'sawtooth';
        // Sweep frequency downwards
        osc.frequency.setValueAtTime(180, now);
        osc.frequency.exponentialRampToValueAtTime(50, now + 0.5);
        
        const filter = audioCtx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(300, now);
        filter.frequency.exponentialRampToValueAtTime(80, now + 0.5);
        
        gain.gain.setValueAtTime(0.4, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.5);
        
        osc.connect(filter);
        filter.connect(gain);
        gain.connect(audioCtx.destination);
        
        osc.start();
        osc.stop(now + 0.5);
        
        playSynthBeep(880, 0.15, 'sine', 0.15);
    } catch(e) {
        console.warn(e);
    }
}

function playBombSound() {
    if (!soundEnabled) return;
    initAudio();
    try {
        const now = audioCtx.currentTime;
        
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(100, now);
        osc.frequency.linearRampToValueAtTime(20, now + 0.6);
        
        gain.gain.setValueAtTime(0.8, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.6);
        
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start();
        osc.stop(now + 0.6);
        
        playNoiseBurst(0.4, 0.6);
    } catch(e) {
        console.warn(e);
    }
}

function playAtombombeSound() {
    if (!soundEnabled) return;
    initAudio();
    try {
        const now = audioCtx.currentTime;
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        
        osc.type = 'sine';
        osc.frequency.setValueAtTime(80, now);
        osc.frequency.exponentialRampToValueAtTime(10, now + 1.2);
        
        gain.gain.setValueAtTime(0.9, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 1.2);
        
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        
        osc.start();
        osc.stop(now + 1.2);
        
        playNoiseBurst(0.8, 0.7);
    } catch(e) {
        console.warn(e);
    }
}

function playUltimateComboSound() {
    if (!soundEnabled) return;
    initAudio();
    try {
        const now = audioCtx.currentTime;
        
        const bufferSize = audioCtx.sampleRate * 0.6;
        const buffer = audioCtx.createBuffer(1, bufferSize, audioCtx.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < bufferSize; i++) {
            data[i] = Math.random() * 2 - 1;
        }
        
        const noiseNode = audioCtx.createBufferSource();
        noiseNode.buffer = buffer;
        
        const filter = audioCtx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(200, now);
        filter.frequency.exponentialRampToValueAtTime(8000, now + 0.5);
        filter.Q.setValueAtTime(8, now);
        
        const gainNode = audioCtx.createGain();
        gainNode.gain.setValueAtTime(0.3, now);
        gainNode.gain.exponentialRampToValueAtTime(0.001, now + 0.6);
        
        noiseNode.connect(filter);
        filter.connect(gainNode);
        gainNode.connect(audioCtx.destination);
        
        noiseNode.start();
        noiseNode.stop(now + 0.6);
        
        const osc = audioCtx.createOscillator();
        const oscGain = audioCtx.createGain();
        
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(440, now);
        osc.frequency.exponentialRampToValueAtTime(1760, now + 0.5);
        
        const oscFilter = audioCtx.createBiquadFilter();
        oscFilter.type = 'lowpass';
        oscFilter.frequency.setValueAtTime(3000, now);
        
        oscGain.gain.setValueAtTime(0.15, now);
        oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.5);
        
        osc.connect(oscFilter);
        oscFilter.connect(oscGain);
        oscGain.connect(audioCtx.destination);
        
        osc.start();
        osc.stop(now + 0.5);
    } catch(e) {
        console.warn(e);
    }
}

function applyLowPassFilter(enabled, duckMultiplier = 0.55) {
    if (!musicLowPassFilter) return;
    try {
        const now = audioCtx.currentTime;
        const targetFreq = enabled ? 350 : 22000;
        musicLowPassFilter.frequency.exponentialRampToValueAtTime(targetFreq, now + 0.3);
        if (bgMusic) {
            bgMusic.volume = enabled ? musicVolume * duckMultiplier : musicVolume;
        }
    } catch(e) {
        console.warn(e);
    }
}

function setMusicVolume(vol) {
    musicVolume = vol;
    localStorage.setItem('neon_merge_music_volume', vol);
    if (bgMusic) {
        if (window.isPaused) {
            bgMusic.volume = vol * 0.20;
        } else if (musicLowPassFilter && musicLowPassFilter.frequency.value < 1000) {
            bgMusic.volume = vol * 0.55;
        } else {
            bgMusic.volume = vol;
        }
    }
}

function playHeartbeatSound() {
    if (!soundEnabled) return;
    initAudio();
    try {
        const now = audioCtx.currentTime;
        
        const osc1 = audioCtx.createOscillator();
        const gain1 = audioCtx.createGain();
        osc1.type = 'sine';
        osc1.frequency.setValueAtTime(60, now);
        osc1.frequency.exponentialRampToValueAtTime(20, now + 0.08);
        gain1.gain.setValueAtTime(0.35, now);
        gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
        osc1.connect(gain1);
        gain1.connect(audioCtx.destination);
        osc1.start();
        osc1.stop(now + 0.08);
        
        const osc2 = audioCtx.createOscillator();
        const gain2 = audioCtx.createGain();
        osc2.type = 'sine';
        osc2.frequency.setValueAtTime(50, now + 0.15);
        osc2.frequency.exponentialRampToValueAtTime(15, now + 0.23);
        gain2.gain.setValueAtTime(0.25, now + 0.15);
        gain2.gain.exponentialRampToValueAtTime(0.001, now + 0.23);
        osc2.connect(gain2);
        gain2.connect(audioCtx.destination);
        osc2.start(now + 0.15);
        osc2.stop(now + 0.23);
    } catch(e) {
        console.warn(e);
    }
}

// 3. Game Over Sound: descending sorrowful synth progression
function playGameOverSound() {
    if (!soundEnabled) return;
    initAudio();
    
    try {
        const now = audioCtx.currentTime;
        const notes = [220, 196, 174, 130, 98]; // Descending A minor
        
        notes.forEach((freq, idx) => {
            const time = now + (idx * 0.15);
            const duration = 0.3;
            
            const osc = audioCtx.createOscillator();
            const gain = audioCtx.createGain();
            
            osc.type = 'sawtooth';
            osc.frequency.setValueAtTime(freq, time);
            osc.frequency.linearRampToValueAtTime(freq * 0.8, time + duration);
            
            // Add a lowpass filter to make it sound muffled/sad
            const filter = audioCtx.createBiquadFilter();
            filter.type = 'lowpass';
            filter.frequency.setValueAtTime(800, time);
            filter.frequency.exponentialRampToValueAtTime(100, time + duration);
            
            gain.gain.setValueAtTime(0.15, time);
            gain.gain.exponentialRampToValueAtTime(0.001, time + duration);
            
            osc.connect(filter);
            filter.connect(gain);
            gain.connect(audioCtx.destination);
            
            osc.start(time);
            osc.stop(time + duration);
        });
    } catch (e) {
        console.warn(e);
    }
}

// Bind audio UI toggles on load
function playSlowMoSound() {
    if (!soundEnabled) return;
    initAudio();
    try {
        const now = audioCtx.currentTime;
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        
        osc.type = 'sine';
        // Sweep frequency downwards to sound like slowing down time
        osc.frequency.setValueAtTime(800, now);
        osc.frequency.exponentialRampToValueAtTime(100, now + 0.8);
        
        gain.gain.setValueAtTime(0.4, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.8);
        
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        
        osc.start();
        osc.stop(now + 0.8);
    } catch(e) {
        console.warn(e);
    }
}

window.addEventListener('DOMContentLoaded', () => {
    updateVolumeIcon();
    const soundToggle = document.getElementById('soundToggle');
    if (soundToggle) {
        soundToggle.addEventListener('click', toggleSound);
    }
});
