# Unit Token Prompts (Scenario.gg / Image Generators)

## Fixing the "Same Style / Clone" Problem
Previously, using `frostLord.webp` and `glacialMage.webp` as both **style** and **palette** references at `0.35–0.45` strength caused every generated unit to inherit:
- the same deep midnight-navy cloth/armor,
- the same silver T-visor helmet,
- the same oversized faceted cyan crystal shoulder shards.

To get **distinct silhouettes, varied materials/colors, and clear unit hierarchy**, follow these rules when generating:

### 1. Reference & Strength Rules
- **Perspective / Ink Style Reference Strength:** Keep img2img / style reference strength **low (`0.15–0.25`)**, or generate text-only with consistent style tags (`bold dark comic ink outlines, cel-shaded 2D fantasy game art, steep 70-degree top-down RPG tabletop miniature token`).
- **Match the reference to the archetype (never use `frostLord.webp` for scouts, mages, shapers, or beasts):**
  - *Armored Sovereigns (`Tyrant`):* `ashTyrant.webp` / `frostLord.webp` (strength `0.30`)
  - *Robed / Hooded Casters & Siphoners:* `ashReaper.webp` or `soulLinker.webp` (strength `0.20–0.25`)
  - *Light Scouts, Shapers, Beasts, Summons:* **No armored reference** (text-only, or `0.15` max) so the model doesn't force plate pauldrons or T-visor helmets.
- **Export Settings:** `1:1` aspect ratio, transparent background (or solid white + background removal), save as `500×500` `.webp` with alpha in `client/public/units/`.

---

## 2. Visible Unit Hierarchy (Silhouette, Scale & Ornamentation)

| Tier | Role / Units | Canvas Fill | Silhouette & Gear Rules |
| :--- | :--- | :--- | :--- |
| **Tier 4 — Sovereign** | `Frost Lord`, `Ash Tyrant` | ~90–95% | Broadest heroic stance, full ornate heavy plate, **regal crown / horned helm**, flowing cape, massive two-handed signature weapon, richest trim (ice-gold / molten-gold). |
| **Tier 3 — High Specialist** | `Glacial Mage`, `Soul Freeze`, `Soul Linker`, `Rampaging Yeti`, `Magma Spitter`, `Scorch Priest`, `Ash Reaper`, `Blazebound Beast` | ~80–86% | Medium-large, specialized silhouette. Ornate robes, ritual masks/mitres, or massive monstrous anatomy. Silver/ember rune trim; **no sovereign crown**. |
| **Tier 2 — Vanguard & Tactician** | `Ice Weaver`, `Glacial Brute`, `Hoarfrost Mystic`, `Magma Shaper`, `Rift Forger`, `Magma Prowler` | ~72–78% | Compact, functional medium gear: brigandine, fur pelts, leather wraps, work-tools or arcane focuses. Open-faced helms, circlets, or bare heads; **no ornate capes or giant shoulder shards**. |
| **Tier 1 — Skirmisher & Scout** | `Arctic Trapper`, `Frostbite Stalker`, `Ash Strider`, `Cinder Scout` | ~62–68% | Leanest, smallest, agile/lunging pose. Light ragged cloaks, leather harnesses, or beast fur; **minimal/no armor, no helmet, no crystal pauldrons**. |
| **Tier 0 — Summon** | `Ice Wisp` | ~52–58% | Smallest non-humanoid elemental core/spirit; zero cloth, zero armor, zero helmet. |

---

## 3. Snow Faction Prompts (Varied Palettes, Headgear & Materials)

> **Palette variety:** Instead of midnight navy + cyan crystals on everyone, spread Snow units across **glacier white & silver**, **slate-grey wolf fur & tarnished pewter**, **pale seafoam/aurora teal**, **frostbitten charcoal**, and **ivory bone**.

