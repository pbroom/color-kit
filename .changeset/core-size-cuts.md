---
'@pbroom/color-kit': patch
---

Shrink the core bundles with no change in results: the conversion matrices and named-color table are stored as base64 (each matrix keeps its decimal values in a comment, and a test checks the decoded bits against them), `color()` spaces dispatch through one table of transfer function and matrix, and every 3x3 matrix product goes through one kernel. `parse` + `toHex` + `contrastRatio` drops from 5,477 to 5,163 bytes gzip.

Decoding uses the global `atob`, which every supported browser and Node 16+ provide; React Native's Hermes engine has it from 0.74.
