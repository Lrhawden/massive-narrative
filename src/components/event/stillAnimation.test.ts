import { describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  cameraAt,
  clipFileName,
  coverRect,
  ease,
  outputSize,
  pickRecorderType,
  seeded,
} from "./stillAnimation";

describe("animate still rules", () => {
  test("easing starts and ends at rest", () => {
    assert.equal(ease(0), 0);
    assert.equal(ease(1), 1);
    assert.equal(ease(0.5), 0.5);
    assert.equal(ease(-1), 0);
    assert.equal(ease(2), 1);
  });

  test("push zooms in, pull zooms out, pans cross the frame", () => {
    assert.equal(cameraAt("push", 0).zoom, 1);
    assert.equal(cameraAt("push", 1).zoom, 1.2);
    assert.equal(cameraAt("pull", 0).zoom, 1.2);
    assert.equal(cameraAt("pull", 1).zoom, 1);
    assert.equal(cameraAt("pan-left", 0).panX, 1);
    assert.equal(cameraAt("pan-left", 1).panX, -1);
    assert.equal(cameraAt("pan-right", 1).panX, 1);
    assert.equal(cameraAt("rise", 1).panY, -1);
  });

  test("the image always covers the frame with no black edges", () => {
    for (const motion of ["push", "pull", "pan-left", "pan-right", "rise", "still"] as const) {
      for (const p of [0, 0.3, 0.7, 1]) {
        for (const [iw, ih] of [
          [1920, 1080],
          [800, 1200],
          [500, 500],
        ] as const) {
          const r = coverRect(iw, ih, 1280, 720, cameraAt(motion, p));
          assert.ok(r.x <= 0.0001 && r.y <= 0.0001, `${motion} ${p} starts inside`);
          assert.ok(
            r.x + r.w >= 1279.999 && r.y + r.h >= 719.999,
            `${motion} ${p} reaches the far edge`,
          );
        }
      }
    }
  });

  test("pan left shows the right edge first and the left edge last", () => {
    const first = coverRect(1920, 1080, 1280, 720, cameraAt("pan-left", 0));
    const last = coverRect(1920, 1080, 1280, 720, cameraAt("pan-left", 1));
    assert.ok(Math.abs(first.x + first.w - 1280) < 0.001);
    assert.equal(last.x, -0);
  });

  test("clip size keeps the image shape, caps the long edge and stays even", () => {
    assert.deepEqual(outputSize(4000, 3000), { width: 1280, height: 960 });
    assert.deepEqual(outputSize(1080, 1920), { width: 720, height: 1280 });
    assert.deepEqual(outputSize(641, 359), { width: 642, height: 360 });
    const odd = outputSize(3001, 1999);
    assert.equal(odd.width % 2, 0);
    assert.equal(odd.height % 2, 0);
  });

  test("recorder prefers MP4 and falls back to WebM", () => {
    assert.deepEqual(
      pickRecorderType(() => true),
      {
        recorderType: "video/mp4;codecs=avc1.42E01E",
        fileType: "video/mp4",
        extension: "mp4",
      },
    );
    assert.deepEqual(
      pickRecorderType((type) => type.startsWith("video/webm")),
      {
        recorderType: "video/webm;codecs=vp9",
        fileType: "video/webm",
        extension: "webm",
      },
    );
    assert.equal(
      pickRecorderType(() => false),
      null,
    );
  });

  test("clip names come from the source label", () => {
    assert.equal(clipFileName("Gate I — The Maw.JPG", "mp4"), "gate-i-the-maw-animated.mp4");
    assert.equal(clipFileName("(unnamed)", "webm"), "unnamed-animated.webm");
    assert.equal(clipFileName("!!!", "mp4"), "still-animated.mp4");
  });

  test("seeded randomness repeats so preview matches the recording", () => {
    const a = seeded(5);
    const b = seeded(5);
    const first = [a(), a(), a()];
    assert.deepEqual(first, [b(), b(), b()]);
    assert.ok(first.every((n) => n >= 0 && n < 1));
  });
});
