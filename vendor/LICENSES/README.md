# Third-party licence texts (non-STEP dependencies, plus Emscripten glue)

This directory collects verbatim licence texts for the third-party libraries
that are already shipped with Casting Toolbox outside the optional STEP/STP import,
plus the Emscripten licence text for the generated glue `vendor/occt-wasm/occt-wasm.js`.
The STEP-related components (occt-wasm / OCCT / RapidJSON) keep their own
licence files in `vendor/occt-wasm/` (and original copies in `third_party/occt/`).

These files are a provenance record, **not a legal opinion**. Professional legal
review of the licence terms remains pending (待专业法律确认). See
`THIRD_PARTY_NOTICES.md`, `THIRD_PARTY_MANIFEST.md`,
`third-party-notices.html` and `docs/THIRD_PARTY/` for the build/source/replacement docs.

| File | Component | Upstream source of the text | SHA-256 of this copy |
|---|---|---|---|
| `THREE-LICENSE.txt` | three.js r160 (`vendor/three.module.js`, `vendor/controls/OrbitControls.js`, `vendor/loaders/STLLoader.js`) | `three@0.160.0` npm tarball (`https://registry.npmjs.org/three/-/three-0.160.0.tgz`, `package/LICENSE`) | `852e0e8699169bf9f6fdc6bda3e682d078dcbc738b5d33e74df594721bff271d` |
| `THREE-MESH-BVH-LICENSE.txt` | three-mesh-bvh 0.9.13 (`vendor/mesh-bvh.module.js`) | `three-mesh-bvh@0.9.13` npm tarball (`https://registry.npmjs.org/three-mesh-bvh/-/three-mesh-bvh-0.9.13.tgz`, `package/LICENSE`; identical to the upstream repository `LICENSE`) | `b106ef6198a9862ed2b5b873e944ecf3583c631a84a7462d400ecc1910ce7fee` |
| `NODE-LICENSE.txt` | Node.js v24.18.0 runtime embedded in `CastingToolbox.exe` (Node SEA) | `https://raw.githubusercontent.com/nodejs/node/v24.18.0/LICENSE` (Node.js includes bundled third-party licences in this file) | `148eacf7863ef4329224a29398623077200a27194aa075569faf4a0a85566ca5` |
| `EMSCRIPTEN-LICENSE.txt` | Emscripten 5.0.3 (generated glue `vendor/occt-wasm/occt-wasm.js`; upstream builder image `emscripten/emsdk:5.0.3`) | `LICENSE` from the emsdk 5.0.3 Emscripten tree (`wasm-binaries.zip` for emscripten-releases hash `065bfade0ee2c02138b83cb10049d8be95e146b6`, `install/emscripten/LICENSE`); Emscripten is available under the MIT licence and the University of Illinois/NCSA Open Source License (full text inside) | `620a78084fc7ca97c0b5dea9abf891f3ffcadfdbf305276f099c9c4e12fc1d86` |

Notes:
- `vendor/three.module.js` and `vendor/mesh-bvh.module.js` were verified
  byte-identical to the official npm packages `three@0.160.0`
  (`build/three.module.js`) and `three-mesh-bvh@0.9.13`
  (`build/index.module.js`) on 2026-12-27; `OrbitControls.js` / `STLLoader.js`
  were verified byte-identical to `three@0.160.0` `examples/jsm/...`.
- `NODE-LICENSE.txt` corresponds to the Node.js version used for release
  building on this machine (v24.18.0). The root `CastingToolbox.exe` currently
  in the working tree is an old v1.1.0 build; a new V2.3.0 EXE must be rebuilt
  with this Node version and shipped with this licence text.
- `EMSCRIPTEN-LICENSE.txt` is the `LICENSE` file shipped in the emsdk 5.0.3
  Emscripten tree (the same Emscripten version recorded in upstream
  `Dockerfile.builder`); it was copied verbatim on 2026-12-27.
- OCCT / occt-wasm / RapidJSON texts: `vendor/occt-wasm/LICENSE_LGPL_21.txt`,
  `OCCT_LGPL_EXCEPTION.txt`, `LICENSE_RAPIDJSON.txt`, `LICENSE-MIT`,
  `LICENSE-APACHE`, `SOURCE.txt` (+ original copies in `third_party/occt/`).
