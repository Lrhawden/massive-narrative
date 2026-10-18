import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { mediaChoiceGroups, mediaLabel } from "./mediaChoices";
import type { MediaRow } from "./media";

function row(patch: Partial<MediaRow> = {}): MediaRow {
  return { id: "one", event_id: "event", storage_path: "event/file.jpg", kind: "image", mime_type: null, width: null, height: null, duration_ms: null, file_size: null, caption: null, alt_text: null, created_at: "2026-10-18", ...patch };
}

describe("media choice rules", () => {
  test("names prefer ref then caption then alt text and never use kind as a name", () => {
    assert.equal(mediaLabel(row({ ref: "Gate I", caption: "Maw", alt_text: "Deployment" })), "Gate I");
    assert.equal(mediaLabel(row({ caption: "Maw", alt_text: "Deployment" })), "Maw");
    assert.equal(mediaLabel(row({ alt_text: "Deployment" })), "Deployment");
    assert.equal(mediaLabel(row({ kind: "video" })), "(unnamed)");
  });
  test("search matches ref, caption and alt text", () => {
    const rows = [row({ id: "ref", ref: "Maw" }), row({ id: "caption", caption: "Maw" }), row({ id: "alt", alt_text: "Maw" }), row({ id: "other", ref: "Gate" })];
    assert.deepEqual(mediaChoiceGroups(rows, " MAW ").flatMap((group) => group.items.map((item) => item.id)).sort(), ["alt", "caption", "ref"]);
  });
  test("all items remain reachable beyond eight", () => {
    const rows = Array.from({ length: 50 }, (_, index) => row({ id: String(index), ref: `Slot ${index}` }));
    assert.equal(mediaChoiceGroups(rows, "").flatMap((group) => group.items).length, 50);
    assert.equal(mediaChoiceGroups(rows, "Slot 49")[0]?.items[0]?.id, "49");
  });
  test("groups are video image audio with GIFs under image", () => {
    const groups = mediaChoiceGroups([row({ kind: "audio" }), row({ kind: "gif" }), row({ kind: "video" })], "");
    assert.deepEqual(groups.map((group) => group.kind), ["video", "image", "audio"]);
    assert.equal(groups[1]?.items[0]?.kind, "gif");
  });
  test("placeholders precede files within each group", () => {
    const groups = mediaChoiceGroups([row({ id: "file", ref: "A" }), row({ id: "empty", ref: "Z", storage_path: null }), row({ id: "pending", ref: "Y", pending_upload: true })], "");
    assert.deepEqual(groups[0]?.items.map((item) => item.id), ["pending", "empty", "file"]);
  });
});