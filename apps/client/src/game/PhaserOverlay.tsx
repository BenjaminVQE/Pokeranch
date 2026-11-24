import Phaser from 'phaser';
import { useEffect, useRef } from 'react';

/** Mounts a transparent full-screen Phaser game running a single scene, destroyed on unmount. */
export function PhaserOverlay({ scene, data }: { scene: typeof Phaser.Scene; data: object }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let game: Phaser.Game | null = null;
    let cancelled = false;
    void document.fonts.ready.then(() => {
      if (cancelled || !ref.current) return;
      game = new Phaser.Game({
        type: Phaser.AUTO,
        parent: ref.current,
        transparent: true,
        scale: { mode: Phaser.Scale.RESIZE, width: '100%', height: '100%' },
        banner: false,
        audio: { noAudio: true },
        // A battle needs no more than 45 fps: it spares the CPU/GPU (and the fan) of weaker machines
        fps: { target: 45, limit: 45 },
        render: { powerPreference: 'default', antialias: false, batchSize: 2048 },
      });
      // Scene data is dropped by Phaser if added before boot: wait for READY.
      const g = game;
      g.events.once(Phaser.Core.Events.READY, () => g.scene.add('main', scene, true, data));
    });
    return () => {
      cancelled = true;
      game?.destroy(true);
    };
  }, []);
  return <div ref={ref} className="phaser-overlay" />;
}
