import Phaser from 'phaser';
import { useEffect, useRef } from 'react';
import { getAntialias } from '../lib/graphics';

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
        // Sprite smoothing: a player setting (Settings > Affichage); off = crisp, pixelated sprites and a lighter render
        render: { antialias: getAntialias() },
      });
      // Scene data is dropped by Phaser if added before boot: wait for READY.
      const g = game;
      g.events.once(Phaser.Core.Events.READY, () => g.scene.add('main', scene, true, data));
    });
    return () => {
      cancelled = true;
      const g = game;
      if (!g) return;
      const gl = (g.renderer as { gl?: WebGLRenderingContext } | undefined)?.gl;
      g.destroy(true);
      // Phaser only destroys a game on its NEXT frame, and a hidden tab draws no frame: the game (its WebGL context,
      // textures, sprites) would stay in memory, one more for each fight of the auto mode. Finish the job now, and
      // release the GPU context at once (a removed canvas keeps it until the garbage collector comes by).
      setTimeout(() => {
        try {
          const internal = g as unknown as { pendingDestroy: boolean; runDestroy: () => void };
          if (internal.pendingDestroy) internal.runDestroy();
        } catch {
          /* already torn down */
        }
        try {
          gl?.getExtension('WEBGL_lose_context')?.loseContext();
        } catch {
          /* context already gone */
        }
      }, 0);
    };
  }, []);
  return <div ref={ref} className="phaser-overlay" />;
}
