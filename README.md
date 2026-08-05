# Vector Metaball Deformer for Cavalry

Vector Metaball Deformer is a script-driven, live 2D liquid-outline system for
[Cavalry](https://cavalry.scenegroup.co/). It creates and manages a native
**Convex Hull** plus a **JavaScript Deformer**, then builds either a straight
tangent belt or a rounded vector-metaball outline around animated Shape layers.

The tool is designed for motion work: source Shapes remain editable, transforms
and animation evaluate live, and changing most Deformer controls does not
require another sync.

## Highlights

- Creates a complete Convex Hull + JavaScript Deformer rig from two or more
  selected Shape layers in one click.
- Supports **Belt** and **Metaball** outline styles.
- Supports **Pool**, **Detach Outside**, and Metaball-only **Pairs** behavior.
- Manages Shape roles as **Solids** and **Obstacles**.
- Adds, removes, clears, or swaps roles without resetting unrelated Shapes.
- Preserves animated control values, keyframes, interpolation, Bezier handles,
  and direct input connections when rebuilding a compatible rig.
- Keeps the JavaScript Deformer parented to its Convex Hull so copied
  Compositions can retain the rig and remap internal Layer IDs.
- Stores obstacle hierarchy descriptors in expression metadata so **Sync** can
  recover copied obstacle connections when Cavalry drops a dynamic connection.
- Handles Duplicator output as one obstacle envelope rather than generating a
  crossing connection for every copy.
- Uses English text buttons; no external icon files are required.

## Requirements

- Cavalry **2.7 or later**.
- At least two Cavalry Shape layers that output closed path geometry.
- Convex or convex-like source outlines. Concave Shapes are treated through
  their convex envelopes by the tangent solver.

## Package Contents

Keep the main script and its asset folder together:

```text
cavalry-convex-hull-belt-deformer/
├── Vector Metaball Deformer.js
├── Vector Metaball Deformer_assets/
│   ├── stay_connected_template.js
│   └── detach_outside_template.js
├── .gitignore
└── README.md
```

The folder name can be changed, but
`Vector Metaball Deformer_assets` must remain next to
`Vector Metaball Deformer.js` with that exact name.

## Installation

### macOS

1. Download or clone this repository.
2. Copy the complete repository folder into:

   ```text
   ~/Library/Application Support/Cavalry/Scripts/
   ```

3. Restart Cavalry, or refresh the Scripts menu if Cavalry is already open.
4. Run **Vector Metaball Deformer.js** from Cavalry's Scripts menu.

Example installed path:

```text
~/Library/Application Support/Cavalry/Scripts/cavalry-convex-hull-belt-deformer/Vector Metaball Deformer.js
```

On other platforms, place the complete folder in Cavalry's user Scripts
directory. The relative file structure above must remain unchanged.

## Quick Start: Create a Rig Automatically

1. Create and select at least two Shape layers.
2. Run **Vector Metaball Deformer.js**.
3. Click **Create Metaball Deformer**.
4. The script creates a native Convex Hull, connects the selected Shapes as
   Solid inputs, creates the JavaScript Deformer, and attaches it to the Hull.
5. Choose **Belt** or **Metaball**.
6. Choose a compatible mode, then animate or move the source Shapes.

If an existing Convex Hull is selected instead, **Create Metaball Deformer**
uses the existing-Hull sync workflow rather than creating a second Hull.

## Panel Reference

```text
[                 Create Metaball Deformer                 ]
[ Add Solid ] [ Remove Selected ] [ Swap Roles            ]
[ Add Obstacle ] [ Clear All Obstacles ] [ Sync           ]
[ Belt ] [ Metaball ] [ Pool ] [ Detach Outside ] [ Pairs ]
Style: ...                         Mode: ...
Selected: ... layers
Status message
```

The active Style and Mode buttons are prefixed with `Active:`.

| Button | Behavior |
|---|---|
| **Create Metaball Deformer** | Creates a complete rig from selected Shapes, or syncs a selected existing Convex Hull. |
| **Add Solid** | Adds selected Shapes to the Convex Hull's Solid inputs. |
| **Remove Selected** | Removes selected Solids and Obstacles in one action. At least two Solids are retained. |
| **Swap Roles** | Converts selected Solids to Obstacles and selected Obstacles to Solids. |
| **Add Obstacle** | Adds selected Shapes as Obstacle inputs without duplicating existing connections. |
| **Clear All Obstacles** | Removes every Obstacle while leaving Solid connections untouched. |
| **Sync** | Rebuilds the generated expression and refreshes input metadata. |
| **Belt** | Uses straight tangent bridges. |
| **Metaball** | Uses rounded, liquid-looking vector bridges. |
| **Pool** | Keeps all participating inputs in one connected outline. This is the default mode. |
| **Detach Outside** | Keeps the Solid body connected while fully external Obstacles stop affecting the Hull. |
| **Pairs** | Creates distance-based liquid pairs. Available only in Metaball style. |

## Solids and Obstacles

### Solids

Solids are the Shapes connected to the native Convex Hull's **Input Shapes**.
They define the permanent body of the rig.

- Pool keeps them in one outline.
- Detach Outside also keeps them in one outline; Solid spacing does not split
  the body.
- Pairs may connect or separate them by distance, but only in Metaball style.

The tool will not remove a Solid if doing so would leave the Convex Hull with
fewer than two Solid inputs.

### Obstacles

Obstacles are additional Shape inputs connected to the JavaScript Deformer.
Their participation depends on the selected mode:

- **Pool:** Obstacles always participate in the combined outline.
- **Detach Outside:** an Obstacle participates while it is inside or touching
  the Solid body. Once fully outside, it stops affecting the Hull. Its original
  source Shape remains visible and independent.
- **Pairs:** Obstacles take part in the same Metaball pair calculation as the
  Solids.

Use **Swap Roles** when a Shape should move from one category to the other.

## Styles and Modes

### Compatibility Matrix

| Style | Pool | Detach Outside | Pairs |
|---|:---:|:---:|:---:|
| **Belt** | Yes | Yes | No |
| **Metaball** | Yes | Yes | Yes |

`Pairs` is intentionally Metaball-only. Clicking it while Belt is active shows
an explanatory status message and does not change the rig. If a rig is in
Metaball Pairs and you switch to Belt, the mode automatically changes to
Detach Outside. Belt therefore never disconnects Shapes by distance.

### Belt

Belt traces a classic tangent envelope with straight bridges. It is useful for
straps, elastic bands, wrapped graphic shapes, and clean mechanical outlines.

### Metaball

Metaball keeps the workflow vector-based while replacing straight transitions
with rounded liquid bridges. It is useful for fluid typography, cells, blobs,
and animated merging forms.

### Pool

Pool is the default. Solids and Obstacles remain part of one connected outer
outline even when an Obstacle moves away from the original Solid region.

### Detach Outside

Detach Outside is role-based, not distance-based for the Solid body:

- Solids always remain connected.
- An Obstacle is included while inside or touching the Solid body.
- A fully external Obstacle stops affecting the Hull.
- Moving that Obstacle back into contact includes it again automatically.

### Pairs

Pairs is a separate Metaball topology. Each Shape retains its own outline, and
nearby Shape pairs receive tapered liquid bridges. Connections disappear after
their surface gap exceeds the threshold derived from `blendRadius`.

Pairs is the only mode that deliberately separates Shapes by distance.

## Animatable Deformer Controls

The generated JavaScript Deformer exposes three controls:

| Control | Default | Description |
|---|---:|---|
| `blendRadius` | `200` | Controls Metaball bridge depth. In Metaball Pairs, it also controls the pair connection threshold. It does not disconnect Belt or the Solid body in Detach Outside. |
| `pressure` | `0` | Inflates positive values or deflates negative values on the final outline. |
| `quality` | `1` | Sampling level: `0` Low, `1` Medium, `2` High. Use High for final output when necessary. |

Position, rotation, scale, these controls, and their animation update live.
Changing them normally does not require Sync.

## Common Workflows

### Add Solids

1. Select the target Convex Hull and one or more Shape layers.
2. Click **Add Solid**.
3. The Shapes are connected to the Convex Hull and removed from the Obstacle
   list if they previously had that role.

### Add Obstacles

1. Select the target Convex Hull and one or more Shape layers or Duplicators.
2. Click **Add Obstacle**.
3. Existing Obstacle connections are preserved and are not added twice.

A Shape cannot be a Solid and an Obstacle at the same time.

### Remove Selected Inputs

1. Select the target Convex Hull plus any Solid or Obstacle source layers that
   should be removed.
2. Click **Remove Selected**.

Obstacle removal edits only the trailing Obstacle inputs when safe. It does not
reconnect every Shape, which avoids the old behavior where a delete operation
could reset unrelated geometry. If the input layout is inconsistent, the tool
stops and asks for Sync instead of making a destructive guess.

### Swap Roles

Select the Convex Hull and source Shapes, then click **Swap Roles**. Selected
Solids become Obstacles and selected Obstacles become Solids in one transaction.

### Clear Obstacles

Select the Convex Hull and click **Clear All Obstacles**. The Solid body and its
connections remain intact.

## Copying Compositions and Rigs

The JavaScript Deformer is parented below its Convex Hull. This gives Cavalry a
better chance to copy the complete rig and remap Layer IDs when a Composition
is duplicated.

The expression also stores hierarchy descriptors for Obstacle inputs. If a
copied dynamic connection is missing, select the copied Convex Hull and click
**Sync**. The tool attempts to find the corresponding Shape inside the copied
Composition by hierarchy rather than guessing between duplicate layer names.

For rigs created by an older version of this project:

1. Install the current files.
2. Select the original Convex Hull.
3. Click **Sync** once.
4. Copy the Composition after the rig has been upgraded.

If multiple Hulls unexpectedly share one Deformer, editing one causes the tool
to build an exclusive Deformer copy before removing the shared connection. This
prevents settings from leaking between Hulls.

## Duplicator Support

A Duplicator connected as an Obstacle is treated as one evaluated group:

- Individual copy contours contribute to a common outer envelope.
- Parent and copy transforms, including rotation, are evaluated.
- The envelope enters the tangent chain once, reducing crossed internal links.
- Count, distribution, position, scale, rotation, and animation update live
  after the rig is synced to the current template version.

## When to Use Sync

Click **Sync** when:

- Convex Hull Input Shape connections were changed manually.
- New Obstacle connections were edited outside the panel.
- A copied Composition lost a dynamic Obstacle connection.
- The script or template files were updated.
- The panel reports an inconsistent or older Deformer input layout.

The Style and Mode buttons sync automatically when they change an existing rig.

## How It Works

1. The native Convex Hull provides the host mesh and material.
2. Solid and Obstacle Shape paths are evaluated in the Deformer's host space.
3. Closed contours are sampled and converted to convex polygon envelopes.
4. Belt mode builds polygon-to-polygon tangent chains.
5. Metaball mode creates rounded bridge geometry; Pairs creates tapered webs
   only between Shapes within its connection threshold.
6. The generated path replaces only the first path of the Hull mesh, preserving
   the existing mesh material, opacity, fill, stroke, and layer setup.
7. A native `mergeOverlaps` cleanup is used where the selected topology needs
   overlapping contours unified.

The expression contains generated metadata describing version, Style, Mode,
Solid count, Obstacle count, and recoverable Obstacle hierarchy information.
The panel uses this metadata to edit compatible rigs safely.

## Troubleshooting

### Create Metaball Deformer reports that two Shapes are required

Select at least two layers whose Cavalry layer type is Shape, then click the
button again. Non-Shape utility layers cannot become Solid inputs.

### An existing Convex Hull is not detected

Select the Convex Hull itself. If adding inputs, select the Convex Hull together
with the source Shapes.

### An Obstacle does not affect Detach Outside

Detach Outside ignores an Obstacle that is fully outside the Solid body. Move it
inside or into contact, or choose Pool if it must always participate.

### Pairs does nothing in Belt

This is expected. Select **Metaball**, then select **Pairs**. Pairs is not a Belt
mode.

### Belt Shapes are separating by distance

Current Belt output should not use distance-based separation. Select the Hull
and click **Sync** to replace an expression generated by an older script build.

### The copied Composition has a broken result

Install the current version, select the copied Hull, and click **Sync**. For an
old original rig, upgrade and sync the original before copying it again.

### Removing a Shape changes unrelated geometry

Make sure the current files are installed and click **Sync** once. The current
Remove Selected workflow validates the input layout and edits only the required
connections when possible.

### The scene still uses older behavior after updating files

JavaScript Deformers store their generated expression inside the scene. Updating
the files does not automatically rewrite existing expressions. Select each old
Hull and click **Sync** once.

### The assets template is missing

Restore the exact package structure from **Package Contents**. Do not move the
two template files away from `Vector Metaball Deformer_assets`.

## Known Limitations

- Input outlines are treated as convex geometry. Strongly concave source Shapes
  use their convex envelope.
- Topology can reroute in one frame when an Obstacle enters or leaves the Solid
  body in Detach Outside.
- The final path uses sampled vector geometry. Higher quality increases detail
  and evaluation cost.
- Cavalry scene internals can change between application versions. If a future
  Cavalry release changes JavaScript Deformer or dynamic-array behavior, an
  updated template may be required.

## Upgrading from Convex Hull Belt Deformer

This repository replaces the earlier **Convex Hull Belt Deformer** package.
The current entry point and asset directory are:

```text
Vector Metaball Deformer.js
Vector Metaball Deformer_assets/
```

Remove or archive the old `Belt Outline Deformer.js` package to avoid launching
the obsolete panel by mistake. Existing scenes can be upgraded by selecting the
old Convex Hull and clicking **Sync** with the new panel. Save a backup of
important production scenes before upgrading generated expressions.

## Validation

Before publishing, the following checks are run:

- JavaScript syntax validation for the panel script.
- Placeholder substitution followed by syntax validation for both generated
  expression templates.
- Verification that the English UI contains no obsolete icon-button code.
- Verification that Pairs routing exists only in the Metaball template path.

## Repository

Project home:
[fafamotion/cavalry-convex-hull-belt-deformer](https://github.com/fafamotion/cavalry-convex-hull-belt-deformer)
