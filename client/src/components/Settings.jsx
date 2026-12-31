import { useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import MenuPageShell from './MenuPageShell.jsx';
import { getMotionPreference, applyMotionPreference } from '../services/motionPreference.js';
import { getHapticsEnabled, setHapticsEnabled, triggerHaptic } from '../services/haptics.js';
import { useSoundSettings } from '@sounds';

export { getMotionPreference, applyMotionPreference };

export default function Settings({ navigateTo }) {
  const [motionMode, setMotionMode] = useState(getMotionPreference);
  const [hapticsEnabled, setHapticsEnabledState] = useState(getHapticsEnabled);
  const {
    bgmVolume,
    bgmMuted,
    setBgmVolume,
    toggleBgmMute,
    sfxVolume,
    sfxMuted,
    setSfxVolume,
    toggleSfxMute
  } = useSoundSettings();

  const handleSelectMotion = (mode) => {
    setMotionMode(mode);
    applyMotionPreference(mode);
    if (hapticsEnabled) triggerHaptic('light');
  };

  const handleToggleHaptics = () => {
    const next = !hapticsEnabled;
    setHapticsEnabledState(next);
    setHapticsEnabled(next);
    if (next) triggerHaptic('light');
  };

  return (
    <MenuPageShell activeRoute="SETTINGS" headerLabel="Preferences" navigateTo={navigateTo}>
      <main className="relative z-10 flex-1 max-w-2xl w-full mx-auto px-6 py-6 sm:py-8 flex flex-col justify-center overflow-y-auto">
        <div className="mb-6 sm:mb-8">
          <div className="flex items-center gap-2 mb-2">
            <span className="h-1.5 w-1.5 rounded-full bg-amber-400 animate-pulse" />
            <span className="text-[10px] uppercase font-bold tracking-[0.25em] text-amber-400">Battlefield Configuration</span>
          </div>
          <h1 className="font-almendra text-2xl sm:text-3xl md:text-4xl font-bold text-white tracking-wide">Settings & Controls</h1>
          <p className="text-xs sm:text-sm text-slate-300 mt-1 leading-relaxed">Customize sensory feedback, particle animations, and battlefield dynamics.</p>
        </div>

        <div className="divide-y divide-outline/20">
          <div className="py-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <div id="animations-label" className="text-base text-white font-medium">Animations</div>
              <div className="text-xs text-slate-300 mt-0.5">Control particle effects, screen shakes, and motion.</div>
            </div>

            <div role="radiogroup" aria-labelledby="animations-label" className="relative inline-flex rounded-full bg-white/[0.04] p-1 border border-outline/20 self-start sm:self-auto shrink-0 select-none">
              <div className={`absolute top-1 bottom-1 w-[calc(50%-4px)] rounded-full transition-all duration-300 ease-out pointer-events-none shadow-xs ${motionMode === 'reduced' ? 'left-[calc(50%)] bg-slate-200' : 'left-1 bg-ember-gold'}`} />

              <button type="button" role="radio" aria-checked={motionMode === 'full'} onClick={() => handleSelectMotion('full')} className={`relative z-10 min-h-8 w-20 py-1 text-xs font-semibold rounded-full transition-colors duration-200 cursor-pointer text-center ${motionMode === 'full' ? 'text-slate-950' : 'text-slate-300 hover:text-white'}`}>On</button>
              <button type="button" role="radio" aria-checked={motionMode === 'reduced'} onClick={() => handleSelectMotion('reduced')} className={`relative z-10 min-h-8 w-20 py-1 text-xs font-semibold rounded-full transition-colors duration-200 cursor-pointer text-center ${motionMode === 'reduced' ? 'text-slate-950' : 'text-slate-300 hover:text-white'}`}>Reduced</button>
            </div>
          </div>

          <div className="py-6 flex items-center justify-between gap-4">
            <div>
              <div id="vibration-label" className="text-base text-white font-medium">Vibration</div>
              <div className="text-xs text-slate-300 mt-0.5">Haptic feedback on moves and attacks on mobile.</div>
            </div>

            <button type="button" role="switch" aria-checked={hapticsEnabled} aria-labelledby="vibration-label" onClick={handleToggleHaptics} className="relative inline-flex h-11 w-14 shrink-0 cursor-pointer items-center justify-center rounded-full focus:outline-hidden focus-visible:ring-2 focus-visible:ring-amber-400">
              <span aria-hidden="true" className={`pointer-events-none relative inline-flex h-6 w-11 rounded-full p-0.5 transition-colors duration-200 ease-in-out ${hapticsEnabled ? 'bg-amber-400' : 'bg-slate-700'}`}>
                <span className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-md transition-transform duration-200 ease-in-out ${hapticsEnabled ? 'translate-x-5' : 'translate-x-0'}`} />
              </span>
            </button>
          </div>

          <div className="py-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <div className="text-base text-white font-medium flex items-center gap-2">
                <span>Music Volume</span>
                <span className="text-xs text-amber-400 font-mono">{bgmMuted || bgmVolume === 0 ? 'Muted' : `${Math.round(bgmVolume * 100)}%`}</span>
              </div>
              <div className="text-xs text-slate-300 mt-0.5">Main menu background music.</div>
            </div>

            <div className="flex items-center gap-3 w-full sm:w-56 shrink-0">
              <button type="button" onClick={() => { toggleBgmMute(); if (hapticsEnabled) triggerHaptic('light'); }} className={`min-h-11 min-w-11 p-2 rounded-full border transition-colors cursor-pointer flex items-center justify-center ${bgmMuted || bgmVolume === 0 ? 'border-red-500/40 bg-red-950/30 text-red-400 hover:bg-red-900/40' : 'border-outline/20 bg-white/[0.04] text-ember-gold hover:border-ember-gold/50'}`} title={bgmMuted ? 'Unmute music' : 'Mute music'} aria-label={bgmMuted ? 'Unmute music' : 'Mute music'}>
                {bgmMuted || bgmVolume === 0 ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              </button>

              <div className="relative flex-1 flex items-center">
                <input type="range" min="0" max="1" step="0.01" value={bgmMuted ? 0 : bgmVolume} onChange={(e) => { const val = parseFloat(e.target.value); if (bgmMuted && val > 0) { toggleBgmMute(); } setBgmVolume(val); }} className="w-full h-2 bg-slate-700 rounded-lg appearance-none cursor-pointer accent-amber-400 focus:outline-hidden" aria-label="Music volume slider" />
              </div>
            </div>
          </div>

          <div className="py-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <div className="text-base text-white font-medium flex items-center gap-2">
                <span>Sound Effects</span>
                <span className="text-xs text-amber-400 font-mono">{sfxMuted || sfxVolume === 0 ? 'Muted' : `${Math.round(sfxVolume * 100)}%`}</span>
              </div>
              <div className="text-xs text-slate-300 mt-0.5">Combat abilities, projectiles, and ambient effects.</div>
            </div>

            <div className="flex items-center gap-3 w-full sm:w-56 shrink-0">
              <button type="button" onClick={() => { toggleSfxMute(); if (hapticsEnabled) triggerHaptic('light'); }} className={`min-h-11 min-w-11 p-2 rounded-full border transition-colors cursor-pointer flex items-center justify-center ${sfxMuted || sfxVolume === 0 ? 'border-red-500/40 bg-red-950/30 text-red-400 hover:bg-red-900/40' : 'border-outline/20 bg-white/[0.04] text-ember-gold hover:border-ember-gold/50'}`} title={sfxMuted ? 'Unmute sound effects' : 'Mute sound effects'} aria-label={sfxMuted ? 'Unmute sound effects' : 'Mute sound effects'}>
                {sfxMuted || sfxVolume === 0 ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              </button>

              <div className="relative flex-1 flex items-center">
                <input type="range" min="0" max="1" step="0.01" value={sfxMuted ? 0 : sfxVolume} onChange={(e) => { const val = parseFloat(e.target.value); if (sfxMuted && val > 0) { toggleSfxMute(); } setSfxVolume(val); }} className="w-full h-2 bg-slate-700 rounded-lg appearance-none cursor-pointer accent-amber-400 focus:outline-hidden" aria-label="Sound effects volume slider" />
              </div>
            </div>
          </div>
        </div>
      </main>
    </MenuPageShell>
  );
}
