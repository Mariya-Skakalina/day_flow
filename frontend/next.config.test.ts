import { describe, expect, it } from "vitest";

import nextConfig from "./next.config";

describe("Next.js API proxy", () => {
  it("оставляет API явному route handler и не создаёт конфликтующий rewrite", async () => {
    expect(nextConfig.skipTrailingSlashRedirect).toBe(true);

    const rewrites = await nextConfig.rewrites!();
    expect(Array.isArray(rewrites)).toBe(true);
    const apiRewrite = (rewrites as Array<{ source: string; destination: string }>).find(
      (rewrite) => rewrite.source === "/api/:path*"
    );

    expect(apiRewrite).toBeUndefined();
  });

  it("разрешает клиентские dev-ресурсы только с настроенного LAN host", () => {
    expect(nextConfig.allowedDevOrigins).toEqual([process.env.DAYFLOW_LAN_HOST]);
  });

  it("не показывает служебный индикатор поверх мобильного интерфейса", () => {
    expect(nextConfig.devIndicators).toBe(false);
  });

  it("проксирует корень Django Admin без цикла редиректов", async () => {
    const rewrites = await nextConfig.rewrites!();
    const adminRewrite = (rewrites as Array<{ source: string; destination: string }>).find(
      (rewrite) => rewrite.source === "/admin/:path*"
    );

    expect(adminRewrite?.destination).toMatch(/\/admin\/:path\*\/$/);
  });
});
