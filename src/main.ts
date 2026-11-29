import './style.css';
import { Game } from './game';
import { loadTuning, tuning } from './data/tuning';
import { Hud } from './ui/hud';
import { TunePanel } from './ui/tunePanel';

declare global {
  interface Window {
    __moonknight?: { game: Game; tuning: typeof tuning; snapshot: () => ReturnType<Game['snapshot']> };
  }
}

function canvasOk(): boolean {
  try {
    return !!document.createElement('canvas').getContext('2d');
  } catch {
    return false;
  }
}

function boot(): void {
  const canvas = document.getElementById('view') as HTMLCanvasElement;
  if (new URLSearchParams(location.search).has('poser')) {
    for (const id of ['title', 'topbar', 'cards', 'ver']) document.getElementById(id)!.hidden = true;
    void import('./debug/poser').then((m) => m.runPoser(canvas));
    return;
  }
  if (!canvasOk()) {
    document.getElementById('fatal')!.hidden = false;
    document.getElementById('title')!.hidden = true;
    return;
  }
  loadTuning();
  let game: Game;
  try {
    game = new Game(canvas, document.getElementById('floaters')!);
  } catch (err) {
    console.error(err);
    document.getElementById('fatal')!.hidden = false;
    document.getElementById('title')!.hidden = true;
    return;
  }
  const hud = new Hud(game);
  new TunePanel(document.body);
  game.input.attach(window);

  // HUD'en opdateres lige efter hver frame.
  const tick = game.tick.bind(game);
  game.tick = (dt: number) => {
    tick(dt);
    hud.update();
  };

  addEventListener('resize', () => game.resize());
  screen.orientation?.addEventListener?.('change', () => game.resize());

  // Lyd må først starte efter et klik eller et tastetryk.
  const unlock = () => game.sound.unlock();
  addEventListener('pointerdown', unlock);
  addEventListener('keydown', unlock);

  const soundBtn = document.getElementById('btn-sound') as HTMLButtonElement;
  const setMuted = (m: boolean) => {
    game.sound.setMuted(m);
    soundBtn.textContent = m ? 'Lyd: fra' : 'Lyd: til';
    soundBtn.setAttribute('aria-pressed', String(m));
    try { localStorage.setItem('moonknight.muted', m ? '1' : '0'); } catch { /* ingen lager */ }
  };
  try { if (localStorage.getItem('moonknight.muted') === '1') setMuted(true); } catch { /* ingen lager */ }
  soundBtn.addEventListener('click', () => setMuted(!game.sound.muted));
  addEventListener('keydown', (e) => { if (e.code === 'KeyM' && !e.repeat) setMuted(!game.sound.muted); });

  // Spørg, før spillet forsvinder midt i en kamp (fx ved et fejltryk på Ctrl+W).
  addEventListener('beforeunload', (e) => {
    if (game.roster.count > 0) {
      e.preventDefault();
      e.returnValue = '';
    }
  });
  type KeyboardLock = { lock?: (keys?: string[]) => Promise<void>; unlock?: () => void };
  const kbLock = (navigator as unknown as { keyboard?: KeyboardLock }).keyboard;

  const fullBtn = document.getElementById('btn-full') as HTMLButtonElement;
  const toggleFull = () => {
    if (document.fullscreenElement) void document.exitFullscreen?.();
    else void document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).catch(() => hud.toast('Fuld skærm blev afvist af browseren. Prøv F11.'));
  };
  fullBtn.addEventListener('click', () => { toggleFull(); fullBtn.blur(); });
  canvas.addEventListener('dblclick', toggleFull);
  document.addEventListener('fullscreenchange', () => {
    fullBtn.textContent = document.fullscreenElement ? 'Luk fuld skærm' : 'Fuld skærm';
    // I fuld skærm låses tastaturet, så Ctrl+W m.fl. går til spillet i stedet for browseren.
    if (document.fullscreenElement) void kbLock?.lock?.().catch(() => undefined);
    else kbLock?.unlock?.();
    game.resize();
  });
  if (!document.fullscreenEnabled) fullBtn.hidden = true;
  // Knapperne må ikke stjæle Mellemrum/Enter fra spillerne.
  for (const b of [soundBtn, fullBtn]) b.addEventListener('keydown', (e) => { if (e.code === 'Space' || e.code === 'Enter') e.preventDefault(); });

  // Skjul musen, når den ikke bruges (til tv og Steam Deck).
  let idle = 0;
  addEventListener('pointermove', () => {
    document.body.classList.remove('idle');
    clearTimeout(idle);
    idle = window.setTimeout(() => document.body.classList.add('idle'), 2500);
  });

  // Esc: tilbage til titlen (eventyret eller laboratoriet afbrydes).
  addEventListener('keydown', (e) => {
    if (e.code === 'Escape' && game.mode !== 'title') game.requestTitle();
  });

  addEventListener('gamepadconnected', () => game.sound.unlock());

  window.__moonknight = { game, tuning, snapshot: () => game.snapshot() };
  game.start();
}

boot();
