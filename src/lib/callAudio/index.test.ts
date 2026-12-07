import { describe, expect, it } from "vitest";
import { callAudioHash, normalizeCallText } from "./hash";
import { lookupCallAudio, lookupCallAudioIn, selectCallAudio, type CallAudioLine, type ManifestClip } from "./index";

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

  it("has clips for the Lab report greeting, first question, replies, and read-back in both locales", async () => {
    const lines: CallAudioLine[] = [
      { role: "naqah", locale: "ar", text: "هلا أحمد، معك مساعد ناقة الآلي لتقرير العزبة." },
      { role: "naqah", locale: "ar", text: "كيف الحلال اليوم؟" },
      { role: "ahmed", locale: "ar", text: "كلها بخير" },
      { role: "ahmed", locale: "ar", text: "فيه وحدة تحتاج متابعة" },
      { role: "ahmed", locale: "ar", text: "ما أدري" },
      { role: "naqah", locale: "ar", text: "هذا ملخص التحديث: الحلال كله بخير، عدد الحلال: ما أدري، العلف: كافٍ، الماء: كافٍ، الشبك والسياج: سليم، المستلزمات البيطرية: كافٍ، هل حلبت النوق اليوم؟ وكم تقريباً، قلت: كل شيء تمام، هل زار العزبة أحد غريب، قلت: كل شيء تمام، المهمة: انقل وضحة للحظيرة المظللة وراقب أكلها: إيه، خلصت. أحفظه، ولا تبي تعدل شي؟" },
      { role: "naqah", locale: "en", text: "Hello Ahmed, this is NAQAH’s automated assistant for the ranch report." },
      { role: "naqah", locale: "en", text: "How are the camels today?" },
      { role: "ahmed", locale: "en", text: "All are well" },
      { role: "ahmed", locale: "en", text: "One needs attention" },
      { role: "ahmed", locale: "en", text: "I don’t know" },
      { role: "naqah", locale: "en", text: "Here’s the summary: All camels appear well; Camel count: I don’t know; Feed: Plenty; Water: Plenty; Fences: Intact; Vet supplies: Plenty; Were the camels milked today? Roughly how much: All good; Did any visitors come to the ranch: All good; Task: Move Wadha to the shaded pen and watch her eating: Yes, completed. Shall I save it, or would you like to correct something?" },
    ];

    for (const item of lines) expect(await lookupCallAudio(item.role, item.locale, item.text), item.text).not.toBeNull();
  });
});
