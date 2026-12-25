# JOURNAL: Olayinka Vaughan portfolio

> random notes on decisions, pivots, bugs, and whatever else is worth remembering later.
> newest stuff at the top.

## 2026-12-24: moved the KDE Invent fetch out of the deploy job #decision

KDE Invent started answering GitHub's runners with a 403 around dec 22, so the ledger kept showing an "unavailable" notice. now `sync_invent.py` runs once a day somewhere KDE does accept, and commits `invent.json` only when something changed. the commit goes through GitHub's API so it gets signed and no checkout is touched.

the date on the page is the last *change*, not the last check. Bugzilla still loads live, it had just timed out once.

## 2026-12-24: pulled KDE Bugzilla reports into the OSS ledger #decision

Glaxnimate takes bugs on bugs.kde.org, not Invent, so my three SVG export reports never showed up. the ledger now reads open Glaxnimate bugs from Bugzilla and keeps mine by numeric account id, since Bugzilla logins are email addresses and that has no business in a public repo. same saved-data fallback as Trac.

## 2026-12-18: added Django Trac tickets to the OSS ledger #decision

Django tracks issues on Trac instead of GitHub, so the ledger now combines open Trac tickets reported by `Builder106` with authored GitHub issues (keeping PRs in their own column, and falling back to saved Trac tickets if Trac is down, starting with `#37633`).

## 2026-12-15: fixed the keyboard tour and expanded stack logos #decision

Chromium Tab probe turned up four a11y gaps: Tab walked straight into the hidden text mirror, 15 project buttons made 15 stops before links, the console had no keyboard path, and the audio button's focus ring was a faint border tint.

gave the mirror `tabindex="-1"`, turned the project list into one roving Tab stop (`RackNav`, console first, arrow keys + Home/End, showing only the focused entry on a label-tape widget instead of 16 cluttered buttons), added `KeyboardOrbit` arrows when nothing's focused, and skipped single-letter shortcuts so WCAG 2.1.4 doesn't trip (`e2e/qa/keyboard.spec.ts` pins the order).

also added `src/data/stackLogos.ts` for logos missing from `simple-icons` (Playwright, Oracle, Groq, WebSocket, Sigstore, Rekor, Showdown, leaving generic tags for Axum/Dream/Foundry/etc. and squeezing Emscripten's SVG from 54 KB to 38 KB).

## 2026-12-13: put lit readout displays on every rack in the room #decision

floating DOM labels felt flat and couldn't occlude behind racks, so each rack now carries a three.js bezel (`RackDisplays.tsx`) with its logo and a looping Glaxnimate sprite-sheet readout (`public/img/projects/readouts.png`, animated via UV offset with zero texture uploads). had to call the Glaxnimate renderer directly since the MCP path broke after a Playwright upgrade.

## 2026-12-03: kept merged PRs alongside active OSS pipeline #decision

updated the OSS contribution tracker to keep merged PRs in an expandable completed list instead of dropping them on refresh (handling GitHub, Blender, GitLab, and KDE Invent independently).

## 2026-11-27: captured demos frame-by-frame and put H.264 first #decision

Playwright video capture dropped frames whenever headless rendering slowed down, and Chrome virtual time stalled on screenshots :/ `scripts/record-demos/capture.mjs` now shims timers, rAF, and CSS animations to step exactly 1/30s per screenshot at 1440x720 (`CHROME_PATH` uses Mac GPU when available).

put H.264 MP4 ahead of VP9 WebM in project panels (Safari and older Macs CPU-decode VP9 behind the 3D room) and paused the room's frameloop 1.5s after opening a panel.

## 2026-11-26: turned project panels into Blender KVM console drawers #decision

floating dark modals still looked generic, so each project panel is now a 1U KVM console drawer rendered in Blender (`blend/kvm_parts.py`) in the racks' powder coat, with the 15 aisle chips turned into real colored LED port keys. (OCaml LOB's demo still opens on its own intro dialog and needs a re-record.)

