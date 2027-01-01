# 3 A.M. Zoomies

A cat parkour game starring Bolt, a real black cat with a white collar.

**Play it: https://rs5256.github.io/3am-zoomies/**

Five levels, from the kitchen at 2:14 AM to the rooftops at sunrise. Run, wall-kick, climb, pounce, break every mug, and end up in a cardboard box. It works on phones and computers.

## Controls

| | Phone | Keyboard |
|---|---|---|
| Run | Drag on the left side | Arrow keys or A / D |
| Jump (hold to go higher) | Jump button | Space |
| Pounce (also works in mid-air) | Pounce button | Shift |
| Drop through a shelf | Pull down and tap Jump | Down + Space |
| Pause | Pause button | Esc |

## Changing the game

`index.html` is the whole game in one file, and it is built from `src/`:

- `src/cat.js`: the cat's body and movement
- `src/world.js`: furniture, textures and the five levels
- `src/game.js`: controls, physics, camera and menus. The `T` block near the top sets speed, jump height and gravity
- `src/audio.js`: music and sound effects

After editing, run `npm install` once, then `npm run build`.

Made with [three.js](https://threejs.org).
