export type EditorDraft = { path: string | null; content: string; baseline: string };

/** Refresh clean files, but never replace unsaved typing with a server snapshot. */
export function reconcileEditorDraft(current: EditorDraft, path: string | null, content: string): EditorDraft {
  if (current.path !== path || current.content === current.baseline) {
    return { path, content, baseline: content };
  }
  return current;
}

export function acknowledgeEditorSave(current: EditorDraft, saved: { path: string; content: string }): EditorDraft {
  return current.path === saved.path ? { ...current, baseline: saved.content } : current;
}