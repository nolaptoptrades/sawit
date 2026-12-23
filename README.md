# Sawit Tycoon PWA

Hardcore isometric oil palm (*sawit*) plantation tycoon starter built with **TypeScript + Vite + HTML5 Canvas**.

## Quick Start
```bash
npm install
npm run dev
```
Build for production:
```bash
npm run build
npm run preview
```

## Implemented Systems
- **PWA Setup**: `public/manifest.json`, offline-first Service Worker (`public/sw.js`), touch drag-pan & pinch-zoom controls, and IndexedDB auto-save (`sawit_tycoon_db`).
- **2:1 Isometric Engine (`64x32` base tiles)**: `20x20` grid tracking soil fertility, peatland (`gambut`) flag, water level (rain + adjacent `parit` drainage), road condition (0–100%), and legality (`legal` vs `protected_forest`).
- **Hardcore Simulation Tick (`1 day/sec` + `2x`/`5x` fast-forward)**:
  - Palm lifecycle: Nursery (Y0–1) → TBM 3-year cost sink (Y1–4) → TM harvestable (Y4–25) → Senescent replant (Y25+).
  - Continuous TBS spoilage timer: FFA acidity climbs gently up to 48h, then spikes sharply, slashing mill prices.
  - Truck logistics: Owned vs. rented trucks with breakdown probability driven by road wear, rainfall, and Truck Maintenance R&D level.
  - Risk & Politics: Monthly satellite/forestry audit on encroached tiles (Pay Fine vs. Bribe / *Uang Koordinasi*) plus fluctuating CPO/TBS market prices.
- **Art Pipeline**: See `public/sprite-manifest.json` for exact sprite keys and pixel dimensions.
