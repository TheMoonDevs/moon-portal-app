import fs from 'node:fs';
import path from 'node:path';

/*
 * The art for the Core principles story: optional pictures dropped into
 * public/policies/principles/, one per chapter, named by the principle's id
 * (be-pro-active.webp ...) plus dreams.webp and how.webp. The page is
 * complete without any of them and shows each one that is there.
 */
export function principlesArt(): Set<string> {
  try {
    return new Set(
      fs
        .readdirSync(path.join(process.cwd(), 'public/policies/principles'))
        .filter((f) => f.endsWith('.webp'))
        .map((f) => f.slice(0, -'.webp'.length)),
    );
  } catch {
    return new Set();
  }
}
