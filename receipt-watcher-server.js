const http = require("http");
const fs = require("fs");
const fsp = fs.promises;
const path = require("path");
const crypto = require("crypto");
const { execFile } = require("child_process");

const PORT = 43827;
const HOST = "127.0.0.1";

let watcher = null;
let watchedFolder = "";
let knownSources = new Set();
let queue = new Map();
let debounceTimers = new Map();

const MIME_TYPES = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".bmp": "image/bmp",
  ".heic": "image/heic",
  ".heif": "image/heif",
};

function json(res, statusCode, payload) {
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
  });
  res.end(JSON.stringify(payload));
}

function normalizePath(input) {
  return path.resolve(String(input || "").trim());
}

function isImageFile(filePath) {
  return !!MIME_TYPES[path.extname(filePath).toLowerCase()];
}

async function listFilesRecursive(dir) {
  const entries = await fsp.readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await listFilesRecursive(fullPath)));
    } else if (entry.isFile() && isImageFile(fullPath)) {
      files.push(fullPath);
    }
  }
  return files;
}

async function countNonImageFilesRecursive(dir) {
  const entries = await fsp.readdir(dir, { withFileTypes: true });
  let count = 0;
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      count += await countNonImageFilesRecursive(fullPath);
    } else if (entry.isFile() && !isImageFile(fullPath)) {
      count += 1;
    }
  }
  return count;
}

async function toPayload(filePath) {
  const normalized = normalizePath(filePath);
  const buffer = await fsp.readFile(normalized);
  const hash = crypto.createHash("sha256").update(buffer).digest("hex");
  const ext = path.extname(normalized).toLowerCase();
  return {
    source_path: normalized,
    file_name: path.basename(normalized),
    media_type: MIME_TYPES[ext] || "application/octet-stream",
    data_url: `data:${MIME_TYPES[ext] || "application/octet-stream"};base64,${buffer.toString("base64")}`,
    file_hash: hash,
  };
}

async function enqueueFile(filePath) {
  const normalized = normalizePath(filePath);
  if (!isImageFile(normalized)) return;
  if (knownSources.has(normalized) || queue.has(normalized)) return;
  try {
    const stat = await fsp.stat(normalized);
    if (!stat.isFile() || stat.size === 0) return;
    const payload = await toPayload(normalized);
    queue.set(normalized, payload);
  } catch {
    // File may still be copying or deleted; ignore this cycle.
  }
}

function scheduleEnqueue(filePath) {
  const normalized = normalizePath(filePath);
  if (debounceTimers.has(normalized)) clearTimeout(debounceTimers.get(normalized));
  const timer = setTimeout(async () => {
    debounceTimers.delete(normalized);
    await enqueueFile(normalized);
  }, 800);
  debounceTimers.set(normalized, timer);
}

async function scanFolder(folderPath) {
  const files = await listFilesRecursive(folderPath);
  for (const filePath of files.sort()) {
    await enqueueFile(filePath);
  }
}

async function importFolder(folderPath, known = []) {
  const normalizedFolder = normalizePath(folderPath);
  const stat = await fsp.stat(normalizedFolder);
  if (!stat.isDirectory()) throw new Error("导入路径不是文件夹");
  const knownSet = new Set((known || []).map(normalizePath));
  const imageFiles = (await listFilesRecursive(normalizedFolder)).sort();
  const skippedCount = await countNonImageFilesRecursive(normalizedFolder);
  const items = [];
  for (const filePath of imageFiles) {
    const normalized = normalizePath(filePath);
    if (knownSet.has(normalized)) continue;
    items.push(await toPayload(normalized));
  }
  return {
    folderPath: normalizedFolder,
    items,
    skippedCount
  };
}

async function startWatching(folderPath, known = []) {
  const normalizedFolder = normalizePath(folderPath);
  const stat = await fsp.stat(normalizedFolder);
  if (!stat.isDirectory()) throw new Error("监听路径不是文件夹");

  if (watcher) watcher.close();
  watchedFolder = normalizedFolder;
  knownSources = new Set((known || []).map(normalizePath));
  queue.clear();

  await scanFolder(normalizedFolder);

  watcher = fs.watch(normalizedFolder, { recursive: true }, (_event, filename) => {
    if (!filename) return;
    scheduleEnqueue(path.join(normalizedFolder, filename));
  });

  watcher.on("error", (err) => {
    console.error("[watcher] fs.watch error:", err);
  });

  return {
    active: true,
    folderPath: watchedFolder,
    pendingCount: queue.size,
  };
}

