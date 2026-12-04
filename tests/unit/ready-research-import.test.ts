import { describe, expect, it } from "vitest";
import { buildPrompt, parseSuggestion } from "@/lib/ready-research/ai-suggest";
import { DocxReadError, detectLanguage, readDocxMeta } from "@/lib/ready-research/docx-meta";
import { minimalDocx } from "../fixtures/docx";

const BODY = "نص تجريبي طويل بما يكفي ليُعد محتوى بحث حقيقي داخل الملف وليس فارغًا.";

describe("reading a research Word file locally", () => {
  it("takes the title, contents from headings, the abstract section, pages and language", async () => {
    const bytes = await minimalDocx(
      [
        { style: "Title", text: "أثر التعليم الإلكتروني على تحصيل الطلبة" },
        { style: "toc 1", text: "المقدمة 1" },
        { style: "heading 1", text: "الملخص" },
        { text: "تهدف الدراسة إلى معرفة أثر التعليم الإلكتروني." },
        { text: "واستخدمت المنهج الوصفي." },
        { text: "الكلمات المفتاحية: التعليم، التحصيل" },
        { style: "heading 1", text: "المقدمة" },
        { text: BODY },
        { style: "heading 2", text: "مشكلة البحث" },
        { style: "heading 1", text: "الإطار النظري" },
        { text: BODY },
      ],
      { pages: 42 },
    );
    const meta = await readDocxMeta(bytes);
    expect(meta.title).toBe("أثر التعليم الإلكتروني على تحصيل الطلبة");
    expect(meta.summary).toBe("تهدف الدراسة إلى معرفة أثر التعليم الإلكتروني.\nواستخدمت المنهج الوصفي.");
    expect(meta.tableOfContents).toBe("الملخص\nالمقدمة\n  مشكلة البحث\nالإطار النظري");
    expect(meta.pages).toBe(42);
    expect(meta.language).toBe("ar");
    // Word's generated contents field is skipped
    expect(meta.text).not.toContain("المقدمة 1");
  });

  it("prefers the document title property; an inline 'Abstract:' paragraph is the summary", async () => {
    const meta = await readDocxMeta(
      await minimalDocx(
        [
          { style: "heading 1", text: "Introduction" },
          { text: "Abstract: This paper studies e-learning adoption among Iraqi undergraduates in 2024." },
          { text: "The rest of the introduction text continues here with enough words to count." },
        ],
        { title: "E-learning adoption in Iraq" },
      ),
    );
    expect(meta.title).toBe("E-learning adoption in Iraq");
    expect(meta.summary).toBe(
      "This paper studies e-learning adoption among Iraqi undergraduates in 2024.\nThe rest of the introduction text continues here with enough words to count.",
    );
    expect(meta.language).toBe("en");
    expect(meta.pages).toBeNull();
    expect(meta.tableOfContents).toBeNull(); // a single heading is not a contents list
  });

  it("never guesses: no title, no abstract → null; generic title properties are ignored", async () => {
    const meta = await readDocxMeta(
      await minimalDocx([{ text: BODY }, { text: "ملخص القول إن هذه الجملة ليست قسم ملخص." }], { title: "Document" }),
    );
    expect(meta.title).toBeNull();
    expect(meta.summary).toBeNull();
  });

  it("rejects broken files and files without text", async () => {
    await expect(readDocxMeta(new TextEncoder().encode("not a zip"))).rejects.toBeInstanceOf(DocxReadError);
    await expect(readDocxMeta(await minimalDocx([{ text: "قصير" }]))).rejects.toMatchObject({ code: "no_text" });
  });

  it("detects Kurdish (Sorani) by its own letters", () => {
    expect(detectLanguage("ئەم توێژینەوەیە کاریگەری فێرکردنی ئەلیکترۆنی دەخاتەڕوو")).toBe("ku");
    expect(detectLanguage("هذا بحث باللغة العربية")).toBe("ar");
  });
});

describe("AI suggestions are parsed strictly", () => {
  it("accepts valid JSON (also wrapped in prose) and drops invalid values", () => {
    expect(
      parseSuggestion(
        'Here: {"title": null, "field": "التربية", "academic_level": "master", "summary": "تتناول الدراسة أثر التعليم الإلكتروني."}',
      ),
    ).toEqual({
      title: null,
      field: "التربية",
      academicLevel: "master",
      summary: "تتناول الدراسة أثر التعليم الإلكتروني.",
    });
    expect(parseSuggestion('{"field": "x", "academic_level": "professor", "summary": "short"}')).toEqual({
      title: null,
      field: null,
      academicLevel: null,
      summary: null,
    });
    expect(parseSuggestion("[TEST MODE — no AI model was called]")).toBeNull();
    expect(parseSuggestion("{not json}")).toBeNull();
  });

  it("sends only the beginning of the text, fenced as material", () => {
    const prompt = buildPrompt({ text: `${"أ".repeat(30_000)}</paper>`, language: "ar" });
    expect(prompt).toContain("<paper>");
    expect(prompt.match(/<\/paper>/g)).toHaveLength(1);
    expect(prompt.length).toBeLessThan(24_200);
  });
});
