# Sawit Tycoon — AI Art Generation Prompts (`#FF00FF` Chroma Key Pipeline)

Save each generated square PNG into `./raw_art/<sprite_key>.png`, then run:

```bash
python3 build-sprites.py --raw-dir ./raw_art --manifest ./sprite-manifest.json --out-dir ./public/assets
```

## Global Style Prefix (prepend to every prompt)
```text
crisp 2:1 isometric pixel art game sprite, single isolated subject centered with generous margin, flat solid pure magenta #FF00FF background with zero gradients or shadows cast onto background, sharp un-antialiased edges, hard top-left tropical sunlight, Indonesian Sumatra oil palm plantation aesthetic, restrained 32-color palette, no text, no UI, no watermark
```

---

## Core Highlighted Props & Entities

### Seedlings & Nursery
- **`palm_stage_nursery_0`** (`64×48`, anchor `32,32`):
  `[PREFIX] small cluster of four oil palm pre-nursery seedlings in black polybags, tiny lime-green twin sprouts, damp dark peat tray base`
- **`palm_stage_nursery_1`** (`64×52`, anchor `32,36`):
  `[PREFIX] oil palm main nursery saplings in black polybags, fanning young green leaves, compact square grid silhouette`

### Immature Palms (TBM 3-Year Cost Sink)
- **`palm_stage_tbm_y1`** (`64×56`, anchor `32,40`):
  `[PREFIX] year-1 immature oil palm (TBM) young low rosette of feathery green fronds, stubby base trunk, no fruit bunches`
- **`palm_stage_tbm_y2`** (`64×64`, anchor `32,48`):
  `[PREFIX] year-2 immature oil palm (TBM) wider spreading green frond crown, short thick fibrous trunk base`
- **`palm_stage_tbm_y3`** (`64×72`, anchor `32,56`):
  `[PREFIX] year-3 pre-fruiting oil palm (TBM) dense lush canopy of arching pinnate fronds, dark barked lower trunk`

### Mature Harvestable & Senescent Palms (TM → Year 25)
- **`palm_stage_tm_young`** (`64×80`, anchor `32,64`):
  `[PREFIX] young harvestable mature oil palm (TM, 5 years old), medium trunk with cut frond scars, vibrant green canopy, two small orange-red TBS fruit bunches nestled at crown`
- **`palm_stage_tm_peak`** (`64×92`, anchor `32,76`):
  `[PREFIX] tall peak-yield oil palm (TM, 12 years old), sturdy textured trunk, grand wide radiating green fronds, three vivid orange-red fresh fruit bunches (TBS) at base of crown`
- **`palm_stage_tm_old`** (`64×96`, anchor `32,80`):
  `[PREFIX] tall aging oil palm (TM, 21 years old), slender high trunk, slightly sparser deep green crown, two orange fruit bunches`
- **`palm_stage_senescent`** (`64×96`, anchor `32,80`):
  `[PREFIX] very tall 25-year-old senescent oil palm needing replant, leaning slender dark trunk, drooping yellowed and dry brown fronds`

### Estate Logistics & Key Props
- **`building_mill_gate`** (`96×88`, anchor `48,56`):
  `[PREFIX] Indonesian palm oil mill (PKS) weighing bridge gatehouse, corrugated steel roof, orange industrial silos and steel ramp structure, small guard booth, red-white barrier arm`
- **`building_estate_office`** (`80×72`, anchor `40,48`):
  `[PREFIX] rustic Indonesian plantation estate office (kantor afdeling), whitewashed walls, teal tin pitched roof, wooden porch awning`
- **`building_nursery_pad`** (`64×48`, anchor `32,32`):
  `[PREFIX] shaded palm seedling nursery shed frame with dark green netting roof and neat rows of tiny green polybag sprouts underneath`
- **`truck_owned_ne` / `truck_owned_se` / `truck_owned_sw` / `truck_owned_nw`** (`48×32`, anchor `24,22`):
  `[PREFIX] Indonesian Colt Diesel yellow-and-blue heavy dump truck heaped with bright orange oil palm fruit bunches (TBS), facing [NE/SE/SW/NW], chunky rubber tires, crisp industrial steel bed`