## 2026-10-28: replaced a phantom axe-core CLI with @axe-core/playwright #ci #decision

turns out `npx axe-core-cli` didn't even exist on npm, an echo fallback had been making the CI accessibility check pass without running anything! switched to real `@axe-core/playwright` scans in e2e, which immediately caught rack labels under 24px (bumped base height to 44px since distance scales them ~0.6x).

## 2026-10-27: retired the 4-hour activity monitor after @-mention spam #incident #decision

the 4h activity monitor copied upstream comment snippets verbatim into public digest issues, repeatedly `@`-mentioning and re-subscribing upstream contributors! switched ASCII `@` to fullwidth `＠` in posting paths, then shut down the 4h monitor completely so it can't misfire.

## 2026-10-26: tracked FURY over pwndbg and styled panels after clicked racks #decision

swapped `pwndbg` for `fury-gl/fury` in the OSS ledger, and restyled all panels as near-black rack faceplates with 15 colored bezel slats (`AISLE_ORDER`), `2/1` demo aspect ratio across all widths, and mobile bottom sheets (fixing focus-trap, console focus stealing, and demo pause controls along the way).

## 2026-10-25: swapped Enclave/Helm racks to TCG CABT Lab and VGC Rulebreak #decision

reused the Enclave and Helm rack meshes for the new `ai-ml` projects by renaming 30 nodes in the GLB's JSON chunk without touching the Draco buffer, updated drifted blurbs (Halberd's 2.6 us vs declared 200 us, DataFest's adjusted ORs), and trimmed up to 2.4s of white blank opening frames out of Playwright demo loops.

## 2026-08-17: hid all room cabling completely #decision #pivot

hid all 10 `Cable_*` runs in `ServerRoom` after four procedural replacements failed visually (overhead bundles, floor spaghetti, subtle grid lines, and even a researched Verlet/Jakobsen solver at 19.3ms/build). lesson: cabling fights the racks for attention in a composition whose subject is the racks, and neon lighting guarantees cabling wins that fight.

## 2026-08-14: fixed portrait troffer artifacts, WebGL audit hangs, and audio bloat #decision #incident

removed a duplicate `<TrofferLights />` component hovering mid-air at `y = 3.8` in portrait view and dropped additive glow sprites that created cyan ceiling halos.

fixed PageSpeed/Lighthouse `Target closed` crashes by detecting software WebGL (`SwiftShader`/`llvmpipe`/`lavapipe`), switching `frameloop` to `demand`, and replacing `MeshReflectorMaterial` with standard PBR during automated runs (plus capping desktop reflection res at 512, DPR 1.5, `preload="none"` on audio saving 6.3 MB, and WebP logos saving ~650 KB).

## 2026-07-16: split vendor chunks and relaxed Lighthouse CI for no-GPU runners #decision #milestone

split `vendor-three` and `vendor-react` chunks, added dialog Escape/focus return, fixed `aria-required-children` and `--ink-faint` contrast in the OSS tracker, and relaxed Lighthouse performance CI from 0.7 to 0.6 since GPU-less GitHub runners spike TBT to 3.2s during software WebGL boot.

## 2026-06-16: schema.org caught 16 ItemList errors Google missed; added llms.txt #incident #decision

Google's Rich Results Test passed our JSON-LD clean, then `validator.schema.org` flagged 16 range errors because `ItemList` is an `Intangible`, not a `CreativeWork` (`hasPart`/`isPartOf` pointed right at `#projects-list`)! dropped `hasPart` and repointed `isPartOf` to `#webpage`.

also added build-time `/llms.txt` (`emitLlmsTxt()`), upgraded JSON-LD to `SoftwareSourceCode`/`SoftwareApplication`, grouped the sr-only mirror by cluster, and hid the WebGL `<canvas>` from the a11y tree.

## 2026-06-12: added AI/ML wing on the front wall by mirroring quant racks #milestone #decision

