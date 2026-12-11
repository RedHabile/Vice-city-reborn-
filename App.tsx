import { useEffect, useRef, useState } from 'react';
import { Game, type HudState } from './game/game';
import { Controls, LookLayer } from './ui/Controls';
import { Cinematic, DialogueBox, GaragePanel, Hud, Loading, PauseMenu, Title } from './ui/Overlays';

let singleton: Game | null = null;

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [hud, setHud] = useState<HudState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [game, setGame] = useState<Game | null>(null);

  useEffect(() => {
    const cv = canvasRef.current!;
    try {
      if (!singleton) {
        singleton = new Game(cv);
        singleton.onHud = (h) => setHud(h);
        (window as unknown as { __game: Game }).__game = singleton;
        singleton.init().catch((e) => { console.error(e); setError(String(e?.message ?? e)); });
      } else singleton.onHud = (h) => setHud(h);
      setGame(singleton);
    } catch (e) { setError(String((e as Error).message)); }
  }, []);

  const mode = hud?.mode ?? 'loading';
  const playing = mode === 'play' || mode === 'dialogue';
  return (
    <div className="fixed inset-0 overflow-hidden bg-black" style={{ height: '100dvh' }}>
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full outline-none" style={{ touchAction: 'none' }} />
      {game && hud && playing && <LookLayer />}
      {game && hud && mode !== 'title' && mode !== 'loading' && mode !== 'cinematic' && <Hud hud={hud} game={game} />}
      {game && hud && playing && <Controls hud={hud} game={game} />}
      {game && hud && mode === 'dialogue' && <DialogueBox hud={hud} game={game} />}
      {game && hud && mode === 'cinematic' && <Cinematic hud={hud} game={game} />}
      {game && hud && mode === 'garage' && <GaragePanel hud={hud} game={game} />}
      {game && hud && mode === 'pause' && <PauseMenu hud={hud} game={game} />}
      {game && hud && mode === 'title' && <Title hud={hud} game={game} />}
      {mode === 'loading' && !error && <Loading hud={hud} />}
      {error && (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-black p-8 text-center text-white">
          <div><h2 className="text-2xl font-bold text-red-400">Impossible de démarrer le jeu</h2><p className="mt-2 text-white/70">{error}</p><p className="mt-4 text-sm text-white/50">WebGL2 est requis (Safari iOS 15+ / iPadOS 15+).</p></div>
        </div>
      )}
    </div>
  );
}
