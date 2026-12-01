import express from "express";
import cors from "cors";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import OpenAI from "openai";

const app = express();
app.set("trust proxy", 1);
app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } }));
// For production, replace this with your exact GitHub Pages origin.
app.use(cors({ origin: process.env.ALLOWED_ORIGIN || true }));
app.use(express.json({ limit: "30kb" }));
app.use("/api/", rateLimit({ windowMs: 60_000, limit: 20, standardHeaders: "draft-7", legacyHeaders: false }));

app.get("/", (_req, res) => res.json({ name: "KARTAR AI API", status: "online" }));
app.get("/health", (_req, res) => res.json({ ok: true }));

app.post("/api/chat", async (req, res) => {
  try {
    if (!process.env.OPENAI_API_KEY) {
      return res.status(503).json({ error: "The AI server is not configured yet. Add OPENAI_API_KEY in the server environment settings." });
    }
    const { messages, mode, instructions } = req.body || {};
    if (!Array.isArray(messages) || messages.length === 0 || messages.length > 12) {
      return res.status(400).json({ error: "Please send between 1 and 12 chat messages." });
    }
    const safeMessages = messages.map(m => {
      if (!m || !["user", "assistant"].includes(m.role) || typeof m.content !== "string") {
        throw new Error("Invalid message format.");
      }
      return { role: m.role, content: m.content.slice(0, 6000) };
    });
    if (safeMessages[safeMessages.length - 1].role !== "user") {
      return res.status(400).json({ error: "The last message must be from the user." });
    }

    const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
    const response = await client.responses.create({
      model: process.env.OPENAI_MODEL || "gpt-6.2-astra",
      instructions: `You are KARTAR AI, a friendly, capable personal assistant. ${String(instructions || "Answer helpfully and clearly.").slice(0, 500)} Mode: ${String(mode || "chat").slice(0, 30)}. Be accurate, clear, and honest about uncertainty.`,
      input: safeMessages,
      tools: [{ type: "web_search" }],
      max_output_tokens: 1200
    });
    res.json({ reply: response.output_text || "I couldn't generate a text response. Please try again." });
  } catch (error) {
    console.error("Chat request failed:", error?.message || error);
    const status = error?.status && Number.isInteger(error.status) ? error.status : 500;
    res.status(status >= 400 && status < 600 ? status : 500).json({
      error: status === 401 ? "The server API key was rejected. Check the OPENAI_API_KEY setting." :
             status === 429 ? "The AI service is busy or its usage limit was reached. Try again later." :
             "Something went wrong while generating a reply. Please try again."
    });
  }
});

const port = process.env.PORT || 10000;
app.listen(port, "0.0.0.0", () => console.log(`KARTAR AI backend listening on ${port}`));
