# Last Yard

Browser co-op FPS for 1 to 4 players. Survive the waves. Headshots do more damage.

## Controls
WASD move, mouse aim, click shoot, right click aim, Space jump, R reload, Shift sprint, Esc menu.

## Play online with GitHub Pages
1. Upload these files to the root of a repository.
2. Open Settings, then Pages. Choose "Deploy from a branch", `main`, `/ (root)`.
3. Open the link GitHub shows.

## Run locally
`python3 -m http.server`, then open http://localhost:8000. Opening the file directly does not work.

## Multiplayer
One player creates a room and shares the code. Stand next to a downed teammate for 3 seconds to revive them.

- The host must keep the game tab visible, or the game slows or stops for everyone.
- Some strict networks block peer-to-peer connections.
- There is no cheat protection.

## Test
`node test.mjs`
