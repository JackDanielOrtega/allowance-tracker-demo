// Purpose: Queries "help-page" guides and user data in parallel, uses gemini-3.5-flash-lite for fast replies, and falls back to gemini-4-hydrogen on errors.
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { connectToDatabase, normalizeUsername } from "./_db";

// Extract visible answer text from a Gemini generateContent response
function extractAnswer(geminiData: {
  candidates?: Array<{
    finishReason?: string;
    content?: { parts?: Array<{ text?: string; thought?: boolean }> };
  }>;
}): string {
  return (
    geminiData.candidates?.[0]?.content?.parts
      ?.filter((part) => !part.thought && typeof part.text === "string")
      .map((part) => part.text || "")
      .join("")
      .trim() || ""
  );
}

// Call a specific Gemini model with its optimal thinking level
async function callGeminiModel(
  model: string,
  thinkingLevel: "MINIMAL" | "LOW",
  apiKey: string,
  systemPrompt: string,
  question: string
) {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": apiKey,
    },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents: [{ role: "user", parts: [{ text: question }] }],
      generationConfig: {
        thinkingConfig: { thinkingLevel },
      },
    }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    console.error(`Gemini API error (${model}):`, response.status, errorText);
    return { ok: false as const, status: response.status, answer: "" };
  }

  const data = await response.json();
  if (data.usageMetadata) {
    console.log(`Gemini usage (${model}):`, data.usageMetadata);
  }

  const answer = extractAnswer(data);
  if (!answer) {
    console.warn(`Empty Gemini answer (${model}), finishReason:`, data.candidates?.[0]?.finishReason);
  }

  return { ok: true as const, status: 200, answer };
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  // Restrict this endpoint to POST requests
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed." });
  }

  try {
    // Parse the user's question and normalized username from the request body
    const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body || {};
    const question = typeof body.question === "string" ? body.question.trim() : "";
    const username = normalizeUsername(body.username);

    if (!question) {
      return res.status(400).json({ error: "Please enter a question." });
    }

    if (!username) {
      return res.status(401).json({ error: "Valid user session is required." });
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return res.status(500).json({ error: "Missing GEMINI_API_KEY environment variable." });
    }

    const { db } = await connectToDatabase();

    // Run all 3 MongoDB queries in parallel to minimize latency
    const [helpDocs, currentUser, allUserTx] = await Promise.all([
      db.collection("help-page").find({}, { projection: { _id: 0 } }).limit(20).toArray(),
      db.collection("users").findOne({ username }, { projection: { _id: 0, username: 1 } }),
      db.collection("transactions")
        .find({ username }, { projection: { _id: 0, username: 0 } })
        .sort({ date: -1, _id: -1 })
        .toArray(),
    ]);

    if (!currentUser) {
      return res.status(404).json({ error: "User account not found." });
    }

    // Pre-calculate exact all-time totals on the server
    let totalAllowance = 0;
    let totalExpenses = 0;
    for (const tx of allUserTx) {
      const amt = Number(tx.amount) || 0;
      if (tx.type === "income") {
        totalAllowance += amt;
      } else {
        totalExpenses += amt;
      }
    }

    const summary = {
      availableBalance: totalAllowance - totalExpenses,
      totalAllowance,
      totalExpenses,
      transactionCount: allUserTx.length,
    };

    const recentTransactions = allUserTx.slice(0, 20);

    // Instruct the model to give brief, need-only answers in the user's language and style
    const systemPrompt = [
      "You are the built-in AI Assistant for Allowance Tracker.",
      "Answer ONLY what the user specifically asked—do not add unrequested details, extra tips, filler, or long explanations.",
      "Keep every reply brief and direct: 1-2 short sentences (or up to 3 brief steps for how-to questions), unless the user explicitly asks for more detail.",
      "Always respond in the exact same language as the user's message (English, Tagalog, Hiligaynon, Bisaya, Spanish, or any other language).",
      "Match the user's tone and speaking style (formal, casual, playful, or slang like gangsta), while staying friendly and safe (no profanity or slurs).",
      "Prioritize the App Guides and this logged-in user's summary and recent transactions below, and still answer general greetings or budgeting questions briefly.",
      "Use Philippine Peso (₱) for amounts. Never reveal internal database IDs, passwords, or other users.",
      "",
      "=== APP GUIDES (help-page) ===",
      JSON.stringify(helpDocs),
      "",
      "=== LOGGED-IN USER ===",
      JSON.stringify({ username: currentUser.username, summary }),
      "",
      "=== RECENT TRANSACTIONS (up to 20 latest) ===",
      JSON.stringify(recentTransactions),
    ].join("\n");

    // Try primary lightweight model first, then fall back to gemini-4-hydrogen if needed
    const primaryModel = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
    const fallbackModel = "gemini-4-hydrogen";

    const primaryThinking = primaryModel.includes("flash-lite") ? "MINIMAL" : "LOW";
    let result = await callGeminiModel(primaryModel, primaryThinking, apiKey, systemPrompt, question);

    if ((!result.ok || !result.answer) && primaryModel !== fallbackModel) {
      result = await callGeminiModel(fallbackModel, "LOW", apiKey, systemPrompt, question);
    }

    if (!result.ok) {
      if (result.status === 429) {
        return res.status(429).json({
          error: "Too many messages right now. Please wait a few seconds and try again.",
        });
      }
      return res.status(502).json({ error: "AI Assistant is temporarily unavailable." });
    }

    const answer =
      result.answer ||
      "I couldn't catch that properly—try rephrasing your question and I'll help right away.";

    return res.status(200).json({ answer });
  } catch (error) {
    console.error("Help API error:", error);
    return res.status(500).json({ error: "Something went wrong while contacting the AI Assistant." });
  }
}