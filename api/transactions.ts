// Purpose: Handles user-scoped CRUD (GET, POST, PUT, DELETE) on the MongoDB "transactions" collection.
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { ObjectId } from "mongodb";
import { connectToDatabase } from "./_db";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  try {
    const { db } = await connectToDatabase();
    const transactions = db.collection("transactions");
    const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body || {};

    // READ: Fetch all transactions belonging strictly to the logged-in userId
    if (req.method === "GET") {
      const userId = typeof req.query.userId === "string" ? req.query.userId.trim() : "";
      if (!userId) {
        return res.status(400).json({ error: "userId is required." });
      }

      const docs = await transactions
        .find({ userId })
        .sort({ date: -1, _id: -1 })
        .toArray();

      const items = docs.map((doc) => ({
        id: doc._id.toString(),
        userId: doc.userId,
        type: doc.type,
        amount: doc.amount,
        date: doc.date,
        description: doc.description,
        category: doc.category,
      }));

      return res.status(200).json({ transactions: items });
    }

    // CREATE: Save a new expense or income record scoped to userId
    if (req.method === "POST") {
      const userId = typeof body.userId === "string" ? body.userId.trim() : "";
      const type = body.type === "income" ? "income" : body.type === "expense" ? "expense" : "";
      const amount = Number(body.amount);
      const date = typeof body.date === "string" ? body.date.trim() : "";
      const description = typeof body.description === "string" ? body.description.trim() : "";
      const category = typeof body.category === "string" ? body.category.trim() : "";

      if (!userId || !type || !Number.isFinite(amount) || amount <= 0 || !date || !description || !category) {
        return res.status(400).json({ error: "All transaction fields are required." });
      }

      const newDoc = { userId, type, amount, date, description, category };
      const result = await transactions.insertOne(newDoc);

      return res.status(201).json({
        transaction: { id: result.insertedId.toString(), ...newDoc },
      });
    }

    // UPDATE: Edit an existing transaction only if it matches both id and userId
    if (req.method === "PUT") {
      const id = typeof body.id === "string" ? body.id.trim() : "";
      const userId = typeof body.userId === "string" ? body.userId.trim() : "";
      const type = body.type === "income" ? "income" : body.type === "expense" ? "expense" : "";
      const amount = Number(body.amount);
      const date = typeof body.date === "string" ? body.date.trim() : "";
      const description = typeof body.description === "string" ? body.description.trim() : "";
      const category = typeof body.category === "string" ? body.category.trim() : "";

      if (!id || !ObjectId.isValid(id) || !userId) {
        return res.status(400).json({ error: "Valid transaction id and userId are required." });
      }

      if (!type || !Number.isFinite(amount) || amount <= 0 || !date || !description || !category) {
        return res.status(400).json({ error: "All transaction fields are required." });
      }

      const updatedFields = { type, amount, date, description, category };
      const result = await transactions.updateOne(
        { _id: new ObjectId(id), userId },
        { $set: updatedFields }
      );

      if (result.matchedCount === 0) {
        return res.status(404).json({ error: "Transaction not found." });
      }

      return res.status(200).json({
        transaction: { id, userId, ...updatedFields },
      });
    }

    // DELETE: Remove a transaction only if it matches both id and userId
    if (req.method === "DELETE") {
      const id =
        (typeof req.query.id === "string" ? req.query.id.trim() : "") ||
        (typeof body.id === "string" ? body.id.trim() : "");
      const userId =
        (typeof req.query.userId === "string" ? req.query.userId.trim() : "") ||
        (typeof body.userId === "string" ? body.userId.trim() : "");

      if (!id || !ObjectId.isValid(id) || !userId) {
        return res.status(400).json({ error: "Valid transaction id and userId are required." });
      }

      const result = await transactions.deleteOne({ _id: new ObjectId(id), userId });
      if (result.deletedCount === 0) {
        return res.status(404).json({ error: "Transaction not found." });
      }

      return res.status(200).json({ deletedId: id });
    }

    return res.status(405).json({ error: "Method not allowed." });
  } catch (error) {
    console.error("Transactions API error:", error);
    return res.status(500).json({ error: "Failed to process transaction request." });
  }
}
