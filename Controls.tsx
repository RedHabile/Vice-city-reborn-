import { useRef, useState, type ReactNode, type PointerEvent as RPE } from 'react';
import { input, type Game, type HudState } from '../game/game';

const noCtx = (e: { preventDefault: () => void }) => e.preventDefault();

function Stick({ inCar }: { inCar: boolean }) {
  const ref = useRef<HTMLDivElement>(null); const pid = useRef<number | null>(null); const [k, setK] = useState({ x: 0, y: 0 });
  const upd = (e: RPE) => {
    const r = ref.current!.getBoundingClientRect(); const cx = r.left + r.width / 2, cy = r.top + r.height / 2; const R = r.width * 0.36;
    let dx = e.clientX - cx, dy = e.clientY - cy; const m = Math.hypot(dx, dy); if (m > R) { dx *= R / m; dy *= R / m; }
    setK({ x: dx, y: dy }); const nx = dx / R, ny = -dy / R;
    input.moveX = Math.sign(nx) * Math.pow(Math.abs(nx), inCar ? 1.15 : 1); input.moveY = ny;
  };
  const end = () => { pid.current = null; setK({ x: 0, y: 0 }); input.moveX = 0; input.moveY = 0; };
  return (
    <div
      ref={ref} onContextMenu={noCtx}
      className="pointer-events-auto absolute select-none rounded-full border-2 border-white/30 bg-white/10 backdrop-blur-sm"
      style={{ left: 'calc(env(safe-area-inset-left) + 36px)', bottom: 'calc(env(safe-area-inset-bottom) + 34px)', width: 190, height: 190, touchAction: 'none' }}
      onPointerDown={(e) => { if (pid.current !== null) return; pid.current = e.pointerId; e.currentTarget.setPointerCapture(e.pointerId); upd(e); }}
      onPointerMove={(e) => { if (pid.current === e.pointerId) upd(e); }}
      onPointerUp={(e) => { if (pid.current === e.pointerId) end(); }} onPointerCancel={end}
    >
      {inCar && <><div className="absolute left-2 top-1/2 -translate-y-1/2 text-2xl text-white/40">◀</div><div className="absolute right-2 top-1/2 -translate-y-1/2 text-2xl text-white/40">▶</div></>}
      <div className="absolute rounded-full border-2 border-white/70 bg-white/40 shadow-lg" style={{ width: 82, height: 82, left: 95 - 41 + k.x, top: 95 - 41 + k.y }} />
    </div>
  );
}

function Hold({ label, sub, onDown, className, style, children }: { label?: string; sub?: string; onDown: (v: boolean) => void; className?: string; style?: React.CSSProperties; children?: ReactNode }) {
  const [on, setOn] = useState(false); const pid = useRef<number | null>(null);
  const set = (v: boolean) => { setOn(v); onDown(v); };
  return (
    <div
      onContextMenu={noCtx}
      className={`pointer-events-auto absolute flex select-none flex-col items-center justify-center rounded-2xl border-2 font-bold uppercase tracking-wide backdrop-blur-sm transition-transform ${on ? 'scale-95 border-white bg-white/50' : 'border-white/40 bg-black/30'} text-white ${className ?? ''}`}
      style={{ touchAction: 'none', ...style }}
      onPointerDown={(e) => { if (pid.current !== null) return; pid.current = e.pointerId; e.currentTarget.setPointerCapture(e.pointerId); set(true); }}
      onPointerUp={(e) => { if (pid.current === e.pointerId) { pid.current = null; set(false); } }} onPointerCancel={() => { pid.current = null; set(false); }}
    >
      {children}{label && <span className="text-lg">{label}</span>}{sub && <span className="text-[10px] font-normal opacity-70">{sub}</span>}
    </div>
  );
}

function Tap({ onTap, children, className, style }: { onTap: () => void; children: ReactNode; className?: string; style?: React.CSSProperties }) {
  return (
    <div onContextMenu={noCtx} onPointerDown={(e) => { e.preventDefault(); onTap(); }}
      className={`pointer-events-auto absolute flex select-none items-center justify-center rounded-full border-2 border-white/40 bg-black/35 text-white backdrop-blur-sm active:scale-90 active:bg-white/40 ${className ?? ''}`} style={{ touchAction: 'none', ...style }}>
      {children}
    </div>
  );
}

