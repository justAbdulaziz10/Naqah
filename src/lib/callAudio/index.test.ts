import { describe, expect, it } from "vitest";
import { callAudioHash, normalizeCallText } from "./hash";
import { lookupCallAudioIn, selectCallAudio, type CallAudioLine, type ManifestClip } from "./index";

describe("call audio catalog", () => {
  const line: CallAudioLine = { role: "naqah", locale: "en", text: "  How   is the water?  " };
  const hash = callAudioHash(line.role, line.locale, line.text);
  const clip: ManifestClip = {
    role: line.role,
    locale: line.locale,
    text: "How is the water?",
    src: `/audio/call/${hash}.m4a`,
  };
  const catalog = { [hash]: clip };

  it("normalizes Unicode form and whitespace before hashing", () => {
    expect(normalizeCallText("  How\t is the water? ")).toBe("How is the water?");
    expect(callAudioHash("naqah", "en", "café")).toBe(callAudioHash("naqah", "en", "cafe\u0301"));
    expect(callAudioHash("naqah", "en", "How is the water?")).toBe(hash);
  });

  it("looks up the matching locale, role, and normalized text", () => {
    expect(lookupCallAudioIn(catalog, line.role, line.locale, line.text)).toEqual(clip);
    expect(lookupCallAudioIn(catalog, "ahmed", line.locale, line.text)).toBeNull();
    expect(lookupCallAudioIn(catalog, line.role, "ar", line.text)).toBeNull();
  });

  it("selects speech synthesis when a generated clip is missing", () => {
    expect(selectCallAudio(line, catalog)).toEqual({ kind: "clip", clip });
    expect(selectCallAudio({ ...line, text: "An uncatalogued line" }, catalog)).toEqual({ kind: "speech" });
  });
});
