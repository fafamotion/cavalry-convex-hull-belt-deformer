# Convex Hull Belt Deformer for Cavalry

Convex Hull Belt Deformer is a JavaScript Deformer that runs on Cavalry's built-in **Convex Hull** shape. It preserves the Convex Hull layer and its material while replacing the generated path with a tangent-based outline that routes around additional obstacle shapes.

## Features

- Uses the Convex Hull's **Input Shapes** as solid inputs.
- Uses additional selected Shape layers as obstacle inputs.
- Supports circles, rectangles, polygons, and other Shapes that output closed paths.
- Supports Duplicators by treating all copies from one Duplicator as a single outer obstacle envelope.
- Responds live to position, rotation, scale, and animation changes.
- Includes **Stay Connected** and **Detach Outside** modes.
- Preserves the Convex Hull's existing material, fill, stroke, opacity, and layer settings.

## Package Contents

```text
ConvexHullBeltDeformer/
├── Belt Outline Deformer.js
├── Belt Outline Deformer_assets/
│   ├── stay_connected_template.js
│   └── detach_outside_template.js
└── README.md
```

The `Belt Outline Deformer_assets` folder must remain next to the main script with the same relative path.

## Requirements

- Cavalry 2.7 or later.
- A built-in Convex Hull with at least two Input Shapes.
- Obstacle inputs must be Shape layers that output path geometry.

## Installation

### macOS

Copy the complete `ConvexHullBeltDeformer` folder to:

```text
~/Library/Application Support/Cavalry/Scripts/
```

The final main script path should be:

```text
~/Library/Application Support/Cavalry/Scripts/ConvexHullBeltDeformer/Belt Outline Deformer.js
```

Restart Cavalry or refresh its Scripts menu after installation.

## Quick Start

1. Create at least two Shape layers in Cavalry.
2. Create a built-in **Convex Hull** and add those layers to its **Input Shapes**.
3. To add obstacles, select the Convex Hull together with one or more additional Shape layers.
4. Run **Belt Outline Deformer.js** from Cavalry's Scripts menu.
5. Click **Create / Add / Sync Obstacles**.
6. Select either **Stay Connected** or **Detach Outside**.

The tool creates a `Convex Hull Belt Deformer` and connects it to the Convex Hull's **Deformers** attribute.

## Solid and Obstacle Inputs

### Solids

Layers connected to the Convex Hull's **Input Shapes** are mirrored into the Deformer as solid inputs. These layers define the base belt outline.

### Obstacles

Other selected Shape layers are added as obstacle inputs. The tangent solver routes the belt around their calculated outer envelopes.

## Adding Obstacles

1. Select the target Convex Hull and the Shape layers or Duplicators to add.
2. Click **Create / Add / Sync Obstacles**.

Existing obstacle connections are preserved and are not added twice.

## Removing Obstacles

- Select the Convex Hull and the obstacle layers to remove, then click **Remove Selected Obstacles**.
- Click **Clear All Obstacles** to remove every obstacle connection without changing the Convex Hull's Input Shapes.

## Modes

### Stay Connected

Obstacles always participate in the tangent outline, even after moving outside the original Convex Hull boundary.

### Detach Outside

Obstacles participate while inside or touching the base boundary. They stop affecting the belt after moving completely outside with a visible gap.

## Duplicator Support

A Duplicator is treated as one obstacle group:

- The evaluated transform of every copy is read, including rotation.
- All copies contribute to one shared outer envelope.
- The tangent solver connects to that envelope once instead of generating independent, crossing tangent chains for each copy.
- Symmetric two-copy envelopes use full-arc direction scoring to avoid selecting the wrong side of the outline.

Changes to Duplicator count, distribution, position, scale, and rotation update live after the Deformer has been synced to the current plugin version.

## When to Sync

Position, rotation, scale, Duplicator parameters, and animation update live and normally do not require another sync.

Click **Create / Add / Sync Obstacles** again when:

- Convex Hull Input Shape connections have changed.
- New obstacle layers need to be added.
- Plugin files have been updated and an existing Deformer must load the new expression.
- Scene connections were edited manually.

## Troubleshooting

### No Deformer is created

- Make sure exactly one built-in Convex Hull is selected.
- Make sure the Convex Hull has at least two connected Input Shapes.
- Make sure the assets folder is next to the main script.

### The scene still shows behavior from an older plugin version

Existing JavaScript Deformers store their current expression. Select the Convex Hull, reopen the tool, and click **Create / Add / Sync Obstacles** once to load the updated templates.

### An obstacle is not added

Select the target Convex Hull and the obstacle Shape at the same time before clicking **Create / Add / Sync Obstacles**. A Shape already connected as a Convex Hull Input Shape cannot also be added as an obstacle.

### A Duplicator does not follow rotation

Sync the existing Deformer once after updating the plugin. Subsequent rotation and animation changes should update live.

### Removing a Convex Hull Input Shape produces an incorrect result

Click **Create / Add / Sync Obstacles** after changing the Convex Hull's Input Shape connections so the mirrored Deformer inputs are rebuilt.

## Validation

Before release, the main script and both expression templates are checked for JavaScript syntax errors. The source templates are also compared with the installed Cavalry copies to confirm they are identical.
