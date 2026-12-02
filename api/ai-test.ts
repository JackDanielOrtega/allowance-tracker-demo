import type { IncomingMessage, ServerResponse } from "http";
import { MongoClient } from "mongodb";

interface VercelRequest extends IncomingMessage {
  body?: { prompt?: string };
}

interface VercelResponse extends ServerResponse {
  status: (code: number) => VercelResponse;
  json: (data: unknown) => void;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed. Use POST." });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  const mongoUri = process.env.MONGODB_URI;

  if (!apiKey) {
    return res.status(500).json({ error: "GEMINI_API_KEY is missing in .env.local" });
  }
  if (!mongoUri) {
    return res.status(500).json({ error: "MONGODB_URI is missing in .env.local" });
  }

  const prompt = typeof req.body?.prompt === "string" ? req.body.prompt.trim() : "";
  if (!prompt) {
    return res.status(400).json({ error: "Please enter a question to test." });
  }

  const client = new MongoClient(mongoUri);

  try {
    await client.connect();
    const db = client.db("allowance_tracker_demo");
    const docs = await db.collection("ai_test_data").find({}).toArray();

    const fullPrompt = [
      "You are testing a database connection for an Allowance Tracker app.",
      "Answer the user's question strictly using the MongoDB records below.",
      "If the records array is empty, state that the collection currently has no data.",
      "",
      `Database Records (${docs.length} items):`,
      JSON.stringify(docs, null, 2),
      "",
      `User Question: ${prompt}`,
    ].join("\n");

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: fullPrompt }] }],
        }),
      }
    );

    const data = await response.json();

    if (!response.ok) {
      const apiMessage = data?.error?.message || "Gemini API request failed.";
      return res.status(response.status).json({ error: apiMessage });
    }

    const reply =
      data?.candidates?.[0]?.content?.parts?.[0]?.text || "No text returned from Gemini.";

    return res.status(200).json({ reply, recordCount: docs.length });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unexpected server error.";
    return res.status(500).json({ error: message });
  } finally {
    await client.close();
  }
}