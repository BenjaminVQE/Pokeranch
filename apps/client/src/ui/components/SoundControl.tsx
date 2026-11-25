import { useState } from 'react';
import { syncMusicMute } from '../../audio/music';
import { getVolumes, isMuted, setMuted, setVolume, sfx } from '../../audio/sfx';

/** Mute toggle + volume sliders (effects / cries), shown in the account menu */
export function SoundSettings() {
  const [muted, setM] = useState(isMuted());
  const [vol, setVol] = useState(getVolumes());
  const change = (kind: 'effects' | 'cries', v: number) => {
    setVolume(kind, v);
    setVol(getVolumes());
  };
  return (
    <>
      <button
        className={`btn small ${muted ? 'btn-red' : 'btn-ghost'}`}
        onClick={() => {
          setMuted(!muted);
          syncMusicMute();
          setM(!muted);
        }}
      >
        {muted ? '🔇 Son coupé' : '🔊 Couper le son'}
      </button>
      <label>
        <span>Effets</span>
        <input
          type="range"
          min={0}
          max={100}
          value={Math.round(vol.effects * 100)}
          disabled={muted}
          onChange={(e) => change('effects', Number(e.target.value) / 100)}
          onMouseUp={() => sfx.coin(2)}
          onTouchEnd={() => sfx.coin(2)}
        />
        <b>{Math.round(vol.effects * 100)}</b>
      </label>
      <label>
        <span>Cris</span>
        <input
          type="range"
          min={0}
          max={100}
          value={Math.round(vol.cries * 100)}
          disabled={muted}
          onChange={(e) => change('cries', Number(e.target.value) / 100)}
        />
        <b>{Math.round(vol.cries * 100)}</b>
      </label>
    </>
  );
}
