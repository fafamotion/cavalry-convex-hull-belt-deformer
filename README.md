# Vector Metaball Deformer for Cavalry

A live, script-driven 2D liquid-outline system for
[Cavalry](https://cavalry.scenegroup.co/). It creates and manages a native
**Convex Hull** with a **JavaScript Deformer**, producing either a straight
tangent Belt or a rounded vector Metaball around animated Shape layers.

> This repository keeps its original `cavalry-convex-hull-belt-deformer` URL,
> but the current tool and entry point are **Vector Metaball Deformer V2**.

[Download the latest main branch](https://github.com/fafamotion/cavalry-convex-hull-belt-deformer/archive/refs/heads/main.zip)

## At a Glance

| Item | Current behavior |
|---|---|
| Entry point | `Vector Metaball Deformer.js` |
| Cavalry | 2.7 or later |
| Default style | Belt |
| Default mode | Pool |
| Styles | Belt, Metaball |
| Belt modes | Pool, Detach Outside |
| Metaball modes | Pool, Detach Outside, Pairs |
| Connection routing | Auto Connect or persistent Lock Connections |
| UI language | English text buttons |
| Live updates | Shape transforms, animation, Duplicators, and Deformer controls |

The most important mode rule is simple: **Pairs is Metaball-only**. Belt never
separates Shapes by distance.

## Contents

- [Features](#features)
- [Install](#install)
- [Quick Start](#quick-start)
- [Panel Reference](#panel-reference)
- [Solids and Obstacles](#solids-and-obstacles)
- [Styles and Modes](#styles-and-modes)
- [Deformer Controls](#deformer-controls)
- [Editing a Rig](#editing-a-rig)
- [Locking Connections](#locking-connections)
- [Copying Compositions](#copying-compositions)
- [Duplicator Support](#duplicator-support)
- [When to Sync](#when-to-sync)
- [Upgrade from the Old Belt Deformer](#upgrade-from-the-old-belt-deformer)
- [Troubleshooting](#troubleshooting)
- [How It Works](#how-it-works)
- [Known Limitations](#known-limitations)
- [License](#license)

## Features

- Builds a complete Convex Hull + JavaScript Deformer rig from two or more
  selected Shapes in one click.
- Supports straight **Belt** outlines and rounded **Metaball** outlines.
- Supports **Pool**, **Detach Outside**, and Metaball-only **Pairs**.
- Manages input roles as **Solids** and **Obstacles**.
- Adds, removes, clears, or swaps roles without resetting unrelated Shapes.
- Locks each Obstacle to its current Solid edge when automatic nearest-edge
  switching is not wanted.
- Preserves compatible control values, keyframes, interpolation, Bezier
  handles, and direct control connections during a rebuild.
- Parents the JavaScript Deformer to its Hull to improve Composition copying
  and Cavalry Layer ID remapping.
- Stores Obstacle hierarchy descriptors so Sync can recover copied inputs.
- Treats one Duplicator as one evaluated Obstacle envelope.
- Requires no external icon assets.

## Requirements

- Cavalry **2.7+**.
- At least two Shape layers with closed path output.
- Convex or convex-like geometry. Strongly concave Shapes use their convex
  envelopes.

## Install

### macOS

1. Download this repository or the
   [latest ZIP](https://github.com/fafamotion/cavalry-convex-hull-belt-deformer/archive/refs/heads/main.zip).
2. Keep the complete folder together and place it in:

   ```text
   ~/Library/Application Support/Cavalry/Scripts/
   ```

3. Restart Cavalry or refresh its Scripts menu.
4. Run **Vector Metaball Deformer.js** from the Scripts menu.

Example:

```text
~/Library/Application Support/Cavalry/Scripts/cavalry-convex-hull-belt-deformer/Vector Metaball Deformer.js
```

On another platform, use Cavalry's user Scripts directory. The main script and
its asset directory must stay next to each other.

## Quick Start

1. Create and select at least two Shape layers.
2. Run **Vector Metaball Deformer.js**.
3. Click **Create Metaball Deformer**.
4. The script creates the Convex Hull, connects the selected Shapes as Solids,
   creates the JavaScript Deformer, and attaches it to the Hull.
5. Choose Belt or Metaball, then choose a compatible mode.
6. Move or animate the source Shapes.

If you select an existing Convex Hull before clicking the create button, the
tool uses the existing-Hull sync workflow instead of creating another Hull.

## Panel Reference

```text
[                 Create Metaball Deformer                 ]
[ Add Solid ] [ Remove Selected ] [ Swap Roles            ]
[ Add Obstacle ] [ Clear All Obstacles ] [ Sync           ]
[ Belt ] [ Metaball ] [ Pool ] [ Detach Outside ] [ Pairs ]
[                    Lock Connections                     ]
Style: ...                         Mode: ...
Selected: ... layers
Status message
```

The selected Style and Mode buttons receive an `Active:` prefix.

| Button | Action |
|---|---|
| **Create Metaball Deformer** | Creates a complete rig from selected Shapes, or syncs a selected Hull. |
| **Add Solid** | Adds selected Shapes to the Convex Hull's Solid inputs. |
| **Remove Selected** | Removes selected Solids and Obstacles while retaining at least two Solids. |
| **Swap Roles** | Changes selected Solids to Obstacles and selected Obstacles to Solids. |
| **Add Obstacle** | Gives selected Shapes the Obstacle role; selected Solids are removed from the Hull first while retaining at least two Solids. |
| **Clear All Obstacles** | Removes all Obstacles without changing Solid connections. |
| **Sync** | Rebuilds the generated expression and refreshes input metadata. |
| **Belt / Metaball** | Selects the outline style. |
| **Pool / Detach Outside / Pairs** | Selects the topology behavior; Pairs requires Metaball. |
| **Lock Connections / Auto Connect** | Freezes current Obstacle-to-Solid-edge assignments, or restores automatic nearest-edge routing. |

## Solids and Obstacles

### Solids

Solids are connected to the native Convex Hull's **Input Shapes** and define
the core body.

- Pool keeps the Solid body connected.
- Detach Outside also keeps the Solid body connected, regardless of distance.
- Pairs may connect or separate Shapes by distance, but only in Metaball.
- The tool refuses to remove a Solid if fewer than two would remain.

### Obstacles

Obstacles are extra Shape inputs connected to the JavaScript Deformer.

- In **Pool**, every Obstacle remains part of the combined outline.
- In **Detach Outside**, an Obstacle participates only while inside or touching
  the Solid body. Once fully outside, it stops affecting the Hull; its source
  Shape remains visible independently.
- In **Pairs**, Obstacles join the same Metaball pair calculation as Solids.

A Shape cannot be a Solid and an Obstacle at the same time. Use **Swap Roles**
to move selected Shapes between the two categories.

## Styles and Modes

### Compatibility

| Style | Pool | Detach Outside | Pairs |
|---|:---:|:---:|:---:|
| **Belt** | Yes | Yes | No |
| **Metaball** | Yes | Yes | Yes |

If you click Pairs while Belt is active, the panel reports that Pairs is
available only in Metaball and leaves the current rig unchanged. Switching a
Metaball Pairs rig back to Belt automatically changes its mode to Detach
Outside.

### Belt

A polygon-to-polygon tangent envelope with straight bridges. It is suited to
straps, elastic bands, wrapped graphics, and clean mechanical silhouettes.

### Metaball

A vector liquid outline with rounded bridges. It is suited to blobs, cells,
fluid typography, and animated merging forms.

### Pool

The default mode. Solids and Obstacles remain in one connected outer outline,
including when an Obstacle moves away from the original Solid region.

### Detach Outside

Role-based detachment:

- Solids always remain connected.
- An Obstacle participates while inside or touching the Solid body.
- A fully external Obstacle stops affecting the Hull.
- Moving it back into contact includes it again.

Solid spacing does not trigger detachment in this mode.

### Pairs

A Metaball-only distance topology. Shapes retain their own outlines while
nearby pairs receive tapered liquid bridges. A connection disappears when the
surface gap exceeds the threshold derived from `blendRadius`.

Pairs is the only mode that separates Shapes by distance.

## Deformer Controls

| Control | Default | Purpose |
|---|---:|---|
| `blendRadius` | `200` | Controls Metaball bridge depth and the Pairs connection threshold. It does not disconnect Belt or Detach Outside Solids. |
| `pressure` | `0` | Inflates positive values or deflates negative values on the final outline. |
| `quality` | `1` | Sampling level: `0` Low, `1` Medium, `2` High. |

Shape position, rotation, scale, animation, and these control values update
live. They normally do not require Sync.

## Editing a Rig

Select the target Convex Hull together with the source Shapes you want to edit.

- **Add Solid:** connects the selected Shapes to the Hull and removes any
  previous Obstacle role.
- **Add Obstacle:** gives every selected Shape the Obstacle role. If a selected
  Shape is currently a Solid, it is removed from the Hull inputs first. The
  operation stops safely if that would leave fewer than two Solids.
- **Remove Selected:** removes selected inputs in one operation. Safe Obstacle
  removal edits only trailing Obstacle inputs, avoiding the old reset-all-inputs
  bug. If the layout is inconsistent, the tool stops and requests Sync.
- **Swap Roles:** performs both role directions in one transaction.
- **Clear All Obstacles:** leaves the Solid body and Solid connections intact.

## Locking Connections

Pool and Detach Outside normally assign every Obstacle to the nearest Solid
edge on each evaluation. If an Obstacle moves across the body, it can therefore
switch to a different side automatically.

Click **Lock Connections** to snapshot the current assignments:

- Shape geometry, transforms, tangents, and animation continue to update.
- Each Obstacle stays assigned to the same pair of Solid inputs.
- With two Solids, the selected side of that pair is also retained.
- Detach Outside may still stop including a fully external Obstacle; when it
  returns, it reconnects to its locked edge.
- The button changes to **Auto Connect**. Click it to restore nearest-edge
  selection.

Locked routes are stored in generated expression metadata, so they survive
Sync, reopening the panel, and Composition copying. Appending new Solids keeps
the existing lock because previous Solid indexes remain stable. Removing or
reordering Solids, swapping roles, or changing Obstacles clears the lock when
the stored routes can no longer be trusted.

Pairs cannot be locked: Pairs is intentionally a live distance-based topology.

## Copying Compositions

The JavaScript Deformer is stored below its Convex Hull. This helps Cavalry copy
the full rig and remap internal Layer IDs when a Composition is duplicated.

After duplicating a Group, the panel resolves the copied Hull from the selected
Group or from a selected Shape inside it. Add Solid, Add Obstacle, and Sync will
therefore edit the copied rig instead of the previously active original Hull.

The generated expression stores Solid and Obstacle paths relative to its Hull.
Before Add, Remove, Sync, or Auto Connect rebuilds anything, copied inputs that
still point at the original Group are localized to unambiguous counterparts in
the copied Group. If a copied dynamic connection is missing, select the copied
Hull and click **Sync**. Recovery uses hierarchy information instead of
guessing between duplicate layer names.

For a rig created with an older script:

1. Install the current repository files.
2. Select the original Convex Hull.
3. Click **Sync** once.
4. Copy the Composition after the upgrade.

If multiple Hulls share one Deformer, editing one causes the tool to create an
exclusive Deformer before removing the shared connection, preventing settings
from leaking between Hulls.

## Duplicator Support

A Duplicator used as an Obstacle is evaluated as one group:

- Its copy contours form one outer envelope.
- Parent and copy transforms, including rotation, are evaluated.
- The envelope enters the tangent chain once, reducing crossed internal links.
- Count, distribution, transforms, and animation update live after the rig is
  synced to the current templates.

## When to Sync

Use **Sync** when:

- Convex Hull Input Shape connections were changed manually.
- Obstacle connections were edited outside the panel.
- a copied Composition lost a dynamic Obstacle connection.
- the script or template files were updated.
- the panel reports an old or inconsistent input layout.

If input topology changes while connections are locked, the tool safely returns
to Auto Connect. Arrange the new topology, then click Lock Connections again.

Style and Mode buttons rebuild an existing rig automatically when required.

## Upgrade from the Old Belt Deformer

This repository replaces the earlier **Convex Hull Belt Deformer**. The current
package uses:

```text
Vector Metaball Deformer.js
Vector Metaball Deformer_assets/
```

Remove or archive the obsolete `Belt Outline Deformer.js` package so the old
panel is not launched by mistake. Back up important scenes, install the current
files, select each old Hull, and click **Sync** once to update its stored
expression.

## Troubleshooting

| Problem | Resolution |
|---|---|
| The create button asks for two Shapes | Select at least two Shape layers with closed path output. |
| An existing Hull is not detected | Select the Convex Hull itself; include source Shapes when adding inputs. |
| An Obstacle does nothing in Detach Outside | A fully external Obstacle is intentionally ignored. Move it into contact or choose Pool. |
| Pairs does nothing | Select Metaball first. Pairs is not available in Belt. |
| Lock Connections reports an error | Add at least one Obstacle and use Pool or Detach Outside; Pairs cannot be locked. |
| Lock says no Deformer but generated Deformers are visible below the Hull | Reopen the panel and click Sync or Lock. The panel recovers the first valid generated child and removes duplicate siblings used only by that Hull. |
| A locked route returned to Auto Connect | Removing/reordering Solids, swapping roles, or changing Obstacles invalidates stored routes. Appending a new Solid now preserves the lock. |
| Belt separates by distance | Select the Hull and Sync it to replace an expression from an older build. |
| A copied Composition is broken | Select the copied Group (or its Hull) and Sync. Upgrade the original before copying again when possible. |
| Removing a Shape changes unrelated geometry | Install the latest files and Sync once so the validated removal workflow is stored. |
| Updated files do not change an old scene | Generated expressions are stored in the scene. Sync each old Hull once. |
| A template is missing | Restore `Vector Metaball Deformer_assets` next to the main script. |

## How It Works

1. The native Convex Hull provides the host mesh and material.
2. Solid and Obstacle paths are evaluated in Deformer host space.
3. Closed contours become convex polygon envelopes.
4. Belt builds polygon tangent chains.
5. Metaball builds rounded bridge geometry; Pairs adds tapered webs only within
   its threshold.
6. The generated path replaces the first Hull mesh path while preserving its
   material, opacity, fill, stroke, and layer configuration.
7. Native `mergeOverlaps` cleanup is used where overlapping contours must be
   unified.

Generated metadata records the template version, Style, Mode, input counts,
and recoverable Obstacle hierarchy data so the panel can edit rigs safely.

## Package Structure

```text
cavalry-convex-hull-belt-deformer/
├── Vector Metaball Deformer.js
├── Vector Metaball Deformer_assets/
│   ├── stay_connected_template.js
│   └── detach_outside_template.js
├── .gitignore
├── LICENSE
└── README.md
```

The repository folder may be renamed. The `Vector Metaball Deformer_assets`
directory name and its position beside the main script must not change.

## Known Limitations

- Strongly concave inputs use convex envelopes.
- Detach Outside topology may reroute in one frame as an Obstacle crosses the
  Solid-body boundary.
- Higher quality increases path density and evaluation cost.
- Future Cavalry changes to JavaScript Deformers or dynamic arrays may require
  updated templates.

## Validation

The current package is checked with:

- JavaScript syntax validation for the panel.
- placeholder expansion and syntax validation for both expression templates.
- checks that the UI uses English text and no obsolete icon-button code.
- checks that distance-based Pairs routing is Metaball-only.

## License

This project is licensed under the [MIT License](./LICENSE).

Copyright © 2026 FaFa Motion.

Project home:
[fafamotion/cavalry-convex-hull-belt-deformer](https://github.com/fafamotion/cavalry-convex-hull-belt-deformer)
