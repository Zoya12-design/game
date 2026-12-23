# INFERNO — E1M1: The Gate

A retro-inspired first-person demon shooter built with **HTML, CSS, Canvas 2D, and vanilla JavaScript**. Explore a hellish facility, collect the red key, fight your way through demons, unlock the sealed door, and reach the portal.

## Features

- Raycasting renderer for a classic pseudo-3D first-person view.
- Procedurally drawn pixel-art environments, weapons, pickups, demons, and portal effects.
- Two enemy types with patrol, chase, attack, hurt, and defeat states.
- Health, armor, ammunition, collectible items, and a locked-door objective.
- Minimap, crosshair, damage feedback, weapon recoil, and muzzle flash.
- Sound effects generated with the Web Audio API.
- Pause, restart, mute, and best-time tracking.
- No frameworks, build tools, or external game assets required.

## Controls

| Action | Control |
| --- | --- |
| Move | W, A, S, D |
| Run | Shift |
| Look | Mouse or arrow keys |
| Fire | Space or left-click |
| Open / use | E |
| Pause / resume | Esc |
| Mute / unmute | M |

Click the game view to capture the mouse for aiming. Press **Esc** to release it.

## Run locally

1. Clone the repository:
   ```bash
   git clone https://github.com/Zoya12-design/game.git
   cd game
   ```
2. Open `index.html` in a modern browser, or start a local server:
   ```bash
   python -m http.server 8000
   ```
3. Visit [http://localhost:8000](http://localhost:8000).

You can also use the VS Code **Live Server** extension.

## Project structure

```text
game/
├── index.html       # Game shell and menu screens
├── css/
│   └── style.css    # Layout, menu styling, and responsive rules
└── js/
    └── game.js      # Game loop, raycasting, enemies, input, audio, and HUD
```

## Built with

- HTML5
- CSS3
- JavaScript (ES6+)
- Canvas 2D API
- Web Audio API

## Note

INFERNO is an independent retro-inspired browser game project. It is not an official DOOM release and does not include original DOOM assets.
