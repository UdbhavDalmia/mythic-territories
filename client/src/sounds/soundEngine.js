/**
 * Sound Engine for Mythic Territories
 * Features:
 * - 1:30 Full Orchestral Background Music (BGM) with sample-accurate Web Audio looping
 * - Zero-latency audio hardware looping (0 ms gap)
 * - Autoplay unlocking across all user gesture events
 * - Real-time volume control, persistent cookie preferences (cookies.js), and reactive hooks
 */

import { getSetting, setSetting } from '../services/cookies.js';

const STORAGE_KEYS = {
  BGM_VOLUME: 'mythic_bgm_volume',
  BGM_MUTED: 'mythic_bgm_muted',
  SFX_VOLUME: 'mythic_sfx_volume',
  SFX_MUTED: 'mythic_sfx_muted',
};

const BGM_TRACKS = {
  mainMenu: {
    src: '/sounds/music/bgm-main.ogg',
    fallback: '/sounds/music/bgm-main.mp3',
  },
};

const SFX_TRACKS = {
  entry: {
    src: '/sounds/sfx/entry.ogg',
    fallback: '/sounds/sfx/entry.mp3',
  },
  exit: {
    src: '/sounds/sfx/exit.ogg',
    fallback: '/sounds/sfx/exit.mp3',
  },
  matchmaking: {
    src: '/sounds/sfx/matchmaking.ogg',
    fallback: '/sounds/sfx/matchmaking.mp3',
  },
  victory: {
    src: '/sounds/sfx/victory.ogg',
    fallback: '/sounds/sfx/victory.mp3',
  },
  defeat: {
    src: '/sounds/sfx/defeat.ogg',
    fallback: '/sounds/sfx/defeat.mp3',
  },
};

