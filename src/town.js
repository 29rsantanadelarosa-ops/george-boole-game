// Town layout data and connected road-grid generation.
export const TOWN_WIDTH = 4200;
export const TOWN_HEIGHT = 3600;
export const TOWN_DURATION = 60;
export const TOWN_ROAD_TILE = 128;

const CHURCHYARD = Object.freeze({ x: 3020, y: 110, w: 1080, h: 900 });
const SPRITE_ASPECT = Object.freeze({
  store: 4016 / 2093,
  lab: 4137 / 3231,
  fountain: 300 / 240,
  church: 965 / 920,
  house: 1905 / 1275,
});

function building(type, name, x, y, w, h, sprite) {
  const visibleHeight = w / (SPRITE_ASPECT[type] || 1.4);
  const footprintHalfHeight = Math.max(16, visibleHeight * 0.17);
  return {
    type, name, x, y, w, h: visibleHeight, sprite,
    // World rendering uses a centered sprite anchor. Keep the solid footprint
    // around the lower visual body rather than the oversized label/roof bounds.
    solid: {
      x0: x - w * 0.39,
      x1: x + w * 0.39,
      y0: y - footprintHalfHeight,
      y1: y + footprintHalfHeight,
    },
  };
}

const OPPOSITE = { up: "down", down: "up", left: "right", right: "left" };
const STEP = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
const roadKey = (col, row) => `${col},${row}`;

function addRoadCell(grid, col, row) {
  const key = roadKey(col, row);
  if (!grid.has(key)) grid.set(key, { col, row, connections: new Set() });
  return grid.get(key);
}

function connectRoadCells(grid, col, row, direction) {
  const [dx, dy] = STEP[direction];
  const current = addRoadCell(grid, col, row);
  const next = addRoadCell(grid, col + dx, row + dy);
  current.connections.add(direction);
  next.connections.add(OPPOSITE[direction]);
}

function addRoadPolyline(grid, points) {
  for (let index = 1; index < points.length; index++) {
    let [col, row] = points[index - 1];
    const [endCol, endRow] = points[index];
    if (col !== endCol && row !== endRow) throw new Error("Town road polylines must be axis-aligned.");
    const direction = col < endCol ? "right" : col > endCol ? "left" : row < endRow ? "down" : "up";
    const [dx, dy] = STEP[direction];
    addRoadCell(grid, col, row);
    while (col !== endCol || row !== endRow) {
      connectRoadCells(grid, col, row, direction);
      col += dx;
      row += dy;
    }
  }
}

function roadTileSprite(connections) {
  const dirs = [...connections].sort();
  if (dirs.length === 2) {
    const corners = {
      "down+right": "town/road_turn_top_left",
      "down+left": "town/road_turn_top_right",
      "right+up": "town/road_turn_bottom_left",
      "left+up": "town/road_turn_bottom_right",
    };
    if (corners[dirs.join("+")]) return { kind: "corner", sprite: corners[dirs.join("+")] };
    return { kind: "straight", orientation: dirs.includes("left") || dirs.includes("right") ? "horizontal" : "vertical" };
  }
  if (dirs.length >= 3) return { kind: "intersection", horizontal: true, vertical: true };
  return { kind: "straight", orientation: dirs.some(dir => dir === "left" || dir === "right") ? "horizontal" : "vertical" };
}

function insideChurchyard(col, row) {
  // Treat the full 128x128 road tile as occupied; checking only its centre
  // could let the tile artwork spill a few pixels into the empty grounds.
  const x = col * TOWN_ROAD_TILE;
  const y = row * TOWN_ROAD_TILE;
  return x < CHURCHYARD.x + CHURCHYARD.w && x + TOWN_ROAD_TILE > CHURCHYARD.x &&
    y < CHURCHYARD.y + CHURCHYARD.h && y + TOWN_ROAD_TILE > CHURCHYARD.y;
}

function connectorPathIsClear(points) {
  for (let segment = 1; segment < points.length; segment++) {
    let [col, row] = points[segment - 1];
    const [endCol, endRow] = points[segment];
    if (col !== endCol && row !== endRow) return false;
    const dx = Math.sign(endCol - col);
    const dy = Math.sign(endRow - row);
    while (col !== endCol || row !== endRow) {
      col += dx;
      row += dy;
      if (insideChurchyard(col, row)) return false;
    }
  }
  return true;
}

