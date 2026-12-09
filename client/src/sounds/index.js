import { useState, useEffect } from 'react';
import { soundEngine } from './soundEngine.js';
import './unitSounds.js';

export { soundEngine };
export default soundEngine;

/**
 * Custom React Hook to subscribe to Sound Engine settings (Volume, Mute)
 */
export function useSoundSettings() {
  const [settings, setSettings] = useState(() => ({
    bgmVolume: soundEngine.getBgmVolume(),
    bgmMuted: soundEngine.getBgmMuted(),
    sfxVolume: soundEngine.getSfxVolume(),
    sfxMuted: soundEngine.getSfxMuted(),
  }));

  useEffect(() => {
    return soundEngine.subscribe((state) => {
      setSettings((prev) => ({
        ...prev,
        bgmVolume: state.bgmVolume,
        bgmMuted: state.bgmMuted,
        sfxVolume: state.sfxVolume,
        sfxMuted: state.sfxMuted,
      }));
    });
  }, []);

  return {
    ...settings,
    setBgmVolume: (v) => soundEngine.setBgmVolume(v),
    setBgmMuted: (m) => soundEngine.setBgmMuted(m),
    toggleBgmMute: () => soundEngine.setBgmMuted(!soundEngine.getBgmMuted()),
    setSfxVolume: (v) => soundEngine.setSfxVolume(v),
    setSfxMuted: (m) => soundEngine.setSfxMuted(m),
    toggleSfxMute: () => soundEngine.setSfxMuted(!soundEngine.getSfxMuted()),
  };
}
