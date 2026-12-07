import { copyFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export function applyVoicePicks({ catalog, picks, hashApi, sourceDir, audioDir, manifest, manifestFile }) {
  if (!catalog.length) throw new Error("The voice take catalog is empty");
  const knownKeys = new Set(catalog.map((line) => line.lineKey));
  for (const key of Object.keys(picks)) if (!knownKeys.has(key)) throw new Error(`Unknown line key: ${key}`);
  for (const line of catalog) {
    if (hashApi.callAudioHash(line.role, line.locale, line.text) !== line.lineKey) throw new Error(`Line key does not match display text: ${line.lineKey}`);
    if (!picks[line.lineKey]) throw new Error(`No take selected for line ${line.lineKey}`);
    const take = line.takes.find((candidate) => candidate.id === picks[line.lineKey] && candidate.ok);
    if (!take) throw new Error(`Invalid or unverified take ${picks[line.lineKey]} for line ${line.lineKey}`);
    const source = join(sourceDir, take.file);
    if (!existsSync(source)) throw new Error(`Take file is missing: ${source}`);
  }
  mkdirSync(audioDir, { recursive: true });
  const updatedManifest = { ...manifest };
  const changes = [];
  for (const line of catalog) {
    const take = line.takes.find((candidate) => candidate.id === picks[line.lineKey]);
    const source = join(sourceDir, take.file);
    const targetName = `${line.lineKey}.m4a`;
    const target = join(audioDir, targetName);
    copyFileSync(source, target);
    updatedManifest[line.lineKey] = {
      role: line.role,
      locale: line.locale,
      text: line.text,
      src: `/audio/call/${targetName}`,
      engine: "gpt-realtime-2.1",
      voice: take.voice,
    };
    changes.push({ lineKey: line.lineKey, takeId: take.id, target });
  }
  writeFileSync(manifestFile, `${JSON.stringify(updatedManifest, null, 2)}\n`);
  return { manifest: updatedManifest, changes };
}
