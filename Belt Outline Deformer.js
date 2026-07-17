// Convex Hull Belt Deformer for Cavalry 2.7+
//
// This is the original Belt Outline algorithm hosted by a Convex Hull:
// - convexHull.shapes are mirrored as the Solid inputs.
// - other selected Shapes are appended as Obstacle inputs.
// - the original Stay Connected / Detach Outside templates build the path.

ui.setTitle("Convex Hull Belt Deformer");

var TEMPLATE_CONNECTED = ui.scriptLocation + "/Belt Outline Deformer_assets/stay_connected_template.js";
var TEMPLATE_DISCONNECTED = ui.scriptLocation + "/Belt Outline Deformer_assets/detach_outside_template.js";
var CORE_META_PATTERN = /CONVEX_HULL_BELT_DEFORMER_META\s+(\{[^\n]+\})/;
var COLLISION_META_PATTERN = /CONVEX_HULL_AVOID_DEFORMER_META\s+(\{[^\n]+\})/;
var activeHullId = "";
var activeDeformerId = "";
var currentMode = "disconnected";
var isWorking = false;

var titleLabel = new ui.Label("Original Belt Outline on Convex Hull");
var helpLabel = new ui.Label("Hull Input Shapes = Solids; other selected Shapes = Obstacles.");
var roleLabel = new ui.Label("The original tangent-chain algorithm routes the belt around every obstacle.");
var selectionLabel = new ui.Label("Selected: 0 layers");
var statusLabel = new ui.Label("Select one Convex Hull and optional obstacle Shapes.");
var syncButton = new ui.Button("Create / Add / Sync Obstacles");
var removeButton = new ui.Button("Remove Selected Obstacles");
var clearButton = new ui.Button("Clear All Obstacles");
var modeLabel = new ui.Label("Current mode: Detach Outside");
var connectedButton = new ui.Button("Stay Connected");
var disconnectedButton = new ui.Button("✓ Detach Outside");

function showStatus(message) {
  statusLabel.setText(message);
  console.info("Convex Hull Belt Deformer: " + message);
}

function showError(message) {
  statusLabel.setText("Error: " + message);
  console.error("Convex Hull Belt Deformer: " + message);
  var modal = new ui.Modal();
  modal.showMessage(message);
}

function niceMode(mode) {
  return mode === "connected" ? "Stay Connected" : "Detach Outside";
}

