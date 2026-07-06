import { config } from "dotenv";

// Next.js .env.local'ı otomatik yükler; Vitest yüklemez — burada elle yapıyoruz.
config({ path: ".env.local" });
config({ path: ".env" });
