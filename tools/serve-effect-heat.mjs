import { createServer } from "node:http";
import { createHeatApi } from "./effect-heat.mjs";

const port = Number(process.env.EFFECT_HEAT_PORT || 4179);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Invalid EFFECT_HEAT_PORT");
const origins = (process.env.EFFECT_HEAT_ORIGINS || "https://csdjk.github.io")
  .split(",").map(item => item.trim()).filter(Boolean);
for (const origin of origins) {
  const url = new URL(origin);
  const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (url.origin !== origin || !(url.protocol === "https:" || (loopback && url.protocol === "http:")))
    throw new Error("Expected a complete HTTPS origin in EFFECT_HEAT_ORIGINS");
}
const api = createHeatApi({ root: process.cwd(), base: "/GameDev-AI/", origins,
  dbPath: process.env.EFFECT_HEAT_DB, trustProxy: process.env.EFFECT_HEAT_TRUST_PROXY === "1" });
const server = createServer({ requestTimeout: 15_000, headersTimeout: 10_000 }, (req, res) => {
  void api.handle(req, res, () => { res.writeHead(404); res.end(); });
});
server.listen(port, "127.0.0.1", () => console.log("Effect heat listening on http://127.0.0.1:" + port));
server.on("close", () => api.close());
for (const signal of ["SIGTERM", "SIGINT"]) process.once(signal, () => server.close());
