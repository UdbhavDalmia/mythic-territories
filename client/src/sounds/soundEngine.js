/**
 * Sound Engine for Mythic Territories
 * Features:
 * - 1:30 Full Orchestral Background Music (BGM) with sample-accurate Web Audio looping
 * - Zero-latency audio hardware looping (0 ms gap)
 * - Autoplay unlocking across all user gesture events
 * - Real-time volume control, persistent localStorage preferences, and reactive hooks
 */

const STORAGE_KEYS = {
  BGM_VOLUME: 'mythic_bgm_volume',
  BGM_MUTED: 'mythic_bgm_muted',
  SFX_VOLUME: 'mythic_sfx_volume',
  SFX_MUTED: 'mythic_sfx_muted',
};

const BGM_TRACKS = {
  mainMenu: {
    src: '/sounds/bgm-main.ogg',
    fallback: '/sounds/bgm-main.mp3',
  },
};

const SFX_TRACKS = {
  entry: {
    src: '/sounds/entry.ogg',
    fallback: '/sounds/entry.mp3',
  },
  exit: {
    src: '/sounds/exit.ogg',
    fallback: '/sounds/exit.mp3',
  },
  matchmaking: {
    src: '/sounds/matchmaking.ogg',
    fallback: '/sounds/matchmaking.mp3',
  },
  victory: {
    src: '/sounds/victory.ogg',
    fallback: '/sounds/victory.mp3',
  },
  defeat: {
    src: '/sounds/defeat.mp3',
    fallback: '/sounds/defeat.ogg',
  },
};

class SoundEngine {
  constructor() {
    this.ctx = null;
    this.bgmGain = null;
    this.sfxGain = null;
    this.bgmSource = null;
    this.audioBufferCache = new Map();
    this.currentTrackKey = null;
    this.shouldPlayBgm = false;
    this.subscribers = new Set();
    this.isUnlocked = false;

    // Load initial persisted volume preferences
    this.bgmVolume = this._loadFloat(STORAGE_KEYS.BGM_VOLUME, 0.5);
    this.bgmMuted = this._loadBool(STORAGE_KEYS.BGM_MUTED, false);
    this.sfxVolume = this._loadFloat(STORAGE_KEYS.SFX_VOLUME, 0.7);
    this.sfxMuted = this._loadBool(STORAGE_KEYS.SFX_MUTED, false);

    if (typeof window !== 'undefined') {
      this._initAutoplayListeners();
    }
  }

  _loadFloat(key, fallback) {
    if (typeof localStorage === 'undefined') return fallback;
    const val = localStorage.getItem(key);
    if (val === null) return fallback;
    const parsed = parseFloat(val);
    return Number.isFinite(parsed) ? Math.min(Math.max(parsed, 0), 1) : fallback;
  }

