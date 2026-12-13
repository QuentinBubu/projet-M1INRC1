import { Router } from "express";
import { checkDatabaseConnection } from "../config/db.js";

const router = Router();

router.get("/ready", async (_req, res) => {
  try {
    await checkDatabaseConnection();
    res.status(200).json({ status: "ok", db: "connected" });
  } catch {
    res.status(503).json({ status: "degraded", db: "unreachable" });
  }
});

export default router;