### Ice Weaver (`client/public/units/iceWeaver.webp`) — *Tier 2: Tactician / Architect*
**Prompt:**
> Steep top-down 70-degree RPG tabletop miniature token, single full-body fantasy ice architect artisan in a medium-compact stance (~75% frame), **bare-headed with silver-white braided hair and a thin silver brow circlet (no helmet)**, wearing a **layered glacier-white and slate-teal quilted gambeson with frost-blue leather bracers and tool belt** (no heavy plate, no shoulder crystal shards), holding glowing translucent geometric frost-rune blueprints floating between both outstretched hands, bold dark comic ink outlines, cel-shaded 2D fantasy game asset, isolated on transparent background, no drop shadow.

**Negative Prompt:**
> helmet, visor, T-visor, heavy plate armor, crystal pauldrons, giant shoulder shards, midnight navy armor, cape, crown, realistic 3d render, side view, background scenery, cast shadow, text, watermark

---

### Ice Wisp (`client/public/units/wisp.webp`) — *Tier 0: Summon*
**Prompt:**
> Steep top-down 70-degree RPG tabletop miniature token, small compact floating ethereal frost spirit (~55% frame), glowing pale-white and seafoam-cyan orb core trailing wispy translucent aurora-blue vapor ribbons and three tiny orbiting diamond ice motes, zero humanoid anatomy, bold dark comic ink outlines, cel-shaded 2D fantasy game asset, isolated on transparent background, no drop shadow.

**Negative Prompt:**
> humanoid, arms, legs, armor, cloth, helmet, heavy crystal cluster, crown, realistic 3d render, side view, background scenery, cast shadow, text, watermark

---

### Arctic Trapper (`client/public/units/arcticTrapper.webp`) — *Tier 1: Skirmisher / Scout*
**Prompt:**
> Steep top-down 70-degree RPG tabletop miniature token, single lean agile fantasy snow-tracker crouched in a ready stance (~65% frame), **white-fur-lined taupe leather hood pulled up over a half-masked face (no metal helmet)**, wearing **warm ash-brown fur pelts, stitched hide tunic, and coiled rope/bear-trap satchel** with a jagged bone-and-iron ice-hook in one hand, bold dark comic ink outlines, cel-shaded 2D game art, isolated on transparent background, no drop shadow.

**Negative Prompt:**
> metal helmet, visor, plate armor, crystal pauldrons, navy robe, glowing shards, crown, cape, realistic 3d render, side view, background scenery, cast shadow, text

---

### Frostbite Stalker (`client/public/units/snowWolf.webp`) — *Tier 1: Striker / Beast*
**Prompt:**
> Steep top-down 70-degree RPG tabletop miniature token, single sleek lunging arctic dire snow-leopard/wolf beast (~68% frame), thick silver-white and pale-blue-grey spotted fur, icy-blue glowing eyes, frosted fangs and rime-crusted claws, agile predator silhouette seen from steep 70-degree angle, **no armor, no cloth, no saddle**, bold dark comic ink outlines, cel-shaded 2D game asset, isolated on transparent background, no drop shadow.

**Negative Prompt:**
> humanoid, armor, cloth, helmet, crystal pauldrons, circular frame, border, background snow, realistic 3d render, side view, cast shadow, text

---

### Hoarfrost Mystic (`client/public/units/hoarfrostMystic.webp`) — *Tier 2: Mystic / Seer*
**Prompt:**
> Steep top-down 70-degree RPG tabletop miniature token, single slender frost oracle (~75% frame), **antlered pale-ivory shamanic half-mask and windswept snow-white shawl** over **muted slate-blue and frost-silver layered linen robes** (no plate armor), holding a crooked driftwood-and-silver lantern staff emitting pale mist, bold dark comic ink outlines, cel-shaded 2D game asset, isolated on transparent background, no drop shadow.

**Negative Prompt:**
> metal helmet, T-visor, heavy plate, crystal shoulder shards, midnight navy armor, sword, crown, realistic 3d render, side view, background scenery, cast shadow, text

---

