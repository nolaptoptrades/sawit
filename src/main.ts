import './style.css';
import { registerServiceWorker } from './core/pwa';
import { GameEngine } from './game/engine';
import { HudController } from './ui/hud';

registerServiceWorker();

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const hudRoot = document.getElementById('hud-root') as HTMLElement;

let hud: HudController;
const engine = new GameEngine(canvas, (state) => {
  if (hud) hud.render(state);
});
hud = new HudController(hudRoot, engine);

void engine.init();
