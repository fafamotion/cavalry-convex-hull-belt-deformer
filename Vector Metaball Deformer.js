// Convex Hull Vector Metaball Deformer V2 for Cavalry 2.7+
//
// This is the original Belt Outline algorithm hosted by a Convex Hull:
// - convexHull.shapes are mirrored as the Solid inputs.
// - other selected Shapes are appended as Obstacle inputs.
// - Stay Connected / Detach Outside control obstacle participation.
// - Belt / Vector Metaball control the final outline style.
// - Vector Metaball bends the existing tangent bridges analytically.

ui.setTitle("Vector Metaball Deformer");

var TEMPLATE_CONNECTED = ui.scriptLocation + "/Vector Metaball Deformer_assets/stay_connected_template.js";
var TEMPLATE_DISCONNECTED = ui.scriptLocation + "/Vector Metaball Deformer_assets/detach_outside_template.js";
var CORE_META_PATTERN = /CONVEX_HULL_BELT_DEFORMER_META\s+(\{[^\n]+\})/;
var COLLISION_META_PATTERN = /CONVEX_HULL_AVOID_DEFORMER_META\s+(\{[^\n]+\})/;
var V2_META_VERSION = 5;
var CONTROL_COUNT = 3;
var DEFAULT_BLEND_RADIUS = 200;
var DEFAULT_PRESSURE = 0;
var DEFAULT_QUALITY = 1;
var activeHullId = "";
var activeDeformerId = "";
var currentMode = "connected";
var currentStyle = "belt";
var currentConnectionsLocked = false;
var currentLockedRoutes = [];
var isWorking = false;

function textButton(text, tooltip) {
  var button = new ui.Button(text);
  try { button.setToolTip(tooltip); } catch (tooltipError) {}
  return button;
}

function setToggleText(button, active, text) {
  button.setText(active ? "Active: " + text : text);
}

var selectionLabel = new ui.Label("Selected: 0 layers");
var statusLabel = new ui.Label("Select one Convex Hull and optional obstacle Shapes.");
var createDeformerButton = textButton("Create Metaball Deformer", "Select at least two Shapes to create a Convex Hull and JavaScript Deformer, or select an existing Convex Hull to sync it");
var styleLabel = new ui.Label("Style: Belt");
var modeLabel = new ui.Label("Mode: Stay Connected · Pool");
var addSolidsButton = textButton("Add Solid", "Add selected Shapes as Solids (Hull inputs)");
var convertButton = textButton("Swap Roles", "Swap roles: selected Solids become Obstacles and selected Obstacles become Solids");
var addObstaclesButton = textButton("Add Obstacle", "Add selected Shapes as Obstacles");
var removeButton = textButton("Remove Selected", "Remove selected Solids and Obstacles; the Hull keeps at least two Solids");
var clearButton = textButton("Clear All Obstacles", "Clear all Obstacles; Solid inputs are left untouched");
var syncButton = textButton("Sync", "Sync Hull inputs and rebuild the Deformer expression");
var beltButton = textButton("Belt", "Belt style - straight tangent outline");
var metaballButton = textButton("Metaball", "Vector Metaball style - rolling-ball liquid outline");
var connectedButton = textButton("Pool", "Stay Connected - one liquid pool, never separates");
var disconnectedButton = textButton("Detach Outside", "Detach Outside - Obstacles stop affecting the Hull once fully outside; Solids remain connected");
var pairsButton = textButton("Pairs", "Metaball only - nearby Shapes form distance-based liquid pairs");
var lockConnectionsButton = textButton("Lock Connections", "Freeze each Obstacle on its current Solid edge; click Auto Connect to restore nearest-edge routing");

function showStatus(message) {
  statusLabel.setText(message);
  console.info("Convex Hull Vector Metaball V2: " + message);
}

function showError(message) {
  statusLabel.setText("Error: " + message);
  console.error("Convex Hull Vector Metaball V2: " + message);
  var modal = new ui.Modal();
  modal.showMessage(message);
}

function niceMode(mode) {
  if (mode === "connected") return "Stay Connected · Pool";
  if (mode === "pairs") return "Pairs";
  return "Detach Outside";
}

function niceStyle(style) {
  return style === "metaball" ? "Vector Metaball" : "Belt";
}

function updateStyleUI() {
  styleLabel.setText("Style: " + niceStyle(currentStyle));
  setToggleText(beltButton, currentStyle === "belt", "Belt");
  setToggleText(metaballButton, currentStyle === "metaball", "Metaball");
}

function updateModeUI() {
  modeLabel.setText("Mode: " + niceMode(currentMode));
  setToggleText(connectedButton, currentMode === "connected", "Pool");
  setToggleText(disconnectedButton, currentMode === "disconnected", "Detach Outside");
  setToggleText(pairsButton, currentMode === "pairs", "Pairs");
}

function updateConnectionUI() {
  lockConnectionsButton.setText(currentConnectionsLocked ? "Auto Connect" : "Lock Connections");
}

function readMeta(deformerId) {
  if (!deformerId || !api.layerExists(deformerId)) return null;
  var expression = "";
  try { expression = api.get(deformerId, "expression"); } catch (error) { return null; }
  if (typeof expression !== "string") return null;
  var match = expression.match(CORE_META_PATTERN);
  if (match) {
    try {
      var core = JSON.parse(match[1]);
      core.kind = "core";
      if (!core.style) core.style = "belt";
      core.unbreakable = !!core.unbreakable;
      core.connectionsLocked = !!core.connectionsLocked;
      core.lockedRoutes = core.lockedRoutes instanceof Array ? core.lockedRoutes : [];
      core.solids = core.solids instanceof Array ? core.solids : [];
      core.obstacles = core.obstacles instanceof Array ? core.obstacles : [];
      return core;
    } catch (coreError) {}
  }
  var collisionMatch = expression.match(COLLISION_META_PATTERN);
  if (collisionMatch) {
    try {
      var collision = JSON.parse(collisionMatch[1]);
      collision.kind = "collision";
      collision.solidCount = 0;
      collision.mode = currentMode;
      return collision;
    } catch (collisionError) {}
  }
  return null;
}

function sourceLayer(connection) {
  return connection && typeof connection === "string" ? connection.replace(/\.id$/, "") : "";
}

function listAttrIds(layerId, listAttr) {
  var result = [];
  var count = 0;
  try { count = api.getArrayCount(layerId, listAttr); } catch (error) { count = 0; }
  for (var i = 0; i < count; i++) result.push(listAttr + "." + i);
  if (result.length) return result;
  try {
    var children = api.getAttrChildren(layerId, listAttr) || [];
    for (var j = 0; j < children.length; j++) {
      var child = String(children[j]);
      if (child.indexOf(listAttr + ".") === 0) result.push(child);
      else if (/^\d+$/.test(child)) result.push(listAttr + "." + child);
      else result.push(child);
    }
  } catch (childrenError) {}
  return result;
}

function connectedLayers(layerId, listAttr) {
  var attrs = listAttrIds(layerId, listAttr);
  var result = [];
  var seen = {};
  for (var i = 0; i < attrs.length; i++) {
    var connection = "";
    try { connection = api.getInConnection(layerId, attrs[i]); } catch (error) {}
    var layer = sourceLayer(connection);
    if (layer && api.layerExists(layer) && !seen[layer]) {
      seen[layer] = true;
      result.push(layer);
    }
  }
  return result;
}

function hierarchyRoot(layerId) {
  var current = layerId;
  var seen = {};
  for (var i = 0; i < 64 && current && !seen[current]; i++) {
    seen[current] = true;
    var parentId = "";
    try { parentId = api.getParent(current) || ""; } catch (error) { parentId = ""; }
    if (!parentId) break;
    current = parentId;
  }
  return current;
}

function hierarchyIndexPath(rootId, layerId) {
  var reverse = [];
  var current = layerId;
  for (var i = 0; i < 64 && current && current !== rootId; i++) {
    var parentId = "";
    try { parentId = api.getParent(current) || ""; } catch (error) { return null; }
    if (!parentId) return null;
    var children = [];
    try { children = api.getChildren(parentId) || []; } catch (childrenError) { return null; }
    var index = -1;
    for (var c = 0; c < children.length; c++) if (children[c] === current) index = c;
    if (index < 0) return null;
    reverse.push(index);
    current = parentId;
  }
  if (current !== rootId) return null;
  return reverse.reverse();
}

function hierarchyRelativePath(fromId, layerId) {
  var fromAncestors = {};
  var current = fromId;
  for (var up = 0; up < 64 && current; up++) {
    fromAncestors[current] = up;
    try { current = api.getParent(current) || ""; } catch (parentError) { current = ""; }
  }

  var downReverse = [];
  current = layerId;
  for (var i = 0; i < 64 && current; i++) {
    if (typeof fromAncestors[current] === "number") {
      return { up: fromAncestors[current], down: downReverse.reverse() };
    }
    var parentId = "";
    try { parentId = api.getParent(current) || ""; } catch (error) { return null; }
    if (!parentId) return null;
    var children = [];
    try { children = api.getChildren(parentId) || []; } catch (childrenError) { return null; }
    var index = -1;
    for (var c = 0; c < children.length; c++) if (children[c] === current) index = c;
    if (index < 0) return null;
    downReverse.push(index);
    current = parentId;
  }
  return null;
}

function describeLayers(hullId, layers) {
  var rootId = hierarchyRoot(hullId);
  var result = [];
  for (var i = 0; i < layers.length; i++) {
    var name = "";
    var type = "";
    try { name = api.getNiceName(layers[i]) || ""; } catch (nameError) {}
    try { type = api.getLayerType(layers[i]) || ""; } catch (typeError) {}
    result.push({
      name: name,
      type: type,
      path: hierarchyIndexPath(rootId, layers[i]),
      relative: hierarchyRelativePath(hullId, layers[i])
    });
  }
  return result;
}

