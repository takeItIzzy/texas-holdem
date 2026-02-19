import { createReadStream, existsSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join } from "node:path";

const HOST = process.env.HOST || "0.0.0.0";
const PORT = Number(process.env.PORT || 4173);
const root = process.cwd();

const mimeByExt = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8"
};

function sendFile(res, path) {
  const ext = extname(path);
  const contentType = mimeByExt[ext] || "application/octet-stream";
  res.statusCode = 200;
  res.setHeader("Content-Type", contentType);
  createReadStream(path).pipe(res);
}

const server = createServer((req, res) => {
  if (!req.url) {
    res.statusCode = 400;
    res.end("bad request");
    return;
  }

  if (req.url === "/healthz") {
    res.statusCode = 200;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(JSON.stringify({ status: "ok" }));
    return;
  }

  if (req.url === "/") {
    const path = join(root, "webapp", "index.html");
    if (!existsSync(path)) {
      res.statusCode = 500;
      res.end("index not found");
      return;
    }
    sendFile(res, path);
    return;
  }

  if (req.url === "/app.css") {
    const path = join(root, "webapp", "app.css");
    if (!existsSync(path)) {
      res.statusCode = 404;
      res.end("not found");
      return;
    }
    sendFile(res, path);
    return;
  }

  res.statusCode = 404;
  res.end("not found");
});

server.listen(PORT, HOST, () => {
  console.log(`stub server listening on http://${HOST}:${PORT}`);
});
