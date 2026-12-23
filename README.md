# Pellucan

Pellucan is a black-and-white vector space shooter for the browser. You rotate a small ship, thrust with drift, and break drifting shards while skiffs cut across the field.

The loop comes from the 1979 multidirectional arcade formula. The ship, skiffs, sounds, and rules are original.

## Run

Open `index.html` in a browser, or serve the folder:

```bash
python3 -m http.server 8766
```

Then visit `http://127.0.0.1:8766/`.

Add `?demo=1` for a seeded mid-game still. Add `?selftest=1` to run the logic checks.

## Controls

| Action | Keyboard | Gamepad |
| --- | --- | --- |
| Rotate | Left/Right or A/D | Left stick or D-pad |
| Thrust | Up or W | Right trigger or A |
| Fire | Space | X or RB |
| Shield | Hold C | B |
| Jump | Shift | Y |
| Pause | P or Esc | Start |
| Mute | M | |
| Start / confirm | Enter | |

## Play

You start with 3 ships. Large shards split into two faster pieces, then those split again. Small shards vanish when shot. Clear the field to start the next wave.

A large skiff fires wide. A small skiff aims at your ship and tightens that aim as the score rises. Jump sends the ship to a random point and can kill it on arrival.

Hold C to raise the shield. It spends energy while held and recharges when down. Some shards carry crystals. Catch a crystal to raise the score multiplier, up to x4, for 8 seconds. Split shards within 1.35 seconds to raise the chain. HUD Chain shows multiplier times chain.

An extra ship arrives every 10,000 points. High scores store five local initials.

## Tech

The sim uses a fixed 1/60 s step. Shots, debris, and crystals come from pools. Drawing is canvas strokes on a 1280x800 field, scaled to the window. Sound is Web Audio synthesis. Nothing loads from the network.
