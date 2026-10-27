import { expect, test } from "bun:test";
import { reconcileEditorDraft, acknowledgeEditorSave } from "./project-editor-draft";

test("a completed save and refetch retain typing made during the request", () => {
  const newer = { path: "index.html", content: "first second", baseline: "original" };
  const acknowledged = acknowledgeEditorSave(newer, { path: "index.html", content: "first" });
  expect(reconcileEditorDraft(acknowledged, "index.html", "first")).toEqual({
    path: "index.html", content: "first second", baseline: "first",
  });
});
test("a clean draft receives external file changes", () => {
  expect(reconcileEditorDraft({ path: "a.js", content: "old", baseline: "old" }, "a.js", "new").content).toBe("new");
});
test("saving the previous file cannot overwrite the selected file", () => {
  const current = { path: "b.js", content: "editing b", baseline: "b" };
  expect(acknowledgeEditorSave(current, { path: "a.js", content: "saved a" })).toBe(current);
});