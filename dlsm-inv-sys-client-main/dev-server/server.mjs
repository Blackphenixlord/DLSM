// dev-server/server.mjs
import http from "node:http";
import fs from "node:fs";
import path from "node:path";

/* ===================== Helpers (define BEFORE data) ===================== */
function _lcg(seed = 0xC0FFEE) { let s = seed >>> 0; return () => ((s = (1103515245 * s + 12345) >>> 0) / 0xffffffff); }
const _rand = _lcg(0xC0FFEE);
const _pad  = (n, w = 3) => String(n).padStart(w, "0");
const _pick = (arr) => arr[Math.floor(_rand() * arr.length)];
const _int  = (min, max) => Math.floor(_rand() * (max - min + 1)) + min;

/* ===================== Mock data (64 items) ===================== */
// Locations
const inventoryLocations = [
  { id: "LOC-A1", code: "A1", description: "Main bench left drawer" },
  { id: "LOC-R1", code: "R1", description: "Rack 1, Bin 3" },
  { id: "LOC-A2", code: "A2", description: "Main bench right drawer" },
  { id: "LOC-B1", code: "B1", description: "Aux bench top shelf" },
  { id: "LOC-B2", code: "B2", description: "Aux bench cabinet" },
  { id: "LOC-R2", code: "R2", description: "Rack 1, Bin 4" },
  { id: "LOC-R3", code: "R3", description: "Rack 2, Bin 1" },
  { id: "LOC-R4", code: "R4", description: "Rack 2, Bin 2" },
  { id: "LOC-R5", code: "R5", description: "Rack 3, Bin 1" },
  { id: "LOC-C1", code: "C1", description: "Cold storage crate 1" },
  { id: "LOC-C2", code: "C2", description: "Cold storage crate 2" },
  { id: "LOC-S1", code: "S1", description: "Spare parts wall hooks" },
];

// Items (seed 2 known, then generate to 64)
const inventoryItems = [
  {
    id: "ITEM-001",
    sku: "WRENCH-SET",
    name: "Wrench Set",
    description: "Metric combination wrenches, 8mm-19mm",
    safetyStock: 2,
    reorderPoint: 1,
    locQty: 1,
    total: 1,
    status: "RISK",
  },
  {
    id: "ITEM-002",
    sku: "BOLT-M6",
    name: "M6 Bolt (stainless)",
    description: "Box of 100",
    safetyStock: 10,
    reorderPoint: 5,
    locQty: 87,
    total: 87,
    status: "OK",
  },
];

// Per-location stock
const inventoryStocks = [
  { itemId: "ITEM-001", locationId: "LOC-A1", qty: 1,  expiresAt: null },
  { itemId: "ITEM-002", locationId: "LOC-R1", qty: 87, expiresAt: null },
];

// Activity log
const activityLogs = [
  {
    id: "LOG-1001",
    timestamp: new Date().toISOString(),
    itemId: "ITEM-002",
    locationId: "LOC-R1",
    mode: "OUT",
    qty: 5,
    actor: "max",
    reason: "prototype build",
    workOrder: "WO-17",
  },
  {
    id: "LOG-1002",
    timestamp: new Date().toISOString(),
    itemId: "ITEM-002",
    locationId: "LOC-R1",
    mode: "IN",
    qty: 2,
    actor: "max",
  },
];

// Generate items up to 64
const _baseNames = [
  ["BOLT", "Bolt (stainless)"],
  ["NUT", "Hex Nut"],
  ["SCREW", "Machine Screw"],
  ["WASHER", "Flat Washer"],
  ["GASKET", "Silicone Gasket"],
  ["O-RING", "O-Ring"],
  ["CLAMP", "Hose Clamp"],
  ["HOSE", "Braided Hose"],
  ["VALVE", "Check Valve"],
  ["FILTER", "Inline Filter"],
  ["CABLE", "Shielded Cable"],
  ["TIE", "Cable Tie"],
  ["FUSE", "Blade Fuse"],
  ["GAUGE", "Pressure Gauge"],
  ["BRACKET", "Mount Bracket"],
  ["BEARING", "Ball Bearing"],
];
const _variants = [
  "M4","M5","M6","M8","M10", '1/4"','3/8"','1/2"',
  "Small","Medium","Large","10mm","12mm","14mm","16mm","20mm",
];