  _loadBool(key, fallback) {
    if (typeof localStorage === 'undefined') return fallback;
    const val = localStorage.getItem(key);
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

  _getAudioContext() {
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
        this.bgmGain = this.ctx.createGain();
        this.bgmGain.gain.setValueAtTime(this._getEffectiveBgmVolume(), this.ctx.currentTime);
        this.bgmGain.connect(this.ctx.destination);
        this.sfxGain = this.ctx.createGain();
        this.sfxGain.connect(this.ctx.destination);
      }
    }
    return this.ctx;
  }

  _initAutoplayListeners() {
    const unlock = () => {
      const ctx = this._getAudioContext();
      if (ctx && ctx.state === 'suspended') {
        ctx.resume().then(() => {
          this.isUnlocked = true;
          this._notify();
          if (this.shouldPlayBgm && this.currentTrackKey && !this.bgmSource) {
            this._startWebAudioSource(this.currentTrackKey);
          }
        }).catch(() => {});
      } else if (ctx && ctx.state === 'running') {
        this.isUnlocked = true;
        this._notify();
        if (this.shouldPlayBgm && this.currentTrackKey && !this.bgmSource) {
          this._startWebAudioSource(this.currentTrackKey);
        }
      }

      ['pointerdown', 'pointerup', 'keydown', 'click', 'touchstart', 'touchend', 'wheel'].forEach((event) => {
        window.removeEventListener(event, unlock, true);
      });
    };

    ['pointerdown', 'pointerup', 'keydown', 'click', 'touchstart', 'touchend', 'wheel'].forEach((event) => {
      window.addEventListener(event, unlock, { once: true, passive: true, capture: true });
    });

    // Preload main track immediately
    this._preloadTrack('mainMenu');
  }

  async _loadBuffer(src) {
    if (this.audioBufferCache.has(src)) {
      return this.audioBufferCache.get(src);
    }
    const ctx = this._getAudioContext();
    if (!ctx) return null;

    try {
      const response = await fetch(src);
      if (!response.ok) return null;
      const arrayBuffer = await response.arrayBuffer();
      const audioBuffer = await ctx.decodeAudioData(arrayBuffer);
      this.audioBufferCache.set(src, audioBuffer);
      return audioBuffer;
    } catch (err) {
      console.warn(`[SoundEngine] Failed to load/decode audio buffer: ${src}`, err);
      return null;
    }
  }

  async _preloadTrack(trackKey) {
    const track = BGM_TRACKS[trackKey];
    if (track) {
      await this._loadBuffer(track.src);
    }
  }

  _getEffectiveBgmVolume() {
    return this.bgmMuted ? 0 : this.bgmVolume;
  }

  /**
   * Play background music
   * @param {string} trackKey - 'mainMenu'
   * @param {number} fadeDuration - duration of fade-in in seconds
   */
  async playBgm(trackKey = 'mainMenu', fadeDuration = 0.8) {
    this.shouldPlayBgm = true;

    if (this.currentTrackKey === trackKey && this.bgmSource) {
      return;
    }

    this.currentTrackKey = trackKey;
    await this._startWebAudioSource(trackKey, fadeDuration);
  }

  async _startWebAudioSource(trackKey, fadeDuration = 0.8) {
    const ctx = this._getAudioContext();
    if (!ctx) return;

    const track = BGM_TRACKS[trackKey];
    if (!track) return;

    const buffer = await this._loadBuffer(track.src);
    if (!buffer || !this.shouldPlayBgm || this.currentTrackKey !== trackKey) {
      return;
    }

    // Stop old source if active
    if (this.bgmSource) {
      try {
        this.bgmSource.stop();
        this.bgmSource.disconnect();
      } catch (_) {}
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
      this.bgmGain.gain.setValueAtTime(0, now);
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
      setTimeout(() => {
        try {
          src.stop();
          src.disconnect();
        } catch (_) {}
      }, fadeDuration * 1000 + 50);
    } else {
      try {
        src.stop();
        src.disconnect();
      } catch (_) {}
    }

    this._notify();
  }

  /**
   * Adjust BGM Volume (0.0 to 1.0)
   */
  setBgmVolume(volume) {
    const clamped = Math.max(0, Math.min(1, volume));
    this.bgmVolume = clamped;
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEYS.BGM_VOLUME, clamped.toString());
    }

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
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEYS.BGM_MUTED, this.bgmMuted ? 'true' : 'false');
    }

    if (this.ctx && this.bgmGain) {
      const now = this.ctx.currentTime;
      this.mainBgmGain = this.bgmGain;
      this.bgmGain.gain.cancelScheduledValues(now);
      this.bgmGain.gain.setValueAtTime(this._getEffectiveBgmVolume(), now);
    }
    this._notify();
  }

  getBgmMuted() {
    return this.bgmMuted;
  }

  async playSfx(sfxKey, volumeScale = 1.0) {
    if (this.sfxMuted || this.sfxVolume <= 0) return;
    const ctx = this._getAudioContext();
    if (!ctx) return;
    const track = SFX_TRACKS[sfxKey];
    if (!track) return;
    if (this.audioBufferCache.has(sfxKey)) {
      const buffer = this.audioBufferCache.get(sfxKey);
      this._playBuffer(buffer, this.sfxGain, volumeScale);
      return;
    }
    const buffer = await this._loadBuffer(track.src);
    if (!buffer) return;
    this.audioBufferCache.set(sfxKey, buffer);
    this._playBuffer(buffer, this.sfxGain, volumeScale);
  }

  _playBuffer(buffer, gainNode, volumeScale) {
    const ctx = this._getAudioContext();
    if (!ctx) return;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(gainNode);
    const now = ctx.currentTime;
    const targetVol = Math.min(Math.max(this.sfxVolume * volumeScale, 0), 1);
    gainNode.gain.setValueAtTime(targetVol, now);
    source.start(0);
  }

  setSfxVolume(volume) {
    const clamped = Math.max(0, Math.min(1, volume));
    this.sfxVolume = clamped;
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEYS.SFX_VOLUME, clamped.toString());
    }
    this._notify();
  }

  getSfxVolume() {
    return this.sfxVolume;
  }

  setSfxMuted(muted) {
    this.sfxMuted = Boolean(muted);
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEYS.SFX_MUTED, this.sfxMuted ? 'true' : 'false');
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