function routingBox(layerId) {
  var box = api.getBoundingBox(layerId, true);
  if (!box) throw new Error("Could not read the current Shape bounds.");
  var width = Number(box.width) || 0;
  var height = Number(box.height) || 0;
  var cx = box.centre && isFinite(box.centre.x) ? Number(box.centre.x) : Number(box.x) + width * 0.5;
  var cy = box.centre && isFinite(box.centre.y) ? Number(box.centre.y) : Number(box.y) + height * 0.5;
  if (!isFinite(cx) || !isFinite(cy)) throw new Error("Could not read the current Shape position.");
  return {
    centre: { x: cx, y: cy },
    corners: [
      { x: cx - width * 0.5, y: cy - height * 0.5 },
      { x: cx + width * 0.5, y: cy - height * 0.5 },
      { x: cx + width * 0.5, y: cy + height * 0.5 },
      { x: cx - width * 0.5, y: cy + height * 0.5 }
    ]
  };
}

function routingCross(a, b, c) {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

function routingHull(points) {
  var sorted = points.slice().sort(function(a, b) {
    return a.x !== b.x ? a.x - b.x : a.y - b.y;
  });
  if (sorted.length < 3) return sorted;
  var lower = [];
  for (var i = 0; i < sorted.length; i++) {
    while (lower.length >= 2 && routingCross(lower[lower.length - 2], lower[lower.length - 1], sorted[i]) <= 0) lower.pop();
    lower.push(sorted[i]);
  }
  var upper = [];
  for (var j = sorted.length - 1; j >= 0; j--) {
    while (upper.length >= 2 && routingCross(upper[upper.length - 2], upper[upper.length - 1], sorted[j]) <= 0) upper.pop();
    upper.push(sorted[j]);
  }
  lower.pop();
  upper.pop();
  return lower.concat(upper);
}

function routingRing(boxes) {
  if (boxes.length <= 2) {
    var shortOrder = [];
    for (var s = 0; s < boxes.length; s++) shortOrder.push(s);
    return shortOrder;
  }
  var cloud = [];
  for (var i = 0; i < boxes.length; i++) {
    for (var c = 0; c < boxes[i].corners.length; c++) {
      cloud.push({ x: boxes[i].corners[c].x, y: boxes[i].corners[c].y, owner: i });
    }
  }
  var hull = routingHull(cloud);
  var order = [];
  var seen = {};
  for (var h = 0; h < hull.length; h++) {
    if (seen[hull[h].owner]) continue;
    seen[hull[h].owner] = true;
    order.push(hull[h].owner);
  }
  if (order.length >= 2) return order;
  for (var f = 0; f < boxes.length; f++) order.push(f);
  return order;
}

function routingDistanceToSegment(point, a, b) {
  var vx = b.x - a.x;
  var vy = b.y - a.y;
  var length2 = vx * vx + vy * vy;
  if (length2 <= 1e-9) return Math.hypot(point.x - a.x, point.y - a.y);
  var t = ((point.x - a.x) * vx + (point.y - a.y) * vy) / length2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(point.x - (a.x + vx * t), point.y - (a.y + vy * t));
}

function captureLockedRoutes(solids, obstacles) {
  if (solids.length < 2) throw new Error("At least two Solids are required to lock connections.");
  if (!obstacles.length) throw new Error("Add at least one Obstacle before locking connections.");
  var solidBoxes = [];
  for (var i = 0; i < solids.length; i++) solidBoxes.push(routingBox(solids[i]));
  var ring = routingRing(solidBoxes);
  var routes = [];
  for (var o = 0; o < obstacles.length; o++) {
    var obstacleCentre = routingBox(obstacles[o]).centre;
    var bestA = ring[0];
    var bestB = ring[1 % ring.length];
    var bestDistance = Infinity;
    var edgeCount = ring.length === 2 ? 1 : ring.length;
    for (var e = 0; e < edgeCount; e++) {
      var aIndex = ring[e];
      var bIndex = ring[(e + 1) % ring.length];
      var distance = routingDistanceToSegment(obstacleCentre, solidBoxes[aIndex].centre, solidBoxes[bIndex].centre);
      if (distance < bestDistance) {
        bestDistance = distance;
        bestA = aIndex;
        bestB = bIndex;
      }
    }
    var sideValue = routingCross(solidBoxes[bestA].centre, solidBoxes[bestB].centre, obstacleCentre);
    routes.push({ a: bestA, b: bestB, side: sideValue < 0 ? -1 : 1 });
  }
  return routes;
}

function lockedRoutesAreValid(solidCount, obstacleCount) {
  if (!currentConnectionsLocked || currentMode === "pairs" || currentLockedRoutes.length !== obstacleCount) return false;
  for (var i = 0; i < currentLockedRoutes.length; i++) {
    var route = currentLockedRoutes[i];
    if (!route || route.a < 0 || route.b < 0 || route.a >= solidCount || route.b >= solidCount || route.a === route.b) return false;
  }
  return true;
}

function descriptorMatches(layerId, descriptor) {
  if (!layerId || !api.layerExists(layerId) || !api.isShape(layerId)) return false;
  var name = "";
  var type = "";
  try { name = api.getNiceName(layerId) || ""; } catch (nameError) {}
  try { type = api.getLayerType(layerId) || ""; } catch (typeError) {}
  return (!descriptor.name || descriptor.name === name) && (!descriptor.type || descriptor.type === type);
}

function resolveLayerDescriptor(hullId, descriptor) {
  if (!descriptor) return "";
  if (descriptor.relative && typeof descriptor.relative.up === "number" && descriptor.relative.down instanceof Array) {
    var relativeCurrent = hullId;
    for (var u = 0; u < descriptor.relative.up && relativeCurrent; u++) {
      try { relativeCurrent = api.getParent(relativeCurrent) || ""; } catch (relativeParentError) { relativeCurrent = ""; }
    }
    for (var r = 0; r < descriptor.relative.down.length && relativeCurrent; r++) {
      var relativeChildren = [];
      try { relativeChildren = api.getChildren(relativeCurrent) || []; } catch (relativeChildrenError) { relativeChildren = []; }
      var relativeIndex = descriptor.relative.down[r];
      relativeCurrent = relativeIndex >= 0 && relativeIndex < relativeChildren.length ? relativeChildren[relativeIndex] : "";
    }
    if (descriptorMatches(relativeCurrent, descriptor)) return relativeCurrent;
  }
  var rootId = hierarchyRoot(hullId);
  var current = rootId;
  if (descriptor.path && descriptor.path.length) {
    for (var i = 0; i < descriptor.path.length; i++) {
      var children = [];
      try { children = api.getChildren(current) || []; } catch (error) { children = []; }
      var index = descriptor.path[i];
      if (index < 0 || index >= children.length) { current = ""; break; }
      current = children[index];
    }
    if (descriptorMatches(current, descriptor)) return current;
  }

  // Fallback for harmless hierarchy reordering: accept only one matching
  // descendant so duplicate names can never bind to an arbitrary layer.
  var queue = [rootId];
  var matches = [];
  var visited = {};
  while (queue.length && matches.length < 2) {
    var parentId = queue.shift();
    if (!parentId || visited[parentId]) continue;
    visited[parentId] = true;
    var descendants = [];
    try { descendants = api.getChildren(parentId) || []; } catch (childrenError) {}
    for (var d = 0; d < descendants.length; d++) {
      if (descriptorMatches(descendants[d], descriptor)) matches.push(descendants[d]);
      queue.push(descendants[d]);
    }
  }
  return matches.length === 1 ? matches[0] : "";
}

function isBelow(layerId, ancestorId) {
  var current = layerId;
  var visited = {};
  for (var i = 0; i < 64 && current && !visited[current]; i++) {
    if (current === ancestorId) return true;
    visited[current] = true;
    try { current = api.getParent(current) || ""; } catch (error) { current = ""; }
  }
  return false;
}

function uniqueDescriptorBelow(scopeId, descriptor, excluded) {
  if (!scopeId || !descriptor) return "";
  var queue = [scopeId];
  var visited = {};
  var match = "";
  while (queue.length) {
    var current = queue.shift();
    if (!current || visited[current]) continue;
    visited[current] = true;
    if ((!excluded || !excluded[current]) && descriptorMatches(current, descriptor)) {
      if (match && match !== current) return "";
      match = current;
    }
    var children = [];
    try { children = api.getChildren(current) || []; } catch (childrenError) {}
    for (var i = 0; i < children.length; i++) queue.push(children[i]);
  }
  return match;
}

function localDescriptorMatch(hullId, descriptor, excluded) {
  var scopeId = "";
  try { scopeId = api.getParent(hullId) || ""; } catch (error) {}
  if (!scopeId) return "";
  return uniqueDescriptorBelow(scopeId, descriptor, excluded);
}

function replaceConnectedLayers(layerId, listAttr, layers) {
  var attrs = listAttrIds(layerId, listAttr);
  for (var i = attrs.length - 1; i >= 0; i--) api.removeArrayIndex(layerId, attrs[i]);
  for (var j = 0; j < layers.length; j++) api.connect(layers[j], "id", layerId, listAttr, true);
}

function collectHullsBelow(layerId, limit) {
  var result = [];
  var queue = [layerId];
  var visited = {};
  while (queue.length && result.length < limit) {
    var current = queue.shift();
    if (!current || visited[current] || !api.layerExists(current)) continue;
    visited[current] = true;
    try {
      if (api.getLayerType(current) === "convexHull") {
        result.push(current);
        continue;
      }
    } catch (typeError) {}
    var children = [];
    try { children = api.getChildren(current) || []; } catch (childrenError) {}
    for (var i = 0; i < children.length; i++) queue.push(children[i]);
  }
  return result;
}

// Cavalry selects the new Group, rather than every child, after duplicating a
// hierarchy. Resolve the Hull from that selected scope before falling back to
// the remembered Hull; otherwise Add Solid/Obstacle edits the original rig.
function hullFromSelection(selection) {
  var direct = [];
  var seenDirect = {};
  for (var i = 0; i < selection.length; i++) {
    var selectedId = selection[i];
    if (!api.layerExists(selectedId)) continue;
    try {
      if (api.getLayerType(selectedId) === "convexHull" && !seenDirect[selectedId]) {
        seenDirect[selectedId] = true;
        direct.push(selectedId);
      }
    } catch (typeError) {}
  }
  if (direct.length > 1) throw new Error("Select only one Convex Hull.");
  if (direct.length === 1) return direct[0];

  var contained = [];
  var seenContained = {};
  for (var s = 0; s < selection.length; s++) {
    var below = collectHullsBelow(selection[s], 2);
    for (var b = 0; b < below.length; b++) {
      if (!seenContained[below[b]]) {
        seenContained[below[b]] = true;
        contained.push(below[b]);
      }
    }
  }
  if (contained.length > 1) throw new Error("The selection contains more than one Convex Hull.");
  if (contained.length === 1) return contained[0];

  // If only a Shape inside the copied Group is selected, use the nearest
  // ancestor scope that contains exactly one Hull.
  var nearestId = "";
  var nearestDistance = Infinity;
  var nearestAmbiguous = false;
  for (var n = 0; n < selection.length; n++) {
    var current = selection[n];
    for (var distance = 1; distance < 64; distance++) {
      var parentId = "";
      try { parentId = api.getParent(current) || ""; } catch (parentError) {}
      if (!parentId) break;
      var scoped = collectHullsBelow(parentId, 2);
      if (scoped.length === 1) {
        if (distance < nearestDistance) {
          nearestId = scoped[0];
          nearestDistance = distance;
          nearestAmbiguous = false;
        } else if (distance === nearestDistance && nearestId !== scoped[0]) {
          nearestAmbiguous = true;
        }
        break;
      }
      current = parentId;
    }
  }
  if (nearestAmbiguous) throw new Error("The selection is associated with more than one Convex Hull.");
  return nearestId;
}

function selectedHull() {
  var selection = api.getSelection(true);
  var hullId = hullFromSelection(selection);
  if (hullId) return hullId;
  if (activeHullId && api.layerExists(activeHullId) && api.getLayerType(activeHullId) === "convexHull") return activeHullId;
  throw new Error("Select a Convex Hull, a Group containing one, or a Shape inside that Group.");
}

function findAttachedDeformer(hullId) {
  var deformers = connectedLayers(hullId, "deformers");
  for (var i = 0; i < deformers.length; i++) if (readMeta(deformers[i])) return deformers[i];

  // Some Cavalry builds keep the connection but do not expose the Hull's
  // deformer array consistently through getArrayCount/getAttrChildren. Verify
  // metadata-bearing child Deformers from their outgoing connection too.
  var children = [];
  try { children = api.getChildren(hullId) || []; } catch (childrenError) {}
  for (var c = 0; c < children.length; c++) {
    if (!readMeta(children[c])) continue;
    var users = hullsUsingDeformer(children[c]);
    for (var u = 0; u < users.length; u++) if (users[u] === hullId) return children[c];
  }
  return "";
}

function generatedChildDeformers(hullId) {
  var result = [];
  var children = [];
  try { children = api.getChildren(hullId) || []; } catch (childrenError) {}
  for (var i = 0; i < children.length; i++) {
    if (api.layerExists(children[i]) && readMeta(children[i])) result.push(children[i]);
  }
  return result;
}

function cleanupOrphanedChildDeformers(hullId, keepId) {
  var candidates = generatedChildDeformers(hullId);
  var removed = 0;
  var previousWorking = isWorking;
  isWorking = true;
  try {
    for (var i = 0; i < candidates.length; i++) {
      if (candidates[i] === keepId) continue;
      var users = hullsUsingDeformer(candidates[i]);
      // Delete only a generated sibling that is unused or used exclusively by
      // this Hull. Anything shared with another Hull is preserved.
      if (users.length > 1 || (users.length === 1 && users[0] !== hullId)) continue;
      try {
        api.deleteLayer(candidates[i]);
        removed++;
      } catch (deleteError) {}
    }
  } finally {
    isWorking = previousWorking;
  }
  return removed;
}

function findOrRecoverDeformer(hullId) {
  var attached = findAttachedDeformer(hullId);
  if (attached) {
    cleanupOrphanedChildDeformers(hullId, attached);
    return attached;
  }

  var candidates = generatedChildDeformers(hullId);
  if (!candidates.length) return "";

  // Reuse the first generated child (the original one in Scene order) and
  // remove only metadata-bearing siblings that have no Hull users.
  var recovered = candidates[0];
  attachDeformer(hullId, recovered);
  cleanupOrphanedChildDeformers(hullId, recovered);
  return recovered;
}

function deformerInputs(deformerId) {
  var result = [];
  var count = api.getArrayCount(deformerId, "array");
  for (var i = 0; i < count; i++) {
    var connection = "";
    try { connection = api.getInConnection(deformerId, "array." + i); } catch (error) {}
    var layerId = sourceLayer(connection);
    if (layerId && api.layerExists(layerId)) result.push(layerId);
  }
  return result;
}

function existingObstacles(deformerId, hullId) {
  var meta = readMeta(deformerId);
  if (!meta) return [];
  if (meta.kind !== "core") return deformerInputs(deformerId);

  var result = [];
  var seen = {};
  var solidCount = meta.solidCount || 0;
  var obstacleCount = meta.obstacleCount || 0;
  var descriptors = meta.obstacles || [];
  for (var i = 0; i < obstacleCount; i++) {
    var connection = "";
    try { connection = api.getInConnection(deformerId, "array." + (CONTROL_COUNT + solidCount + i)); } catch (error) {}
    var layerId = sourceLayer(connection);
    if (hullId && descriptors[i]) {
      var relativeLayer = descriptors[i].relative ? resolveLayerDescriptor(hullId, descriptors[i]) : "";
      var hullScope = "";
      try { hullScope = api.getParent(hullId) || ""; } catch (scopeError) {}
      var localLayer = localDescriptorMatch(hullId, descriptors[i], seen);
      if (relativeLayer) {
        layerId = relativeLayer;
      } else if (localLayer && hullScope && (!layerId || !api.layerExists(layerId) || !isBelow(layerId, hullScope))) {
        // Old copied rigs can retain a valid connection to the original Group.
        // Prefer the unique matching Shape beside the copied Hull.
        layerId = localLayer;
      } else if (!layerId || !api.layerExists(layerId)) {
        layerId = resolveLayerDescriptor(hullId, descriptors[i]);
      }
    }
    if (layerId && api.layerExists(layerId) && api.isShape(layerId) && !seen[layerId]) {
      seen[layerId] = true;
      result.push(layerId);
    }
  }
  return result;
}

function basicLayerDescriptor(layerId) {
  var name = "";
  var type = "";
  try { name = api.getNiceName(layerId) || ""; } catch (nameError) {}
  try { type = api.getLayerType(layerId) || ""; } catch (typeError) {}
  return { name: name, type: type };
}

// A copied Hull may keep valid-looking Solid connections to Shapes in the
// original Group. Before an edit, replace only those out-of-scope connections
// for which the copied Group contains one unambiguous local counterpart.
function localizeCopiedHullSolids(hullId, deformerId, protectedLayers) {
  var scopeId = "";
  try { scopeId = api.getParent(hullId) || ""; } catch (scopeError) {}
  if (!scopeId) return false;

  var solids = connectedLayers(hullId, "shapes");
  if (!solids.length) return false;
  var meta = deformerId ? readMeta(deformerId) : null;
  var descriptors = meta && meta.solids instanceof Array ? meta.solids : [];
  var excluded = {};
  excluded[hullId] = true;
  if (deformerId) excluded[deformerId] = true;
  if (protectedLayers) {
    for (var protectedId in protectedLayers) {
      if (protectedLayers.hasOwnProperty(protectedId) && protectedLayers[protectedId]) excluded[protectedId] = true;
    }
  }
  var localized = solids.slice();
  var changed = false;
  var seen = {};

  for (var i = 0; i < solids.length; i++) {
    var candidate = solids[i];
    if (!isBelow(solids[i], scopeId)) {
      var descriptor = descriptors[i] || basicLayerDescriptor(solids[i]);
      var local = uniqueDescriptorBelow(scopeId, descriptor, excluded);
      if (local) candidate = local;
    }
    if (seen[candidate]) return false;
    seen[candidate] = true;
    localized[i] = candidate;
    if (candidate !== solids[i]) changed = true;
  }

  if (changed) replaceConnectedLayers(hullId, "shapes", localized);
  return changed;
}

function selectedObstacleCandidates(hullId, solids) {
  var selection = api.getSelection(true);
  var excluded = {};
  excluded[hullId] = true;
  for (var i = 0; i < solids.length; i++) excluded[solids[i]] = true;
  var result = [];
  for (var j = 0; j < selection.length; j++) {
    var layerId = selection[j];
    if (!excluded[layerId] && api.isShape(layerId)) {
      excluded[layerId] = true;
      result.push(layerId);
    }
  }
  return result;
}

function uniqueValid(layers, excluded) {
  var result = [];
  var seen = excluded || {};
  for (var i = 0; i < layers.length; i++) {
    var layerId = layers[i];
    if (layerId && api.layerExists(layerId) && api.isShape(layerId) && !seen[layerId]) {
      seen[layerId] = true;
      result.push(layerId);
    }
  }
  return result;
}

function inputNames(start, count) {
  var names = [];
  for (var i = 0; i < count; i++) names.push("shape" + (start + i));
  return names.join(", ");
}

function buildExpression(mode, style, solidCount, obstacleCount, solidDescriptors, obstacleDescriptors) {
  var path = mode === "connected" ? TEMPLATE_CONNECTED : TEMPLATE_DISCONNECTED;
  if (!api.filePathExists(path)) throw new Error("Missing Vector Metaball template: " + path);
  var source = api.readFromFile(path);
  source = source.replace(/__SOLID_COUNT__/g, String(solidCount));
  source = source.replace(/__OBSTACLE_COUNT__/g, String(obstacleCount));
  source = source.replace(/__SOLID_INPUTS__/g, inputNames(0, solidCount));
  source = source.replace(/__OBSTACLE_INPUTS__/g, inputNames(solidCount, obstacleCount));
  source = source.replace(/__SOLID_DESCRIPTORS__/g, JSON.stringify(solidDescriptors || []));
  source = source.replace(/__OBSTACLE_DESCRIPTORS__/g, JSON.stringify(obstacleDescriptors || []));
  source = source.replace(/__OUTLINE_STYLE__/g, style);
  source = source.replace(/__UNBREAKABLE__/g, "false");
  source = source.replace(/__PAIR_MODE__/g, mode === "pairs" ? "true" : "false");
  source = source.replace(/__DETACH_MODE__/g, mode);
  source = source.replace(/__CONNECTIONS_LOCKED__/g, currentConnectionsLocked ? "true" : "false");
  source = source.replace(/__LOCKED_ROUTES__/g, JSON.stringify(currentLockedRoutes || []));
  return source;
}

function clearDynamicInputs(deformerId) {
  var count = api.getArrayCount(deformerId, "array");
  while (count > 0) {
    api.removeArrayIndex(deformerId, "array.0");
    count--;
  }
}

function addControlInput(deformerId, type, name, value) {
  var index = api.getArrayCount(deformerId, "array");
  api.addDynamic(deformerId, "array", type);
  if (api.getArrayCount(deformerId, "array") !== index + 1) throw new Error("Could not create " + name + " control.");
  var attrId = "array." + index;
  api.renameAttribute(deformerId, attrId, name);
  var values = {};
  values[attrId] = value;
  api.set(deformerId, values);
}

function prepareV2Controls(deformerId) {
  var meta = readMeta(deformerId);
  var count = api.getArrayCount(deformerId, "array");
  var keepControls = meta && meta.kind === "core" && meta.version >= V2_META_VERSION &&
    (meta.controlCount || 0) === CONTROL_COUNT && count >= CONTROL_COUNT;

  if (!keepControls) {
    clearDynamicInputs(deformerId);
    addControlInput(deformerId, "double", "blendRadius", DEFAULT_BLEND_RADIUS);
    addControlInput(deformerId, "double", "pressure", DEFAULT_PRESSURE);
    addControlInput(deformerId, "int", "quality", DEFAULT_QUALITY);
    return;
  }

  while (count > CONTROL_COUNT) {
    api.removeArrayIndex(deformerId, "array." + (count - 1));
    count--;
  }
}

function addLayerInput(deformerId, layerId, arrayIndex, inputIndex) {
  var before = api.getArrayCount(deformerId, "array");
  api.addDynamic(deformerId, "array", "layerId");
  if (api.getArrayCount(deformerId, "array") !== before + 1) throw new Error("Could not create Layer input shape" + inputIndex + ".");
  var attrId = "array." + arrayIndex;
  api.renameAttribute(deformerId, attrId, "shape" + inputIndex);
  api.connect(layerId, "id", deformerId, attrId, true);
  if (!api.getInConnection(deformerId, attrId)) throw new Error("Could not connect " + layerId + ".");
}

function connectionParts(connection) {
  if (!connection || typeof connection !== "string") return null;
  var dot = connection.indexOf(".");
  if (dot <= 0 || dot >= connection.length - 1) return null;
  return { layerId: connection.substring(0, dot), attrId: connection.substring(dot + 1) };
}

function captureKeyframes(layerId, attrId) {
  if (typeof api.getKeyframeTimes !== "function" || typeof api.keyframe !== "function") return [];
  var times = [];
  var ids = [];
  try { times = api.getKeyframeTimes(layerId, attrId) || []; } catch (error) { return []; }
  try { ids = api.getKeyframeIdsForAttribute(layerId, attrId) || []; } catch (idError) {}
  var result = [];
  var originalFrame = null;
  try { originalFrame = api.getFrame(); } catch (frameError) {}
  try {
    for (var i = 0; i < times.length; i++) {
      var data = null;
      if (ids[i]) {
        try { data = api.get(ids[i], "data"); } catch (dataError) {}
      }
      var value = data && typeof data.numValue === "number" ? data.numValue : null;
      if (value === null && typeof api.setFrame === "function") {
        try {
          api.setFrame(times[i]);
          value = api.get(layerId, attrId);
        } catch (valueError) {}
      }
      result.push({ frame: times[i], value: value, data: data });
    }
  } finally {
    if (originalFrame !== null && typeof api.setFrame === "function") {
      try { api.setFrame(originalFrame); } catch (restoreFrameError) {}
    }
  }
  return result;
}

function restoreKeyframes(layerId, attrId, keyframes) {
  if (!keyframes || !keyframes.length || typeof api.keyframe !== "function") return;
  for (var i = 0; i < keyframes.length; i++) {
    var key = keyframes[i];
    if (key.value === null || typeof key.value === "undefined") continue;
    var values = {};
    values[attrId] = key.value;
    api.keyframe(layerId, key.frame, values);
    var data = key.data;
    if (!data) continue;
    if (typeof data.interpolation === "number" && typeof api.modifyKeyframe === "function") {
      var modification = {};
      modification[attrId] = { frame: key.frame, type: data.interpolation };
      try { api.modifyKeyframe(layerId, modification); } catch (interpolationError) {}
    }
    if (typeof api.modifyKeyframeTangent !== "function") continue;
    if (data.leftBez) {
      var left = {};
      left[attrId] = {
        frame: key.frame, inHandle: true,
        xValue: data.leftBez.x, yValue: data.leftBez.y,
        angleLocked: !!data.locked, weightLocked: !!data.weightLocked
      };
      try { api.modifyKeyframeTangent(layerId, left); } catch (leftError) {}
    }
    if (data.rightBez) {
      var right = {};
      right[attrId] = {
        frame: key.frame, outHandle: true,
        xValue: data.rightBez.x, yValue: data.rightBez.y,
        angleLocked: !!data.locked, weightLocked: !!data.weightLocked
      };
      try { api.modifyKeyframeTangent(layerId, right); } catch (rightError) {}
    }
  }
}

function snapshotCoreDeformer(deformerId) {
  var meta = readMeta(deformerId);
  if (!meta || meta.kind !== "core" || meta.version < V2_META_VERSION ||
      (meta.controlCount || 0) !== CONTROL_COUNT) return null;
  var layerCount = (meta.solidCount || 0) + (meta.obstacleCount || 0);
  if (api.getArrayCount(deformerId, "array") !== CONTROL_COUNT + layerCount) return null;
  var inputs = deformerInputs(deformerId);
  if (inputs.length !== layerCount) return null;

  var controls = [];
  for (var i = 0; i < CONTROL_COUNT; i++) {
    var attrId = "array." + i;
    var value = null;
    var connection = "";
    try { value = api.get(deformerId, attrId); } catch (valueError) {}
    try { connection = api.getInConnection(deformerId, attrId) || ""; } catch (connectionError) {}
    controls.push({ value: value, connection: connection, keyframes: captureKeyframes(deformerId, attrId) });
  }
  return {
    expression: api.get(deformerId, "expression"),
    controls: controls,
    inputs: inputs
  };
}

function restoreCoreDeformer(deformerId, snapshot) {
  clearDynamicInputs(deformerId);
  var controlTypes = ["double", "double", "int"];
  var controlNames = ["blendRadius", "pressure", "quality"];
  for (var i = 0; i < CONTROL_COUNT; i++) {
    addControlInput(deformerId, controlTypes[i], controlNames[i], snapshot.controls[i].value);
    var source = connectionParts(snapshot.controls[i].connection);
    if (source) api.connect(source.layerId, source.attrId, deformerId, "array." + i, true);
    else restoreKeyframes(deformerId, "array." + i, snapshot.controls[i].keyframes);
  }
  for (var j = 0; j < snapshot.inputs.length; j++) {
    addLayerInput(deformerId, snapshot.inputs[j], CONTROL_COUNT + j, j);
  }
  api.set(deformerId, { expression: snapshot.expression });
}

function applyControlSnapshot(deformerId, snapshot) {
  if (!snapshot) return;
  for (var i = 0; i < CONTROL_COUNT; i++) {
    var source = connectionParts(snapshot.controls[i].connection);
    if (source) {
      api.connect(source.layerId, source.attrId, deformerId, "array." + i, true);
    } else {
      var values = {};
      values["array." + i] = snapshot.controls[i].value;
      api.set(deformerId, values);
      restoreKeyframes(deformerId, "array." + i, snapshot.controls[i].keyframes);
    }
  }
}

function isAppendOnlySolidChange(previousMeta, snapshot, solids, obstacles) {
  if (!previousMeta || !snapshot ||
      solids.length <= (previousMeta.solidCount || 0) ||
      obstacles.length !== (previousMeta.obstacleCount || 0)) return false;
  var previousSolidCount = previousMeta.solidCount || 0;
  for (var s = 0; s < previousSolidCount; s++) {
    if (snapshot.inputs[s] !== solids[s]) return false;
  }
  for (var o = 0; o < obstacles.length; o++) {
    if (snapshot.inputs[previousSolidCount + o] !== obstacles[o]) return false;
  }
  return true;
}

function rebuild(hullId, deformerId, obstacles) {
  var solids = connectedLayers(hullId, "shapes");
  if (solids.length < 2) throw new Error("The Convex Hull needs at least two Input Shapes.");
  var excluded = {};
  excluded[hullId] = true;
  excluded[deformerId] = true;
  for (var s = 0; s < solids.length; s++) excluded[solids[s]] = true;
  obstacles = uniqueValid(obstacles, excluded);
  var ordered = solids.concat(obstacles);
  var snapshot = snapshotCoreDeformer(deformerId);
  var solidDescriptors = describeLayers(hullId, solids);
  var obstacleDescriptors = describeLayers(hullId, obstacles);
  var previousMeta = readMeta(deformerId);

  var topologyChanged = previousMeta && (
    previousMeta.solidCount !== solids.length ||
    previousMeta.obstacleCount !== obstacles.length ||
    JSON.stringify(previousMeta.solids || []) !== JSON.stringify(solidDescriptors) ||
    JSON.stringify(previousMeta.obstacles || []) !== JSON.stringify(obstacleDescriptors)
  );
  var appendOnlySolidChange = isAppendOnlySolidChange(previousMeta, snapshot, solids, obstacles);
  if (currentConnectionsLocked &&
      ((topologyChanged && !appendOnlySolidChange) || !lockedRoutesAreValid(solids.length, obstacles.length))) {
    currentConnectionsLocked = false;
    currentLockedRoutes = [];
    updateConnectionUI();
  }

  isWorking = true;
  try {
    prepareV2Controls(deformerId);
    for (var i = 0; i < ordered.length; i++) addLayerInput(deformerId, ordered[i], CONTROL_COUNT + i, i);
    api.set(deformerId, { expression: buildExpression(currentMode, currentStyle, solids.length, obstacles.length, solidDescriptors, obstacleDescriptors) });
    api.rename(deformerId, "Convex Hull Vector Metaball V2");
  } catch (rebuildError) {
    if (snapshot) {
      try {
        restoreCoreDeformer(deformerId, snapshot);
      } catch (rollbackError) {
        throw new Error((rebuildError.message || String(rebuildError)) + " Rollback also failed: " + (rollbackError.message || String(rollbackError)));
      }
    }
    throw rebuildError;
  } finally {
    isWorking = false;
  }
  activeHullId = hullId;
  activeDeformerId = deformerId;
  return { solids: solids.length, obstacles: obstacles.length };
}

// Removing obstacles must not reconnect every input. A full rebuild makes
// Cavalry evaluate all source shapes as newly wired and can reset their state.
// Obstacle inputs are trailing entries, so remove only those array indices and
// update the expression for the new obstacle count.
function removeObstacleInputs(hullId, deformerId, obstacleIndexes, remainingCount) {
  var meta = readMeta(deformerId);
  if (!meta || meta.kind !== "core" || meta.version < V2_META_VERSION ||
      (meta.controlCount || 0) !== CONTROL_COUNT) {
    throw new Error("This Deformer cannot be edited safely; use Sync first.");
  }
  var solidCount = connectedLayers(hullId, "shapes").length;
  if (solidCount !== meta.solidCount) {
    throw new Error("The Solid inputs changed; use Sync before removing Obstacles.");
  }
  var obstacleCount = meta.obstacleCount || 0;
  var expectedArrayCount = CONTROL_COUNT + solidCount + obstacleCount;
  var inputLayers = deformerInputs(deformerId);
  if (api.getArrayCount(deformerId, "array") !== expectedArrayCount ||
      inputLayers.length !== solidCount + obstacleCount) {
    throw new Error("The Deformer input layout is inconsistent; use Sync before removing Obstacles.");
  }
  var seenIndexes = {};
  for (var v = 0; v < obstacleIndexes.length; v++) {
    var obstacleIndex = obstacleIndexes[v];
    if (obstacleIndex < 0 || obstacleIndex >= obstacleCount || seenIndexes[obstacleIndex]) {
      throw new Error("The selected Obstacle indices are invalid; use Sync and try again.");
    }
    seenIndexes[obstacleIndex] = true;
  }
  if (remainingCount !== obstacleCount - obstacleIndexes.length) {
    throw new Error("The remaining Obstacle count is inconsistent; use Sync and try again.");
  }
  if (currentConnectionsLocked && !lockedRoutesAreValid(solidCount, remainingCount)) {
    currentConnectionsLocked = false;
    currentLockedRoutes = [];
    updateConnectionUI();
  }
  var snapshot = snapshotCoreDeformer(deformerId);
  if (!snapshot) throw new Error("Could not capture the Deformer state before removal.");
  currentMode = meta.mode || currentMode;
  currentStyle = meta.style || currentStyle;
  var keptObstacleLayers = [];
  for (var k = 0; k < obstacleCount; k++) {
    if (!seenIndexes[k]) keptObstacleLayers.push(inputLayers[solidCount + k]);
  }
  isWorking = true;
  try {
    for (var i = obstacleIndexes.length - 1; i >= 0; i--) {
      api.removeArrayIndex(deformerId, "array." + (CONTROL_COUNT + solidCount + obstacleIndexes[i]));
    }
    // Array indices shift after removal, but Cavalry keeps custom attribute
    // names. Rename the surviving obstacle inputs so the expression's shapeN
    // variables continue to match them without reconnecting any layer.
    for (var r = 0; r < remainingCount; r++) {
      api.renameAttribute(deformerId, "array." + (CONTROL_COUNT + solidCount + r), "shape" + (solidCount + r));
    }
    api.set(deformerId, { expression: buildExpression(
      currentMode,
      currentStyle,
      solidCount,
      remainingCount,
      describeLayers(hullId, connectedLayers(hullId, "shapes")),
      describeLayers(hullId, keptObstacleLayers)
    ) });
    ensureDeformerParent(hullId, deformerId);
  } catch (removalError) {
    try {
      restoreCoreDeformer(deformerId, snapshot);
    } catch (rollbackError) {
      throw new Error((removalError.message || String(removalError)) + " Rollback also failed: " + (rollbackError.message || String(rollbackError)));
    }
    throw removalError;
  } finally {
    isWorking = false;
  }
  activeHullId = hullId;
  activeDeformerId = deformerId;
  return { solids: solidCount, obstacles: remainingCount };
}

function createUnattachedDeformer() {
  var deformerId = api.create("javaScriptDeformer", "Convex Hull Vector Metaball V2");
  if (!deformerId) throw new Error("Cavalry could not create a JavaScript Deformer.");
  return deformerId;
}

function hullsUsingDeformer(deformerId) {
  var hulls = [];
  var connections = [];
  try { connections = api.getOutConnections(deformerId, "id") || []; } catch (error) { return hulls; }
  var seen = {};
  for (var i = 0; i < connections.length; i++) {
    var target = String(connections[i]);
    var dot = target.indexOf(".");
    var layerId = dot > 0 ? target.substring(0, dot) : target;
    var attr = dot > 0 ? target.substring(dot + 1) : "";
    if (attr.indexOf("deformers") !== 0) continue;
    if (!seen[layerId] && api.layerExists(layerId) && api.getLayerType(layerId) === "convexHull") {
      seen[layerId] = true;
      hulls.push(layerId);
    }
  }
  return hulls;
}

function removeDeformerConnection(hullId, deformerId) {
  var attrs = listAttrIds(hullId, "deformers");
  for (var i = 0; i < attrs.length; i++) {
    var connection = "";
    try { connection = api.getInConnection(hullId, attrs[i]); } catch (error) {}
    if (sourceLayer(connection) === deformerId) {
      api.removeArrayIndex(hullId, attrs[i]);
      return true;
    }
  }
  return false;
}

function ensureDeformerParent(hullId, deformerId) {
  var parentId = "";
  try { parentId = api.getParent(deformerId) || ""; } catch (error) {}
  if (parentId !== hullId) api.parent(deformerId, hullId);
  try {
    if (api.getParent(deformerId) !== hullId) {
      throw new Error("Could not place the Deformer inside the Convex Hull hierarchy.");
    }
  } catch (verifyError) {
    throw verifyError;
  }
}

function attachDeformer(hullId, deformerId) {
  // Keeping the Deformer as a child of its Hull makes a copied Composition
  // self-contained, so Cavalry can duplicate and remap its dynamic inputs.
  ensureDeformerParent(hullId, deformerId);
  api.connect(deformerId, "id", hullId, "deformers", true);
  var connected = connectedLayers(hullId, "deformers");
  for (var i = 0; i < connected.length; i++) if (connected[i] === deformerId) return;
  var users = hullsUsingDeformer(deformerId);
  for (var u = 0; u < users.length; u++) if (users[u] === hullId) return;
  throw new Error("Could not attach the Deformer to the Convex Hull.");
}

// Duplicated Hulls can share one Deformer. Build and validate the replacement
// while the original is still connected, then switch the Hull over. Any
// failure deletes only the new layer and leaves the original relationship.
function rebuildExclusive(hullId, deformerId, obstacles) {
  if (hullsUsingDeformer(deformerId).length <= 1) {
    var existingSnapshot = snapshotCoreDeformer(deformerId);
    var existingResult = rebuild(hullId, deformerId, obstacles);
    try {
      ensureDeformerParent(hullId, deformerId);
      return { deformerId: deformerId, result: existingResult };
    } catch (existingError) {
      if (existingSnapshot) {
        try { restoreCoreDeformer(deformerId, existingSnapshot); } catch (rollbackError) {
          throw new Error((existingError.message || String(existingError)) + " Rollback also failed: " + (rollbackError.message || String(rollbackError)));
        }
      }
      throw existingError;
    }
  }

  var fresh = createUnattachedDeformer();
  var sharedSnapshot = snapshotCoreDeformer(deformerId);
  try {
    var result = rebuild(hullId, fresh, obstacles);
    applyControlSnapshot(fresh, sharedSnapshot);
    attachDeformer(hullId, fresh);
    if (!removeDeformerConnection(hullId, deformerId)) {
      throw new Error("Could not detach the shared Deformer.");
    }
    return { deformerId: fresh, result: result };
  } catch (error) {
    if (api.layerExists(fresh)) {
      try { api.deleteLayer(fresh); } catch (cleanupError) {}
    }
    throw error;
  }
}

function createOrSync(includeSelectedObstacles) {
  var createdId = "";
  try {
    var hullId = selectedHull();
    var deformerId = findOrRecoverDeformer(hullId);
    localizeCopiedHullSolids(hullId, deformerId);
    var wasCreated = false;
    if (!deformerId) {
      deformerId = createUnattachedDeformer();
      createdId = deformerId;
      wasCreated = true;
    }
    var solids = connectedLayers(hullId, "shapes");
    var obstacles = existingObstacles(deformerId, hullId);
    if (includeSelectedObstacles) {
      obstacles = obstacles.concat(selectedObstacleCandidates(hullId, solids));
    }
    var result;
    if (!wasCreated) {
      var exclusive = rebuildExclusive(hullId, deformerId, obstacles);
      deformerId = exclusive.deformerId;
      result = exclusive.result;
    } else {
      result = rebuild(hullId, deformerId, obstacles);
    }
    if (wasCreated) attachDeformer(hullId, deformerId);
    createdId = "";
    api.select([hullId]);
    showStatus(niceStyle(currentStyle) + ": " + result.solids + " Solid(s), " + result.obstacles + " Obstacle(s), " + niceMode(currentMode) + ".");
    return true;
  } catch (error) {
    if (createdId && api.layerExists(createdId)) {
      try { api.deleteLayer(createdId); } catch (cleanupError) {}
    }
    showError(error.message || String(error));
    return false;
  }
}

function createHullAndDeformer() {
  var createdHullId = "";
  try {
    var selection = api.getSelection(true);
    var selectedHulls = [];
    var shapes = [];
    var seen = {};
    for (var i = 0; i < selection.length; i++) {
      var layerId = selection[i];
      if (!api.layerExists(layerId)) continue;
      if (api.getLayerType(layerId) === "convexHull") selectedHulls.push(layerId);
      else if (api.isShape(layerId) && !seen[layerId]) {
        seen[layerId] = true;
        shapes.push(layerId);
      }
    }

    // Preserve the existing workflow when a Hull, its containing Group, or a
    // Shape in that Group is explicitly selected.
    if (!selectedHulls.length) {
      var scopedHull = hullFromSelection(selection);
      if (scopedHull) selectedHulls.push(scopedHull);
    }
    if (selectedHulls.length) {
      createOrSync(false);
      return;
    }
    if (shapes.length < 2) {
      // A remembered Hull can still be synced when the current selection is
      // not a valid new-Hull selection.
      if (activeHullId && api.layerExists(activeHullId)) {
        createOrSync(false);
        return;
      }
      throw new Error("Select at least two Shape layers to create a Metaball Deformer.");
    }

    createdHullId = api.create("convexHull", "Vector Metaball Hull");
    if (!createdHullId || !api.layerExists(createdHullId)) {
      throw new Error("Cavalry could not create a Convex Hull.");
    }

    // Keep the generated Hull beside its source Shapes when they share one
    // parent, which also keeps copied groups/compositions self-contained.
    var commonParent = "";
    try { commonParent = api.getParent(shapes[0]) || ""; } catch (parentError) {}
    for (var p = 1; p < shapes.length && commonParent; p++) {
      var shapeParent = "";
      try { shapeParent = api.getParent(shapes[p]) || ""; } catch (shapeParentError) {}
      if (shapeParent !== commonParent) commonParent = "";
    }
    if (commonParent) {
      var hullParent = "";
      try { hullParent = api.getParent(createdHullId) || ""; } catch (hullParentError) {}
      if (hullParent !== commonParent) api.parent(createdHullId, commonParent);
    }

    for (var s = 0; s < shapes.length; s++) {
      api.connect(shapes[s], "id", createdHullId, "shapes", true);
    }
    if (connectedLayers(createdHullId, "shapes").length !== shapes.length) {
      throw new Error("Not all selected Shapes could be connected to the Convex Hull.");
    }

    activeHullId = createdHullId;
    activeDeformerId = "";
    api.select([createdHullId]);
    if (!createOrSync(false)) {
      if (api.layerExists(createdHullId)) {
        try { api.deleteLayer(createdHullId); } catch (cleanupError) {}
      }
      activeHullId = "";
      activeDeformerId = "";
      return;
    }
    createdHullId = "";
  } catch (error) {
    if (createdHullId && api.layerExists(createdHullId)) {
      try { api.deleteLayer(createdHullId); } catch (cleanupError) {}
    }
    showError(error.message || String(error));
  }
}

function addSelectedSolids() {
  try {
    var hullId = selectedHull();
    localizeCopiedHullSolids(hullId, findOrRecoverDeformer(hullId));
    var selection = api.getSelection(true);
    var existing = connectedLayers(hullId, "shapes");
    var seen = {};
    seen[hullId] = true;
    for (var e = 0; e < existing.length; e++) seen[existing[e]] = true;

    var added = 0;
    for (var i = 0; i < selection.length; i++) {
      var layerId = selection[i];
      if (seen[layerId] || !api.layerExists(layerId) || !api.isShape(layerId)) continue;
      api.connect(layerId, "id", hullId, "shapes", true);
      seen[layerId] = true;
      added++;
    }
    if (!added) throw new Error("Select the Convex Hull and at least one new Shape.");
    if (!createOrSync(false)) {
      try { replaceConnectedLayers(hullId, "shapes", existing); } catch (rollbackError) {
        showError("Solid sync failed and the Hull inputs could not be restored: " + (rollbackError.message || String(rollbackError)));
      }
    }
  } catch (error) {
    showError(error.message || String(error));
  }
}

function addSelectedObstacles() {
  var createdId = "";
  var hullId = "";
  var originalSolids = null;
  var hullMutated = false;
  try {
    hullId = selectedHull();
    var selection = api.getSelection(true);
    var selectedShapes = [];
    var selectedMap = {};
    for (var i = 0; i < selection.length; i++) {
      var selectedId = selection[i];
      if (selectedId === hullId || selectedMap[selectedId] || !api.layerExists(selectedId) || !api.isShape(selectedId)) continue;
      selectedMap[selectedId] = true;
      selectedShapes.push(selectedId);
    }
    if (!selectedShapes.length) throw new Error("Select the Convex Hull and at least one Shape to use as an Obstacle.");

    var deformerId = findOrRecoverDeformer(hullId);
    // Do not let legacy copy recovery claim the intended Obstacle as a Solid
    // merely because it has the same default name and type.
    localizeCopiedHullSolids(hullId, deformerId, selectedMap);
    originalSolids = connectedLayers(hullId, "shapes");
    var meta = deformerId ? readMeta(deformerId) : null;
    var solidDescriptors = meta && meta.solids instanceof Array ? meta.solids : [];
    var scopeId = "";
    try { scopeId = api.getParent(hullId) || ""; } catch (scopeError) {}
    var keptSolids = [];
    var movedSolidCount = 0;

    for (var s = 0; s < originalSolids.length; s++) {
      var moveToObstacle = !!selectedMap[originalSolids[s]];
      // In an old copied rig the Hull may still reference the original Solid.
      // Treat a selected, same-role local counterpart as that Solid so the
      // explicit Obstacle action wins instead of turning it back into Solid.
      if (!moveToObstacle && scopeId && !isBelow(originalSolids[s], scopeId)) {
        var descriptor = solidDescriptors[s] || basicLayerDescriptor(originalSolids[s]);
        var matchingSourceCount = 0;
        for (var q = 0; q < originalSolids.length; q++) {
          if (!isBelow(originalSolids[q], scopeId) && descriptorMatches(originalSolids[q], descriptor)) matchingSourceCount++;
        }
        var counterpart = "";
        if (matchingSourceCount === 1) {
          for (var c = 0; c < selectedShapes.length; c++) {
            if (isBelow(selectedShapes[c], scopeId) && descriptorMatches(selectedShapes[c], descriptor)) {
              if (counterpart) { counterpart = ""; break; }
              counterpart = selectedShapes[c];
            }
          }
        }
        if (counterpart) moveToObstacle = true;
      }
      if (moveToObstacle) movedSolidCount++;
      else keptSolids.push(originalSolids[s]);
    }

    if (movedSolidCount && keptSolids.length < 2) {
      throw new Error("The Convex Hull must keep at least two Solid inputs. Add another Solid before converting this one to an Obstacle.");
    }

    var obstacles = deformerId ? existingObstacles(deformerId, hullId) : [];
    obstacles = obstacles.concat(selectedShapes);
    if (movedSolidCount) {
      replaceConnectedLayers(hullId, "shapes", keptSolids);
      hullMutated = true;
    }

    var wasCreated = false;
    if (!deformerId) {
      deformerId = createUnattachedDeformer();
      createdId = deformerId;
      wasCreated = true;
    }
    var result;
    if (wasCreated) {
      result = rebuild(hullId, deformerId, obstacles);
      attachDeformer(hullId, deformerId);
    } else {
      var exclusive = rebuildExclusive(hullId, deformerId, obstacles);
      deformerId = exclusive.deformerId;
      result = exclusive.result;
    }
    hullMutated = false;
    createdId = "";
    api.select([hullId]);
    showStatus("Obstacle role applied: " + result.obstacles + " Obstacle(s), " + result.solids + " Solid(s).");
  } catch (error) {
    if (hullMutated && hullId && originalSolids) {
      try { replaceConnectedLayers(hullId, "shapes", originalSolids); } catch (rollbackError) {
        error = new Error((error.message || String(error)) + " Hull rollback also failed: " + (rollbackError.message || String(rollbackError)));
      }
    }
    if (createdId && api.layerExists(createdId)) {
      try { api.deleteLayer(createdId); } catch (cleanupError) {}
    }
    showError(error.message || String(error));
  }
}

function removeSelectedItems() {
  var hullId = "";
  var originalSolids = null;
  var hullMutated = false;
  try {
    hullId = selectedHull();
    var deformerId = findOrRecoverDeformer(hullId);
    localizeCopiedHullSolids(hullId, deformerId);
    var selection = api.getSelection(true);
    originalSolids = connectedLayers(hullId, "shapes");
    var remove = {};
    for (var i = 0; i < selection.length; i++) {
      if (selection[i] !== hullId) remove[selection[i]] = true;
    }

    var attrs = listAttrIds(hullId, "shapes");
    var matchingAttrs = [];
    var currentSolidCount = 0;
    for (var a = 0; a < attrs.length; a++) {
      var connection = "";
      try { connection = api.getInConnection(hullId, attrs[a]); } catch (connectionError) {}
      var solidId = sourceLayer(connection);
      if (!solidId || !api.layerExists(solidId)) continue;
      currentSolidCount++;
      if (remove[solidId]) matchingAttrs.push(attrs[a]);
    }

    // With no selected Solid, use the targeted Obstacle-only path so the
    // remaining inputs are not rebuilt or reconnected.
    if (!matchingAttrs.length) {
      removeSelectedObstacles();
      return;
    }
    if (currentSolidCount - matchingAttrs.length < 2) {
      throw new Error("The Convex Hull must keep at least two Solid inputs.");
    }

    var oldObstacles = deformerId ? existingObstacles(deformerId, hullId) : [];
    var keptObstacles = [];
    var removedObstacleCount = 0;
    for (var o = 0; o < oldObstacles.length; o++) {
      if (remove[oldObstacles[o]]) removedObstacleCount++;
      else keptObstacles.push(oldObstacles[o]);
    }

    hullMutated = true;
    for (var r = matchingAttrs.length - 1; r >= 0; r--) {
      api.removeArrayIndex(hullId, matchingAttrs[r]);
    }
    if (deformerId) rebuildExclusive(hullId, deformerId, keptObstacles);
    hullMutated = false;
    api.select([hullId]);
    showStatus("Removed " + matchingAttrs.length + " Solid(s) and " + removedObstacleCount + " Obstacle(s).");
  } catch (error) {
    if (hullMutated && hullId && originalSolids) {
      try { replaceConnectedLayers(hullId, "shapes", originalSolids); } catch (rollbackError) {
        error = new Error((error.message || String(error)) + " Hull rollback also failed: " + (rollbackError.message || String(rollbackError)));
      }
    }
    showError(error.message || String(error));
  }
}

function convertSelectedRoles() {
  var createdId = "";
  var rollbackHullId = "";
  var rollbackSolids = null;
  var hullMutated = false;
  try {
    var hullId = selectedHull();
    var existingDeformerId = findOrRecoverDeformer(hullId);
    localizeCopiedHullSolids(hullId, existingDeformerId);
    rollbackHullId = hullId;
    rollbackSolids = connectedLayers(hullId, "shapes");
    var selectionMap = {};
    var selection = api.getSelection(true);
    for (var i = 0; i < selection.length; i++) {
      if (selection[i] !== hullId) selectionMap[selection[i]] = true;
    }

    var attrs = listAttrIds(hullId, "shapes");
    var solidAttrsToRemove = [];
    var solidsToObstacles = [];
    var currentSolidCount = 0;
    var isSolid = {};
    for (var a = 0; a < attrs.length; a++) {
      var connection = "";
      try { connection = api.getInConnection(hullId, attrs[a]); } catch (connectionError) {}
      var solidId = sourceLayer(connection);
      if (!solidId || !api.layerExists(solidId)) continue;
      currentSolidCount++;
      isSolid[solidId] = true;
      if (selectionMap[solidId]) {
        solidAttrsToRemove.push(attrs[a]);
        solidsToObstacles.push(solidId);
      }
    }

    var deformerId = existingDeformerId;
    var oldObstacles = deformerId ? existingObstacles(deformerId, hullId) : [];
    var obstaclesToSolids = [];
    var keptObstacles = [];
    for (var j = 0; j < oldObstacles.length; j++) {
      if (selectionMap[oldObstacles[j]] && !isSolid[oldObstacles[j]]) obstaclesToSolids.push(oldObstacles[j]);
      else keptObstacles.push(oldObstacles[j]);
    }

    if (!solidsToObstacles.length && !obstaclesToSolids.length) {
      throw new Error("Select the Convex Hull and at least one connected Solid or Obstacle to swap.");
    }
    if (currentSolidCount - solidsToObstacles.length + obstaclesToSolids.length < 2) {
      throw new Error("The Convex Hull must keep at least two Solid inputs.");
    }

    var wasCreated = false;
    if (!deformerId) {
      deformerId = createUnattachedDeformer();
      createdId = deformerId;
      wasCreated = true;
    }

    hullMutated = true;
    for (var c = 0; c < obstaclesToSolids.length; c++) {
      api.connect(obstaclesToSolids[c], "id", hullId, "shapes", true);
    }
    // Remove from the end so earlier array indices do not shift underneath us.
    for (var r = solidAttrsToRemove.length - 1; r >= 0; r--) {
      api.removeArrayIndex(hullId, solidAttrsToRemove[r]);
    }
    var result;
    if (!wasCreated) {
      var exclusive = rebuildExclusive(hullId, deformerId, keptObstacles.concat(solidsToObstacles));
      deformerId = exclusive.deformerId;
      result = exclusive.result;
    } else {
      result = rebuild(hullId, deformerId, keptObstacles.concat(solidsToObstacles));
    }
    if (wasCreated) attachDeformer(hullId, deformerId);
    hullMutated = false;
    createdId = "";
    api.select([hullId]);
    showStatus("Swapped " + (solidsToObstacles.length + obstaclesToSolids.length) + " role(s); now " + result.solids + " Solid(s), " + result.obstacles + " Obstacle(s).");
  } catch (error) {
    if (hullMutated && rollbackHullId && rollbackSolids) {
      try { replaceConnectedLayers(rollbackHullId, "shapes", rollbackSolids); } catch (rollbackError) {
        error = new Error((error.message || String(error)) + " Hull rollback also failed: " + (rollbackError.message || String(rollbackError)));
      }
    }
    if (createdId && api.layerExists(createdId)) {
      try { api.deleteLayer(createdId); } catch (cleanupError) {}
    }
    showError(error.message || String(error));
  }
}

function removeSelectedObstacles() {
  try {
    var hullId = selectedHull();
    var deformerId = findOrRecoverDeformer(hullId);
    if (!deformerId) throw new Error("This Convex Hull has no Belt Deformer.");
    localizeCopiedHullSolids(hullId, deformerId);
    var remove = {};
    var selection = api.getSelection(true);
    for (var i = 0; i < selection.length; i++) remove[selection[i]] = true;
    var old = existingObstacles(deformerId, hullId);
    var kept = [];
    var removedIndexes = [];
    for (var j = 0; j < old.length; j++) {
      if (remove[old[j]]) removedIndexes.push(j);
      else kept.push(old[j]);
    }
    if (!removedIndexes.length) {
      throw new Error("Select the Convex Hull and at least one connected Obstacle to remove.");
    }
    var result;
    if (hullsUsingDeformer(deformerId).length > 1 || !snapshotCoreDeformer(deformerId)) {
      var exclusive = rebuildExclusive(hullId, deformerId, kept);
      deformerId = exclusive.deformerId;
      result = exclusive.result;
    } else {
      result = removeObstacleInputs(hullId, deformerId, removedIndexes, kept.length);
    }
    api.select([hullId]);
    showStatus("Removed " + (old.length - result.obstacles) + " obstacle(s); " + result.obstacles + " remain.");
  } catch (error) { showError(error.message || String(error)); }
}

function clearAll() {
  try {
    var hullId = selectedHull();
    var deformerId = findOrRecoverDeformer(hullId);
    if (!deformerId) throw new Error("This Convex Hull has no Belt Deformer.");
    localizeCopiedHullSolids(hullId, deformerId);
    var old = existingObstacles(deformerId, hullId);
    if (!old.length) throw new Error("This Convex Hull has no Obstacles to clear.");
    var removedIndexes = [];
    for (var i = 0; i < old.length; i++) removedIndexes.push(i);
    var result;
    if (hullsUsingDeformer(deformerId).length > 1 || !snapshotCoreDeformer(deformerId)) {
      var exclusive = rebuildExclusive(hullId, deformerId, []);
      deformerId = exclusive.deformerId;
      result = exclusive.result;
    } else {
      result = removeObstacleInputs(hullId, deformerId, removedIndexes, 0);
    }
    api.select([hullId]);
    showStatus("All obstacles cleared; " + result.solids + " Solid inputs remain mirrored.");
  } catch (error) { showError(error.message || String(error)); }
}

function applyMode(mode) {
  if (mode === "pairs" && currentStyle !== "metaball") {
    showStatus("Pairs is available only in Metaball style.");
    return;
  }
  var previousMode = currentMode;
  var previousConnectionsLocked = currentConnectionsLocked;
  var previousLockedRoutes = currentLockedRoutes.slice();
  var editingExisting = false;
  currentMode = mode;
  if (mode === "pairs") {
    currentConnectionsLocked = false;
    currentLockedRoutes = [];
    updateConnectionUI();
  }
  updateModeUI();
  try {
    var hullId = selectedHull();
    var deformerId = findOrRecoverDeformer(hullId);
    if (!deformerId) {
      showStatus("New Deformers will use " + niceMode(mode) + ".");
      return;
    }
    localizeCopiedHullSolids(hullId, deformerId);
    editingExisting = true;
    var modeObstacles = existingObstacles(deformerId, hullId);
    var exclusive = rebuildExclusive(hullId, deformerId, modeObstacles);
    deformerId = exclusive.deformerId;
    var result = exclusive.result;
    api.select([hullId]);
    showStatus("Applied " + niceMode(mode) + " to " + result.obstacles + " obstacle(s).");
  } catch (error) {
    if (editingExisting) {
      currentMode = previousMode;
      currentConnectionsLocked = previousConnectionsLocked;
      currentLockedRoutes = previousLockedRoutes;
      updateModeUI();
      updateConnectionUI();
      showError(error.message || String(error));
    } else {
      showStatus("New Deformers will use " + niceMode(mode) + ".");
    }
  }
}

function applyConnectionLock() {
  var previousLocked = currentConnectionsLocked;
  var previousRoutes = currentLockedRoutes.slice();
  var editingExisting = false;
  try {
    if (currentMode === "pairs") throw new Error("Lock Connections is unavailable in Pairs mode.");
    var hullId = selectedHull();
    var deformerId = findOrRecoverDeformer(hullId);
    if (!deformerId) throw new Error("Create or Sync a Deformer before locking connections.");
    localizeCopiedHullSolids(hullId, deformerId);
    editingExisting = true;
    var obstacles = existingObstacles(deformerId, hullId);
    if (currentConnectionsLocked) {
      currentConnectionsLocked = false;
      currentLockedRoutes = [];
    } else {
      currentLockedRoutes = captureLockedRoutes(connectedLayers(hullId, "shapes"), obstacles);
      currentConnectionsLocked = true;
    }
    updateConnectionUI();
    var exclusive = rebuildExclusive(hullId, deformerId, obstacles);
    api.select([hullId]);
    showStatus(currentConnectionsLocked ?
      "Locked " + exclusive.result.obstacles + " Obstacle connection(s)." :
      "Auto Connect restored for " + exclusive.result.obstacles + " Obstacle(s).");
  } catch (error) {
    if (editingExisting) {
      currentConnectionsLocked = previousLocked;
      currentLockedRoutes = previousRoutes;
      updateConnectionUI();
    }
    showError(error.message || String(error));
  }
}

function applyStyle(style) {
  var previousStyle = currentStyle;
  var previousMode = currentMode;
  var editingExisting = false;
  currentStyle = style;
  if (style === "belt" && currentMode === "pairs") currentMode = "disconnected";
  updateStyleUI();
  updateModeUI();
  try {
    var hullId = selectedHull();
    var deformerId = findOrRecoverDeformer(hullId);
    if (!deformerId) {
      showStatus("New Deformers will use " + niceStyle(style) + ".");
      return;
    }
    localizeCopiedHullSolids(hullId, deformerId);
    editingExisting = true;
    var styleObstacles = existingObstacles(deformerId, hullId);
    var exclusive = rebuildExclusive(hullId, deformerId, styleObstacles);
    deformerId = exclusive.deformerId;
    var result = exclusive.result;
    api.select([hullId]);
    showStatus("Applied " + niceStyle(style) + " to " + result.solids + " Solid(s).");
  } catch (error) {
    if (editingExisting) {
      currentStyle = previousStyle;
      currentMode = previousMode;
      updateStyleUI();
      updateModeUI();
      showError(error.message || String(error));
    } else {
      showStatus("New Deformers will use " + niceStyle(style) + ".");
    }
  }
}

function loadSelection() {
  if (isWorking) return;
  selectionLabel.setText("Selected: " + api.getSelection().length + " layers");
  var selection = api.getSelection(true);
  var selectedHullId = "";
  try { selectedHullId = hullFromSelection(selection); } catch (selectionError) {
    statusLabel.setText(selectionError.message || String(selectionError));
    return;
  }
  if (selectedHullId) {
    activeHullId = selectedHullId;
    activeDeformerId = findAttachedDeformer(activeHullId);
    var meta = readMeta(activeDeformerId);
    if (meta && meta.kind === "core") {
      currentMode = meta.mode;
      currentStyle = meta.style || "belt";
      if (currentStyle === "belt" && currentMode === "pairs") currentMode = "disconnected";
      currentConnectionsLocked = !!meta.connectionsLocked && currentMode !== "pairs";
      currentLockedRoutes = currentConnectionsLocked ? (meta.lockedRoutes || []) : [];
      updateModeUI();
      updateStyleUI();
      updateConnectionUI();
      showStatus("Loaded " + niceStyle(currentStyle) + ": " + meta.solidCount + " Solid(s), " + meta.obstacleCount + " Obstacle(s), " + (currentConnectionsLocked ? "Connections Locked." : "Auto Connect."));
    } else {
      currentConnectionsLocked = false;
      currentLockedRoutes = [];
      updateConnectionUI();
    }
    return;
  }
}

createDeformerButton.onClick = createHullAndDeformer;
addSolidsButton.onClick = addSelectedSolids;
convertButton.onClick = convertSelectedRoles;
addObstaclesButton.onClick = addSelectedObstacles;
syncButton.onClick = function() { createOrSync(false); };
removeButton.onClick = removeSelectedItems;
clearButton.onClick = clearAll;
connectedButton.onClick = function() { applyMode("connected"); };
disconnectedButton.onClick = function() { applyMode("disconnected"); };
pairsButton.onClick = function() { applyMode("pairs"); };
lockConnectionsButton.onClick = applyConnectionLock;
beltButton.onClick = function() { applyStyle("belt"); };
metaballButton.onClick = function() { applyStyle("metaball"); };

function AppCallbacks() {
  this.onSelectionChanged = loadSelection;
  this.onSceneChanged = function() {
    if (isWorking) return;
    selectionLabel.setText("Selected: " + api.getSelection().length + " layers");
    if (activeHullId && api.layerExists(activeHullId) && api.getLayerType(activeHullId) === "convexHull") {
      if (!activeDeformerId || !api.layerExists(activeDeformerId)) {
        try { activeDeformerId = findAttachedDeformer(activeHullId); } catch (error) { activeDeformerId = ""; }
      }
      return;
    }
    activeHullId = "";
    activeDeformerId = "";
    statusLabel.setText("Scene changed. Select a Convex Hull.");
  };
  this.onLayerRemoved = function(layerId) {
    if (layerId === activeHullId) activeHullId = "";
    if (layerId === activeDeformerId) activeDeformerId = "";
  };
}

var mainLayout = new ui.VLayout();
var solidsRow = new ui.HLayout();
solidsRow.setSpaceBetween(4);
solidsRow.add(addSolidsButton);
solidsRow.add(removeButton);
solidsRow.add(convertButton);

var obstaclesRow = new ui.HLayout();
obstaclesRow.setSpaceBetween(4);
obstaclesRow.add(addObstaclesButton);
obstaclesRow.add(clearButton);
obstaclesRow.add(syncButton);

var togglesRow = new ui.HLayout();
togglesRow.setSpaceBetween(4);
togglesRow.add(beltButton);
togglesRow.add(metaballButton);
togglesRow.addSpacing(16);
togglesRow.add(connectedButton);
togglesRow.add(disconnectedButton);
togglesRow.add(pairsButton);

var stateRow = new ui.HLayout();
stateRow.setSpaceBetween(14);
stateRow.add(styleLabel);
stateRow.add(modeLabel);

mainLayout.setMargins(8, 8, 8, 8);
mainLayout.setSpaceBetween(6);
mainLayout.add(createDeformerButton);
mainLayout.add(solidsRow);
mainLayout.add(obstaclesRow);
mainLayout.add(togglesRow);
mainLayout.add(lockConnectionsButton);
mainLayout.add(stateRow);
mainLayout.add(selectionLabel);
mainLayout.add(statusLabel);
mainLayout.addStretch();
ui.add(mainLayout);
ui.addCallbackObject(new AppCallbacks());
ui.setBackgroundColor(ui.getThemeColor("Base"));
ui.setMinimumWidth(540);
ui.setMinimumHeight(250);
selectionLabel.setText("Selected: " + api.getSelection().length + " layers");
updateStyleUI();
updateModeUI();
updateConnectionUI();
loadSelection();
ui.show();
