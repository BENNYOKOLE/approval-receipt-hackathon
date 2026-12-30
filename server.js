// Local preview server. Amplify runs the Astro build with the same
// /api/meko route. Meko credentials come from the environment only.
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { handleMekoRequest } = require("./server/meko-handler.js");

const root = path.join(__dirname, "public");
const template = path.join(__dirname, "src", "templates", "index.html");
const types = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".webp": "image/webp",
  ".png": "image/png",
  ".svg": "image/svg+xml",
};

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  res.setHeader("x-robots-tag", "noindex, nofollow");

  if (url.pathname === "/api/meko") {
    res.setHeader("content-type", "application/json");
    res.setHeader("cache-control", "no-store");
    try {
      let body = { action: "status" };
      if (req.method === "POST") {
        const chunks = [];
        for await (const chunk of req) chunks.push(chunk);
        body = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
      }
      const result = await handleMekoRequest(body);
      res.statusCode = result.status;
      return res.end(JSON.stringify(result.json));
    } catch (error) {
      res.statusCode = 502;
      return res.end(JSON.stringify({ error: error.message || "Memory route failed" }));
    }
  }

  if (url.pathname === "/" || url.pathname === "/index.html") {
    res.setHeader("content-type", types[".html"]);
    return fs.createReadStream(template).pipe(res);
  }

  let file = url.pathname.slice(1);
  if (!path.extname(file)) file += ".html";
  const full = path.join(root, file);
  if (!full.startsWith(root) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) {
    res.statusCode = 404;
    return res.end("Not found");
  }
  res.setHeader("content-type", types[path.extname(full)] || "application/octet-stream");
  fs.createReadStream(full).pipe(res);
});

const port = Number(process.env.PORT || 4174);
server.listen(port, () => console.log(`Approval Receipt preview at http://localhost:${port}`));
