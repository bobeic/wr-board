# Rift tactics board

A coach's whiteboard for Wild Rift: drag laner and champion magnets onto the map, drop wards with their vision range, and draw arrows for rotations. It always opens on the default lineup.

```sh
pnpm install
pnpm dev        # http://localhost:5173
pnpm test
pnpm build
```

- Map: `public/map.jpg`. Swap in any image; magnets are stored as fractions of the image so they keep their place.
- Champion icons and names come from wr-team-hub (`pnpm art:champions` there). Re-copy them with `pnpm sync:art`.
- Keys: M move, A arrow, P pen, C circle, E erase, Shift for a straight arrow or line, Delete removes the selection, Ctrl+Z undoes.