function updateModeUI() {
  modeLabel.setText("Current mode: " + niceMode(currentMode));
  connectedButton.setText(currentMode === "connected" ? "✓ Stay Connected" : "Stay Connected");
  disconnectedButton.setText(currentMode === "disconnected" ? "✓ Detach Outside" : "Detach Outside");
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

function selectedHull() {
  var selection = api.getSelection(true);
  var hullId = "";
  for (var i = 0; i < selection.length; i++) {
    if (api.getLayerType(selection[i]) !== "convexHull") continue;
    if (hullId) throw new Error("Select only one Convex Hull.");
    hullId = selection[i];
  }
  if (hullId) return hullId;
  if (activeHullId && api.layerExists(activeHullId) && api.getLayerType(activeHullId) === "convexHull") return activeHullId;
  throw new Error("Select a Convex Hull first.");
}

function findAttachedDeformer(hullId) {
  var deformers = connectedLayers(hullId, "deformers");
  for (var i = 0; i < deformers.length; i++) if (readMeta(deformers[i])) return deformers[i];
  return "";
}

function deformerInputs(deformerId) {
  var result = [];
  var count = api.getArrayCount(deformerId, "array");
  for (var i = 0; i < count; i++) {
    var layerId = sourceLayer(api.getInConnection(deformerId, "array." + i));
    if (layerId && api.layerExists(layerId)) result.push(layerId);
  }
  return result;
}

function existingObstacles(deformerId) {
  var inputs = deformerInputs(deformerId);
  var meta = readMeta(deformerId);
  if (!meta) return [];
  return meta.kind === "core" ? inputs.slice(meta.solidCount || 0) : inputs;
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
  for (var i = 0; i < count; i++) names.push("n" + (start + i));
  return names.join(", ");
}

function buildExpression(mode, solidCount, obstacleCount) {
  var path = mode === "connected" ? TEMPLATE_CONNECTED : TEMPLATE_DISCONNECTED;
  if (!api.filePathExists(path)) throw new Error("Missing original Belt template: " + path);
  var source = api.readFromFile(path);
  source = source.replace(/__SOLID_COUNT__/g, String(solidCount));
  source = source.replace(/__OBSTACLE_COUNT__/g, String(obstacleCount));
  source = source.replace(/__SOLID_INPUTS__/g, inputNames(0, solidCount));
  source = source.replace(/__OBSTACLE_INPUTS__/g, inputNames(solidCount, obstacleCount));
  return source;
}

function clearDynamicInputs(deformerId) {
  var count = api.getArrayCount(deformerId, "array");
  while (count > 0) {
    api.removeArrayIndex(deformerId, "array.0");
    count--;
  }
}

function addLayerInput(deformerId, layerId, index) {
  var before = api.getArrayCount(deformerId, "array");
  api.addDynamic(deformerId, "array", "layerId");
  if (api.getArrayCount(deformerId, "array") !== before + 1) throw new Error("Could not create Layer input n" + index + ".");
  var attrId = "array." + index;
  api.renameAttribute(deformerId, attrId, "n" + index);
  api.connect(layerId, "id", deformerId, attrId, true);
  if (!api.getInConnection(deformerId, attrId)) throw new Error("Could not connect " + layerId + ".");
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

  isWorking = true;
  try {
    clearDynamicInputs(deformerId);
    for (var i = 0; i < ordered.length; i++) addLayerInput(deformerId, ordered[i], i);
    api.set(deformerId, { expression: buildExpression(currentMode, solids.length, obstacles.length) });
    api.rename(deformerId, "Convex Hull Belt Deformer");
  } finally {
    isWorking = false;
  }
  activeHullId = hullId;
  activeDeformerId = deformerId;
  return { solids: solids.length, obstacles: obstacles.length };
}

function createUnattachedDeformer() {
  var deformerId = api.create("javaScriptDeformer", "Convex Hull Belt Deformer");
  if (!deformerId) throw new Error("Cavalry could not create a JavaScript Deformer.");
  return deformerId;
}

function createOrSync() {
  var createdId = "";
  try {
    var hullId = selectedHull();
    var deformerId = findAttachedDeformer(hullId);
    var wasCreated = false;
    if (!deformerId) {
      deformerId = createUnattachedDeformer();
      createdId = deformerId;
      wasCreated = true;
    }
    var solids = connectedLayers(hullId, "shapes");
    var obstacles = existingObstacles(deformerId).concat(selectedObstacleCandidates(hullId, solids));
    var result = rebuild(hullId, deformerId, obstacles);
    if (wasCreated) api.connect(deformerId, "id", hullId, "deformers", true);
    createdId = "";
    api.select([hullId]);
    showStatus("Original Belt restored: " + result.solids + " Solid(s), " + result.obstacles + " Obstacle(s), " + niceMode(currentMode) + ".");
  } catch (error) {
    if (createdId && api.layerExists(createdId)) {
      try { api.deleteLayer(createdId); } catch (cleanupError) {}
    }
    showError(error.message || String(error));
  }
}

function removeSelected() {
  try {
    var hullId = selectedHull();
    var deformerId = findAttachedDeformer(hullId);
    if (!deformerId) throw new Error("This Convex Hull has no Belt Deformer.");
    var remove = {};
    var selection = api.getSelection(true);
    for (var i = 0; i < selection.length; i++) remove[selection[i]] = true;
    var old = existingObstacles(deformerId);
    var kept = [];
    for (var j = 0; j < old.length; j++) if (!remove[old[j]]) kept.push(old[j]);
    var result = rebuild(hullId, deformerId, kept);
    api.select([hullId]);
    showStatus("Removed " + (old.length - result.obstacles) + " obstacle(s); " + result.obstacles + " remain.");
  } catch (error) { showError(error.message || String(error)); }
}

function clearAll() {
  try {
    var hullId = selectedHull();
    var deformerId = findAttachedDeformer(hullId);
    if (!deformerId) throw new Error("This Convex Hull has no Belt Deformer.");
    var result = rebuild(hullId, deformerId, []);
    api.select([hullId]);
    showStatus("All obstacles cleared; " + result.solids + " Solid inputs remain mirrored.");
  } catch (error) { showError(error.message || String(error)); }
}

function applyMode(mode) {
  currentMode = mode;
  updateModeUI();
  try {
    var hullId = selectedHull();
    var deformerId = findAttachedDeformer(hullId);
    if (!deformerId) {
      showStatus("New Belt Deformers will use " + niceMode(mode) + ".");
      return;
    }
    var result = rebuild(hullId, deformerId, existingObstacles(deformerId));
    api.select([hullId]);
    showStatus("Applied " + niceMode(mode) + " to " + result.obstacles + " obstacle(s).");
  } catch (error) {
    showStatus("New Belt Deformers will use " + niceMode(mode) + ".");
  }
}

function loadSelection() {
  if (isWorking) return;
  selectionLabel.setText("Selected: " + api.getSelection().length + " layers");
  var selection = api.getSelection(true);
  for (var i = 0; i < selection.length; i++) {
    if (api.getLayerType(selection[i]) !== "convexHull") continue;
    activeHullId = selection[i];
    activeDeformerId = findAttachedDeformer(activeHullId);
    var meta = readMeta(activeDeformerId);
    if (meta && meta.kind === "core") {
      currentMode = meta.mode;
      updateModeUI();
      showStatus("Loaded original Belt: " + meta.solidCount + " Solid(s), " + meta.obstacleCount + " Obstacle(s).");
    }
    return;
  }
}

syncButton.onClick = createOrSync;
removeButton.onClick = removeSelected;
clearButton.onClick = clearAll;
connectedButton.onClick = function() { applyMode("connected"); };
disconnectedButton.onClick = function() { applyMode("disconnected"); };

function AppCallbacks() {
  this.onSelectionChanged = loadSelection;
  this.onSceneChanged = function() {
    activeHullId = "";
    activeDeformerId = "";
    selectionLabel.setText("Selected: " + api.getSelection().length + " layers");
    statusLabel.setText("Scene changed. Select a Convex Hull.");
  };
  this.onLayerRemoved = function(layerId) {
    if (layerId === activeHullId) activeHullId = "";
    if (layerId === activeDeformerId) activeDeformerId = "";
  };
}

var mainLayout = new ui.VLayout();
var obstacleRow = new ui.HLayout();
var modeRow = new ui.HLayout();
obstacleRow.setSpaceBetween(6);
obstacleRow.add(removeButton);
obstacleRow.add(clearButton);
modeRow.setSpaceBetween(6);
modeRow.add(connectedButton);
modeRow.add(disconnectedButton);
mainLayout.setMargins(8, 8, 8, 8);
mainLayout.setSpaceBetween(6);
mainLayout.add(titleLabel);
mainLayout.add(helpLabel);
mainLayout.add(roleLabel);
mainLayout.addSpacing(4);
mainLayout.add(syncButton);
mainLayout.add(obstacleRow);
mainLayout.addSpacing(2);
mainLayout.add(modeLabel);
mainLayout.add(modeRow);
mainLayout.addSpacing(4);
mainLayout.add(selectionLabel);
mainLayout.add(statusLabel);
mainLayout.addStretch();
ui.add(mainLayout);
ui.addCallbackObject(new AppCallbacks());
ui.setBackgroundColor(ui.getThemeColor("Base"));
ui.setMinimumWidth(440);
ui.setMinimumHeight(245);
selectionLabel.setText("Selected: " + api.getSelection().length + " layers");
updateModeUI();
loadSelection();
ui.show();
