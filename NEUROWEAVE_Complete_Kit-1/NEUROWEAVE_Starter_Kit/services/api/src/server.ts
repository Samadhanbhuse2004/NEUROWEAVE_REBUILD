import express from "express";
import cors from "cors";
import helmet from "helmet";

const app = express();
const port = Number(process.env.API_PORT ?? 4000);
app.use(helmet());
app.use(cors({ origin: process.env.APP_ORIGIN ?? "http://localhost:3000" }));
app.use(express.json({ limit: "1mb" }));

app.get("/api/v1/health", (_req, res) => {
  res.status(200).json({ service: "neuroweave-api", status: "ok", version: "0.1.0" });
});

app.get("/api/v1", (_req, res) => {
  res.status(200).json({ name: "NEUROWEAVE API", status: "scaffold", message: "Research APIs are not yet implemented." });
});

app.listen(port, () => {
  // eslint-disable-next-line no-console
  console.log(`NEUROWEAVE API listening on http://localhost:${port}`);
});
