/**
 * Domain-Driven Unit Sound Registry
 * Aggregates per-unit audio track manifests and registers them with the SoundEngine.
 */
import { soundEngine } from './soundEngine.js';
import { ASH_TYRANT_SOUND_TRACKS } from '../units/ashTyrant/sounds.js';
import { FROST_LORD_SOUND_TRACKS } from '../units/frostLord/sounds.js';
import { SOUL_LINKER_SOUND_TRACKS } from '../units/soulLinker/sounds.js';
import { GLACIAL_MAGE_SOUND_TRACKS } from '../units/glacialMage/sounds.js';
import { ICE_WEAVER_SOUND_TRACKS } from '../units/iceWeaver/sounds.js';
import { ICE_WISP_SOUND_TRACKS } from '../units/iceWisp/sounds.js';
import { ASH_REAPER_SOUND_TRACKS } from '../units/ashReaper/sounds.js';
import { MAGMA_SHAPER_SOUND_TRACKS } from '../units/magmaShaper/sounds.js';
import { YETI_SOUNDS } from '../units/yeti/sounds.js';
import { GLACIAL_BRUTE_SOUNDS } from '../units/glacialBrute/sounds.js';
import { SOUL_FREEZE_SOUNDS } from '../units/soulFreeze/sounds.js';

export const UNIT_SOUND_TRACKS = {
  ...ASH_TYRANT_SOUND_TRACKS,
  ...FROST_LORD_SOUND_TRACKS,
  ...SOUL_LINKER_SOUND_TRACKS,
  ...GLACIAL_MAGE_SOUND_TRACKS,
  ...ICE_WEAVER_SOUND_TRACKS,
  ...ICE_WISP_SOUND_TRACKS,
  ...ASH_REAPER_SOUND_TRACKS,
  ...MAGMA_SHAPER_SOUND_TRACKS,
  ...YETI_SOUNDS,
  ...GLACIAL_BRUTE_SOUNDS,
  ...SOUL_FREEZE_SOUNDS,
};

soundEngine.registerSfxTracks({
  ...UNIT_SOUND_TRACKS,
  invalidWarning: {
    src: '/sounds/sfx/invalidWarning.ogg',
    fallback: '/sounds/sfx/invalidWarning.mp3',
  },
});