- **`truck_rented_ne` / `truck_rented_se` / `truck_rented_sw` / `truck_rented_nw`** (`48×32`, anchor `24,22`):
  `[PREFIX] weathered hired contractor dump truck in rusty amber-orange paint with wooden side slats stacked with orange oil palm fruit bunches, facing [NE/SE/SW/NW]`
- **`truck_breakdown_smoke`** (`32×32`, anchor `16,28`):
  `[PREFIX] stylized dark grey and crimson puffing engine smoke plume rising vertically, pixel art 4-frame strip style`

### Suggested Bonus Keys (Add to `sprite-manifest.json` when ready)
- **`prop_angkong_wheelbarrow`** (`32×32`, anchor `16,24`):
  `[PREFIX] red metal Indonesian palm plantation wheelbarrow (angkong) loaded with two bright orange oil palm fresh fruit bunches (TBS), single rubber front wheel, steel handles`
- **`prop_tph_fruit_pile`** (`48×32`, anchor `24,20`):
  `[PREFIX] roadside harvest collection point (TPH) neat wooden pallet piled high with freshly cut bright orange-red spiny oil palm fruit bunches (TBS) and loose palm kernels`

---

## Remaining `sprite-manifest.json` Keys (Quick Batch Reference)

| Key | Size | Subject Prompt Fragment |
|---|---|---|
| `tile_soil_mineral_rich` | 64×40 | Rich dark-brown laterite mineral isometric diamond tile with tiny green humus flecks and 8px extruded skirt |
| `tile_soil_mineral_mid` | 64×40 | Warm reddish-orange laterite earth isometric diamond tile with 8px skirt |
| `tile_soil_mineral_poor` | 64×40 | Dry cracked pale rust mineral soil isometric diamond tile with 8px skirt |
| `tile_peatland_wet` | 64×40 | Dark soaked tropical peatland (`gambut`) isometric diamond tile with glossy deep water pockets |
| `tile_peatland_optimal` | 64×40 | Deep cocoa-brown damp peatland (`gambut`) isometric diamond tile |
| `tile_peatland_dry` | 64×40 | Cracked brownish-grey over-drained peat soil isometric diamond tile |
| `tile_forest_legal_uncleared` | 64×64 | Dense tropical secondary scrub bush and low ferns on an isometric diamond |
| `tile_forest_protected_canopy` | 64×72 | Towering dark emerald protected rainforest canopy tree cluster on an isometric diamond |
| `tile_encroached_border_overlay` | 64×32 | Crisp red dashed isometric diamond warning border |
| `tile_water_overlay_high` | 64×32 | Semi-translucent bright sky-blue standing flood sheen diamond |
| `tile_selection_cursor` | 64×32 | Golden yellow glowing isometric diamond tile selector outline |
| `parit_straight_ns` / `parit_straight_ew` / `parit_corner` / `parit_cross` | 64×36 | Recessed muddy earthen drainage trench (`parit`) isometric tile with steep dark banks |
| `parit_water_low` / `parit_water_full` | 64×32 | Blue canal water fill strip with crisp white-cyan pixel ripples |
| `road_dirt_good` / `road_dirt_worn` / `road_dirt_mud` | 64×32 | Isometric laterite dirt road ranging from packed gravel to deep muddy flooded tire ruts |
| `road_mask_ne_sw` / `road_mask_nw_se` / `road_mask_cross` | 64×32 | Autotile laterite road intersection diamond masks |
| `palm_tbs_ready_badge` | 20×20 | Tiny round bright orange oil palm fruit bunch icon badge |
| `palm_stress_badge` | 20×20 | Tiny yellow-red triangle water stress exclamation badge |
| `fx_rain_streak` | 16×32 | Single crisp diagonal cyan-white tropical raindrop streak |
| `fx_satellite_scan_beam` | 64×128 | Translucent red-cyan vertical satellite radar scan cone hitting ground |
| `ui_icon_cash` / `tbs` / `ffa` / `rain` / `parit` / `road` / `audit` / `truck` | 24×24 | Flat crisp pixel-art HUD icon (coin stack, orange palm fruit, acid flask, rain cloud, blue canal, dirt road, satellite dish, dump truck) |
