import mongoose from "mongoose";
import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";

// Always load server/.env regardless of process cwd (root `npm run dev` vs `cd server`)
const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../.env") });

const MONGO_URI = process.env.MONGO_URI || "mongodb://localhost:27017/cozzymmo";

export async function connectDB(): Promise<void> {
  try {
    await mongoose.connect(MONGO_URI, {
      serverSelectionTimeoutMS: 5000,
    });
    console.log("✅ MongoDB connected:", mongoose.connection.host, "→", MONGO_URI.replace(/\/\/.*@/, "//***@"));
  } catch (error: any) {
    console.error("❌ MongoDB connection error:", error?.message ?? error);
    console.error("   URI:", MONGO_URI);
    console.error("   Tip: ensure Mongo is running and port 27017 is published, e.g.");
    console.error("   docker run -d --name cozzymmo-mongo -p 27017:27017 mongo:latest");
    process.exit(1);
  }
}

export default mongoose;

