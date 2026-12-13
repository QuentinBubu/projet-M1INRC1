import express, { type ErrorRequestHandler, type Express } from "express";
import cors from "cors";
import healthRoutes from "./routes/health.routes.js";
import sondageRoutes, { HttpError } from "./routes/sondages.routes.js";

const handleError: ErrorRequestHandler = (error, _req, res, next) => {
  if (res.headersSent) {
    next(error);
    return;
  }
  if (error instanceof HttpError) {
    res.status(error.status).json({ erreur: error.message });
    return;
  }
  if (error.type === "entity.parse.failed") {
    res.status(400).json({ erreur: "Le corps de la requête doit être un JSON valide." });
    return;
  }
  if (error.type === "entity.too.large") {
    res.status(413).json({ erreur: "Le corps de la requête est trop volumineux." });
    return;
  }
  console.error(error);
  res.status(500).json({ erreur: "Une erreur est survenue. Réessayez plus tard." });
};

export function createApp(corsOrigin: string = "http://localhost:8080"): Express {
  const app = express();
  app.use(cors({ origin: corsOrigin }));
  app.use(express.json());

  app.get("/health", (_req, res) => {
    res.status(200).json({ status: "ok" });
  });
  app.use(healthRoutes);
  app.use("/sondages", sondageRoutes);
  app.use(handleError);

  return app;
}
