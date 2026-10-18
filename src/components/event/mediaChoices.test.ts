/// <reference types="bun" />
import { describe, expect, test } from "bun:test";
import { mediaChoiceGroups, mediaLabel } from "./mediaChoices";
import type { MediaRow } from "./media";

function row(patch: Partial<MediaRow> = {}): MediaRow {
  return { id: "one", event_id: "event", storage_path: "event/file.jpg", kind: "image", mime_type: null, width: null, height: null, duration_ms: null, file_size: null, caption: null, alt_text: null, created_at: "2026-10-18", ...patch };
}

describe("media choice rules", () => {
  test("names prefer ref then caption then alt text and never use kind as a name", () => {
    expect(mediaLabel(row({ ref: "Gate I", caption: "Maw", alt_text: "Deployment" }))).toBe("Gate I");
    expect(mediaLabel(row({ caption: "Maw", alt_text: "Deployment" }))).toBe("Maw");
    expect(mediaLabel(row({ alt_text: "Deployment" }))).toBe("Deployment");
    expect(mediaLabel(row({ kind: "video" }))).toBe("(unnamed)");
  });
  test("search matches ref, caption and alt text", () => {
    const rows = [row({ id: "ref", ref: "Maw" }), row({ id: "caption", caption: "Maw" }), row({ id: "alt", alt_text: "Maw" }), row({ id: "other", ref: "Gate" })];
    expect(mediaChoiceGroups(rows, " MAW ").flatMap((group) => group.items.map((item) => item.id)).sort()).toEqual(["alt", "caption", "ref"]);
  });
  test("all items remain reachable beyond eight", () => {
    const rows = Array.from({ length: 50 }, (_, index) => row({ id: String(index), ref: `Slot ${index}` }));
    expect(mediaChoiceGroups(rows, "").flatMap((group) => group.items)).toHaveLength(50);
    expect(mediaChoiceGroups(rows, "Slot 49")[0]?.items[0]?.id).toBe("49");
  });
  test("groups are video image audio with GIFs under image", () => {
    const groups = mediaChoiceGroups([row({ kind: "audio" }), row({ kind: "gif" }), row({ kind: "video" })], "");
    expect(groups.map((group) => group.kind)).toEqual(["video", "image", "audio"]);
    expect(groups[1]?.items[0]?.kind).toBe("gif");
  });
  test("placeholders precede files within each group", () => {
    const groups = mediaChoiceGroups([row({ id: "file", ref: "A" }), row({ id: "empty", ref: "Z", storage_path: null }), row({ id: "pending", ref: "Y", pending_upload: true })], "");
    expect(groups[0]?.items.map((item) => item.id)).toEqual(["pending", "empty", "file"]);
  });
});