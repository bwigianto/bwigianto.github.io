# Glossary Map

## Contexts

- [Decider](./apps/decider/GLOSSARY.md): helps a person right-size effort on tasks and decisions, protect focused work blocks from reactive detours, and calibrate judgment over time
- [Sketch-Hop Runner](./sketch_hop/GLOSSARY.md): one-thumb side-scrolling endless jumper where hand-drawn characters hop, glide, and dash across a living sketchbook

## Relationships

- **MindArcade Hub (`index.html`) → Decider & Sketch-Hop Runner**: `index.html` links out to each standalone top-level app and reads game high scores from browser `localStorage` (`mindarcade_scores`); the apps share no domain concepts or runtime state with each other.
