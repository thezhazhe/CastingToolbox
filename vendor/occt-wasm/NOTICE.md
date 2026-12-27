# occt-wasm runtime notice

This directory vendors the browser runtime from:

- Package: `occt-wasm@5.24.1`
- Source: https://github.com/andymai/occt-wasm
- OCCT source/commit: see `SOURCE.txt`
- Packaged license: `(MIT OR Apache-2.0) AND LGPL-2.1-only WITH OCCT-exception-1.0`

The runtime is loaded only in the optional STEP/STP conversion Worker. It is not
loaded for ordinary STL imports. Keep the license files in this directory with
the distributed product:

- `LICENSE-MIT`
- `LICENSE-APACHE`
- `LICENSE_LGPL_21.txt`
- `OCCT_LGPL_EXCEPTION.txt`
- `LICENSE_RAPIDJSON.txt`
- `SOURCE.txt`

The product team must complete its own license/distribution review before a
public release. This notice is a provenance record, not a legal conclusion.

The vendored runtime was copied from the npm package after the 308/309 trials;
only the files needed by `index.js` and `occt-wasm.wasm` are retained.