export function LookLayer() {
  const pid = useRef<number | null>(null); const last = useRef({ x: 0, y: 0 });
  return (
    <div
      className="absolute inset-0" style={{ touchAction: 'none' }} onContextMenu={noCtx}
      onPointerDown={(e) => { if (pid.current !== null) return; pid.current = e.pointerId; last.current = { x: e.clientX, y: e.clientY }; e.currentTarget.setPointerCapture(e.pointerId); }}
      onPointerMove={(e) => { if (pid.current !== e.pointerId) return; input.lookDX += e.clientX - last.current.x; input.lookDY += e.clientY - last.current.y; last.current = { x: e.clientX, y: e.clientY }; }}
      onPointerUp={(e) => { if (pid.current === e.pointerId) pid.current = null; }} onPointerCancel={() => { pid.current = null; }}
    />
  );
}

export function Controls({ hud, game }: { hud: HudState; game: Game }) {
  const R = 'calc(env(safe-area-inset-right) + ';
  const B = 'calc(env(safe-area-inset-bottom) + ';
  return (
    <div className="pointer-events-none absolute inset-0">
      <Stick inCar={hud.inCar} />
      {hud.inCar ? (
        <>
          <Hold label="GAZ" sub="accélérer" onDown={(v) => { input.gas = v ? 1 : 0; }} className="border-emerald-300/60 bg-emerald-500/30" style={{ right: R + '36px)', bottom: B + '34px)', width: 128, height: 200 }} />
          <Hold label="FREIN" sub="/ marche arrière" onDown={(v) => { input.brake = v ? 1 : 0; }} className="border-rose-300/60 bg-rose-500/30" style={{ right: R + '184px)', bottom: B + '34px)', width: 112, height: 140 }} />
          <Hold label="FREIN À MAIN" onDown={(v) => { input.hand = v; }} className="!text-xs" style={{ right: R + '184px)', bottom: B + '186px)', width: 112, height: 48 }} />
          <Hold label="🔊" onDown={(v) => { input.horn = v; }} className="!rounded-full" style={{ right: R + '36px)', bottom: B + '250px)', width: 64, height: 64 }} />
        </>
      ) : (
        <Hold label="COURIR" sub="maintenir" onDown={(v) => { input.sprint = v; }} className="border-sky-300/60 bg-sky-500/30" style={{ right: R + '36px)', bottom: B + '34px)', width: 140, height: 140 }} />
      )}
      {hud.prompt && (
        <div onContextMenu={noCtx} onPointerDown={(e) => { e.preventDefault(); game.interact(); }}
          className="pointer-events-auto absolute flex cursor-pointer select-none items-center gap-3 rounded-2xl border-2 border-amber-300 bg-amber-500/80 px-5 py-4 text-xl font-black text-black shadow-xl shadow-amber-500/40 active:scale-95"
          style={{ right: R + (hud.inCar ? '330px)' : '200px)'), bottom: B + '60px)', touchAction: 'none' }}>
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-black text-lg text-amber-300">E</span>{hud.prompt}
        </div>
      )}
      <Tap onTap={() => game.toggleCam()} className="h-14 w-14 text-2xl" style={{ right: R + '16px)', top: 'calc(env(safe-area-inset-top) + 74px)', opacity: hud.inCar ? 1 : 0.3 }}>🎥</Tap>
      <Tap onTap={() => game.toggleLights()} className="h-14 w-14 text-2xl" style={{ right: R + '16px)', top: 'calc(env(safe-area-inset-top) + 140px)', background: hud.lights ? 'rgba(250,220,90,.5)' : undefined }}>💡</Tap>
      <Tap onTap={() => game.toggleRadio()} className="h-14 w-14 text-2xl" style={{ right: R + '16px)', top: 'calc(env(safe-area-inset-top) + 206px)', background: hud.radio ? 'rgba(236,72,153,.5)' : undefined }}>📻</Tap>
      <Tap onTap={() => game.togglePause()} className="h-14 w-14 text-2xl" style={{ right: R + '16px)', top: 'calc(env(safe-area-inset-top) + 8px)' }}>⏸</Tap>
    </div>
  );
}
