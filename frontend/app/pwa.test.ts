import { describe, expect, it } from "vitest";

import manifest from "./manifest";

describe("DayFlow PWA", () => {
  it("запускается через защищённый раздел, а не безусловную страницу входа", () => {
    const data = manifest();

    expect(data.id).toBe("/");
    expect(data.start_url).toBe("/my-day");
    expect(data.scope).toBe("/");
    expect(data.display).toBe("standalone");
  });
});
