import { expect, test } from "bun:test";
import { generationOutputUrl, isPrivateGenerationMedia } from "./generation-media";

test("a 35 MB gallery returns small references without dropping any pictures", () => {
  const image = "data:image/png;base64," + "A".repeat(2_400_000);
  const rows = Array.from({ length: 15 }, (_, i) => ({ id: `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`, output_url: image }));
  const result = rows.map(row => ({ ...row, output_url: generationOutputUrl(row.id, row.output_url) }));
  expect(JSON.stringify(rows).length).toBeGreaterThan(35_000_000);
  expect(JSON.stringify(result).length).toBeLessThan(4_000);
  expect(result).toHaveLength(15);
  expect(result.every(row => isPrivateGenerationMedia(row.output_url))).toBe(true);
});

test("external and missing outputs are unchanged", () => {
  expect(generationOutputUrl("id", "https://example.com/image.png")).toBe("https://example.com/image.png");
  expect(generationOutputUrl("id", null)).toBeNull();
});