class SoundEngine {
  constructor() {
    this.ctx = null;
    this.bgmGain = null;
    this.sfxGain = null;
    this.bgmSource = null;
    this.audioBufferCache = new Map();
    this.inflightBufferLoads = new Map();
    this.missingAudioSrcs = new Set();
    this.loopingSfx = new Map();
    this.currentTrackKey = null;
    this.shouldPlayBgm = false;
    this.subscribers = new Set();
    this.isUnlocked = false;
    this._cleanupAutoplay = null;
    this._stopBgmTimeoutId = null;
    this._maxBufferCache = 48;

    // Load initial persisted volume preferences
    this.bgmVolume = this._loadFloat(STORAGE_KEYS.BGM_VOLUME, 0.5);
    this.bgmMuted = this._loadBool(STORAGE_KEYS.BGM_MUTED, false);
    this.sfxVolume = this._loadFloat(STORAGE_KEYS.SFX_VOLUME, 0.7);
    this.sfxMuted = this._loadBool(STORAGE_KEYS.SFX_MUTED, false);

    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      this._initAutoplayListeners();
    }
  }

  _loadFloat(key, fallback) {
    const val = getSetting(key);
    if (val === null) return fallback;
    const parsed = parseFloat(val);
    return Number.isFinite(parsed) ? Math.min(Math.max(parsed, 0), 1) : fallback;
  }

  _loadBool(key, fallback) {
    const val = getSetting(key);
    if (val === null) return fallback;
    return val === 'true';
  }

  _notify() {
    const state = {
      bgmVolume: this.bgmVolume,
      bgmMuted: this.bgmMuted,
      sfxVolume: this.sfxVolume,
      sfxMuted: this.sfxMuted,
      currentTrack: this.currentTrackKey,
      isUnlocked: this.isUnlocked,
      isPlaying: Boolean(this.bgmSource && !this.bgmMuted && this.bgmVolume > 0),
    };
    this.subscribers.forEach((fn) => fn(state));
  }

  subscribe(listener) {
    this.subscribers.add(listener);
    return () => this.subscribers.delete(listener);
  }

  _getEffectiveSfxVolume() {
    return this.sfxMuted ? 0 : this.sfxVolume;
  }

  _getAudioContext() {
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
        this.bgmGain = this.ctx.createGain();
        this.bgmGain.gain.setValueAtTime(this._getEffectiveBgmVolume(), this.ctx.currentTime);
        this.bgmGain.connect(this.ctx.destination);
        this.sfxGain = this.ctx.createGain();
        this.sfxGain.gain.setValueAtTime(this._getEffectiveSfxVolume(), this.ctx.currentTime);
        this.sfxGain.connect(this.ctx.destination);
      }
    }
    return this.ctx;
  }

  _clearStopBgmTimeout() {
    if (this._stopBgmTimeoutId !== null) {
      clearTimeout(this._stopBgmTimeoutId);
      this._stopBgmTimeoutId = null;
    }
  }

  _initAutoplayListeners() {
    const events = ['pointerdown', 'pointerup', 'keydown', 'click', 'touchstart', 'touchend', 'wheel'];
    const cleanup = () => {
      events.forEach((event) => {
        window.removeEventListener(event, unlock, true);
      });
      if (this._cleanupAutoplay === cleanup) {
        this._cleanupAutoplay = null;
      }
    };
    this._cleanupAutoplay = cleanup;
    const unlock = () => {
      const ctx = this._getAudioContext();
      if (ctx && ctx.state === 'suspended') {
        ctx.resume().then(() => {
          if (ctx.state === 'running') {
            this.isUnlocked = true;
            cleanup();
            this._notify();
            if (this.shouldPlayBgm && this.currentTrackKey && !this.bgmSource) {
              this._startWebAudioSource(this.currentTrackKey, 1.8);
            }
          }
        }).catch(() => {});
      } else if (ctx && ctx.state === 'running') {
        this.isUnlocked = true;
        cleanup();
        this._notify();
        if (this.shouldPlayBgm && this.currentTrackKey && !this.bgmSource) {
          this._startWebAudioSource(this.currentTrackKey, 1.8);
        }
      }

      // Pre-warm warning SFX buffer on first user gesture to avoid first-play decode hitch
      if (SFX_TRACKS.invalidWarning?.src) {
        this._loadBuffer(SFX_TRACKS.invalidWarning.src).then((buf) => {
          if (!buf && SFX_TRACKS.invalidWarning.fallback) {
            return this._loadBuffer(SFX_TRACKS.invalidWarning.fallback);
          }
          return buf;
        }).catch(() => {});
      }
    };

    events.forEach((event) => {
      window.addEventListener(event, unlock, { passive: true, capture: true });
    });
  }

  async _loadBuffer(src) {
    if (!src || this.missingAudioSrcs.has(src)) return null;
    if (this.audioBufferCache.has(src)) {
      return this.audioBufferCache.get(src);
    }
    if (this.inflightBufferLoads.has(src)) {
      return this.inflightBufferLoads.get(src);
    }
    const ctx = this._getAudioContext();
    if (!ctx) return null;

    const loadPromise = (async () => {
      try {
        const response = await fetch(src);
        if (!response.ok) {
          this.missingAudioSrcs.add(src);
          return null;
        }
        const arrayBuffer = await response.arrayBuffer();
        const audioBuffer = await ctx.decodeAudioData(arrayBuffer);
        this.audioBufferCache.set(src, audioBuffer);
        this._enforceBufferCacheCap();
        return audioBuffer;
      } catch (err) {
        this.missingAudioSrcs.add(src);
        console.warn(`[SoundEngine] Failed to load/decode audio buffer: ${src}`, err);
        return null;
      } finally {
        this.inflightBufferLoads.delete(src);
      }
    })();

    this.inflightBufferLoads.set(src, loadPromise);
    return loadPromise;
  }

  _enforceBufferCacheCap() {
    if (this.audioBufferCache.size <= this._maxBufferCache) return;
    const activeBgm = this.currentTrackKey ? BGM_TRACKS[this.currentTrackKey] : null;
    for (const key of this.audioBufferCache.keys()) {
      if (this.audioBufferCache.size <= this._maxBufferCache) break;
      if (activeBgm && (key === activeBgm.src || key === activeBgm.fallback)) continue;
      this.audioBufferCache.delete(key);
    }
  }

  releaseBgmBuffers() {
    const activeBgm = this.currentTrackKey ? BGM_TRACKS[this.currentTrackKey] : null;
    Object.values(BGM_TRACKS).forEach((track) => {
      if (activeBgm && track === activeBgm && this.bgmSource) return;
      if (track.src) this.audioBufferCache.delete(track.src);
      if (track.fallback) this.audioBufferCache.delete(track.fallback);
    });
  }

  async _loadTrackBuffer(track) {
    if (!track) return null;
    let buffer = this.audioBufferCache.get(track.src) ||
      (track.fallback && this.missingAudioSrcs.has(track.src) ? this.audioBufferCache.get(track.fallback) : null);
    if (!buffer) {
      buffer = await this._loadBuffer(track.src);
      if (!buffer && track.fallback) {
        buffer = this.audioBufferCache.get(track.fallback) || await this._loadBuffer(track.fallback);
      }
    }
    return buffer;
  }

  _getEffectiveBgmVolume() {
    return this.bgmMuted ? 0 : this.bgmVolume;
  }

  /**
   * Play background music
   * @param {string} trackKey - 'mainMenu'
   * @param {number} fadeDuration - duration of fade-in in seconds
   */
  async playBgm(trackKey = 'mainMenu', fadeDuration = 1.8) {
    this.shouldPlayBgm = true;

    if (this.currentTrackKey === trackKey && this.bgmSource) {
      return;
    }

    this._clearStopBgmTimeout();
    this.currentTrackKey = trackKey;
    await this._startWebAudioSource(trackKey, fadeDuration);
  }

  async _startWebAudioSource(trackKey, fadeDuration = 1.8) {
    this._clearStopBgmTimeout();
    const ctx = this._getAudioContext();
    if (!ctx || ctx.state === 'suspended') return;

    const track = BGM_TRACKS[trackKey];
    if (!track) return;

    const buffer = await this._loadTrackBuffer(track);
    if (!buffer || !this.shouldPlayBgm || this.currentTrackKey !== trackKey || ctx.state === 'suspended') {
      return;
    }

    // Stop old source if active
    if (this.bgmSource) {
      try {
        this.bgmSource.stop();
        this.bgmSource.disconnect();
      } catch {/* empty */}
      this.bgmSource = null;
    }

    // Create AudioBufferSourceNode for 100% sample-accurate seamless looping
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true; // Exact zero-latency hardware buffer loop
    source.connect(this.bgmGain);

    const now = ctx.currentTime;
    const targetVol = this._getEffectiveBgmVolume();

    if (fadeDuration > 0) {
      this.bgmGain.gain.cancelScheduledValues(now);
      this.bgmGain.gain.setValueAtTime(0.0001, now);
      this.bgmGain.gain.linearRampToValueAtTime(targetVol, now + fadeDuration);
    } else {
      this.bgmGain.gain.setValueAtTime(targetVol, now);
    }

    source.start(0);
    this.bgmSource = source;

    if (ctx.state === 'running') {
      this.isUnlocked = true;
    }
    this._notify();
  }

  /**
   * Stop background music with smooth fade-out
   */
  stopBgm(fadeDuration = 0.5) {
    this.shouldPlayBgm = false;
    this.currentTrackKey = null;
    this._clearStopBgmTimeout();

    if (!this.bgmSource || !this.ctx) {
      this._notify();
      return;
    }

    const now = this.ctx.currentTime;
    const src = this.bgmSource;
    this.bgmSource = null;

    if (fadeDuration > 0) {
      this.bgmGain.gain.cancelScheduledValues(now);
      this.bgmGain.gain.setValueAtTime(this.bgmGain.gain.value, now);
      this.bgmGain.gain.linearRampToValueAtTime(0.0001, now + fadeDuration);
      this._stopBgmTimeoutId = setTimeout(() => {
        this._stopBgmTimeoutId = null;
        try {
          src.stop();
          src.disconnect();
        } catch {/* empty */}
      }, fadeDuration * 1000 + 50);
    } else {
      try {
        src.stop();
        src.disconnect();
      } catch {/* empty */}
    }

    this._notify();
  }

  /**
   * Adjust BGM Volume (0.0 to 1.0)
   */
  setBgmVolume(volume) {
    const num = Number(volume);
    if (!Number.isFinite(num)) return;
    const clamped = Math.max(0, Math.min(1, num));
    this.bgmVolume = clamped;
    setSetting(STORAGE_KEYS.BGM_VOLUME, clamped.toString());

    if (this.ctx && this.bgmGain) {
      const now = this.ctx.currentTime;
      this.bgmGain.gain.cancelScheduledValues(now);
      this.bgmGain.gain.setValueAtTime(this._getEffectiveBgmVolume(), now);
    }
    this._notify();
  }

  getBgmVolume() {
    return this.bgmVolume;
  }

  /**
   * Toggle or set BGM Mute
   */
  setBgmMuted(muted) {
    this.bgmMuted = Boolean(muted);
    setSetting(STORAGE_KEYS.BGM_MUTED, this.bgmMuted ? 'true' : 'false');

    if (this.ctx && this.bgmGain) {
      const now = this.ctx.currentTime;
      this.bgmGain.gain.cancelScheduledValues(now);
      this.bgmGain.gain.setValueAtTime(this._getEffectiveBgmVolume(), now);
    }
    this._notify();
  }

  getBgmMuted() {
    return this.bgmMuted;
  }

  registerSfxTrack(sfxKey, trackConfig) {
    if (sfxKey && trackConfig?.src) {
      SFX_TRACKS[sfxKey] = trackConfig;
    }
  }

  registerSfxTracks(tracksMap) {
    if (!tracksMap || typeof tracksMap !== 'object') return;
    Object.entries(tracksMap).forEach(([key, cfg]) => this.registerSfxTrack(key, cfg));
  }

  async playSfx(sfxKey, volumeScale = 1.0, options = {}) {
    if (this.sfxMuted || this.sfxVolume <= 0) return;
    const ctx = this._getAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    const track = SFX_TRACKS[sfxKey];
    if (!track) return;
    const buffer = await this._loadTrackBuffer(track);
    if (!buffer || this.sfxMuted || this.sfxVolume <= 0) return;
    const trackGain = Number.isFinite(track.volume) ? track.volume : 1;
    this._playBuffer(buffer, this.sfxGain, volumeScale * trackGain, options);
  }

  async startLoopingSfx(sfxKey, volumeScale = 0.5, fadeInSec = 0.45) {
    if (this.sfxMuted || this.sfxVolume <= 0) return;
    if (this.loopingSfx.has(sfxKey)) return;
    const ctx = this._getAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    const track = SFX_TRACKS[sfxKey];
    if (!track) return;

    this.loopingSfx.set(sfxKey, { pending: true });

    const buffer = await this._loadTrackBuffer(track);
    const entry = this.loopingSfx.get(sfxKey);
    if (!buffer || !entry || entry.cancelled || this.sfxMuted || this.sfxVolume <= 0) {
      this.loopingSfx.delete(sfxKey);
      return;
    }

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;

    const gainNode = ctx.createGain();
    const now = ctx.currentTime;
    const targetVol = Math.min(Math.max(volumeScale, 0), 1);
    gainNode.gain.setValueAtTime(0.001, now);
    gainNode.gain.linearRampToValueAtTime(targetVol, now + fadeInSec);

    source.connect(gainNode);
    gainNode.connect(this.sfxGain || ctx.destination);
    source.start(0);

    this.loopingSfx.set(sfxKey, { source, gainNode, pending: false });
  }

  stopLoopingSfx(sfxKey, fadeOutSec = 0.6) {
    const entry = this.loopingSfx.get(sfxKey);
    if (!entry) return;
    if (entry.pending) {
      entry.cancelled = true;
      this.loopingSfx.delete(sfxKey);
      return;
    }
    this.loopingSfx.delete(sfxKey);
    const ctx = this._getAudioContext();
    if (!ctx || !entry.source || !entry.gainNode) return;
    const now = ctx.currentTime;
    try {
      entry.gainNode.gain.cancelScheduledValues(now);
      entry.gainNode.gain.setValueAtTime(entry.gainNode.gain.value || 0.001, now);
      entry.gainNode.gain.linearRampToValueAtTime(0.0001, now + fadeOutSec);
      entry.source.onended = () => {
        try { entry.source.disconnect(); entry.gainNode.disconnect(); } catch { /* ignore */ }
      };
      entry.source.stop(now + fadeOutSec + 0.05);
    } catch {
      // ignore already-stopped source
    }
  }

  stopAllLoopingSfx(fadeOutSec = 0.35) {
    Array.from(this.loopingSfx.keys()).forEach((key) => this.stopLoopingSfx(key, fadeOutSec));
  }

  async unlock() {
    const ctx = this._getAudioContext();
    if (ctx && ctx.state === 'suspended') {
      await ctx.resume().catch(() => {});
    }
    this.isUnlocked = true;
    if (this._cleanupAutoplay) {
      this._cleanupAutoplay();
    }
    if (this.shouldPlayBgm && !this.bgmSource) {
      await this._startWebAudioSource(this.currentTrackKey || 'mainMenu', 1.8);
    }
    this._notify();
  }

  _playBuffer(buffer, gainNode, volumeScale, options = {}) {
    const ctx = this._getAudioContext();
    if (!ctx) return;
    const source = ctx.createBufferSource();
    source.buffer = buffer;

    const baseRate = Number.isFinite(options.playbackRate) ? options.playbackRate : 1;
    const jitter = Number.isFinite(options.pitchJitter) ? Math.max(0, Math.min(options.pitchJitter, 0.25)) : 0;
    if (baseRate !== 1 || jitter > 0) {
      const delta = jitter > 0 ? (Math.random() * 2 - 1) * jitter : 0;
      source.playbackRate.value = Math.max(0.5, Math.min(2, baseRate + delta));
    }

    const playGain = ctx.createGain();
    const now = ctx.currentTime;
    const base = gainNode && gainNode === this.sfxGain ? 1 : this._getEffectiveSfxVolume();
    const targetVol = Math.min(Math.max(base * volumeScale, 0), 1);
    playGain.gain.setValueAtTime(targetVol, now);

    const pan = Number.isFinite(options.pan) ? Math.max(-1, Math.min(1, options.pan)) : 0;
    let panner = null;
    if (pan !== 0 && typeof ctx.createStereoPanner === 'function') {
      panner = ctx.createStereoPanner();
      panner.pan.setValueAtTime(pan, now);
      source.connect(playGain);
      playGain.connect(panner);
      panner.connect(gainNode);
    } else {
      source.connect(playGain);
      playGain.connect(gainNode);
    }

    source.onended = () => {
      try {
        source.disconnect();
        playGain.disconnect();
        if (panner) panner.disconnect();
      } catch { /* ignore */ }
    };
    source.start(0);
  }

  setSfxVolume(volume) {
    const num = Number(volume);
    if (!Number.isFinite(num)) return;
    const clamped = Math.max(0, Math.min(1, num));
    this.sfxVolume = clamped;
    setSetting(STORAGE_KEYS.SFX_VOLUME, clamped.toString());
    if (this.ctx && this.sfxGain) {
      const now = this.ctx.currentTime;
      this.sfxGain.gain.cancelScheduledValues(now);
      this.sfxGain.gain.setValueAtTime(this._getEffectiveSfxVolume(), now);
    }
    this._notify();
  }

  getSfxVolume() {
    return this.sfxVolume;
  }

  setSfxMuted(muted) {
    this.sfxMuted = Boolean(muted);
    setSetting(STORAGE_KEYS.SFX_MUTED, this.sfxMuted ? 'true' : 'false');
    if (this.ctx && this.sfxGain) {
      const now = this.ctx.currentTime;
      this.sfxGain.gain.cancelScheduledValues(now);
      this.sfxGain.gain.setValueAtTime(this._getEffectiveSfxVolume(), now);
    }
    if (this.sfxMuted) {
      this.stopAllLoopingSfx(0.2);
    }
    this._notify();
  }

  getSfxMuted() {
    return this.sfxMuted;
  }
}

// Global Singleton
export const soundEngine = new SoundEngine();
export default soundEngine;