function stopWatching() {
  if (watcher) watcher.close();
  watcher = null;
  watchedFolder = "";
  queue.clear();
  for (const timer of debounceTimers.values()) clearTimeout(timer);
  debounceTimers.clear();
  return { active: false };
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => {
      try {
        const raw = Buffer.concat(chunks).toString("utf8");
        resolve(raw ? JSON.parse(raw) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on("error", reject);
  });
}

function pickFolderNative() {
  return new Promise((resolve, reject) => {
    execFile(
      "osascript",
      [
        "-e",
        'try',
        "-e",
        'set chosenFolder to POSIX path of (choose folder with prompt "选择要监听的 receipt 文件夹")',
        "-e",
        'return chosenFolder',
        "-e",
        'on error number -128',
        "-e",
        'return ""',
        "-e",
        'end try'
      ],
      (error, stdout, stderr) => {
        if (error) return reject(error);
        if (stderr) return reject(new Error(stderr));
        resolve(String(stdout || "").trim());
      }
    );
  });
}

const server = http.createServer(async (req, res) => {
  if (req.method === "OPTIONS") {
    return json(res, 200, { ok: true });
  }

  try {
    const url = new URL(req.url, `http://${HOST}:${PORT}`);

    if (req.method === "GET" && req.url === "/watch/status") {
      return json(res, 200, {
        active: !!watcher,
        folderPath: watchedFolder,
        pendingCount: queue.size,
      });
    }

    if (req.method === "POST" && req.url === "/watch/start") {
      const body = await readBody(req);
      const result = await startWatching(body.folderPath, body.knownSources);
      return json(res, 200, result);
    }

    if (req.method === "POST" && req.url === "/watch/pick-folder") {
      const folderPath = await pickFolderNative();
      return json(res, 200, { folderPath });
    }

    if (req.method === "POST" && req.url === "/watch/import-folder") {
      const body = await readBody(req);
      const result = await importFolder(body.folderPath, body.knownSources);
      return json(res, 200, result);
    }

    if (req.method === "POST" && req.url === "/watch/stop") {
      return json(res, 200, stopWatching());
    }

    if (req.method === "GET" && req.url === "/watch/pending") {
      return json(res, 200, {
        items: Array.from(queue.values()),
      });
    }

    if (req.method === "POST" && req.url === "/watch/ack") {
      const body = await readBody(req);
      const paths = (body.paths || []).map(normalizePath);
      for (const sourcePath of paths) {
        knownSources.add(sourcePath);
        queue.delete(sourcePath);
      }
      return json(res, 200, {
        ok: true,
        pendingCount: queue.size,
      });
    }

    if (req.method === "POST" && req.url === "/watch/sync-known") {
      const body = await readBody(req);
      knownSources = new Set((body.knownSources || []).map(normalizePath));
      for (const sourcePath of Array.from(queue.keys())) {
        if (knownSources.has(sourcePath)) queue.delete(sourcePath);
      }
      return json(res, 200, {
        ok: true,
        active: !!watcher,
        pendingCount: queue.size,
      });
    }

    if ((req.method === "GET" || req.method === "HEAD") && url.pathname === "/watch/file") {
      const filePath = normalizePath(url.searchParams.get("path") || "");
      if (!filePath || !isImageFile(filePath)) {
        res.writeHead(404);
        res.end("Not found");
        return;
      }
      const ext = path.extname(filePath).toLowerCase();
      let stat = null;
      try {
        stat = await fsp.stat(filePath);
      } catch {
        res.writeHead(404);
        res.end("Not found");
        return;
      }
      res.writeHead(200, {
        "Content-Type": MIME_TYPES[ext] || "application/octet-stream",
        "Cache-Control": "no-store",
        "Access-Control-Allow-Origin": "*",
        "Content-Length": stat.size,
      });
      if (req.method === "HEAD") {
        res.end();
        return;
      }
      const stream = fs.createReadStream(filePath);
      stream.on("error", () => {
        if (!res.headersSent) {
          res.writeHead(404);
          res.end("Not found");
          return;
        }
        res.destroy();
      });
      stream.pipe(res);
      return;
    }

    return json(res, 404, { error: "Not found" });
  } catch (err) {
    console.error("[watcher] request error:", err);
    return json(res, 500, { error: err.message || String(err) });
  }
});

server.on("error", (err) => {
  if (err && err.code === "EADDRINUSE") {
    console.error(`[watcher] port ${PORT} is already in use on ${HOST}.`);
    console.error("[watcher] another watcher process is already running; no need to start a second one.");
    process.exit(1);
  }
  console.error("[watcher] fatal server error:", err);
  process.exit(1);
});

server.listen(PORT, HOST, () => {
  console.log(`[watcher] listening on http://${HOST}:${PORT}`);
});
