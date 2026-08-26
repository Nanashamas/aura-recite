import io
import os
import zipfile
import xml.etree.ElementTree as ET
import pymupdf as fitz
from PIL import Image, ImageDraw

from extractor import (
    extract_document_reference_text,
    extract_multi_image_reference_text,
    extract_text_from_pdf,
    extract_text_from_image,
    extract_text_from_docx,
    extract_text_from_txt_md,
    apply_word_soft_cap,
    MAX_PDF_PAGES,
    MAX_DOC_BYTES,
    MAX_PDF_BYTES,
    MAX_IMAGE_BYTES,
    MAX_COMBINED_IMAGES_BYTES,
    MAX_EXTRACTED_WORDS_SOFT_CAP,
)


def create_mock_docx(paragraphs: list) -> bytes:
    """Generates a valid .docx binary in memory without needing Word."""
    docx_buf = io.BytesIO()
    with zipfile.ZipFile(docx_buf, "w", zipfile.ZIP_DEFLATED) as zf:
        # [Content_Types].xml
        content_types = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>"""
        zf.writestr("[Content_Types].xml", content_types)

        # _rels/.rels
        rels = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>"""
        zf.writestr("_rels/.rels", rels)

        # word/document.xml
        p_xmls = []
        for p in paragraphs:
            p_xmls.append(f"""<w:p><w:r><w:t>{p}</w:t></w:r></w:p>""")
        
        doc_xml = f"""<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    {"".join(p_xmls)}
  </w:body>
</w:document>"""
        zf.writestr("word/document.xml", doc_xml)

    return docx_buf.getvalue()


def create_mock_pdf_with_marginalia_and_headers() -> bytes:
    doc = fitz.open()
    page = doc.new_page(width=600, height=800)

    # 1. Header (Top 5% height: y=20)
    page.insert_text(fitz.Point(50, 30), "CHAPTER 4: THE ART OF MEMORY", fontsize=10)

    # 2. Body text (Central area: y=120..400)
    body_text_1 = (
        "Memory is the treasury and guardian of all things. "
        "Through persistent practice and focused attention, "
        "one can internalize complex knowledge and recall it with ease."
    )
    page.insert_textbox(
        fitz.Rect(60, 100, 480, 250),
        body_text_1,
        fontsize=14
    )

    body_text_2 = (
        "The method of loci, also known as the memory palace technique, "
        "relies on spatial relationships to memorize facts and speeches."
    )
    page.insert_textbox(
        fitz.Rect(60, 260, 480, 400),
        body_text_2,
        fontsize=14
    )

    # 3. Side note / Marginalia (Far right margin: x=500..580, y=150)
    page.insert_textbox(
        fitz.Rect(495, 120, 580, 250),
        "Note: Cicero was a famous practitioner of this art in Rome.",
        fontsize=8
    )

    # 4. Footer & Page number (Bottom: y=770)
    page.insert_text(fitz.Point(280, 770), "Page 1 of 1", fontsize=9)

    pdf_bytes = doc.tobytes()
    doc.close()
    return pdf_bytes


def create_mock_image(text_lines: list) -> bytes:
    doc = fitz.open()
    page = doc.new_page(width=800, height=600)
    y_pos = 120
    for line in text_lines:
        page.insert_text(fitz.Point(60, y_pos), line, fontsize=18)
        y_pos += 40
    pix = page.get_pixmap(dpi=150)
    img_bytes = pix.tobytes("png")
    doc.close()
    return img_bytes


