# Mods Game

## Current State
Snake Game exists in the project. User now wants a new Mods Game.

## Requested Changes (Diff)

### Add
- A top-down shooter/survival game where the player fights waves of enemies
- Between waves, player picks 1 of 3 random "mods" (power-ups/upgrades) to customize their build
- Mods include: Speed Boost, Triple Shot, Shield, Rapid Fire, Homing Bullets, Giant Bullets, Freeze Aura, Double Damage, Ghost Mode, Magnet (collects XP automatically)
- Score, wave counter, health bar displayed on screen
- Game over screen showing score and mods collected
- Mobile touch controls (joystick + fire button)
- Keyboard controls: WASD/arrows to move, auto-fire or space to shoot

### Modify
- Replace current Snake Game app entirely with the Mods Game

### Remove
- Snake Game

## Implementation Plan
- Frontend only game using Canvas API
- Game loop with requestAnimationFrame
- Wave-based enemy spawning with increasing difficulty
- Mod selection screen between waves (modal overlay)
- Particle effects for bullets, explosions
- Mobile touch virtual joystick
