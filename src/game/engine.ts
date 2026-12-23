import { CameraState, GameState } from '../core/types';
import { clampCamera, createInitialCamera, screenToGrid } from '../core/iso';
import { clearSavedGame, loadGameState, saveGameState } from '../core/storage';
import { audio } from '../core/audio';
import { SpriteAtlas } from '../render/atlas';
import { IsometricRenderer } from '../render/renderer';
import { advanceSimulation, applyToolToTile } from './simulation';
import { createInitialGameState } from './worldGen';
import { pushNotification } from './economy';

export class GameEngine {
  public state: GameState;
  public camera: CameraState;
  public atlas: SpriteAtlas;
  private canvas: HTMLCanvasElement;
  private renderer: IsometricRenderer;
  private rafId: number | null = null;
  private lastFrameMs = 0;
  private autosaveTimer = 0;
  private uiRefreshTimer = 0;
  private onStateChanged: (state: GameState) => void;

  private pointers = new Map<number, { x: number; y: number }>();
  private dragStart: { x: number; y: number; camX: number; camY: number } | null = null;
  private didDrag = false;
  private lastPinchDist = 0;

  constructor(canvas: HTMLCanvasElement, onStateChanged: (state: GameState) => void) {
    this.canvas = canvas;
    this.onStateChanged = onStateChanged;
    this.state = createInitialGameState();
    this.camera = createInitialCamera();
    this.atlas = new SpriteAtlas();
    this.renderer = new IsometricRenderer(canvas, this.atlas);
    this.bindEvents();
  }

  async init(): Promise<void> {
    // Load packed sprite atlas asynchronously if present (falls back cleanly to procedural rendering)
    const atlasLoaded = await this.atlas.load('./assets');
    const saved = await loadGameState();
    if (saved && saved.grid && saved.grid.length === 32 && saved.parcels) {
      this.state = saved;
      pushNotification(this.state, 'Auto-save restored from IndexedDB.', 'info');
    }
    if (atlasLoaded) {
      pushNotification(this.state, 'Loaded packed spritesheet atlas.', 'good');
    }
    this.onStateChanged(this.state);
    this.lastFrameMs = performance.now();
    this.loop(this.lastFrameMs);
  }

  async resetGame(): Promise<void> {
    await clearSavedGame();
    this.state = createInitialGameState();
    this.camera = createInitialCamera();
    this.onStateChanged(this.state);
  }

  async forceSave(): Promise<void> {
    await saveGameState(this.state);
    pushNotification(this.state, 'Game saved to IndexedDB.', 'good');
    this.onStateChanged(this.state);
  }

  notifyUi(): void {
    this.onStateChanged(this.state);
  }

  private loop = (nowMs: number): void => {
    const dt = Math.min(0.1, (nowMs - this.lastFrameMs) / 1000);
    this.lastFrameMs = nowMs;

    const steppedDay = advanceSimulation(this.state, dt);
    this.renderer.render(this.state, this.camera, nowMs / 1000);

    this.autosaveTimer += dt;
    if (this.autosaveTimer >= 8) {
      this.autosaveTimer = 0;
      void saveGameState(this.state).catch(() => undefined);
    }

    this.uiRefreshTimer += dt;
    if (steppedDay || this.uiRefreshTimer >= 0.65) {
      this.uiRefreshTimer = 0;
      this.onStateChanged(this.state);
    }

    this.rafId = requestAnimationFrame(this.loop);
  };

  destroy(): void {
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
  }