added the fifth cluster (`ml`, `#a06bff`) on the empty front `-Y` wall by point-mirroring the 3 quant back-wall racks 180 deg around Z so they reuse the quant lightmap bake (+7 KB Draco GLB only).

## 2026-06-01: fixed portrait ceiling, floor fog, and murky aisle walls #decision #incident

portrait reparenting had left ceiling `Cable_Ceil*` wires floating in void above a pitch-black sky (hid ceiling wires and added a mirrored ceiling grid + recessed 3D troffers), left the center-line/floor/fog ending before `z = -30`, and left deep racks dark because ceiling lights stayed at `z = +-3.5` (added two horizontal `-+X` directionals raking the corridor walls).

also caught a sneaky 2*pi quaternion bug on the right-wall security mirror copies (`Ry(pi + pi) = 2*pi` didn't re-sync Three.js's quaternion so mirrored racks stayed flipped inward!), stood the flat `-Y` operator hologram upright with `Rx(90)`, and rebuilt ClearHash/Quarry logos on bright tiles after dark tiles washed out next to HDR-emissive racks.

## 2026-05-31: added security wing via Blender MCP and Draco-compressed GLB (-57%) #milestone #incident

cloned left-wall racks onto the empty `+X` right wall for `security` (ClearHash, Halberd, Quarry), recolored all 12 project accents and cluster waves (`cyan`/`pink`/`gold`/`mint`), and turned on Draco compression (`856 KB -> 367 KB`, self-hosted in `public/draco/`). also rebuilt my `blender-mcp` venv on Homebrew Python after `uv` garbage-collected its managed interpreter (`ENOENT`).

## 2026-05-27: turned `sudo make me a sandwich` into a 30-beat terminal show #decision #quote

feedback said `"okay."` was too dry, so `playSandwichCeremony()` now streams a fake sudo prompt, apt lines, 6 progress bars, and an 8-line cyan ASCII sandwich over ~4.7s.

## 2026-05-25: fixed wave-probe bug and switched to fresnel rim outlines #incident #pivot

spent 12 commits chasing disappearing screens before realizing my debug probe (`obj.scale.set(5,5,5)`) pushed baked-world-coord meshes 28m outside the frustum :/ plus the screen plane sits 81 deg edge-on in portrait anyway, so i replaced screen pulses with an inverted-hull additive fresnel rim outline and a 5-6x spotlight spread (`WAVE_DIM=0.3` / `WAVE_BRIGHT=1.7`).

## 2026-05-22: replaced page scroll with virtual aisle scroll and retired portrait GLB #decision #pivot

iOS Safari momentum scroll un-pinned the `fixed` canvas, so `aisleScroll` now captures wheel/touch into virtual `[0, 1]` progress with `overflow: hidden`. retired the cramped portrait amphitheater GLB and switched to `applyAisleLayout()` reparenting the single wide scene.

## 2026-05-20: wired Playwright BDD around drei `<Html>` re-portaling #decision #incident

drei `<Html>` labels re-portal every frame and animate nonstop, breaking `.click()` with detached-element timeouts until hooks froze the CSS and clicked via `.evaluate()` synthetic `MouseEvent`s.

## 2026-05-13: swapped in real 6 projects, SSR mirror HTML, and Blender OG render #decision #milestone

replaced placeholder rack IDs with the real 6 quant/SWE builds via Blender CLI renames, injected build-time sr-only `<main>` + Person JSON-LD via `transformIndexHtml` (`dist/index.html` 0.99 -> 8.54 KB) so crawlers and screen readers see the full portfolio, and rendered `og.png` in headless Eevee (`render_og.py`).

## 2024-12-13: original static portfolio and domain switch #milestone #decision

started Dec 2024 as a plain HTML/CSS/JS carousel portfolio on `naijatank.me`, moved to `yinkavaughan.me` in June 2025, got its last static update (STAIJA) in Aug 2025, and was archived 8 months later for the 3D server room rebuild :)
