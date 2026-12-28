# RNBeamX tests

```
npm install                          # once: installs Playwright
npx playwright install chromium      # once: the headless browser
npm test                             # everything (about 30 s)
node tests/run.js rcwa               # only suites whose file name contains "rcwa"
node tests/run.js 1/4                # one of four parts; run 1/4 … 4/4 at once to finish sooner
```

The runner starts a small web server for the app, runs the **physics** suites in
Node and the **app** suites in headless Chromium, prints every check and exits with
an error if any fails. Screenshots and exported files land in `tests/output/`
(not committed). GitHub runs the same suite on every push
(`.github/workflows/tests.yml`).

| Suite | What it checks |
|---|---|
| `physics/thinfilm` | Transfer-matrix method against Fresnel, Brewster, antireflection, Bragg-mirror closed forms, energy conservation, reciprocity, thick metals, and published SPR angles and sensitivity |
| `physics/rcwa` | Grating solver: identical to the transfer-matrix method for flat layers, R + T = 1 for lossless gratings, effective-medium limit (TE and TM), symmetry, surface-plasmon absorption at the grating-equation wavelength |
| `physics/labcalc` | Resonator modes (half-symmetric, confocal), FSR and finesse; Marcuse mode radius and Gaussian overlap closed forms; GVD of N-BK7 and fused silica; pulse broadening; ANSI Z136.1 MPE values, OD and NOHD |
| `app/labphysics` | Calculated fibre coupling through the tracer, pulse GDD through windows, chirped mirrors and the compressor, fibre and cavity readouts |
| `app/labtools` | Beam path report against Gaussian optics, seeded tolerance runs and mirror lever arms, parts list, laser-safety defaults, every Lab tools tab |
| `app/optimise` | Optimiser against closed forms: Gaussian waist behind a lens, Malus attenuator and extinction, mode-matched coupling lens and tilt tolerance, a two-mirror walk, λ/4 between fringes, ray-bundle focus against a scan; every template; the dialog |
| `physics/waveoptics` | Field propagation against closed forms: Gaussian beams, slit, double slit, Airy disc, Strehl ratios, Fresnel numbers, Poisson spot, knife edge, 4f relay, phase gratings (Bessel functions), axicon, zone plate, two-beam fringes, second harmonic |
| `physics/fdtd` | Maxwell solver: films and metals against the transfer matrix, slab-mode index, lossless guides, a grating against the Fourier modal method, a gold wire against the cylinder series, ring and photonic-crystal resonances, ring-down Q, dipole power, tilted beams |
| `app/fields` | Layer Studio ▸ Fields: draw, drag, run in the background, movie, wave and intensity views, GIF, spectra, insert and reopen, every starting structure |
| `physics/ultrafast` | Pulses against closed forms: time–bandwidth products, GDD and third order, glass data at 800 nm, spectral filters, auto- and cross-correlation, 8:1 interferometric trace, FROG, second harmonic, walk-off, Boyd–Kleinman focusing |
| `app/ultrafast` | The same through drawn setups: windows, compressors, objectives, fibres, a calculated doubling crystal, arrival times and time zero, the live analyser, Lab tab |
| `physics/quantum` | Photon pairs against closed forms: Hong–Ou–Mandel dip (splitting ratio, delay, different colours against numerical integration), photon number, Bell correlations, Franson fringes with short and long windows, singles and accidentals |
| `app/quantum` | The same through drawn setups: mirrors, splitters, wave plates, fibres; S = 2√2 × purity for all Bell states, heralded g²(0), live counter, Lab tab |
| `app/waveoptics` | The traced path as wave-optics steps: fringe spacing, clipping by irises and lens rims, real lenses, off-centre masks and mirrors, SLM vortex, Michelson, live camera image, the Lab tab, every template and mask |
| `app/topbar` | The top bar at 17 widths, the More menu, text that fits its button, the welcome screen, the diffraction page of learn.html |
| `app/smoke` | The app loads; every library part creates, renders in all styles and has a thumbnail; every template builds, traces and renders; a setup can be built by clicking tiles |
| `app/planning` | Gantt chart, PERT / CPM network and task cards draw in every style; critical-path times and slack on a textbook network; loops detected; task-list parsing; cards work with connectors; planning templates build |
| `app/optics` | Beam tracing: Brewster window, Gaussian focus, Michelson phase, Fabry–Pérot, periscope, live fringes, microring, the SPR dip in the traced beam |
| `app/features` | Reset and undo, groups, My components, stacking blocks, calculated panels, keyframe interpolation, Tidy, Fit to width, equal-spacing guides, old files, SVG sanitising, data panels |
| `app/export` | SVG, PDF, raster, PowerPoint package, TikZ, share links (round trip and opening one), video formats |
| `app/touch` | iPad and phone: drag, pinch-zoom, long press, touch toolbar, library drawer |
| `app/rcwa-ui` | Gratings built from blocks: exact slices, agreement with a hand-written grating, background (Web Worker) scan, physical results |

When you change the physics, add a check with an independent reference (a closed
form, a published value or a limiting case), not just the current output.
