import express from "express";
import { rateLimit } from "express-rate-limit";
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

// Trust the immediate Cloud Run proxy.
app.set("trust proxy", 1);

// General API rate limit.
const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 60,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: {
    success: false,
    error: "Too many requests. Please try again shortly.",
  },
});

// Stricter limit for AI processing.
const aiLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 10,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: {
    success: false,
    error: "AI request limit reached. Please wait one minute.",
  },
});

// Limit simultaneous AI requests per instance.
let activeAIRequests = 0;
const maxConcurrentAIRequests = 3;

app.use("/backend", apiLimiter);

app.use(["/backend/api/parse-order", "/backend/api/transcribe"], aiLimiter);

app.use("/backend", express.json({ limit: "10mb" }));

app.use("/backend", async (req, res) => {
  let aiSlotAcquired = false;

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

    const isAIRequest =
      req.path === "/api/parse-order" || req.path === "/api/transcribe";

    if (isAIRequest) {
      if (activeAIRequests >= maxConcurrentAIRequests) {
        return res.status(429).json({
          success: false,
          error: "AI service is busy. Please try again shortly.",
        });
      }

      activeAIRequests++;
      aiSlotAcquired = true;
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
  } finally {
    if (aiSlotAcquired) {
      activeAIRequests--;
    }
  }
});

app.use(express.static(path.resolve("dist")));

app.get("/{*path}", (req, res) => {
  res.sendFile(path.resolve("dist/index.html"));
});

app.listen(port, "0.0.0.0", () => {
  console.log(`AquaLoop frontend listening on ${port}`);
});
