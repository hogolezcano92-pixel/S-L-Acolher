import fs from "node:fs";
import path from "node:path";
import { createServer as createViteServer } from "vite";
import "dotenv/config";
import app from "./src/server/app.ts";

async function startServer() {
  const PORT = Number(process.env.PORT ?? 3000);

  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), "dist");
    app.use(expressStatic(distDir));
    app.get("*", (_req, res) => {
      const indexFile = path.join(distDir, "index.html");
      if (fs.existsSync(indexFile)) res.sendFile(indexFile);
      else res.status(404).send("Build not found.");
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`S&L Acolher server running on http://0.0.0.0:${PORT} (Supabase API)`);
  });
}

function expressStatic(directory: string) {
  // Lazy import avoids coupling the Vercel API function to local static serving.
  return (req: any, res: any, next: any) => {
    import("express").then(({ default: express }) => express.static(directory)(req, res, next)).catch(next);
  };
}

if (process.env.VERCEL !== "1") {
  startServer().catch((err) => {
    console.error("Failed to start S&L Acolher server:", err);
    process.exit(1);
  });
}

export default app;
