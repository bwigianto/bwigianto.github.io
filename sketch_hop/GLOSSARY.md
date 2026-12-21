# Sketch-Hop Runner

Sketch-Hop Runner is a one-thumb side-scrolling endless jumper where hand-drawn characters hop across a scrolling sketchbook world with distinct physical feel.

## Language

### Characters & Movement

**Character**:
A playable hand-drawn figure defined by a **Signature Color** and a **Trait** that governs how it jumps and moves through the air.
_Avoid_: Avatar, hero, skin, runner

**Character Picker**:
The pre-run selection lineup where the player chooses an active **Character**, previews its **Signature Color** and **Trait**, and sees its personal best score.
_Avoid_: Locker, shop, loadout, roster screen

**Signature Color**:
The crayon hue associated with a **Character**, determining which **Doodles** charge its **Boost Ring**.
_Avoid_: Team color, element, affinity

**Trait**:
A **Character**'s distinctive physical feel, pairing one movement modifier (such as lower gravity, higher jump, or faster scroll speed) with a mid-air action (hold-to-glide or double-tap hop).
_Avoid_: Class, perk, ability, power-up

### World & Pickups

**Platform**:
A sketched ledge scrolling across the page that a **Character** runs along and lands on above the bottom gap.
_Avoid_: Tile, floor, block, ground

**Puddle**:
A non-lethal paint or ink spill resting on a **Platform** that causes a **Character** to slip leftward toward the screen edge unless in a **Boost Dash**.
_Avoid_: Trap, spike, mud

**Floating Sticker**:
A mid-air badge hovering between **Platforms** that acts as a springy bounce pad from above, nudges a **Character** back on side contact, and shatters for bonus score during a **Boost Dash**.
_Avoid_: Enemy, bumper, drone

**Doodle**:
A small colored sketch pickup along a run; matching the active **Character**'s **Signature Color** charges the **Boost Ring**, while non-matching colors award plain score only.
_Avoid_: Coin, orb, gem

### Boost

**Boost Ring**:
A five-segment circular meter around the active **Character** that fills without decaying as matching-color **Doodles** are collected and triggers a **Boost Dash** when full.
_Avoid_: Mana bar, combo meter, energy gauge

**Boost Dash**:
A brief invincibility burst triggered by filling the **Boost Ring**, propelling the **Character** forward at double speed while magnetizing nearby **Doodles**, ignoring **Puddles**, smashing **Floating Stickers**, and depositing the **Character** onto a guaranteed landing **Platform**.
_Avoid_: Fever mode, star power, sprint, shield
