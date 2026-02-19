import { createServer } from "node:http";

const host = process.env.HOST ?? "0.0.0.0";
const port = Number(process.env.PORT ?? 5173);
const apiBaseUrl = process.env.API_BASE_URL ?? "http://127.0.0.1:4174";

const page = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Texas Holdem Frontend Workspace</title>
  </head>
  <body>
    <main style="font-family: 'Trebuchet MS', sans-serif; margin: 1.5rem;">
      <h1>Frontend workspace bootstrap is running</h1>
      <p>API target: ${apiBaseUrl}</p>
      <p>React + Vite source scaffold exists under frontend/src.</p>
    </main>
  </body>
</html>`;

const server = createServer((req, res) => {
  if (!req.url) {
    res.statusCode = 400;
    res.end("bad request");
    return;
  }

  if (req.url === "/healthz") {
    res.statusCode = 200;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(JSON.stringify({ status: "ok", apiBaseUrl }));
    return;
  }

  res.statusCode = 200;
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.end(page);
});

server.listen(port, host, () => {
  console.log(`frontend preview server listening on http://${host}:${port}`);
});
