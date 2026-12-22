import { blocked } from "./world.js";

const CELL = 40;
const DIRECTIONS = [
  [1, 0, 10], [-1, 0, 10], [0, 1, 10], [0, -1, 10],
  [1, 1, 14], [1, -1, 14], [-1, 1, 14], [-1, -1, 14],
];

class MinHeap {
  constructor() { this.items = []; }
  push(value) {
    const a = this.items;
    a.push(value);
    let i = a.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (a[p].f <= value.f) break;
      a[i] = a[p]; i = p;
    }
    a[i] = value;
  }
  pop() {
    const a = this.items;
    if (!a.length) return null;
    const first = a[0];
    const last = a.pop();
    if (a.length) {
      let i = 0;
      while (true) {
        let child = i * 2 + 1;
        if (child >= a.length) break;
        if (child + 1 < a.length && a[child + 1].f < a[child].f) child++;
        if (a[child].f >= last.f) break;
        a[i] = a[child]; i = child;
      }
      a[i] = last;
    }
    return first;
  }
  get length() { return this.items.length; }
}

const keyOf = (x, y) => `${x},${y}`;
const heuristic = (x, y, gx, gy) => {
  const dx = Math.abs(gx - x), dy = Math.abs(gy - y);
  return 14 * Math.min(dx, dy) + 10 * Math.abs(dx - dy);
};

function findNearbyOpenGoal(world, gx, gy, radius, cols, rows) {
  for (let ring = 0; ring <= 4; ring++) {
    for (let dy = -ring; dy <= ring; dy++) {
      for (let dx = -ring; dx <= ring; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== ring) continue;
        const x = gx + dx, y = gy + dy;
        if (x < 0 || y < 0 || x >= cols || y >= rows) continue;
        if (!blocked(world, x * CELL + CELL / 2, y * CELL + CELL / 2, radius)) return { x, y };
      }
    }
  }
  return null;
}

export function findPath(world, start, goal, radius = 14) {
  if (!world || !start || !goal) return [];
  const cols = Math.ceil(world.width / CELL);
  const rows = Math.ceil(world.height / CELL);
  const sx = Math.max(0, Math.min(cols - 1, Math.floor(start.x / CELL)));
  const sy = Math.max(0, Math.min(rows - 1, Math.floor(start.y / CELL)));
  let gx = Math.max(0, Math.min(cols - 1, Math.floor(goal.x / CELL)));
  let gy = Math.max(0, Math.min(rows - 1, Math.floor(goal.y / CELL)));
  if (blocked(world, gx * CELL + CELL / 2, gy * CELL + CELL / 2, radius)) {
    const open = findNearbyOpenGoal(world, gx, gy, radius, cols, rows);
    if (!open) return [];
    gx = open.x; gy = open.y;
  }
  if (sx === gx && sy === gy) return [{ x: goal.x, y: goal.y }];

  const open = new MinHeap();
  const startKey = keyOf(sx, sy);
  const costs = new Map([[startKey, 0]]);
  const parents = new Map();
  const closed = new Set();
  open.push({ x: sx, y: sy, f: heuristic(sx, sy, gx, gy), g: 0 });
  let expansions = 0;
  const maxExpansions = Math.min(4500, cols * rows);

  while (open.length && expansions++ < maxExpansions) {
    const node = open.pop();
    const key = keyOf(node.x, node.y);
    if (closed.has(key)) continue;
    if (node.x === gx && node.y === gy) {
      const path = [];
      let cursor = key;
      while (cursor && cursor !== startKey) {
        const [cx, cy] = cursor.split(",").map(Number);
        path.push({ x: cx * CELL + CELL / 2, y: cy * CELL + CELL / 2 });
        cursor = parents.get(cursor);
      }
      path.reverse();
      path.push({ x: goal.x, y: goal.y });
      return path;
    }
    closed.add(key);
    for (const [dx, dy, stepCost] of DIRECTIONS) {
      const nx = node.x + dx, ny = node.y + dy;
      if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
      const nextX = nx * CELL + CELL / 2;
      const nextY = ny * CELL + CELL / 2;
      if (blocked(world, nextX, nextY, radius)) continue;
      if (dx && dy && (blocked(world, node.x * CELL + CELL / 2 + dx * CELL, node.y * CELL + CELL / 2, radius) || blocked(world, node.x * CELL + CELL / 2, node.y * CELL + CELL / 2 + dy * CELL, radius))) continue;
      const nextKey = keyOf(nx, ny);
      if (closed.has(nextKey)) continue;
      const nextCost = node.g + stepCost;
      if (nextCost >= (costs.get(nextKey) ?? Infinity)) continue;
      costs.set(nextKey, nextCost);
      parents.set(nextKey, key);
      open.push({ x: nx, y: ny, g: nextCost, f: nextCost + heuristic(nx, ny, gx, gy) });
    }
  }
  return [];
}

export function pathLength(path, start) {
  let total = 0;
  let previous = start;
  for (const point of path || []) {
    total += Math.hypot(point.x - previous.x, point.y - previous.y);
    previous = point;
  }
  return total;
}
