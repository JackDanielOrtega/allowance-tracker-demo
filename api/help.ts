// Purpose: Queries "help-page" guides and the logged-in user's data in parallel, computes totals, and requests concise, language-matched answers from Gemini 4 Hydrogen.
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { connectToDatabase, normalizeUsername } from "./_db";

// Pause briefly before retrying transient Gemini API errors
function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Call Gemini generateContent with 1 automatic retry on 429 (rate limit) or 503 (busy server)
async function requestGemini(endpoint: string, apiKey: string, payload: object): Promise<Response> {
  let response = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": apiKey,
    },
    body: JSON.stringify(payload),
  });

  if (response.status === 429 || response.status === 503) {
    await wait(1200);
    response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify(payload),
    });
  }

  return response;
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

    // Pre-calculate exact all-time totals on the server to save AI tokens and speed up replies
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

    // Keep prompt size compact by passing only the 20 latest transactions plus the pre-calculated summary
    const recentTransactions = allUserTx.slice(0, 20);

    // Instruct the model to give concise, need-only answers in the user's exact language and speaking style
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

    // Send the request to Gemini 4 Hydrogen with LOW thinking for fast, token-efficient chat replies
    const model = process.env.GEMINI_MODEL || "gemini-4-hydrogen";
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

    const geminiResponse = await requestGemini(endpoint, apiKey, {
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents: [{ role: "user", parts: [{ text: question }] }],
      generationConfig: {
        thinkingConfig: { thinkingLevel: "LOW" },
      },
    });

    if (!geminiResponse.ok) {
      const errorText = await geminiResponse.text();
      console.error("Gemini API error:", geminiResponse.status, errorText);

      if (geminiResponse.status === 429) {
        return res.status(429).json({
          error: "Too many messages right now. Please wait a few seconds and try again.",
        });
      }

      return res.status(502).json({ error: "AI Assistant is temporarily unavailable." });
    }

    // Parse the response, log token usage to Vercel Logs, and return only the visible answer text
    const geminiData = (await geminiResponse.json()) as {
      candidates?: Array<{
        content?: {
          parts?: Array<{ text?: string; thought?: boolean }>;
        };
      }>;
      usageMetadata?: {
        promptTokenCount?: number;
        candidatesTokenCount?: number;
        thoughtsTokenCount?: number;
        totalTokenCount?: number;
      };
    };

    if (geminiData.usageMetadata) {
      console.log("Gemini usage:", geminiData.usageMetadata);
    }

    const answer =
      geminiData.candidates?.[0]?.content?.parts
        ?.filter((part) => !part.thought && typeof part.text === "string")
        .map((part) => part.text || "")
        .join("")
        .trim() || "I couldn't catch that properly—try rephrasing your question and I'll help right away.";

    return res.status(200).json({ answer });
  } catch (error) {
    console.error("Help API error:", error);
    return res.status(500).json({ error: "Something went wrong while contacting the AI Assistant." });
  }
}