function connectPointToNetwork(grid, x, y) {
  const col = Math.max(0, Math.min(Math.floor(TOWN_WIDTH / TOWN_ROAD_TILE), Math.round(x / TOWN_ROAD_TILE)));
  const row = Math.max(0, Math.min(Math.floor(TOWN_HEIGHT / TOWN_ROAD_TILE), Math.round(y / TOWN_ROAD_TILE)));
  if (insideChurchyard(col, row)) return;
  let nearest = null;
  let bestDistance = Infinity;
  for (const tile of grid.values()) {
    const distance = Math.abs(tile.col - col) + Math.abs(tile.row - row);
    if (distance >= bestDistance) continue;
    const horizontalFirst = [[col, row], [tile.col, row], [tile.col, tile.row]];
    const verticalFirst = [[col, row], [col, tile.row], [tile.col, tile.row]];
    if (!connectorPathIsClear(horizontalFirst) && !connectorPathIsClear(verticalFirst)) continue;
    nearest = connectorPathIsClear(horizontalFirst) ? horizontalFirst : verticalFirst;
    bestDistance = distance;
  }
  if (nearest && bestDistance > 0) addRoadPolyline(grid, nearest);
}

function makeTownRoads(places) {
  const grid = new Map();
  const routes = [
    // Main cross-town spine and central avenue.
    [[0, 14], [32, 14]],
    [[16, 0], [16, 27]],
    // Store and laboratory access.
    [[5, 9], [9, 9], [9, 14]],
    [[5, 9], [5, 14]],
    // North-west neighborhood loop. The churchyard stays completely clear.
    [[2, 9], [2, 5], [8, 5], [16, 5]],
    [[16, 5], [16, 8], [22, 8]],
    // A bypass runs below the churchyard instead of through its grounds.
    [[16, 8], [16, 9], [32, 9], [32, 14]],
    [[29, 9], [29, 14]],
    // Southern residential loops and the south-east district.
    [[16, 14], [16, 23], [26, 23]],
    [[26, 23], [27, 23], [27, 22]],
    [[16, 14], [18, 14], [18, 13]],
    [[2, 14], [2, 21], [9, 21]],
    [[9, 21], [9, 26], [16, 26]],
    [[26, 14], [30, 14], [30, 20], [26, 20]],
    [[16, 23], [21, 23], [21, 26]],
  ];
  for (const route of routes) addRoadPolyline(grid, route);

  // Tie each neighborhood and landmark to the nearest connected road tile.
  for (const place of places) {
    const connectorY = place.y + Math.min(150, place.h * 0.28 + 60);
    connectPointToNetwork(grid, place.x, connectorY);
  }

  return [...grid.values()].map(tile => ({
    ...tile,
    ...roadTileSprite(tile.connections),
    x: tile.col * TOWN_ROAD_TILE + TOWN_ROAD_TILE / 2,
    y: tile.row * TOWN_ROAD_TILE + TOWN_ROAD_TILE / 2,
  }));
}

export function buildTownWorld() {
  const landmarks = [
    building("store", "STORE", 650, 930, 310, 190, "props/store"),
    building("lab", "LAB", 1120, 930, 650, 470, "props/lab"),
    building("fountain", "FOUNTAIN", 2300, 1650, 205, 165, "props/fountain"),
    // The church is outside the empty churchyard and far from the shop district.
    building("church", "CHURCH", 3520, 2020, 500, 950, "props/church"),
  ];

  // Delivery houses occupy the outer neighborhoods, never the churchyard.
  const housePositions = [
    [1650, 300], [2650, 300], [3880, 1450], [3850, 2750],
    [2750, 3300], [2100, 3330], [850, 3300], [250, 2500], [1500, 2250],
  ];
  const houses = housePositions.map(([x, y], index) =>
    building("house", `HOUSE ${index + 1}`, x, y, 205, 155, "props/house")
  );
  const props = [...landmarks, ...houses];
  const grounds = [{
    type: "churchgrounds",
    name: "",
    x: CHURCHYARD.x,
    y: CHURCHYARD.y,
    w: CHURCHYARD.w,
    h: CHURCHYARD.h,
    color: "#b9ad8b",
    border: "#e4d7b2",
  }];

  return {
    width: TOWN_WIDTH,
    height: TOWN_HEIGHT,
    start: { x: 704, y: 1600 },
    props,
    hazards: [],
    decals: [],
    landmarks,
    houses,
    grounds,
    noSpawnZones: [CHURCHYARD],
    roads: makeTownRoads(props),
    roadTileSize: TOWN_ROAD_TILE,
    town: true,
  };
}

export function pickDeliveryHouse(town, previousName = null) {
  const choices = town.houses.filter(house => house.name !== previousName);
  return choices[Math.floor(Math.random() * choices.length)] || town.houses[0];
}