### Glacial Brute (`client/public/units/glacialBrute.webp`) — *Tier 2: Warrior*
**Prompt:**
> Steep top-down 70-degree RPG tabletop miniature token, single stocky broad-shouldered frost berserker (~78% frame), **open-faced iron nasal half-helm showing braided beard (no full visor)**, wearing **tarnished pewter scale-mail, thick grey bear-fur mantle, and leather straps**, wielding a heavy notched iron-and-glacier-stone round shield and single-handed battleaxe, bold dark comic ink outlines, cel-shaded 2D game asset, isolated on transparent background, no drop shadow.

**Negative Prompt:**
> full-face T-visor helmet, crown, ornate crystal pauldrons, wizard robe, midnight navy cloth, realistic 3d render, side view, background scenery, cast shadow, text

---

### Rampaging Yeti (`client/public/units/yeti.webp`) — *Tier 3: Brawler / Monstrous*
**Prompt:**
> Steep top-down 70-degree RPG tabletop miniature token, single massive hunched monstrous yeti (~85% frame), shaggy snow-white and storm-grey fur, curved ivory tusks, huge knuckle-dragging fists wrapped in frozen iron chains and jagged raw glacier rock (no crafted armor, no cloth, no helmet), bold dark comic ink outlines, cel-shaded 2D game asset, isolated on transparent background, no drop shadow.

**Negative Prompt:**
> knight armor, helmet, cloth tunic, circular border frame, background mountains, realistic 3d render, side view, cast shadow, text

---

### Soul Freeze (`client/public/units/soulFreeze.webp`) — *Tier 3: Priest*
**Prompt:**
> Steep top-down 70-degree RPG tabletop miniature token, single tall solemn frost-priest (~82% frame), **tall silver-and-bone ceremonial mitre/veiled cowl with glowing pale-teal eyes**, wearing **ivory-white and tarnished-silver vestments with pale seafoam-blue rune sashes**, swinging an ornate hanging frost-censer that trails pale-blue spirit mist, bold dark comic ink outlines, cel-shaded 2D game asset, isolated on transparent background, no drop shadow.

**Negative Prompt:**
> T-visor knight helmet, heavy plate pauldrons, crystal shards, midnight navy armor, axe, realistic 3d render, side view, background scenery, cast shadow, text

---

## 4. Ash Faction Prompts (Varied Palettes, Headgear & Materials)

> **Palette variety:** Instead of black cracked rock + orange lines on every unit, spread Ash units across **charred crimson & rust-red cloth**, **tarnished bronze & copper scale**, **soot-grey ash wraps**, **ivory/charred bone**, and **sulfur-gold / ember-orange** accents.

### Ash Strider (`client/public/units/blazeRunner.webp`) — *Tier 1: Skirmisher*
**Prompt:**
> Steep top-down 70-degree RPG tabletop miniature token, single lean nimble cinder-runner mid-stride (~64% frame), **charred crimson headscarf/bandana mask (no helmet)**, wearing **light soot-grey desert wraps, leather bandolier, and ember-stained shin guards**, dual curved bronze-and-obsidian daggers held low, bold dark comic ink outlines, cel-shaded 2D game asset, isolated on transparent background, no drop shadow.

**Negative Prompt:**
> heavy plate armor, horned helmet, T-visor, glowing magma cracks, giant pauldrons, cape, crown, realistic 3d render, side view, background scenery, cast shadow, text

---

### Cinder Scout (`client/public/units/cinderScout.webp`) — *Tier 1: Striker*
**Prompt:**
> Steep top-down 70-degree RPG tabletop miniature token, single crouched agile ember-scout (~66% frame), **goggled soot-cloth hood (no metal helmet)**, wearing **burnt-umber leather vest, scorched rust-red cloak, and brass flare canisters** at the hip, aiming a compact bronze-and-bone hand-crossbow tipped with a glowing coal bolt, bold dark comic ink outlines, cel-shaded 2D game asset, isolated on transparent background, no drop shadow.