for (let i = 3; i <= 64; i++) {
  const id = `ITEM-${_pad(i)}`;
  const [skuRoot, friendly] = _baseNames[(i - 1) % _baseNames.length];
  const variant = _variants[(i - 1) % _variants.length];

  const sku = `${skuRoot}-${variant.replace(/"/g, "").replace(/\s/g, "").toUpperCase()}`;
  const name = `${friendly} (${variant})`;
  const description = `Packaged ${friendly.toLowerCase()} — ${variant}, warehouse grade.`;

  const safetyStock = _int(2, 15);
  const reorderPoint = Math.max(1, Math.floor(safetyStock * 0.5));

  const rowCount = _int(1, 3);
  const chosenLocIds = new Set();
  while (chosenLocIds.size < rowCount) chosenLocIds.add(_pick(inventoryLocations).id);
  const locs = [...chosenLocIds];

  const baseTotal = _int(reorderPoint - 2, safetyStock + 20);
  const total = Math.max(0, baseTotal);

  let remaining = total;
  const perRow = [];
  for (let r = 0; r < rowCount; r++) {
    const last = r === rowCount - 1;
    const chunk = last ? remaining : Math.max(0, _int(0, Math.ceil(remaining * 0.7)));
    perRow.push(chunk);
    remaining -= chunk;
  }

  inventoryItems.push({
    id, sku, name, description,
    safetyStock, reorderPoint,
    locQty: perRow[0] ?? 0,
    total,
    status: total <= reorderPoint ? "RISK" : "OK",
  });

  perRow.forEach((qty, idx) => {
    inventoryStocks.push({ itemId: id, locationId: locs[idx], qty, expiresAt: null });
  });
}

// Add random log activity
const _reasons = [
  "prototype build","maintenance cycle","QA test","training session",
  "flight spare prep","calibration","repair ticket","R&D experiment",
];
const _actors = ["max", "val", "sam", "lee", "ava", "kai"];
const _workOrders = ["WO-17","WO-23","WO-89","WO-104","WO-311","WO-502"];

let _logSeq = 1203;
const _now = Date.now();

for (let k = 0; k < 80; k++) {
  const item = _pick(inventoryItems);
  const stocksForItem = inventoryStocks.filter((s) => s.itemId === item.id);
  if (stocksForItem.length === 0) continue;
  const chosen = _pick(stocksForItem);

  // OUT
  const outQty = Math.max(0, Math.min(_int(1, 6), chosen.qty));
  if (outQty > 0) {
    chosen.qty -= outQty;
    const total = inventoryStocks.filter((s)=>s.itemId===item.id).reduce((a,s)=>a+s.qty,0);
    item.total = total;
    item.status = total <= item.reorderPoint ? "RISK" : "OK";
    item.locQty = inventoryStocks.find((s)=>s.itemId===item.id)?.qty ?? 0;

    activityLogs.push({
      id: `LOG-${_logSeq++}`,
      timestamp: new Date(_now - _int(0,72)*3600_000 - _int(0,600_000)).toISOString(),
      itemId: item.id,
      locationId: chosen.locationId,
      mode: "OUT",
      qty: outQty,
      actor: _pick(_actors),
      reason: _pick(_reasons),
      workOrder: _pick(_workOrders),
    });
  }

  // IN (55%)
  if (_rand() < 0.55) {
    const inQty = _int(1, 6);
    chosen.qty += inQty;
    const total = inventoryStocks.filter((s)=>s.itemId===item.id).reduce((a,s)=>a+s.qty,0);
    item.total = total;
    item.status = total <= item.reorderPoint ? "RISK" : "OK";
    item.locQty = inventoryStocks.find((s)=>s.itemId===item.id)?.qty ?? 0;

    activityLogs.push({
      id: `LOG-${_logSeq++}`,
      timestamp: new Date(_now - _int(0,72)*3600_000 + _int(0,600_000)).toISOString(),
      itemId: item.id,
      locationId: chosen.locationId,
      mode: "IN",
      qty: inQty,
      actor: _pick(_actors),
      reason: _pick(_reasons),
      workOrder: _rand() < 0.4 ? _pick(_workOrders) : undefined,
    });
  }
}

/* ===================== Consistency helper ===================== */
function recalcItemQuantities(itemId) {
  let total = 0;
  for (const row of inventoryStocks) if (row.itemId === itemId) total += row.qty;
  const item = inventoryItems.find((it) => it.id === itemId);
  if (!item) return;
  item.total = total;
  const firstStock = inventoryStocks.find((s) => s.itemId === itemId);
  item.locQty = firstStock ? firstStock.qty : 0;
  item.status = item.total <= item.reorderPoint ? "RISK" : "OK";
}

/* ===================== HTTP helpers ===================== */
const JSON_CT = "application/json; charset=utf-8";
function sendJson(res, status, body) {
  const buf = Buffer.from(JSON.stringify(body));
  res.writeHead(status, {
    "content-type": JSON_CT,
    "content-length": buf.length,
    "Access-Control-Allow-Origin": "http://localhost:5173",
    "Access-Control-Allow-Methods": "GET,POST,DELETE,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
  });
  res.end(buf);
}

