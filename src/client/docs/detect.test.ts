import { describe, expect, it } from "vitest";
import { detectOutput } from "./detect";

describe("which output a task wants", () => {
  it("apps, websites and the rest", () => {
    expect(detectOutput("build a web app for habit tracking")).toBe("app");
    expect(detectOutput("bikin aplikasi kasir untuk warung")).toBe("app");
    expect(detectOutput("design a mobile app for gym members")).toBe("app");
    expect(detectOutput("Create a landing page for my app")).toBe("site");
    expect(detectOutput("buat website toko kue")).toBe("site");
    expect(detectOutput("Write a launch plan for my app")).toBe("text");
    expect(detectOutput("Make a pitch deck for investors")).toBe("slides");
  });
});