def run_tests():
    print("=========================================================")
    print("  RUNNING DOCUMENT EXTRACTION PIPELINE TEST SUITE (V2)  ")
    print("=========================================================")

    # TEST 1: DOCX File Extraction
    print("\n--- TEST 1: DOCX File Extraction ---")
    docx_paragraphs = [
        "In cognitive psychology, active recall is a principle of efficient learning.",
        "It proposes that memory is strengthened when recall is practiced repeatedly.",
        "Testing oneself produces stronger retention than passive reviewing."
    ]
    docx_bytes = create_mock_docx(docx_paragraphs)
    extracted_docx, docx_pages = extract_document_reference_text(docx_bytes, "lecture_notes.docx")
    print(f"Extracted DOCX ({docx_pages} page):\n{extracted_docx}\n")
    assert "active recall" in extracted_docx, "DOCX extraction failed to find 'active recall'"
    assert "strengthened" in extracted_docx, "DOCX extraction failed to find 'strengthened'"
    print("[PASS] TEST 1: DOCX extraction verified successfully!")

    # TEST 2: TXT and MD File Extraction
    print("\n--- TEST 2: TXT and Markdown File Extraction ---")
    md_content = """# Study Notes
Here is the key summary for the upcoming recitation exam.
Spaced repetition helps counteract the forgetting curve over time.
Students who practice daily show 80% higher accuracy."""
    md_bytes = md_content.encode("utf-8")
    extracted_md, md_pages = extract_document_reference_text(md_bytes, "summary.md")
    print(f"Extracted Markdown ({md_pages} page):\n{extracted_md}\n")
    assert "Spaced repetition" in extracted_md, "MD extraction failed"
    print("[PASS] TEST 2: TXT & MD extraction verified successfully!")

    # TEST 3: PDF Extraction with Marginalia & Header Filtering
    print("\n--- TEST 3: PDF Extraction with Filtering ---")
    pdf_bytes = create_mock_pdf_with_marginalia_and_headers()
    extracted_pdf, pdf_pages = extract_document_reference_text(pdf_bytes, "ancient_memory.pdf")
    print(f"Extracted PDF ({pdf_pages} pages):\n{extracted_pdf}\n")
    assert "Memory is the treasury" in extracted_pdf, "Main body 1 missing"
    assert "method of loci" in extracted_pdf, "Main body 2 missing"
    assert "CHAPTER 4" not in extracted_pdf, "Header was NOT filtered"
    assert "Page 1 of 1" not in extracted_pdf, "Page number was NOT filtered"
    print("[PASS] TEST 3: PDF extraction and header/footer filtering verified!")

    # TEST 4: 2-Image Ordered Extraction & Merging
    print("\n--- TEST 4: 2-Image Ordered Extraction & Merging ---")
    img1_bytes = create_mock_image([
        "Page one starts with the foundational principles of physics.",
        "Energy cannot be created or destroyed only transformed."
    ])
    img2_bytes = create_mock_image([
        "Page two continues with thermodynamics and entropy.",
        "In a closed system entropy always tends to increase."
    ])
    
    extracted_multi, pages_multi, word_count = extract_multi_image_reference_text([
        (img1_bytes, "page_1.png"),
        (img2_bytes, "page_2.png"),
    ])
    print(f"Extracted Combined 2-Page Text ({pages_multi} pages, {word_count} words):\n{extracted_multi}\n")
    assert "foundational principles" in extracted_multi or "physics" in extracted_multi.lower(), "Page 1 missing"
    assert "thermodynamics" in extracted_multi or "entropy" in extracted_multi.lower(), "Page 2 missing"
    print("[PASS] TEST 4: 2-Image ordered extraction & concatenation verified!")

    # TEST 5: Soft-cap enforcement (1,500 words)
    print("\n--- TEST 5: 1,500-Word Soft Cap Enforcement ---")
    long_text = "word " * 2000
    capped, count, truncated = apply_word_soft_cap(long_text, 1500)
    assert len(capped.split()) == 1500, f"Expected 1500 words, got {len(capped.split())}"
    assert truncated is True, "Expected truncation flag to be True"
    print(f"[PASS] TEST 5: Successfully capped 2000-word text to {len(capped.split())} words!")

    # TEST 6: Page & File Size Limits
    print("\n--- TEST 6: Limits Validation ---")
    # 3-page PDF should fail
    doc_3p = fitz.open()
    for i in range(3):
        p = doc_3p.new_page(width=600, height=800)
        p.insert_text(fitz.Point(100, 200), f"Page content {i+1} of the document.")
    pdf_3p_bytes = doc_3p.tobytes()
    doc_3p.close()

    try:
        extract_document_reference_text(pdf_3p_bytes, "oversized.pdf")
        assert False, "Should have rejected 3-page PDF"
    except ValueError as e:
        print(f"Correctly rejected 3-page PDF: {e}")

    # > 2 images in multi-upload should fail
    try:
        extract_multi_image_reference_text([
            (img1_bytes, "1.png"),
            (img2_bytes, "2.png"),
            (img1_bytes, "3.png"),
        ])
        assert False, "Should have rejected 3 images in multi-image endpoint"
    except ValueError as e:
        print(f"Correctly rejected 3-image upload: {e}")

    print("[PASS] TEST 6: All limits verified successfully!")

    print("\n=========================================================")
    print("      ALL BACKEND EXTRACTION V2 TESTS PASSED (100%)      ")
    print("=========================================================")


if __name__ == "__main__":
    run_tests()
