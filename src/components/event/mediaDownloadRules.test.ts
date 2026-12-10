import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { downloadableMedia, matchFilesToPlaceholders, MEDIA_LINK_SECONDS, mediaDownloadFilename, needsBulkDownloadWarning, placeholderKeyForFilename } from "./mediaDownloadRules";
import type { MediaRow } from "./media";

function row(patch: Partial<MediaRow> = {}): MediaRow {
  return { id: "media-id", event_id: "event", ref: "cs-open-g", storage_path: "source/uuid.mp4", kind: "video", mime_type: null, width: null, height: null, duration_ms: null, file_size: null, caption: null, alt_text: null, created_at: "2026-10-18", ...patch };
}

describe("media download rules", () => {
  test("uses ref and real extension, not storage filename", () => {
    assert.equal(mediaDownloadFilename(row()), "cs-open-g.mp4");
    assert.equal(mediaDownloadFilename(row({ storage_path: "source/uuid.mov" })), "cs-open-g.mov");
  });
  test("null ref falls back to media id", () => {
    assert.equal(mediaDownloadFilename(row({ ref: null })), "media-id.mp4");
  });
  test("links last one hour", () => assert.equal(MEDIA_LINK_SECONDS, 3600));
  test("bulk includes only files, optionally selected", () => {
    const rows = [row(), row({ id: "empty", storage_path: null }), row({ id: "pending", pending_upload: true }), row({ id: "other" })];
    assert.deepEqual(downloadableMedia(rows).map((item) => item.id), ["media-id", "other"]);
    assert.deepEqual(downloadableMedia(rows, new Set(["media-id", "empty"])).map((item) => item.id), ["media-id"]);
  });
  test("warn only above twenty files", () => {
    assert.equal(needsBulkDownloadWarning(20), false);
    assert.equal(needsBulkDownloadWarning(21), true);
  });
  test("filename key drops extension and browser duplicate suffix", () => {
    assert.equal(placeholderKeyForFilename("Gate-Sealed.JPG"), "gate-sealed");
    assert.equal(placeholderKeyForFilename("cs-open-g (1).mp4"), "cs-open-g");
    assert.equal(placeholderKeyForFilename("no-extension"), "no-extension");
  });
  test("files pair with placeholders by ref, one file each", () => {
    const placeholders = [{ id: "a", ref: "gate-sealed" }, { id: "b", ref: "av:roth" }, { id: "c", ref: null }];
    const files = [{ name: "gate-sealed.jpg" }, { name: "av-roth.png" }, { name: "c.mp4" }, { name: "gate-sealed (1).jpg" }, { name: "holiday.jpg" }];
    const { matches, unmatched } = matchFilesToPlaceholders(placeholders, files);
    assert.deepEqual(matches.map((m) => [m.mediaId, m.file.name]), [["a", "gate-sealed.jpg"], ["b", "av-roth.png"], ["c", "c.mp4"]]);
    assert.deepEqual(unmatched.map((f) => f.name), ["gate-sealed (1).jpg", "holiday.jpg"]);
  });
});