  private bindEvents(): void {
    window.addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const key = e.key.toLowerCase();
      if (key === ' ') {
        e.preventDefault();
        this.state.speed = this.state.speed === 0 ? 1 : 0;
        this.notifyUi();
      } else if (key === 't') {
        this.state.showTutorial = !this.state.showTutorial;
        this.notifyUi();
      } else if (key === 'm') {
        audio.toggleMute();
        this.notifyUi();
      } else if (key === '+' || key === '=') {
        this.camera.zoom *= 1.15;
        clampCamera(this.camera);
      } else if (key === '-' || key === '_') {
        this.camera.zoom *= 0.87;
        clampCamera(this.camera);
      } else if (key === 'w' || key === 'arrowup') {
        this.camera.y -= 36 / this.camera.zoom;
        clampCamera(this.camera);
      } else if (key === 's' || key === 'arrowdown') {
        this.camera.y += 36 / this.camera.zoom;
        clampCamera(this.camera);
      } else if (key === 'a' || key === 'arrowleft') {
        this.camera.x -= 36 / this.camera.zoom;
        clampCamera(this.camera);
      } else if (key === 'd' || key === 'arrowright') {
        this.camera.x += 36 / this.camera.zoom;
        clampCamera(this.camera);
      } else {
        const toolKeys: Record<string, typeof this.state.activeTool> = {
          '1': 'inspect',
          '2': 'clear',
          '3': 'plant',
          '4': 'harvest',
          '5': 'replant',
          '6': 'fertilize',
          '7': 'parit',
          '8': 'road',
          '9': 'repair_road',
          '0': 'extinguish'
        };
        if (toolKeys[key]) {
          this.state.activeTool = toolKeys[key];
          audio.playTap();
          this.notifyUi();
        }
      }
    });

    window.addEventListener('resize', () => this.renderer.resize(this.canvas));

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        void saveGameState(this.state).catch(() => undefined);
      }
    });

    this.canvas.addEventListener('pointerdown', (e) => {
      this.canvas.setPointerCapture(e.pointerId);
      const rect = this.canvas.getBoundingClientRect();
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;
      this.pointers.set(e.pointerId, { x: px, y: py });

      if (this.pointers.size === 1) {
        this.dragStart = { x: px, y: py, camX: this.camera.x, camY: this.camera.y };
        this.didDrag = false;
      } else if (this.pointers.size === 2) {
        const pts = Array.from(this.pointers.values());
        this.lastPinchDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        this.didDrag = true;
      }
    });

    this.canvas.addEventListener('pointermove', (e) => {
      const rect = this.canvas.getBoundingClientRect();
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;
      const { width, height } = this.renderer.getSize();

      if (this.pointers.has(e.pointerId)) {
        this.pointers.set(e.pointerId, { x: px, y: py });
      }

      if (this.pointers.size === 2) {
        const pts = Array.from(this.pointers.values());
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        if (this.lastPinchDist > 0) {
          this.camera.zoom *= dist / this.lastPinchDist;
          clampCamera(this.camera);
        }
        this.lastPinchDist = dist;
        return;
      }

      if (this.pointers.size === 1 && this.dragStart) {
        const dx = px - this.dragStart.x;
        const dy = py - this.dragStart.y;
        if (Math.hypot(dx, dy) > 8) {
          this.didDrag = true;
        }
        if (this.didDrag) {
          this.camera.x = this.dragStart.camX - dx / this.camera.zoom;
          this.camera.y = this.dragStart.camY - dy / this.camera.zoom;
          clampCamera(this.camera);
        }
        return;
      }

      this.state.hoverTile = screenToGrid(px, py, this.camera, width, height);
    });

    const endPointer = (e: PointerEvent) => {
      const rect = this.canvas.getBoundingClientRect();
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;
      const { width, height } = this.renderer.getSize();

      if (!this.didDrag && this.pointers.size === 1) {
        const hit = screenToGrid(px, py, this.camera, width, height);
        if (hit) {
          const tile = this.state.grid[hit.y][hit.x];
          const ok = applyToolToTile(this.state, tile);
          if (ok && this.state.activeTool !== 'inspect') {
            audio.playTap();
            this.renderer.spawnPopup(hit.x, hit.y, this.state.activeTool.toUpperCase(), '#fbbf24');
          }
          this.onStateChanged(this.state);
        }
      }

      this.pointers.delete(e.pointerId);
      if (this.pointers.size < 2) this.lastPinchDist = 0;
      if (this.pointers.size === 0) this.dragStart = null;
    };

    this.canvas.addEventListener('pointerup', endPointer);
    this.canvas.addEventListener('pointercancel', endPointer);

    this.canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this.camera.zoom *= e.deltaY < 0 ? 1.12 : 0.89;
        clampCamera(this.camera);
      },
      { passive: false }
    );
  }
}
