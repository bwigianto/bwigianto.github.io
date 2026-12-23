# Sketch-Hop Runner

Sketch-Hop Runner is a one-thumb side-scrolling endless jumper where hand-drawn characters hop across a scrolling sketchbook world with distinct physical feel.

## Language

### Characters & Movement

**Character**:
A playable hand-drawn family figure defined by a **Trait** that governs how it jumps, moves, attracts **Stars**, handles **Poo**, and charges its **Boost Ring**.
_Avoid_: Avatar, hero, skin, runner

**Character Picker**:
The pre-run selection lineup where the player chooses an active **Character**, previews its **Trait**, and sees its personal best score.
_Avoid_: Locker, shop, loadout, roster screen

**Trait**:
A **Character**'s distinctive physical feel and ability, pairing a mid-air action (hold-to-glide, double-hop, or triple-hop) with modifiers such as jump height, fall gravity, sprint speed, **Star** magnetism, **Poo** slip resistance, or faster **Boost Ring** charging.
_Avoid_: Class, perk, power-up

### World & Pickups

**Platform**:
A sketched ledge scrolling across the page that a **Character** runs along and lands on above the bottom gap.
_Avoid_: Tile, floor, block, ground

**Poo**:
A non-lethal cartoon `💩` hazard resting on a **Platform** that makes a **Character** slip leftward toward the screen edge on contact unless in a **Boost Dash**.
_Avoid_: Puddle, oil spill, trap, spike, mud

**Spring**:
A purely helpful coiled bounce pad that launches a **Character** high toward upper **Stars** and refreshes mid-air hops/glide, with zero penalty if missed or touched from any angle.
_Avoid_: Floating sticker, bumper, trampoline trap, enemy

**Star**:
A value-tiered colored star pickup that helps every **Character** equally: Red (`1x`, +1 **Boost Ring** segment), Blue (`2x`, +1 segment), Green (`5x`, +2 segments), and hopping Rainbow (`10x`, instant **Boost Dash**).
_Avoid_: Doodle, coin, orb, gem

### Boost

**Boost Ring**:
A segmented circular meter around the active **Character** (typically eight segments, or six to seven for faster-charging **Traits**) that fills without decaying as **Stars** are collected and triggers a **Boost Dash** when full.
_Avoid_: Mana bar, combo meter, energy gauge

**Boost Dash**:
A brief invincibility burst triggered by filling the **Boost Ring** (or catching a Rainbow **Star**), propelling the **Character** forward at double speed while magnetizing nearby **Stars**, flying safely over **Poo**, and depositing the **Character** onto a guaranteed landing **Platform**.
_Avoid_: Fever mode, star power, sprint, shield
