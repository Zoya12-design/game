# INFERNO — E1M1: The Gate

A retro-inspired, browser-based first-person shooter built with **vanilla JavaScript, HTML5 Canvas, and CSS**. Explore a hostile sci-fi facility, collect the red key, fight demons, unlock the sealed door, and reach the portal.

<p align="center">
  <a href="https://game-zoyahulio1.vercel.app/"><strong>▶ Play the live game</strong></a>
  &nbsp;·&nbsp;
  <a href="https://github.com/Zoya12-design/game">View source code</a>
</p>

![JavaScript](https://img.shields.io/badge/JavaScript-ES6%2B-f7df1e?logo=javascript&logoColor=111)
![HTML5](https://img.shields.io/badge/HTML5-Canvas-e34f26?logo=html5&logoColor=fff)
![CSS3](https://img.shields.io/badge/CSS3-Styling-1572b6?logo=css3&logoColor=fff)
![Deployment](https://img.shields.io/badge/Live-Vercel-black?logo=vercel)

## Overview

INFERNO is a small game-engine experiment focused on recreating the feel of classic corridor shooters in a lightweight web experience. The 3D-like environment is rendered with a **2D raycasting technique** on the Canvas API, while enemies, pickups, weapons, and interface elements are drawn in code.

## Gameplay features

- **Pseudo-3D raycasting:** first-person corridors, wall depth, perspective, and distance-based shading.
- **Combat:** two enemy types with patrol, chase, attack, damage, and defeat behaviours.
- **Level objective:** find the red key, unlock the sealed door, and reach the exit portal.
- **Player systems:** health, armor, ammunition, pickups, weapon recoil, and muzzle flash.
- **Game interface:** minimap, crosshair, HUD, damage feedback, pause/restart, and best-time tracking.
- **Audio:** synthesized sound effects using the Web Audio API.
- **No game framework:** implemented with plain JavaScript and browser APIs.

## Controls

| Action | Keyboard / Mouse |
| --- | --- |
| Move | W, A, S, D |
| Run | Shift |
| Look around | Mouse or arrow keys |
| Fire | Space or left-click |
| Use door / interact | E |
| Pause / resume | Esc |
| Toggle sound | M |

Click the game view to capture the mouse for aiming. Press **Esc** to pause and release the pointer.

## Tech stack

- **HTML5** — page structure and Canvas element
- **CSS3** — layout, menus, visual styling, and responsive sizing
- **JavaScript (ES6+)** — game loop, input, gameplay logic, enemies, and rendering
- **Canvas 2D API** — raycasting renderer and procedural pixel-art drawing
- **Web Audio API** — synthesized gameplay sound effects
- **Vercel** — production hosting

## Run locally

1. Clone the repository:

   ```bash
   git clone https://github.com/Zoya12-design/game.git
   cd game
   ```

2. Start a local web server from the project directory:

   ```bash
   python -m http.server 8000
   ```

3. Open [http://localhost:8000](http://localhost:8000) in your browser.

You can also open the folder in VS Code and use the **Live Server** extension.

## Project structure

```text
game/
├── index.html       # Game page, canvas, and menu screens
├── css/
│   └── style.css    # Layout, menus, and visual styling
└── js/
    └── game.js      # Raycasting, game loop, enemies, controls, audio, and HUD
```

## Engineering highlights

- Uses a fixed low-resolution render buffer and scales it for a crisp retro look.
- Uses raycasting and a depth buffer to determine visible wall surfaces.
- Generates environment textures and game sprites procedurally with Canvas.
- Keeps the project dependency-light: no game engine or frontend framework is required.

## Project links

- **Live demo:** https://game-zoyahulio1.vercel.app/
- **GitHub repository:** https://github.com/Zoya12-design/game

## About

INFERNO is an independent learning project inspired by the atmosphere and mechanics of classic first-person shooters. It is **not an official DOOM release** and does not include original DOOM game assets.