async function readJsonBody(req, limitBytes = 512 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (c) => {
      size += c.length;
      if (size > limitBytes) { reject(new Error("PAYLOAD_TOO_LARGE")); req.destroy(); return; }
      chunks.push(c);
    });
    req.on("end", () => {
      try {
        const text = Buffer.concat(chunks).toString("utf8");
        resolve(text ? JSON.parse(text) : {});
      } catch { reject(new Error("INVALID_JSON")); }
    });
    req.on("error", reject);
  });
}

/* ===================== HTTP Server (original routes) ===================== */
const server = http.createServer(async (req, res) => {
  const start = Date.now();
  const url = new URL(req.url || "/", "http://localhost");
  const method = req.method || "GET";

  try {
    if (method === "OPTIONS") {
      res.writeHead(200, {
        "Access-Control-Allow-Origin": "http://localhost:5173",
        "Access-Control-Allow-Methods": "GET,POST,DELETE,OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type",
      });
      res.end();
      return;
    }

    // Health
    if (method === "GET" && url.pathname === "/health") {
      return sendJson(res, 200, { ok: true, time: new Date().toISOString() });
    }

    // Data
    if (method === "GET" && url.pathname === "/api/items")     return sendJson(res, 200, inventoryItems);
    if (method === "GET" && url.pathname === "/api/locations") return sendJson(res, 200, inventoryLocations);
    if (method === "GET" && url.pathname === "/api/stocks")    return sendJson(res, 200, inventoryStocks);
    if (method === "GET" && url.pathname === "/api/logs")      return sendJson(res, 200, activityLogs.slice().reverse());

    // Config (same shape your UI expects)
    if (method === "GET" && (url.pathname === "/api/config" || url.pathname === "/config.json" || url.pathname === "/config")) {
      const modeParam = url.searchParams.get("mode") || "crew";
      const isGround = modeParam === "ground";
      const params = {
        role: isGround ? "manager" : "astronaut",
        missionId: "HUNCH-TEST-MISSION",
        defaultLocationId: "LOC-A1",
        organization: "NASA HUNCH DEMO",
        uiMode: isGround ? "ground" : "crew",
      };
      return sendJson(res, 200, { ok: true, params });
    }

    // Checkout / Checkin
    if (method === "POST" && url.pathname === "/api/checkout") {
      let body; try { body = await readJsonBody(req); } catch (e) { return sendJson(res, 400, { error: e.message }); }
      const { itemId, locationId, qty, actor, reason, workOrder } = body;
      const row = inventoryStocks.find((r) => r.itemId === itemId && r.locationId === locationId);
      if (row) row.qty = Math.max(0, row.qty - Number(qty || 0));
      recalcItemQuantities(itemId);
      activityLogs.push({
        id: "LOG-" + Date.now(),
        timestamp: new Date().toISOString(),
        itemId, locationId,
        mode: "OUT",
        qty: Number(qty || 0),
        actor: actor || "unknown",
        reason, workOrder,
      });
      return sendJson(res, 200, { ok: true, action: "CHECKOUT", itemId, locationId, newQty: row ? row.qty : 0 });
    }

    if (method === "POST" && url.pathname === "/api/checkin") {
      let body; try { body = await readJsonBody(req); } catch (e) { return sendJson(res, 400, { error: e.message }); }
      const { itemId, locationId, qty, actor, reason, workOrder } = body;
      let row = inventoryStocks.find((r) => r.itemId === itemId && r.locationId === locationId);
      if (!row) { row = { itemId, locationId, qty: 0, expiresAt: null }; inventoryStocks.push(row); }
      row.qty += Number(qty || 0);
      recalcItemQuantities(itemId);
      activityLogs.push({
        id: "LOG-" + Date.now(),
        timestamp: new Date().toISOString(),
        itemId, locationId,
        mode: "IN",
        qty: Number(qty || 0),
        actor: actor || "unknown",
        reason, workOrder,
      });
      return sendJson(res, 200, { ok: true, action: "CHECKIN", itemId, locationId, newQty: row.qty });
    }

    return sendJson(res, 404, { error: "NOT_FOUND" });
  } catch (err) {
    console.error("Unhandled error:", err?.message ?? err);
    return sendJson(res, 500, { error: "INTERNAL_ERROR" });
  } finally {
    const ms = Date.now() - start;
    console.log(`${method} ${url.pathname} ${res.statusCode} ${ms}ms`);
  }
});

const PORT = Number(process.env.PORT || 8080);
server.listen(PORT, () => {
  console.log(`Mock server listening on http://localhost:${PORT}`);
});
