const express = require("express");
const fs = require("fs");
const path = require("path");

const app = express();
const PORT = Number(process.env.PORT || 3333);
const START_TIME = Date.now();

const DATA_DIR = path.resolve(process.env.OPS_TRACKER_DATA_DIR || path.join(__dirname, "data"));
const DOCS_ROOT = path.resolve(process.env.OPS_TRACKER_DOCS_ROOT || path.join(__dirname, "docs"));
const PUBLIC_DIR = path.join(__dirname, "public");
const VERSION = "template-1.0.0";

app.use(express.json({ limit: "10mb" }));
app.use(express.static(PUBLIC_DIR));

function ensureDir(dir) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

function readJSON(filePath) {
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch {
    return null;
  }
}

function readFileContent(filePath) {
  try {
    return fs.readFileSync(filePath, "utf8");
  } catch {
    return null;
  }
}

function safeStat(filePath) {
  try {
    return fs.statSync(filePath);
  } catch {
    return null;
  }
}

function isAllowedDocPath(filePath) {
  const resolved = path.resolve(filePath);
  return resolved === DOCS_ROOT || resolved.startsWith(DOCS_ROOT + path.sep);
}

function buildFileTree(dir, prefix = "") {
  const tree = [];
  try {
    const items = fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => {
      if (a.isDirectory() && !b.isDirectory()) return -1;
      if (!a.isDirectory() && b.isDirectory()) return 1;
      return a.name.localeCompare(b.name);
    });

    for (const item of items) {
      if (item.name.startsWith(".") || item.name === "node_modules") continue;
      const fullPath = path.join(dir, item.name);
      const relativePath = prefix ? `${prefix}/${item.name}` : item.name;
      if (!isAllowedDocPath(fullPath)) continue;

      if (item.isDirectory()) {
        tree.push({
          name: item.name,
          path: relativePath,
          type: "dir",
          children: buildFileTree(fullPath, relativePath),
        });
      } else {
        const stat = safeStat(fullPath);
        tree.push({
          name: item.name,
          path: relativePath,
          type: "file",
          agent: "docs",
          agentId: "docs",
          size: stat?.size || 0,
          modified: stat?.mtime || null,
        });
      }
    }
  } catch {}
  return tree;
}

function searchFiles(dir, query, results = [], prefix = "") {
  try {
    const items = fs.readdirSync(dir, { withFileTypes: true });
    for (const item of items) {
      if (results.length >= 50) break;
      if (item.name.startsWith(".") || item.name === "node_modules") continue;
      const fullPath = path.join(dir, item.name);
      const relativePath = prefix ? `${prefix}/${item.name}` : item.name;
      if (!isAllowedDocPath(fullPath)) continue;

      if (item.isDirectory()) {
        searchFiles(fullPath, query, results, relativePath);
      } else if (/\.(md|txt|json|js|ts|py|yaml|yml|toml|cfg|ini|sh|html|css)$/i.test(item.name)) {
        try {
          const content = fs.readFileSync(fullPath, "utf8");
          const lines = content.split("\n");
          const queryLower = query.toLowerCase();
          for (let i = 0; i < lines.length; i += 1) {
            if (lines[i].toLowerCase().includes(queryLower)) {
              results.push({
                agent: "docs",
                file: relativePath,
                line: i + 1,
                match: lines[i].trim(),
              });
              break;
            }
          }
        } catch {}
      }
    }
  } catch {}
  return results;
}

app.get("/api/status", (req, res) => {
  res.json({
    status: "ok",
    uptime: Math.floor((Date.now() - START_TIME) / 1000),
    startedAt: new Date(START_TIME).toISOString(),
    version: VERSION,
    port: PORT,
  });
});

app.get("/api/docs/tree", (req, res) => {
  ensureDir(DOCS_ROOT);
  res.json([
    {
      name: "Template Docs",
      path: "docs",
      type: "agent",
      agent: "docs",
      agentId: "docs",
      emoji: "📂",
      children: buildFileTree(DOCS_ROOT),
    },
  ]);
});

app.get("/api/docs/search", (req, res) => {
  const q = String(req.query.q || "");
  if (q.length < 2) return res.json([]);
  ensureDir(DOCS_ROOT);
  res.json(searchFiles(DOCS_ROOT, q));
});

app.use("/api/docs", (req, res, next) => {
  if (req.path === "/tree" || req.path === "/search") return next();

  const parts = req.path.replace(/^\//, "").split("/");
  if (parts.length < 2) return res.status(400).json({ error: "Need docs namespace and path" });
  const namespace = parts.shift();
  if (namespace !== "docs") return res.status(404).json({ error: "Unknown docs namespace" });

  const requested = path.resolve(DOCS_ROOT, parts.join("/"));
  if (!isAllowedDocPath(requested)) return res.status(403).json({ error: "Access denied" });

  const content = readFileContent(requested);
  if (content === null) return res.status(404).json({ error: "File not found" });
  res.type("text/plain").send(content);
});

app.get("/api/system", (req, res) => {
  res.json({
    version: VERSION,
    uptime: Math.floor((Date.now() - START_TIME) / 1000),
    port: PORT,
    dataDir: DATA_DIR,
    docsRoot: DOCS_ROOT,
    externalConfigRequired: false,
    credentialsRequired: false,
  });
});

app.post("/api/data", (req, res) => {
  try {
    ensureDir(DATA_DIR);
    fs.writeFileSync(path.join(DATA_DIR, "ops-tracker-data.json"), JSON.stringify(req.body, null, 2));
    res.json({ ok: true, savedAt: new Date().toISOString() });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.get("/api/data", (req, res) => {
  const data = readJSON(path.join(DATA_DIR, "ops-tracker-data.json"));
  res.json(data || {});
});

app.post("/api/activity", (req, res) => {
  try {
    ensureDir(DATA_DIR);
    const logPath = path.join(DATA_DIR, "activity.json");
    const log = readJSON(logPath) || [];
    log.unshift({ ...req.body, timestamp: new Date().toISOString() });
    if (log.length > 200) log.length = 200;
    fs.writeFileSync(logPath, JSON.stringify(log, null, 2));
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.get("/api/activity", (req, res) => {
  res.json(readJSON(path.join(DATA_DIR, "activity.json")) || []);
});

app.listen(PORT, () => {
  console.log(`Ops Tracker Template running at http://localhost:${PORT}`);
});
