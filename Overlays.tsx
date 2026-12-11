import { useEffect, useRef } from 'react';
import type { Game, HudState } from '../game/game';

export function Loading({ hud }: { hud: HudState | null }) {
  const p = hud?.loading ?? 0;
  return (
    <div className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-gradient-to-b from-[#0b0720] via-[#1b0b3a] to-[#3a0d4d] text-white">
      <h1 className="bg-gradient-to-r from-fuchsia-400 via-pink-300 to-cyan-300 bg-clip-text text-5xl font-black tracking-widest text-transparent">VICE CITY REBORN</h1>
      <div className="mt-8 h-2 w-72 overflow-hidden rounded-full bg-white/15"><div className="h-full rounded-full bg-gradient-to-r from-fuchsia-500 to-cyan-400 transition-all" style={{ width: `${Math.round(p * 100)}%` }} /></div>
      <p className="mt-3 text-sm text-white/70">{hud?.stage ?? 'Démarrage'}…</p>
    </div>
  );
}

export function Title({ hud, game }: { hud: HudState; game: Game }) {
  return (
    <div className="absolute inset-0 z-40 flex flex-col items-center justify-between bg-gradient-to-t from-black/70 via-transparent to-black/50 px-6 py-8 text-white">
      <div className="mt-6 text-center">
        <div className="text-sm tracking-[0.6em] text-cyan-200/90">NEO VICE · 2041</div>
        <h1 className="bg-gradient-to-r from-fuchsia-400 via-pink-300 to-cyan-300 bg-clip-text text-6xl font-black leading-tight tracking-wider text-transparent drop-shadow-[0_0_24px_rgba(236,72,153,0.6)] md:text-7xl">VICE CITY<br />REBORN</h1>
      </div>
      <div className="flex w-full max-w-sm flex-col gap-3">
        <button className="rounded-2xl border-2 border-fuchsia-300 bg-fuchsia-600/80 py-4 text-2xl font-black tracking-wide shadow-lg shadow-fuchsia-500/40 active:scale-95" onClick={() => game.newGame()}>NOUVELLE PARTIE</button>
        {hud.hasSave && <button className="rounded-2xl border-2 border-cyan-300 bg-cyan-600/70 py-4 text-2xl font-black tracking-wide active:scale-95" onClick={() => game.continueGame()}>CONTINUER</button>}
        <p className="mt-2 text-center text-xs text-white/70">Conseil iPad : « Partager → Sur l’écran d’accueil » pour jouer en plein écran. Joystick à gauche · Gaz/Frein à droite · glisse au centre pour la caméra.</p>
      </div>
    </div>
  );
}

export function Hud({ hud, game }: { hud: HudState; game: Game }) {
  const mm = useRef<HTMLCanvasElement>(null);
  useEffect(() => { game.minimap = mm.current; }, [game]);
  const t = hud.timer;
  return (
    <div className="pointer-events-none absolute inset-0 text-white" style={{ fontFamily: 'ui-rounded, system-ui, sans-serif' }}>
      <div className="absolute" style={{ left: 'calc(env(safe-area-inset-left) + 12px)', top: 'calc(env(safe-area-inset-top) + 10px)' }}>
        <canvas ref={mm} width={300} height={300} className="rounded-full shadow-xl shadow-black/50" style={{ width: 150, height: 150 }} />
        <div className="mt-1 w-[150px] rounded-lg bg-black/50 px-2 py-1 text-center text-xs font-semibold">{hud.place}</div>
        <div className="mt-1 h-3 w-[150px] overflow-hidden rounded-full bg-black/50"><div className="h-full bg-gradient-to-r from-rose-500 to-emerald-400" style={{ width: `${hud.health}%` }} /></div>
      </div>
      <div className="absolute left-1/2 top-2 flex -translate-x-1/2 flex-col items-center gap-1" style={{ top: 'calc(env(safe-area-inset-top) + 8px)' }}>
        <div className="rounded-full bg-black/50 px-4 py-1 text-xs font-bold uppercase tracking-widest text-fuchsia-300">{hud.mission}</div>
        {hud.objective && (
          <div className="max-w-[520px] rounded-xl border border-amber-300/50 bg-black/60 px-4 py-2 text-center text-base font-semibold text-amber-200">
            {hud.objective}{hud.objDist !== null && <span className="ml-2 text-white/80">· {hud.objDist} m</span>}
          </div>
        )}
        {t !== null && <div className={`rounded-lg px-4 py-1 text-3xl font-black tabular-nums ${t < 15 ? 'bg-red-600/80' : 'bg-black/60'}`}>⏱ {Math.floor(t / 60)}:{String(t % 60).padStart(2, '0')}</div>}
      </div>
      <div className="absolute text-right" style={{ right: 'calc(env(safe-area-inset-right) + 88px)', top: 'calc(env(safe-area-inset-top) + 10px)' }}>
        <div className="text-3xl font-black text-emerald-300 drop-shadow-[0_2px_4px_rgba(0,0,0,0.8)]">{hud.cash} $</div>
        <div className="text-lg font-bold drop-shadow-[0_2px_4px_rgba(0,0,0,0.8)]">{hud.clock} · {hud.weather}</div>
        <div className="text-[10px] opacity-60">{hud.fps} FPS · {hud.quality}</div>
      </div>
      {hud.inCar && (
        <div className="absolute left-1/2 -translate-x-1/2 text-center" style={{ bottom: 'calc(env(safe-area-inset-bottom) + 16px)' }}>
          <div className="flex items-end justify-center gap-3 rounded-2xl bg-black/45 px-6 py-2 backdrop-blur-sm">
            <div className="text-6xl font-black tabular-nums leading-none">{hud.speed}</div>
            <div className="pb-1 text-left text-xs leading-tight text-white/70">km/h<br /><span className="text-xl font-bold text-amber-300">{hud.gear === 0 ? 'N' : hud.gear}</span></div>
          </div>
          <div className="mx-auto mt-1 h-2 w-52 overflow-hidden rounded-full bg-black/50"><div className="h-full" style={{ width: `${Math.min(100, hud.rpm * 100)}%`, background: hud.rpm > 0.85 ? '#ef4444' : '#38bdf8' }} /></div>
          <div className="mx-auto mt-1 h-1.5 w-52 overflow-hidden rounded-full bg-black/50"><div className="h-full bg-orange-400" style={{ width: `${hud.carHp}%` }} /></div>
        </div>
      )}
      {hud.toast && <div className="absolute left-1/2 -translate-x-1/2 rounded-xl bg-black/70 px-5 py-2 text-lg font-bold text-white" style={{ top: '34%' }}>{hud.toast}</div>}
    </div>
  );
}

export function DialogueBox({ hud, game }: { hud: HudState; game: Game }) {
  const d = hud.dialogue; if (!d) return null;
  return (
    <div className="absolute inset-0 z-30 flex items-end justify-center" onPointerDown={(e) => { e.preventDefault(); game.advance(); }} style={{ touchAction: 'none' }}>
      <div className="mb-6 w-[min(860px,92vw)] rounded-2xl border-2 border-cyan-300/60 bg-gradient-to-b from-[#0d1226]/95 to-[#1a1040]/95 p-5 text-white shadow-2xl" style={{ marginBottom: 'calc(env(safe-area-inset-bottom) + 24px)' }}>
        <div className="mb-1 text-sm font-black uppercase tracking-widest text-fuchsia-300">{d.who}</div>
        <div className="text-xl leading-snug">{d.text}</div>
        <div className="mt-3 flex items-center justify-between text-xs text-white/60"><span>{d.i + 1} / {d.n}</span><span className="animate-pulse">Touchez pour continuer ▶</span></div>
      </div>
    </div>
  );
}

export function Cinematic({ hud, game }: { hud: HudState; game: Game }) {
  const c = hud.caption;
  return (
    <div className="absolute inset-0 z-30 text-white">
      <div className="absolute left-0 right-0 top-0 h-[11%] bg-black" /><div className="absolute bottom-0 left-0 right-0 h-[11%] bg-black" />
      {c && (
        <div className="absolute inset-x-0 bottom-[16%] text-center">
          <div className={c.big ? 'bg-gradient-to-r from-fuchsia-400 via-pink-300 to-cyan-300 bg-clip-text text-6xl font-black tracking-widest text-transparent' : 'text-3xl font-bold italic drop-shadow-lg'}>{c.text}</div>
          {c.sub && <div className="mt-2 text-lg text-white/80">{c.sub}</div>}
        </div>
      )}
      <button className="absolute right-6 rounded-full border border-white/50 bg-black/50 px-5 py-2 text-sm font-bold" style={{ bottom: '13%' }} onPointerDown={(e) => { e.preventDefault(); game.skipCinematic(); }}>PASSER ▶▶</button>
    </div>
  );
}

export function GaragePanel({ hud, game }: { hud: HudState; game: Game }) {
  const g = hud.garage; if (!g) return null;
  return (
    <div className="absolute inset-0 z-40 flex items-center justify-center bg-black/55 p-4 text-white">
      <div className="max-h-full w-[min(760px,95vw)] overflow-auto rounded-3xl border-2 border-amber-300/70 bg-gradient-to-b from-[#1a1325] to-[#0c0a14] p-6 shadow-2xl">
        <div className="flex items-center justify-between"><h2 className="text-3xl font-black text-amber-300">RIVERA MOTORS</h2><div className="text-2xl font-black text-emerald-300">{g.cash} $</div></div>
        <h3 className="mt-4 text-sm font-bold uppercase tracking-widest text-white/60">Véhicules</h3>
        <div className="mt-2 grid grid-cols-3 gap-3">
          {g.cars.map((c) => (
            <button key={c.id} disabled={!c.owned} onClick={() => game.garageSelect(c.id)} className={`rounded-xl border-2 p-3 text-left ${c.id === g.cur ? 'border-amber-300 bg-amber-400/20' : 'border-white/20 bg-white/5'} ${c.owned ? '' : 'opacity-40'}`}>
              <div className="h-3 w-full rounded" style={{ background: c.color }} />
              <div className="mt-2 text-lg font-bold">{c.name}</div><div className="text-xs text-white/60">{c.owned ? `État ${c.hp} %` : 'Verrouillé (missions)'}</div>
            </button>
          ))}
        </div>
        <h3 className="mt-4 text-sm font-bold uppercase tracking-widest text-white/60">Peinture</h3>
        <div className="mt-2 flex flex-wrap gap-3">{g.colors.map((c) => <button key={c} onClick={() => game.garagePaint(c)} className="h-12 w-12 rounded-full border-2 border-white/60 active:scale-90" style={{ background: c }} />)}</div>
        <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <button className="rounded-xl bg-orange-500 py-3 text-lg font-black active:scale-95" onClick={() => game.garageRepair()}>🔧 Réparer</button>
          <button className="rounded-xl bg-indigo-500 py-3 text-lg font-black active:scale-95" onClick={() => game.garageSleep()}>🌙 Dormir + Sauver</button>
          <button className="rounded-xl bg-cyan-600 py-3 text-lg font-black active:scale-95" onClick={() => game.saveGame()}>💾 Sauvegarder</button>
          <button className="rounded-xl bg-white/20 py-3 text-lg font-black active:scale-95" onClick={() => game.closeGarage()}>Fermer</button>
        </div>
      </div>
    </div>
  );
}

export function PauseMenu({ hud, game }: { hud: HudState; game: Game }) {
  const B = 'rounded-xl bg-white/15 px-4 py-3 text-lg font-bold active:scale-95 active:bg-white/30';
  return (
    <div className="absolute inset-0 z-40 flex items-center justify-center bg-black/60 p-4 text-white">
      <div className="max-h-full w-[min(680px,95vw)] overflow-auto rounded-3xl border-2 border-fuchsia-400/60 bg-[#120c22]/95 p-6">
        <h2 className="text-3xl font-black text-fuchsia-300">PAUSE</h2>
        <button className="mt-4 w-full rounded-xl bg-fuchsia-600 py-4 text-2xl font-black active:scale-95" onClick={() => game.setPaused(false)}>▶ REPRENDRE</button>
        <h3 className="mt-5 text-xs font-bold uppercase tracking-widest text-white/60">Graphismes · {hud.quality}</h3>
        <div className="mt-2 grid grid-cols-4 gap-2">{(['auto', 0, 1, 2] as const).map((q) => <button key={String(q)} className={B} onClick={() => game.setQuality(q)}>{q === 'auto' ? 'Auto' : ['Basse', 'Moy.', 'Haute'][q]}</button>)}</div>
        <h3 className="mt-5 text-xs font-bold uppercase tracking-widest text-white/60">Météo & heure</h3>
        <div className="mt-2 grid grid-cols-4 gap-2">
          <button className={B} onClick={() => game.setWeather('clear')}>☀️ Clair</button><button className={B} onClick={() => game.setWeather('cloudy')}>⛅ Nuages</button>
          <button className={B} onClick={() => game.setWeather('rain')}>🌧 Pluie</button><button className={B} onClick={() => game.setWeather('fog')}>🌫 Brume</button>
        </div>
        <div className="mt-2 grid grid-cols-4 gap-2">
          <button className={B} onClick={() => game.setHour(7)}>Matin</button><button className={B} onClick={() => game.setHour(13)}>Midi</button>
          <button className={B} onClick={() => game.setHour(18.3)}>Soir</button><button className={B} onClick={() => game.setHour(23)}>Nuit</button>
        </div>
        <h3 className="mt-5 text-xs font-bold uppercase tracking-widest text-white/60">Volume</h3>
        <input type="range" min={0} max={100} defaultValue={80} className="mt-2 w-full" onChange={(e) => game.setVolume(Number(e.target.value) / 100)} />
        <div className="mt-5 grid grid-cols-2 gap-3"><button className={B} onClick={() => game.saveGame()}>💾 Sauvegarder</button><button className={B} onClick={() => game.quitToTitle()}>🏠 Menu principal</button></div>
      </div>
    </div>
  );
}
