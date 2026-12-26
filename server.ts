import express from "express";
import path from "path";
import dotenv from "dotenv";
import { analyzeHistoricalTrends, parseMonthlyPdfWithGemini, parseDutyRosterWithGemini } from "./server/geminiService";
import {
  AiServiceUnavailableError,
  generateWhrReportWithGemini,
  generateWorNarrativeWithGemini,
  generateWsrReportWithGemini
} from "./server/aiReportGenerator";
import { getAirportWeather } from "./server/services/weatherService";
import { authRouter } from "./server/security/authRoutes";
import {
  authenticate,
  requireAuth,
  requireRole,
  requireAirportScope,
  checkAiQuotaMiddleware,
  getAiQuotaStatus,
  AuthenticatedRequest
} from "./server/security/authMiddleware";
import { securityDb } from "./server/security/securityDb";
import { whmpRouter } from "./server/routes/whmpRiskRoutes";
import { wbwhiRouter } from "./server/routes/wbwhiRoutes";
import { regulationRouter } from "./server/routes/regulationRoutes";
import { startWbwhiWeatherScheduler } from "./server/services/wbwhi/weatherIngestionService";

dotenv.config();

async function startServer() {
  const app = express();
  const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 3000;
  const CUSTOM_DOMAIN = (process.env.CUSTOM_DOMAIN || "whu.apindonesia.co.id").trim().toLowerCase();

  // Trust Cloud Run / Cloud Load Balancer reverse proxy headers (X-Forwarded-Proto, X-Forwarded-Host, X-Forwarded-For)
  app.set("trust proxy", 1);
  app.disable("x-powered-by");

  // Security & HTTPS-aware headers (preserve iframe embed compatibility for preview)
  app.use((req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("Permissions-Policy", "geolocation=(self), camera=(self), microphone=()");

    const forwardedProto = String(req.headers["x-forwarded-proto"] || "").split(",")[0].trim().toLowerCase();
    const isHttps = req.secure || forwardedProto === "https";
    if (isHttps) {
      res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
    }

    // Origin / CORS validation supporting custom domain whu.apindonesia.co.id & deployment origin
    const origin = req.headers.origin;
    if (origin) {
      const configuredOrigins = (process.env.ALLOWED_ORIGINS || "")
        .split(",")
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean);
      const normalizedOrigin = origin.toLowerCase();
      const isAllowed =
        normalizedOrigin === `https://${CUSTOM_DOMAIN}` ||
        normalizedOrigin === `https://www.${CUSTOM_DOMAIN}` ||
        configuredOrigins.includes(normalizedOrigin) ||
        (process.env.APP_URL && normalizedOrigin === process.env.APP_URL.trim().toLowerCase()) ||
        (process.env.RENDER_EXTERNAL_URL &&
          normalizedOrigin === process.env.RENDER_EXTERNAL_URL.trim().toLowerCase()) ||
        (process.env.SPACE_HOST &&
          normalizedOrigin === `https://${process.env.SPACE_HOST.trim().toLowerCase()}`) ||
        /^https:\/\/[a-z0-9-]+\.[a-z0-9.-]+\.run\.app$/i.test(normalizedOrigin) ||
        /^https:\/\/[a-z0-9-]+\.onrender\.com$/i.test(normalizedOrigin) ||
        /^https:\/\/[a-z0-9-]+\.hf\.space$/i.test(normalizedOrigin) ||
        /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(normalizedOrigin);

      if (isAllowed) {
        res.setHeader("Access-Control-Allow-Origin", origin);
        res.setHeader("Vary", "Origin");
        res.setHeader("Access-Control-Allow-Credentials", "true");
        res.setHeader("Access-Control-Allow-Methods", "GET,POST,PUT,PATCH,DELETE,OPTIONS");
        res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Session-Token, X-Airport-Id");
      }
    }

    if (req.method === "OPTIONS") {
      return res.sendStatus(204);
    }

    next();
  });

  // Body parser for JSON payloads (higher limit strictly for Admin PDF upload endpoint)
  app.use("/api/regulations/process-pdf", express.json({ limit: "35mb" }));
  app.use(express.json({ limit: "10mb" }));

  // Global authentication session resolver
  app.use(authenticate);

  // Health check endpoint for Cloud Run, Load Balancer, and custom domain readiness probes
  app.get("/api/health", (req, res) => {
    const requestHost = (req.headers["x-forwarded-host"] || req.get("host") || "").toString();
    const forwardedProto = (req.headers["x-forwarded-proto"] || req.protocol || "http").toString();
    res.json({
      status: "ok",
      service: "WHU Operational System",
      organization: "PT Angkasa Pura Indonesia",
      unit: "Wildlife Hazard Unit (WHU)",
      location: "Soekarno-Hatta International Airport (CGK / WIII)",
      targetCustomDomain: CUSTOM_DOMAIN,
      activeHost: requestHost,
      protocol: forwardedProto,
      customDomainActive: requestHost.toLowerCase().split(":")[0] === CUSTOM_DOMAIN,
      timestamp: new Date().toISOString()
    });
  });

  // Authentication, User Management, Two-Person Approval, and Audit Log API
  app.use("/api/auth", authRouter);
  app.use("/api", authRouter);

  // WHMP Chapter II Risk Model, Matrix, Species & Zones API
  app.use("/api", whmpRouter);

  // WBWHI (Weather-Based Wildlife Hazard Intelligence) API
  app.use("/api/wbwhi", wbwhiRouter);

  // Pustaka Regulasi API (Search, Grounded Q&A, Admin PDF/OCR Extraction)
  app.use("/api/regulations", regulationRouter);

  // Current Weather & Bird Activity Conditions Endpoint for Airport WHMS (Authenticated)
  app.get(
    ["/api/weather", "/api/weather/:airportId"],
    requireAuth,
    requireAirportScope(),
    async (req: AuthenticatedRequest, res) => {
      try {
        const airportId = req.params.airportId || "WIII";
        const forceRefresh = req.query.refresh === "true" || req.query.refresh === "1";
        const weatherData = await getAirportWeather(airportId, forceRefresh);
        if (forceRefresh || weatherData.meta?.isStale) {
          res.setHeader("Cache-Control", "no-store");
        } else {
          res.setHeader("Cache-Control", "private, max-age=120");
        }
        res.json(weatherData);
      } catch (error: any) {
        console.error("Error in /api/weather endpoint:", error);
        res.status(500).json({
          errorCode: "WEATHER_FETCH_FAILED",
          error: "Gagal mengambil data cuaca bandara WIII",
          message: error?.message || "Internal server error"
        });
      }
    }
  );

  // Gemini AI Usage Quota Status for Current User
  app.get("/api/gemini/quota", requireAuth, (req: AuthenticatedRequest, res) => {
    res.json(getAiQuotaStatus(req.user!.id));
  });

  // Gemini Wildlife Hazard Trend Analysis API (Authenticated + Per-User Quota)
  app.post(
    "/api/gemini/analyze-trends",
    requireAuth,
    requireAirportScope(),
    checkAiQuotaMiddleware(),
    async (req: AuthenticatedRequest, res) => {
      const user = req.user!;
      try {
        const payload = req.body || {};
        const result = await analyzeHistoricalTrends(payload);
        securityDb.appendAuditLog({
          actorUserId: user.id,
          actorEmail: user.email,
          actorIp: req.ip || "unknown",
          userAgent: req.headers["user-agent"] || "unknown",
          action: "GEMINI_ANALYZE_TRENDS",
          entityType: "GeminiAPI",
          entityId: result.id || "trend-analysis",
          airportId: "WIII",
          afterValues: { modelUsed: result.modelUsed, overallRiskLevel: result.overallRiskLevel },
          result: "SUCCESS"
        });
        res.json(result);
      } catch (error: any) {
        console.error("Error in /api/gemini/analyze-trends:", error);
        securityDb.appendAuditLog({
          actorUserId: user.id,
          actorEmail: user.email,
          actorIp: req.ip || "unknown",
          userAgent: req.headers["user-agent"] || "unknown",
          action: "GEMINI_ANALYZE_TRENDS",
          entityType: "GeminiAPI",
          entityId: "trend-analysis",
          airportId: "WIII",
          result: "FAILED"
        });
        res.status(500).json({
          errorCode: "GEMINI_FAILED",
          error: "Gagal memproses analisis Gemini AI",
          message: error?.message || "Internal server error"
        });
      }
    }
  );

  // Gemini WHMS Document & PDF Intelligent Parser API (Authenticated + Per-User Quota)
  app.post(
    "/api/gemini/parse-monthly-pdf",
    requireAuth,
    requireAirportScope(),
    checkAiQuotaMiddleware(),
    async (req: AuthenticatedRequest, res) => {
      const user = req.user!;
      try {
        const { text, filename } = req.body || {};
        const result = await parseMonthlyPdfWithGemini({ text, filename });
        if (!result) {
          return res.status(404).json({
            errorCode: "NOT_FOUND",
            error: "AI parser tidak dapat mengekstrak data dari dokumen ini"
          });
        }
        securityDb.appendAuditLog({
          actorUserId: user.id,
          actorEmail: user.email,
          actorIp: req.ip || "unknown",
          userAgent: req.headers["user-agent"] || "unknown",
          action: "GEMINI_PARSE_MONTHLY_PDF",
          entityType: "GeminiAPI",
          entityId: String(filename || "monthly-pdf"),
          airportId: "WIII",
          result: "SUCCESS"
        });
        res.json(result);
      } catch (error: any) {
        console.error("Error in /api/gemini/parse-monthly-pdf:", error);
        res.status(500).json({
          errorCode: "GEMINI_FAILED",
          error: "Gagal memproses parsing dokumen AI",
          message: error?.message || "Internal server error"
        });
      }
    }
  );

  // Gemini WHMS Duty Roster Parser API (Authenticated + Per-User Quota)
  app.post(
    "/api/gemini/parse-duty-roster",
    requireAuth,
    requireAirportScope(),
    checkAiQuotaMiddleware(),
    async (req: AuthenticatedRequest, res) => {
      const user = req.user!;
      try {
        const { text, filename } = req.body || {};
        const result = await parseDutyRosterWithGemini({ text, filename });
        if (!result) {
          return res.status(404).json({
            errorCode: "NOT_FOUND",
            error: "AI parser tidak dapat mengekstrak roster dari dokumen ini"
          });
        }
        securityDb.appendAuditLog({
          actorUserId: user.id,
          actorEmail: user.email,
          actorIp: req.ip || "unknown",
          userAgent: req.headers["user-agent"] || "unknown",
          action: "GEMINI_PARSE_DUTY_ROSTER",
          entityType: "GeminiAPI",
          entityId: String(filename || "duty-roster"),
          airportId: "WIII",
          result: "SUCCESS"
        });
        res.json(result);
      } catch (error: any) {
        console.error("Error in /api/gemini/parse-duty-roster:", error);
        res.status(500).json({
          errorCode: "GEMINI_FAILED",
          error: "Gagal memproses parsing roster AI",
          message: error?.message || "Internal server error"
        });
      }
    }
  );

  // Gemini WHR (Wildlife Hazard Report) Structured Generator API
  app.post(
    "/api/gemini/generate-whr",
    requireAuth,
    requireAirportScope(),
    requireRole("SuperAdmin", "AirportAdmin", "DataReviewer", "WildlifeOfficer"),
    checkAiQuotaMiddleware(),
    async (req: AuthenticatedRequest, res) => {
      const user = req.user!;
      try {
        const { report, linkedWor } = req.body || {};
        if (!report || typeof report !== "object") {
          return res.status(400).json({
            errorCode: "VALIDATION_ERROR",
            error: "Payload laporan WHR wajib disertakan."
          });
        }
        const generated = await generateWhrReportWithGemini(report, linkedWor || null);
        securityDb.appendAuditLog({
          actorUserId: user.id,
          actorEmail: user.email,
          actorIp: req.ip || "unknown",
          userAgent: req.headers["user-agent"] || "unknown",
          action: "GEMINI_GENERATE_WHR",
          entityType: "WHRReport",
          entityId: String(report.reportNumber || report.id || "draft-whr"),
          airportId: "WIII",
          afterValues: { statusData: generated.statusData, modelUsed: generated.modelUsed },
          result: "SUCCESS"
        });
        res.json(generated);
      } catch (error: any) {
        console.error("Error in /api/gemini/generate-whr:", error);
        const statusCode = error instanceof AiServiceUnavailableError ? error.statusCode : 500;
        const errorCode = error instanceof AiServiceUnavailableError ? error.errorCode : "GEMINI_WHR_FAILED";
        res.status(statusCode).json({
          errorCode,
          error: "Gagal menyusun narasi WHR dengan AI",
          message: error?.message || "Internal server error"
        });
      }
    }
  );

  // Gemini WSR (Wildlife Strike Report) Investigation Generator API
  app.post(
    "/api/gemini/generate-wsr",
    requireAuth,
    requireAirportScope(),
    requireRole("SuperAdmin", "AirportAdmin", "DataReviewer", "WildlifeOfficer"),
    checkAiQuotaMiddleware(),
    async (req: AuthenticatedRequest, res) => {
      const user = req.user!;
      try {
        const { report, linkedWor, linkedWhr } = req.body || {};
        if (!report || typeof report !== "object") {
          return res.status(400).json({
            errorCode: "VALIDATION_ERROR",
            error: "Payload laporan WSR wajib disertakan."
          });
        }
        const generated = await generateWsrReportWithGemini(report, linkedWor || null, linkedWhr || null);
        securityDb.appendAuditLog({
          actorUserId: user.id,
          actorEmail: user.email,
          actorIp: req.ip || "unknown",
          userAgent: req.headers["user-agent"] || "unknown",
          action: "GEMINI_GENERATE_WSR",
          entityType: "WSRReport",
          entityId: String(report.reportNumber || report.id || "draft-wsr"),
          airportId: "WIII",
          afterValues: { statusData: generated.statusData, modelUsed: generated.modelUsed },
          result: "SUCCESS"
        });
        res.json(generated);
      } catch (error: any) {
        console.error("Error in /api/gemini/generate-wsr:", error);
        const statusCode = error instanceof AiServiceUnavailableError ? error.statusCode : 500;
        const errorCode = error instanceof AiServiceUnavailableError ? error.errorCode : "GEMINI_WSR_FAILED";
        res.status(statusCode).json({
          errorCode,
          error: "Gagal menyusun narasi investigasi WSR dengan AI",
          message: error?.message || "Internal server error"
        });
      }
    }
  );

  // Gemini WOR (Wildlife Observation Report) Formal Redaction API
  app.post(
    "/api/gemini/generate-wor",
    requireAuth,
    requireAirportScope(),
    requireRole("SuperAdmin", "AirportAdmin", "DataReviewer", "WildlifeOfficer"),
    checkAiQuotaMiddleware(),
    async (req: AuthenticatedRequest, res) => {
      const user = req.user!;
      try {
        const { report } = req.body || {};
        if (!report || typeof report !== "object") {
          return res.status(400).json({
            errorCode: "VALIDATION_ERROR",
            error: "Payload laporan WOR wajib disertakan."
          });
        }
        const generated = await generateWorNarrativeWithGemini(report);
        securityDb.appendAuditLog({
          actorUserId: user.id,
          actorEmail: user.email,
          actorIp: req.ip || "unknown",
          userAgent: req.headers["user-agent"] || "unknown",
          action: "GEMINI_GENERATE_WOR",
          entityType: "WORReport",
          entityId: String(report.reportNumber || report.id || "draft-wor"),
          airportId: "WIII",
          afterValues: { computedTotalPopulasi: generated.computedTotalPopulasi, modelUsed: generated.modelUsed },
          result: "SUCCESS"
        });
        res.json(generated);
      } catch (error: any) {
        console.error("Error in /api/gemini/generate-wor:", error);
        const statusCode = error instanceof AiServiceUnavailableError ? error.statusCode : 500;
        const errorCode = error instanceof AiServiceUnavailableError ? error.errorCode : "GEMINI_WOR_FAILED";
        res.status(statusCode).json({
          errorCode,
          error: "Gagal menyusun redaksi WOR dengan AI",
          message: error?.message || "Internal server error"
        });
      }
    }
  );

  // Ensure unmatched /api/* routes always return JSON instead of HTML or empty body
  app.all("/api/*", (req, res) => {
    res.status(404).json({
      errorCode: "ENDPOINT_NOT_FOUND",
      error: `Endpoint API tidak ditemukan: ${req.method} ${req.originalUrl}`
    });
  });

  // Vite middleware for development vs static serve for production
  if (process.env.NODE_ENV !== "production") {
    let resolvedVite: Awaited<ReturnType<typeof import("vite")["createServer"]>> | null = null;
    let viteInitError: unknown = null;

    const viteReadyPromise = import("vite")
      .then(({ createServer: createViteServer }) =>
        createViteServer({
          server: { middlewareMode: true, host: "0.0.0.0", port: PORT, hmr: false },
          appType: "spa",
        })
      )
      .then((vite) => {
        resolvedVite = vite;
        return vite;
      })
      .catch((err) => {
        viteInitError = err;
        console.error("Failed to initialize Vite dev middleware:", err);
        process.exit(1);
      });

    // In dev mode, intercept /sw.js so any previously installed browser Service Worker self-unregisters cleanly
    app.get("/sw.js", (_req, res) => {
      res.setHeader("Content-Type", "application/javascript; charset=utf-8");
      res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
      res.setHeader("Pragma", "no-cache");
      res.setHeader("Expires", "0");
      res.send(
        "self.addEventListener('install',()=>self.skipWaiting());self.addEventListener('activate',(e)=>{e.waitUntil(caches.keys().then((k)=>Promise.all(k.map((n)=>caches.delete(n)))).then(()=>self.registration.unregister()));});"
      );
    });

    // Ensure index.html is not cached by browser in dev
    app.use((req, res, next) => {
      if (req.path === "/" || req.path.endsWith(".html")) {
        res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
        res.setHeader("Pragma", "no-cache");
        res.setHeader("Expires", "0");
      }
      next();
    });

    app.use(async (req, res, next) => {
      if (resolvedVite) {
        return resolvedVite.middlewares(req, res, next);
      }
      if (viteInitError) {
        return next(viteInitError);
      }
      const vite = await viteReadyPromise;
      if (!vite) {
        return res.status(503).send("Vite dev middleware unavailable");
      }
      return vite.middlewares(req, res, next);
    });
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath, {
      setHeaders: (res, filePath) => {
        if (filePath.endsWith("index.html") || filePath.endsWith("sw.js") || filePath.endsWith("registerSW.js") || filePath.endsWith("manifest.webmanifest")) {
          res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
          res.setHeader("Pragma", "no-cache");
          res.setHeader("Expires", "0");
        } else if (filePath.includes("/assets/")) {
          // Hashed assets can safely cache for 1 year
          res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
        }
      }
    }));
    app.get("*", (_req, res) => {
      res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
      res.setHeader("Pragma", "no-cache");
      res.setHeader("Expires", "0");
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
    startWbwhiWeatherScheduler();
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});

