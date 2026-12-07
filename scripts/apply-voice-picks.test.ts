import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { callAudioHash } from "../src/lib/callAudio/hash";
import { applyVoicePicks } from "./lib/voice-picks.mjs";

const tempDirs: string[] = [];
function tempDir() { const path = mkdtempSync(join(tmpdir(), "naqah-picks-test-")); tempDirs.push(path); return path; }
afterEach(() => { for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true }); });

describe("applyVoicePicks", () => {
  it("copies the chosen take to the display-text hash and writes its voice to the manifest", () => {
    const base = tempDir();
    const sourceDir = join(base, "takes"); const audioDir = join(base, "audio");
    mkdirSync(sourceDir);
    const text = "مساء الخير يا أحمد";
    const lineKey = callAudioHash("naqah", "ar", text);
    writeFileSync(join(sourceDir, "take.m4a"), "audio bytes");
    const manifestFile = join(base, "manifest.json");
    const { manifest, changes } = applyVoicePicks({
      catalog: [{ lineKey, role: "naqah", locale: "ar", text, takes: [{ id: "take-2", voice: "coral", ok: true, file: "take.m4a" }] }],
      picks: { [lineKey]: "take-2" }, hashApi: { callAudioHash }, sourceDir, audioDir, manifest: { preserved: { role: "ahmed" } }, manifestFile,
    });
    expect(readFileSync(join(audioDir, `${lineKey}.m4a`), "utf8")).toBe("audio bytes");
    expect(manifest[lineKey]).toMatchObject({ role: "naqah", locale: "ar", text, voice: "coral", src: `/audio/call/${lineKey}.m4a` });
    expect(manifest.preserved).toEqual({ role: "ahmed" });
    expect(JSON.parse(readFileSync(manifestFile, "utf8"))).toEqual(manifest);
    expect(changes).toHaveLength(1);
  });

  it("rejects mismatched display-text keys and incomplete picks before copying", () => {
    const base = tempDir();
    const sourceDir = join(base, "takes"); const audioDir = join(base, "audio");
    mkdirSync(sourceDir);
    const lineKey = callAudioHash("naqah", "en", "Hello");
    const catalog = [{ lineKey, role: "naqah", locale: "en", text: "Different", takes: [{ id: "take-1", voice: "marin", ok: true, file: "take.m4a" }] }];
    expect(() => applyVoicePicks({ catalog, picks: { [lineKey]: "take-1" }, hashApi: { callAudioHash }, sourceDir, audioDir, manifest: {}, manifestFile: join(base, "manifest.json") })).toThrow(/does not match display text/u);
    expect(() => applyVoicePicks({ catalog: [{ ...catalog[0], lineKey: callAudioHash("naqah", "en", "Different") }], picks: {}, hashApi: { callAudioHash }, sourceDir, audioDir, manifest: {}, manifestFile: join(base, "manifest.json") })).toThrow(/No take selected/u);
  });
});