**Negative Prompt:**
> heavy plate armor, full helmet, horned pauldrons, magma rock skin, crown, realistic 3d render, side view, background scenery, cast shadow, text

---

### Rift Forger (`client/public/units/riftForger.webp`) — *Tier 2: Shaper / Artificer*
**Prompt:**
> Steep top-down 70-degree RPG tabletop miniature token, single compact volcanic artificer (~75% frame), **heavy brass welder-mask with glowing amber slits and leather apron** over **charcoal-grey quilted tunic and copper-riveted gauntlets** (no spiky pauldrons), wielding a heavy bronze-headed forge hammer and glowing molten-gold anvil tongs, bold dark comic ink outlines, cel-shaded 2D game asset, isolated on transparent background, no drop shadow.

**Negative Prompt:**
> horned knight helmet, spiky obsidian pauldrons, jagged shoulder shards, crown, flowing cape, realistic 3d render, side view, background scenery, cast shadow, text

---

### Magma Prowler (`client/public/units/magmaProwler.webp`) — *Tier 2: Warrior*
**Prompt:**
> Steep top-down 70-degree RPG tabletop miniature token, single fierce forward-leaning volcanic raider (~78% frame), **bare-headed with scarred ash-skin and mohawk/topknot (or open iron jaw-guard, no full helmet)**, wearing **tarnished copper scale armor and scorched crimson sash**, dual jagged serrated cleavers glowing dull cherry-red along the edges, bold dark comic ink outlines, cel-shaded 2D game asset, isolated on transparent background, no drop shadow.

**Negative Prompt:**
> full-face knight helmet, crown, wizard robe, giant spiky shoulder plates, realistic 3d render, side view, background scenery, cast shadow, text

---

### Blazebound Beast (`client/public/units/hellHound.webp`) — *Tier 3: Brawler / Monstrous*
**Prompt:**
> Steep top-down 70-degree RPG tabletop miniature token, single muscular quadrupedal volcanic hellhound (~84% frame), **obsidian-black scaled hide with glowing sulfur-amber mane of flame and bone-ivory horns**, heavy broken iron collar around neck, **no humanoid armor, no cloth, no helmet**, bold dark comic ink outlines, cel-shaded 2D game asset, isolated on transparent background, no drop shadow.

**Negative Prompt:**
> humanoid, bipedal, knight armor, cloth, helmet, circular border frame, background fire, realistic 3d render, side view, cast shadow, text

---

### Scorch Priest (`client/public/units/scorchPriest.webp`) — *Tier 3: Priest*
**Prompt:**
> Steep top-down 70-degree RPG tabletop miniature token, single imposing ash-cult hierarch (~82% frame), **charred bone skull-mask and tall crimson-and-gold ceremonial collar** (no knight helmet), wearing **deep burgundy and soot-black tattered vestments with gold-embossed ash-runes**, holding aloft a brass brazier staff burning with bright golden-orange soulfire, bold dark comic ink outlines, cel-shaded 2D game asset, isolated on transparent background, no drop shadow.

**Negative Prompt:**
> T-visor knight helmet, heavy plate armor, spiked obsidian pauldrons, hammer, realistic 3d render, side view, background scenery, cast shadow, text

---

### Magma Spitter (`client/public/units/magmaSpitter.webp`) — *Tier 3: Mage / Artillery*
**Prompt:**
> Steep top-down 70-degree RPG tabletop miniature token, single hunched unstable pyromancer (~83% frame), **ragged burnt-orange and charcoal cowl with glowing molten eyes (no metal helmet)**, wearing **asymmetric heat-scarred leather and copper-piped alchemist pack** on back, both hands cupped around a swirling volatile glob of bright yellow-orange liquid magma, bold dark comic ink outlines, cel-shaded 2D game asset, isolated on transparent background, no drop shadow.

**Negative Prompt:**
> knight plate armor, T-visor helmet, horned pauldrons, crown, axe, realistic 3d render, side view, background scenery, cast shadow, text
