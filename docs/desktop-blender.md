# Native Blender preview benchmark

Choose **Local → App settings → Performance → Run benchmark** in the Blender card on an Apple silicon Mac. The app uses the packaged Beacon GLB, native Blender and ARM64 Python 3.11+. It measures two 320 × 320 Cycles previews at four samples with two CPU threads. The first CPU render provides the reference. After warmup, three trials compare CPU with Metal when available. If the Metal process stops unexpectedly the report flags the omission and keeps the CPU result.

Every job starts a new background Blender process. Native processes share a
temporary home directory for this comparison only. System driver caches can
persist across separate comparisons.

- `samples` and `median` in seconds from Copper's internal timer. These exclude
  process startup and queue waits.
- `wallSeconds` and `wallMedian` in seconds around the Blender process, including
  startup, exit and extra image checks.
- `maxViewError` for the measured views. Each rendered image must have visible
  contents, unclipped edges and a nonblank red channel. Its 64 × 64 sampled
  RGBA grid must stay within 0.02 mean absolute channel error of the matching
  initial CPU view. Geometry counts, materials, packed texture, three bones,
  Wave clip and GLB digest must also agree.

The test deletes the disposable fixture, renders and temporary cache on
completion. The result reflects the full worker configurations, including filesystem, driver, memory limits and Blender patch versions. Larger scenes, edits and higher sample counts can rank differently.
