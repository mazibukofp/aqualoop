import express from "express";
import { GoogleAuth } from "google-auth-library";
import path from "node:path";

const app = express();
const port = process.env.PORT || 8080;
const backend = process.env.BACKEND_URL;

if (!backend) {
  throw new Error("BACKEND_URL is required");
}

const auth = new GoogleAuth();
const client = await auth.getIdTokenClient(backend);

app.disable("x-powered-by");

app.use("/backend", express.json({ limit: "10mb" }));

app.use("/backend", async (req, res) => {
  try {
    const allowed = [
      ["GET", /^\/api\/households$/],
      ["GET", /^\/api\/orders$/],
      ["GET", /^\/api\/delivery-runs$/],
      ["GET", /^\/api\/container-returns$/],
      ["POST", /^\/api\/orders$/],
      ["POST", /^\/api\/parse-order$/],
      ["POST", /^\/api\/transcribe$/],
      ["PATCH", /^\/api\/orders\/\d+$/],
    ];

    const permitted = allowed.some(
      ([method, pattern]) => method === req.method && pattern.test(req.path),
    );

    if (!permitted) {
      return res.status(404).json({
        success: false,
        error: "Endpoint not available",
      });
    }

    const response = await client.request({
      url: `${backend}${req.path}`,
      method: req.method,
      data: ["POST", "PATCH"].includes(req.method) ? req.body : undefined,
      timeout: 120000,
      retry: false,
      validateStatus: () => true,
    });

    return res.status(response.status).send(response.data);
  } catch (error) {
    console.error("Backend request failed:", error.name);

    return res.status(502).json({
      success: false,
      error: "Backend service unavailable",
    });
  }
});

app.use(express.static(path.resolve("dist")));

app.get("/{*path}", (req, res) => {
  res.sendFile(path.resolve("dist/index.html"));
});

app.listen(port, "0.0.0.0", () => {
  console.log(`AquaLoop frontend listening on ${port}`);
});
