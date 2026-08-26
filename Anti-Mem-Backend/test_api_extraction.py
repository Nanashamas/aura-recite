import io
from fastapi.testclient import TestClient
from main import app
from test_extractor_v2 import (
    create_mock_docx,
    create_mock_pdf_with_marginalia_and_headers,
    create_mock_image,
)

client = TestClient(app)


def test_api_docx_extraction():
    print("Testing /extract-reference-text/ with .docx file...")
    docx_bytes = create_mock_docx([
        "Active recall and spaced repetition form the cornerstone of knowledge mastery.",
        "Consistent testing enhances synaptic plasticity and strengthens retrieval pathways."
    ])
    response = client.post(
        "/extract-reference-text/",
        files={"file": ("lecture.docx", docx_bytes, "application/vnd.openxmlformats-officedocument.wordprocessingml.document")}
    )
    assert response.status_code == 200, f"Expected 200, got {response.status_code}: {response.text}"
    data = response.json()
    assert data["status"] == "success"
    assert "Active recall" in data["extracted_text"]
    print(f"[PASS] DOCX API Extraction Passed: {data['word_count']} words.")


def test_api_markdown_extraction():
    print("Testing /extract-reference-text/ with .md file...")
    md_content = "# Chapter Summary\n\nRetrieval practice produces durable long-term retention."
    response = client.post(
        "/extract-reference-text/",
        files={"file": ("notes.md", md_content.encode("utf-8"), "text/markdown")}
    )
    assert response.status_code == 200, f"Expected 200, got {response.status_code}: {response.text}"
    data = response.json()
    assert data["status"] == "success"
    assert "Retrieval practice" in data["extracted_text"]
    print(f"[PASS] Markdown API Extraction Passed: {data['word_count']} words.")


def test_api_pdf_extraction():
    print("Testing /extract-reference-text/ with 1-page PDF...")
    pdf_bytes = create_mock_pdf_with_marginalia_and_headers()
    response = client.post(
        "/extract-reference-text/",
        files={"file": ("speech_notes.pdf", pdf_bytes, "application/pdf")}
    )
    assert response.status_code == 200, f"Expected 200, got {response.status_code}: {response.text}"
    data = response.json()
    assert data["status"] == "success"
    assert data["pages_processed"] == 1
    assert "Memory is the treasury" in data["extracted_text"]
    assert "CHAPTER 4" not in data["extracted_text"]
    assert "Page 1 of 1" not in data["extracted_text"]
    assert "Cicero was a famous" not in data["extracted_text"]
    print(f"[PASS] PDF API Extraction Passed: {data['word_count']} clean words.")


def test_api_multi_image_extraction():
    print("Testing /extract-multi-images/ with 2 ordered images...")
    img1 = create_mock_image(["First page discusses fundamental physics.", "Energy cannot be destroyed."])
    img2 = create_mock_image(["Second page covers thermodynamics.", "Entropy increases in closed systems."])

    response = client.post(
        "/extract-multi-images/",
        files=[
            ("files", ("page_1.png", img1, "image/png")),
            ("files", ("page_2.png", img2, "image/png")),
        ]
    )
    assert response.status_code == 200, f"Expected 200, got {response.status_code}: {response.text}"
    data = response.json()
    assert data["status"] == "success"
    assert data["pages_processed"] == 2
    assert "physics" in data["extracted_text"].lower()
    assert "thermodynamics" in data["extracted_text"].lower()
    print(f"[PASS] Multi-Image API Extraction Passed: {data['word_count']} words across 2 pages.")


if __name__ == "__main__":
    test_api_docx_extraction()
    test_api_markdown_extraction()
    test_api_pdf_extraction()
    test_api_multi_image_extraction()
    print("\n========================================================")
    print("ALL FASTAPI DOCUMENT EXTRACTION API TESTS PASSED (100%)")
    print("========================================================")
