import cors from "cors";
import dotenv from "dotenv";
import express from "express";
import { generateTripPlan } from "./services/planner.js";

dotenv.config();

const app = express();
const port = Number(process.env.PORT || 5000);
const frontendOrigin = process.env.FRONTEND_ORIGIN || "http://localhost:5173";

app.use(
  cors({
    origin: frontendOrigin,
    credentials: true
  })
);
app.use(express.json({ limit: "1mb" }));

app.get("/api/health", (_request, response) => {
  response.json({
    status: "ok",
    service: "AI Powered Smart Trip Planner API",
    timestamp: new Date().toISOString()
  });
});

app.post("/api/plan", async (request, response, next) => {
  try {
    const plan = await generateTripPlan(request.body);
    response.json(plan);
  } catch (error) {
    next(error);
  }
});

app.use((error, _request, response, _next) => {
  const status = error.statusCode || 500;
  response.status(status).json({
    message: error.message || "Something went wrong while generating the trip plan.",
    details: process.env.NODE_ENV === "production" ? undefined : error.details
  });
});

app.listen(port, () => {
  console.log(`Smart Trip Planner API running on http://localhost:${port}`);
});
