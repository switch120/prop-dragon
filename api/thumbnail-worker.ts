import { fstatSync, readSync } from 'node:fs';
import { renderThumbnail, sceneTriangles } from './thumbnail-image';

// stdin is the validated, read-only model descriptor. Bound reads to the
// checked size even if a writer keeps appending while we read.
async function run() {
  const size = Number(process.argv[2]);
  if (fstatSync(0).size !== size) throw new Error();
  const bytes = Buffer.allocUnsafe(size);
  let offset = 0;
  while (offset < size) {
    const count = readSync(0, bytes, offset, size - offset, offset);
    if (!count) throw new Error();
    offset += count;
  }
  process.stdout.write(process.argv[3]==='triangles'?sceneTriangles(bytes):await renderThumbnail(bytes));
}

void run().catch(() => { process.exitCode = 1; });
