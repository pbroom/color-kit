---
'@pbroom/color-kit': patch
---

`contrastAPCA` called without options skips both `pow` calls for a channel less than 16 ULPs below 1, where white lands (`#fff` has one channel 7 ULPs below 1). It reads that channel's APCA response from a 16-entry table computed by the general path's own functions, so results stay bit-identical. APCA of `#3b82f6` on white is about 1.2x faster, and white text on a dark background about 1.15x faster.
