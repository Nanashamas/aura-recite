import os
import io
import pymupdf as fitz
from PIL import Image, ImageDraw, ImageFont
from extractor import (
    extract_document_reference_text,
    extract_text_from_pdf,
    extract_text_from_image,
)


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


def create_3_page_pdf() -> bytes:
    doc = fitz.open()
    for i in range(3):
        p = doc.new_page(width=600, height=800)
        p.insert_text(fitz.Point(100, 200), f"This is page content for page number {i+1}.")
    pdf_bytes = doc.tobytes()
    doc.close()
    return pdf_bytes


def create_mock_image_text() -> bytes:
    img = Image.new("RGB", (800, 600), color=(255, 255, 255))
    draw = ImageDraw.Draw(img)

    # Header (top edge)
    draw.text((50, 15), "DOCUMENT HEADER - CONFIDENTIAL", fill=(100, 100, 100))

    # Main text (central body)
    draw.text((60, 120), "Practice recitation every single day to master fluency.", fill=(0, 0, 0))
    draw.text((60, 180), "Consistency is the key to lasting memorization and confidence.", fill=(0, 0, 0))

    # Footer / Page number (bottom edge)
    draw.text((350, 570), "Page 1", fill=(120, 120, 120))

    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def run_tests():
    print("--- TEST 1: PDF with Header, Footer, and Side Notes ---")
    pdf_bytes = create_mock_pdf_with_marginalia_and_headers()
    extracted_text, pages = extract_document_reference_text(pdf_bytes, "test_doc.pdf")
    print(f"Pages: {pages}")
    print(f"Extracted Text:\n{extracted_text}\n")

    # Assertions
    assert "Memory is the treasury" in extracted_text, "Main body 1 missing"
    assert "method of loci" in extracted_text, "Main body 2 missing"
    assert "CHAPTER 4" not in extracted_text, "Header was NOT filtered out"
    assert "Page 1 of 1" not in extracted_text, "Footer / page number was NOT filtered out"
    assert "Cicero was a famous" not in extracted_text, "Marginalia / side note was NOT filtered out"
    print("[PASS] TEST 1 PASSED: Headers, footers, page numbers, and side notes were correctly filtered!")

    print("\n--- TEST 2: 3-Page PDF Rejection Limit ---")
    pdf_3p = create_3_page_pdf()
    try:
        extract_document_reference_text(pdf_3p, "large.pdf")
        assert False, "Should have raised ValueError for > 2 pages"
    except ValueError as e:
        print(f"[PASS] TEST 2 PASSED: Successfully rejected 3-page PDF with error: {e}")

    print("\n--- TEST 3: Image OCR Text Extraction ---")
    img_bytes = create_mock_image_text()
    extracted_img_text, img_pages = extract_document_reference_text(img_bytes, "scan.png")
    print(f"Pages: {img_pages}")
    print(f"Extracted Image Text:\n{extracted_img_text}\n")
    assert "Practice recitation" in extracted_img_text or "recitation" in extracted_img_text.lower(), "OCR text missing"
    assert "Page 1" not in extracted_img_text, "Image page number was NOT filtered out"
    print("[PASS] TEST 3 PASSED: Local RapidOCR successfully extracted text and filtered page numbers!")

    print("\n==========================================")
    print("ALL BACKEND EXTRACTION TESTS PASSED (100%)")
    print("==========================================")


if __name__ == "__main__":
    run_tests()
