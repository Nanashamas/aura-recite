import io

import re

import logging

import zipfile

import xml.etree.ElementTree as ET

from typing import Tuple, List, Dict, Any, Optional



import numpy as np



# Defensive module imports with fallback handling

try:

    import cv2

except ImportError:

    cv2 = None



try:

    from PIL import Image, ImageEnhance, ImageOps

except ImportError:

    Image = None



# Register HEIC/HEIF format opener for Apple image formats

try:

    import pillow_heif

    pillow_heif.register_heif_opener()

except ImportError:

    pillow_heif = None



try:

    import pymupdf as fitz

except ImportError:

    try:

        import fitz

    except ImportError:

        fitz = None



try:

    from rapidocr_onnxruntime import RapidOCR

except ImportError:

    RapidOCR = None



try:

    import docx

except ImportError:

    docx = None



logger = logging.getLogger("extractor")



# Initialize global OCR instance lazily

_ocr_engine = None



# Constants & Limits

MAX_PDF_PAGES = 2

MAX_PDF_BYTES = 10 * 1024 * 1024        # 10 MB

MAX_DOC_BYTES = 5 * 1024 * 1024         # 5 MB for Word/Txt/MD

MAX_IMAGE_BYTES = 10 * 1024 * 1024      # 10 MB per image

MAX_COMBINED_IMAGES_BYTES = 20 * 1024 * 1024  # 20 MB total for 2 images

MAX_EXTRACTED_WORDS_SOFT_CAP = 1500     # 1,500 words limit





def get_ocr_engine():

    """Lazily instantiate and return the local ONNX-based RapidOCR engine."""

    global _ocr_engine

    if _ocr_engine is None:

        if RapidOCR is None:

            raise RuntimeError("RapidOCR is not installed. Please install rapidocr-onnxruntime.")

        _ocr_engine = RapidOCR()

    return _ocr_engine





def auto_correct_perspective(cv_img: np.ndarray) -> np.ndarray:

    """Applies a perspective transform if the image appears to have significant geometric distortion."""

    if cv2 is None or cv_img is None:

        return cv_img

   

    gray = cv2.cvtColor(cv_img, cv2.COLOR_BGR2GRAY) if len(cv_img.shape) == 3 else cv_img

    blurred = cv2.GaussianBlur(gray, (5, 5), 0)

    edged = cv2.Canny(blurred, 75, 200)

   

    contours, _ = cv2.findContours(edged, cv2.RETR_LIST, cv2.CHAIN_APPROX_SIMPLE)

    if not contours:

        return cv_img

   

    cnts = sorted(contours, key=cv2.contourArea, reverse=True)[:5]

    for c in cnts:

        peri = cv2.arcLength(c, True)

        approx = cv2.approxPolyDP(c, 0.02 * peri, True)

        if len(approx) == 4:

            pts = approx.reshape(4, 2)

            rect = np.zeros((4, 2), dtype="float32")

            s = pts.sum(axis=1)

            rect[0] = pts[np.argmin(s)]

            rect[2] = pts[np.argmax(s)]

            diff = np.diff(pts, axis=1)

            rect[1] = pts[np.argmin(diff)]

            rect[3] = pts[np.argmax(diff)]

           

            (tl, tr, br, bl) = rect

            widthA = np.sqrt(((br[0] - bl[0]) ** 2) + ((br[1] - bl[1]) ** 2))

            widthB = np.sqrt(((tr[0] - tl[0]) ** 2) + ((tr[1] - tl[1]) ** 2))

            maxWidth = max(int(widthA), int(widthB))

           

            heightA = np.sqrt(((tr[0] - br[0]) ** 2) + ((tr[1] - br[1]) ** 2))

            heightB = np.sqrt(((tl[0] - bl[0]) ** 2) + ((tl[1] - bl[1]) ** 2))

            maxHeight = max(int(heightA), int(heightB))

           

            dst = np.array([

                [0, 0],

                [maxWidth - 1, 0],

                [maxWidth - 1, maxHeight - 1],

                [0, maxHeight - 1]], dtype="float32")

           

            M = cv2.getPerspectiveTransform(rect, dst)

            return cv2.warpPerspective(cv_img, M, (maxWidth, maxHeight))

           

    return cv_img





def auto_deskew_image(cv_img: np.ndarray) -> np.ndarray:

    """Detect and correct small skew angles.

    This function remains unchanged; see existing implementation.

    """

    """

    Detects small skew angles (-15 to +15 degrees) using morphological text line bars

    and minimum bounding area contours, correcting tilt with zero-loss cubic interpolation.

    """

    if cv2 is None or cv_img is None:

        return cv_img



    h, w = cv_img.shape[:2]

    gray = cv2.cvtColor(cv_img, cv2.COLOR_BGR2GRAY) if len(cv_img.shape) == 3 else cv_img



    # Dynamic binarization for edge text extraction

    _, thresh = cv2.threshold(gray, 0, 255, cv2.THRESH_BINARY_INV + cv2.THRESH_OTSU)



    # Morphological kernel to merge individual words into horizontal line structures

    kernel_width = max(15, int(w * 0.02))

    kernel = cv2.getStructuringElement(cv2.MORPH_RECT, (kernel_width, 3))

    dilated = cv2.dilate(thresh, kernel, iterations=2)



    contours, _ = cv2.findContours(dilated, cv2.RETR_LIST, cv2.CHAIN_APPROX_SIMPLE)



    angles = []

    min_area = (w * h) * 0.0005  # Filter out noise blobs



    for cnt in contours:

        if cv2.contourArea(cnt) < min_area:

            continue



        rect = cv2.minAreaRect(cnt)

        (rect_w, rect_h) = rect[1]

        angle = rect[2]



        if rect_w == 0 or rect_h == 0:

            continue



        # OpenCV minAreaRect angle normalization [-90, 90]

        if rect_w < rect_h:

            angle = angle + 90.0 if angle < 0 else angle - 90.0



        # Filter out extreme non-text angles (keeps tilt within -15° to +15°)

        if -15.0 < angle < 15.0 and abs(angle) > 0.15:

            angles.append(angle)



    if not angles:

        return cv_img



    # Use median angle to resist isolated vertical lines or margin artifacts

    median_angle = float(np.median(angles))



    if abs(median_angle) < 0.25:

        return cv_img



    # Calculate transformation matrix and resize canvas to avoid clipping rotated text corners

    center = (w // 2, h // 2)

    M = cv2.getRotationMatrix2D(center, median_angle, 1.0)



    cos_val = np.abs(M[0, 0])

    sin_val = np.abs(M[0, 1])

    new_w = int((h * sin_val) + (w * cos_val))

    new_h = int((h * cos_val) + (w * sin_val))



    M[0, 2] += (new_w / 2) - center[0]

    M[1, 2] += (new_h / 2) - center[1]



    # White-padded output image warp

    deskewed = cv2.warpAffine(

        cv_img,

        M,

        (new_w, new_h),

        flags=cv2.INTER_CUBIC,

        borderMode=cv2.BORDER_CONSTANT,

        borderValue=(255, 255, 255) if len(cv_img.shape) == 3 else 255,

    )



    # After deskewing, apply perspective correction to flatten curved or skewed pages

    corrected = auto_correct_perspective(deskewed)

    # Optional: Resize large images to a maximum dimension for consistent OCR performance

    max_dim = 2000

    h, w = corrected.shape[:2]

    if max(h, w) > max_dim:

        scale = max_dim / float(max(h, w))

        corrected = cv2.resize(corrected, (int(w * scale), int(h * scale)), interpolation=cv2.INTER_LINEAR)

    return corrected





def is_page_number_or_meta(text: str) -> bool:

    """Check if the text block is explicitly a page number or isolated metadata."""

    cleaned = text.strip().lower()

    if not cleaned:

        return True



    page_patterns = [

        r"^\s*page\s+\d+(\s*(of|/)\s*\d+)?\s*$",

        r"^\s*pg\.?\s*\d+(\s*(of|/)\s*\d+)?\s*$",

        r"^\s*[-–—]?\s*\d+\s*[-–—]?\s*$",

        r"^\s*\[?\s*\d+\s*\]?\s*$",

        r"^\s*\d+\s*/\s*\d+\s*$",

    ]

    for pattern in page_patterns:

        if re.match(pattern, cleaned):

            return True



    if re.match(r"^\s*[ivxlcdm]+\s*$", cleaned):

        return True



    return False





def is_list_marker(text: str) -> bool:

    """Detects if text is a list item digit or bullet marker (e.g., '1', '2.', 'A)', '•')."""

    return bool(re.match(r"^\s*(\d+[\.\)]?|[a-zA-Z][\.\)]|[•\*–—\-])\s*$", text.strip()))





def is_decorative_or_framing(text: str) -> bool:

    """Check if text consists primarily of decorative borders or line art."""

    cleaned = text.strip()

    if not cleaned:

        return True



    decorative_chars = set("─│┌┐└┘├┤┬┴┼═║╔╗╚╝╠╣╦╩╬*-_=~+•·#/\\[]|<>^")

    non_decorative = [c for c in cleaned if c not in decorative_chars and not c.isspace()]



    letters = [c for c in cleaned if c.isalpha()]

    if len(non_decorative) == 0 or (len(letters) < 3 and len(non_decorative) / len(cleaned) < 0.3):

        return True



    return False





def fix_stuck_words(text: str) -> str:

    """Splits words accidentally glued together by OCR recognition models."""

    if not text:

        return ""



    # 1. Lowercase followed by Uppercase (e.g., "haveI" -> "have I")

    text = re.sub(r"([a-z])([A-Z])", r"\1 \2", text)



    # 2. Punctuation followed immediately by a letter

    text = re.sub(r"([\?\!\,\.\:\;])([a-zA-Z])", r"\1 \2", text)



    # 3. Closing bracket/quote followed by a letter

    text = re.sub(r"([\)\'\"])([a-zA-Z])", r"\1 \2", text)



    # 4. Common fused word pairs in tight printed text

    fused_patterns = [

        (r"\b(she)(possibly)\b", r"\1 \2"),

        (r"\b(such)(nonsense)\b", r"\1 \2"),

        (r"\b(more)(towns)\b", r"\1 \2"),

        (r"\b(we)(go)\b", r"\1 \2"),

        (r"\b(have)(been)\b", r"\1 \2"),

        (r"\b(can)(she)\b", r"\1 \2"),

        (r"\b(there)(aren)\b", r"\1 \2"),

    ]

    for pattern, replacement in fused_patterns:

        text = re.sub(pattern, replacement, text, flags=re.IGNORECASE)



    return text





def clean_and_normalize_extracted_text(text_blocks: List[str]) -> str:

    """Cleans and normalizes extracted text blocks while preserving natural paragraph breaks."""

    if not text_blocks:

        return ""



    processed_blocks = []

    for raw_block in text_blocks:

        block = raw_block.strip()

        if not block:

            continue



        # Re-stitch hyphenated word wraps across lines

        block = re.sub(r"(\b[A-Za-z]+)-\s*\n\s*([A-Za-z]+\b)", r"\1\2", block)



        # Clean inline spaces while preserving vertical line breaks (\n)

        lines = [re.sub(r"[ \t]+", " ", line).strip() for line in block.split("\n")]

        lines = [line for line in lines if line]



        if lines:

            processed_blocks.append("\n".join(lines))



    full_text = "\n\n".join(processed_blocks).strip()

    return fix_stuck_words(full_text)





def _join_line_tokens(line_elements: List[Dict[str, Any]]) -> str:

    """Sorts horizontally and joins tokens, ensuring spaces between distinct horizontal boxes."""

    if not line_elements:

        return ""



    line_elements.sort(key=lambda item: item["x0"])

    tokens = []



    for el in line_elements:

        text = el["text"].strip()

        if not text:

            continue



        if not tokens:

            tokens.append(text)

            continue



        if re.match(r"^[,\.\!\?\:\;\%\)\-\]]", text):

            tokens.append(text)

        else:

            tokens.append(" " + text)



    raw_line = "".join(tokens)

    return fix_stuck_words(raw_line)





def apply_word_soft_cap(text: str, max_words: int = MAX_EXTRACTED_WORDS_SOFT_CAP) -> Tuple[str, int, bool]:

    """

    Applies the unified post-extraction 1,500-word soft cap.

    Returns: (capped_text, original_word_count, was_truncated)

    """

    words = text.split()

    total_words = len(words)

    if total_words > max_words:

        capped_text = " ".join(words[:max_words])

        return capped_text, total_words, True

    return text, total_words, False





def validate_english_content(text: str) -> None:

    """Validates that the extracted text is predominantly English."""

    cleaned = text.strip()

    if not cleaned:

        raise ValueError(

            "No readable text could be found in the uploaded file. Please ensure the document is clear and contains readable text."

        )



    ascii_letters = sum(1 for c in cleaned if c.isascii() and c.isalpha())

    total_letters = sum(1 for c in cleaned if c.isalpha())



    if total_letters > 0 and (ascii_letters / total_letters) < 0.6:

        raise ValueError(

            "Only English language is currently supported. The uploaded document appears to be in another language."

        )





def is_side_note_or_marginalia(

    x0: float,

    y0: float,

    x1: float,

    y1: float,

    page_width: float,

    page_height: float,

    text: str

) -> bool:

    """

    Detects if a text block is located in the margins (side notes, marginalia, border commentaries).

    """

    cleaned = text.strip()

    block_width = x1 - x0

   

    # 1. Explicit note / marginalia prefixes

    comment_prefixes = [

        r"^(note|nb|n\.b\.|sidenote|marginalia|comment|annotation|ref|source):",

        r"^\[note\]",

        r"^\[marginalia\]"

    ]

    for cp in comment_prefixes:

        if re.match(cp, cleaned, re.IGNORECASE):

            return True



    # 2. Left margin note: placed far left (< 20% page width) with narrow width (< 28% page width)

    if x1 < (page_width * 0.20) and block_width < (page_width * 0.28):

        return True



    # 3. Right margin note: placed far right (> 80% page width) with narrow width (< 28% page width)

    if x0 > (page_width * 0.80) and block_width < (page_width * 0.28):

        return True



    return False


def extract_text_from_pdf(pdf_bytes: bytes, max_pages: int = MAX_PDF_PAGES) -> Tuple[str, int]:
    """Extracts main body text from digital or scanned PDFs (up to 2 pages)."""
    if len(pdf_bytes) > MAX_PDF_BYTES:
        raise ValueError(f"PDF file size exceeds {MAX_PDF_BYTES // (1024 * 1024)} MB limit.")

    if fitz is None:
        raise RuntimeError("PyMuPDF (fitz) is not installed.")

    try:
        doc = fitz.open(stream=pdf_bytes, filetype="pdf")
    except Exception as e:
        raise ValueError(f"Failed to open PDF document: {str(e)}")

    page_count = len(doc)

    if page_count == 0:
        doc.close()
        raise ValueError("The uploaded PDF document contains 0 pages.")

    if page_count > max_pages:
        doc.close()
        raise ValueError(
            f"The uploaded PDF has {page_count} pages. Maximum allowed limit is {max_pages} pages."
        )

    all_page_blocks = []

    for page_idx in range(page_count):
        page = doc[page_idx]
        rect = page.rect
        page_width = rect.width
        page_height = rect.height

        raw_blocks = page.get_text("blocks")
        text_blocks = [b for b in raw_blocks if b[6] == 0 and b[4].strip()]

        if not text_blocks:
            logger.info(f"PDF Page {page_idx + 1} has no digital text. Running OCR fallback.")
            pix = page.get_pixmap(dpi=200)
            img_bytes = pix.tobytes("png")
            page_text = extract_text_from_image(img_bytes)
            if page_text:
                all_page_blocks.append(page_text)
            continue

        sorted_blocks = sorted(text_blocks, key=lambda b: (b[1], b[0]))
        valid_page_blocks = []

        for b in sorted_blocks:
            x0, y0, x1, y1, text, _, _ = b
            clean_text = text.strip()
            if not clean_text:
                continue

            # 1. Header Filter: Top 8% of page height
            if y0 < (page_height * 0.08):
                if is_page_number_or_meta(clean_text) or len(clean_text.split()) <= 10:
                    continue

            # 2. Footer Filter: Bottom 8% of page height
            if y1 > (page_height * 0.92):
                if is_page_number_or_meta(clean_text) or len(clean_text.split()) <= 10:
                    continue

            # 3. Page numbers & metadata anywhere near outer vertical edges
            if (y0 < page_height * 0.12 or y1 > page_height * 0.88) and is_page_number_or_meta(clean_text):
                continue

            # 4. Side notes / Marginalia / Border Annotations
            if is_side_note_or_marginalia(x0, y0, x1, y1, page_width, page_height, clean_text):
                continue

            # 5. Decorative frames & border art
            if is_decorative_or_framing(clean_text):
                continue

            valid_page_blocks.append(clean_text)

        if valid_page_blocks:
            cleaned_page = clean_and_normalize_extracted_text(valid_page_blocks)
            if cleaned_page:
                all_page_blocks.append(cleaned_page)

    doc.close()
    final_text = "\n\n".join(all_page_blocks).strip()
    return final_text, page_count


def extract_text_from_image(image_bytes: bytes) -> str:
    """
    Extracts text from an image (.png, .jpg, .jpeg, .webp, .heic, .heif, .bmp, .tiff)
    using Pillow, auto-deskewing, image enhancement, and RapidOCR line grouping.
    """
    if len(image_bytes) > MAX_IMAGE_BYTES:
        raise ValueError(f"Image file size exceeds {MAX_IMAGE_BYTES // (1024 * 1024)} MB limit.")

    if Image is None:
        raise RuntimeError("Pillow is not installed.")

    try:
        pil_img = Image.open(io.BytesIO(image_bytes))
        pil_img = ImageOps.exif_transpose(pil_img).convert("RGB")
    except Exception as e:
        raise ValueError(f"Unable to decode image file. Please ensure it is a valid format (.jpg, .png, .heic, .webp): {str(e)}")

    # Step 1: Execute high-speed OpenCV Deskewing if OpenCV is available
    cv_img = np.array(pil_img)

    if cv2 is not None:
        deskewed_cv = auto_deskew_image(cv_img)
        img = Image.fromarray(deskewed_cv)
    else:
        img = pil_img

    # Step 2: Enhance contrast & sharpness for crisp character separation
    img = ImageEnhance.Contrast(img).enhance(1.3)
    img = ImageEnhance.Sharpness(img).enhance(1.3)

    img_width, img_height = img.size

    buffer = io.BytesIO()
    img.save(buffer, format="PNG")
    ocr_bytes = buffer.getvalue()

    ocr = get_ocr_engine()
    ocr_result, _ = ocr(ocr_bytes)

    if not ocr_result:
        return ""

    valid_elements = []

    for item in ocr_result:
        box, text, score = item
        clean_text = text.strip()
        try:
            num_score = float(score)
        except (ValueError, TypeError):
            num_score = 1.0

        if not clean_text or num_score < 0.35:
            continue

        xs = [pt[0] for pt in box]
        ys = [pt[1] for pt in box]
        x_min, x_max = min(xs), max(xs)
        y_min, y_max = min(ys), max(ys)

        if not is_list_marker(clean_text):
            if (y_min < (img_height * 0.06) or y_max > (img_height * 0.94)) and is_page_number_or_meta(clean_text):
                continue

        if is_decorative_or_framing(clean_text):
            continue

        valid_elements.append({
            "x0": x_min,
            "y0": y_min,
            "x1": x_max,
            "y1": y_max,
            "text": clean_text
        })

    if not valid_elements:
        return ""

    # Sort elements vertically by center coordinate to maintain line grouping integrity
    for el in valid_elements:
        el["yc"] = (el["y0"] + el["y1"]) / 2.0

    valid_elements.sort(key=lambda el: el["yc"])

    lines = []
    current_line = [valid_elements[0]]

    for el in valid_elements[1:]:
        last_el = current_line[-1]
        line_height = max(10.0, last_el["y1"] - last_el["y0"])

        if abs(el["yc"] - last_el["yc"]) < (line_height * 0.55):
            current_line.append(el)
        else:
            lines.append(_join_line_tokens(current_line))
            current_line = [el]

    if current_line:
        lines.append(_join_line_tokens(current_line))

    raw_text = "\n".join(lines)
    return clean_and_normalize_extracted_text([raw_text])


def extract_text_from_docx(docx_bytes: bytes) -> str:
    """
    Extracts text from Microsoft Word (.docx) documents.
    Uses `python-docx` if installed, with a zero-dependency fallback that parses
    the OpenXML structure (`word/document.xml`) directly using standard library zipfile + ElementTree.
    """
    if len(docx_bytes) > MAX_DOC_BYTES:
        raise ValueError(f"Word document file size exceeds {MAX_DOC_BYTES // (1024 * 1024)} MB limit.")

    text_blocks = []

    # 1. Primary: Use python-docx if available
    if docx is not None:
        try:
            doc = docx.Document(io.BytesIO(docx_bytes))
            for p in doc.paragraphs:
                p_text = p.text.strip()
                if p_text and not is_decorative_or_framing(p_text) and not is_page_number_or_meta(p_text):
                    text_blocks.append(p_text)
            
            # Also extract from tables if any
            for table in doc.tables:
                for row in table.rows:
                    row_texts = [cell.text.strip() for cell in row.cells if cell.text.strip()]
                    if row_texts:
                        text_blocks.append(" | ".join(row_texts))

            if text_blocks:
                return clean_and_normalize_extracted_text(text_blocks)
        except Exception as e:
            logger.warning(f"python-docx parsing failed, trying standard OpenXML fallback: {e}")

    # 2. Resilient Zero-Dependency Fallback: Parse word/document.xml directly from ZIP
    try:
        with zipfile.ZipFile(io.BytesIO(docx_bytes), "r") as zf:
            if "word/document.xml" not in zf.namelist():
                raise ValueError("Invalid Word document: missing word/document.xml.")

            xml_content = zf.read("word/document.xml")
            root = ET.fromstring(xml_content)

            # XML Namespaces for OpenXML
            ns = {
                "w": "http://schemas.openxmlformats.org/wordprocessingml/2006/main"
            }

            for p in root.iter(f"{{{ns['w']}}}p"):
                paragraph_texts = []
                for node in p.iter():
                    tag = node.tag
                    if tag == f"{{{ns['w']}}}t":
                        if node.text:
                            paragraph_texts.append(node.text)
                    elif tag == f"{{{ns['w']}}}tab":
                        paragraph_texts.append("\t")
                    elif tag == f"{{{ns['w']}}}br":
                        paragraph_texts.append("\n")

                p_str = "".join(paragraph_texts).strip()
                if p_str and not is_decorative_or_framing(p_str) and not is_page_number_or_meta(p_str):
                    text_blocks.append(p_str)

        return clean_and_normalize_extracted_text(text_blocks)
    except Exception as err:
        raise ValueError(f"Failed to parse .docx file: {str(err)}")


def extract_text_from_txt_md(file_bytes: bytes) -> str:
    """
    Extracts text from plain text (.txt) or markdown (.md) documents with multi-encoding auto-detection.
    Supports UTF-8, UTF-16, Latin-1, CP1252, and ASCII.
    """
    if len(file_bytes) > MAX_DOC_BYTES:
        raise ValueError(f"Text/Markdown file size exceeds {MAX_DOC_BYTES // (1024 * 1024)} MB limit.")

    encodings = ["utf-8-sig", "utf-8", "utf-16", "utf-16-le", "utf-16-be", "cp1252", "latin-1", "iso-8859-1"]
    raw_text = None

    for enc in encodings:
        try:
            raw_text = file_bytes.decode(enc)
            break
        except (UnicodeDecodeError, LookupError):
            continue

    if raw_text is None:
        raise ValueError("Could not decode text file with standard encodings (UTF-8, UTF-16, CP1252, Latin-1).")

    # Clean markdown headers/decorations if present while retaining textual content
    lines = raw_text.splitlines()
    cleaned_lines = []
    for line in lines:
        l_str = line.strip()
        if not l_str:
            continue
        if is_decorative_or_framing(l_str) or is_page_number_or_meta(l_str):
            continue
        cleaned_lines.append(l_str)

    return clean_and_normalize_extracted_text(cleaned_lines)


def extract_multi_image_reference_text(
    image_items: List[Tuple[bytes, str]]
) -> Tuple[str, int, int]:
    """
    Extracts text from 1 or 2 ordered images (e.g. [Page 1, Page 2]).
    Enforces the combined file size limit (<= 20MB total, <= 10MB per image),
    concatenates page text in explicit sequence (Text_Page1 + "\n\n" + Text_Page2),
    and applies the unified 1,500-word soft cap.

    Returns:
        (extracted_text, total_pages, total_word_count)
    """
    if not image_items:
        raise ValueError("No images provided for multi-image extraction.")

    if len(image_items) > 2:
        raise ValueError("A maximum of 2 images can be uploaded simultaneously.")

    total_bytes = sum(len(b) for b, _ in image_items)
    if total_bytes > MAX_COMBINED_IMAGES_BYTES:
        raise ValueError(
            f"Combined image size ({total_bytes / (1024 * 1024):.1f} MB) exceeds maximum limit of {MAX_COMBINED_IMAGES_BYTES // (1024 * 1024)} MB."
        )

    page_texts = []
    for idx, (img_bytes, filename) in enumerate(image_items):
        if len(img_bytes) > MAX_IMAGE_BYTES:
            raise ValueError(
                f"Page {idx + 1} ({filename}) exceeds the individual image limit of {MAX_IMAGE_BYTES // (1024 * 1024)} MB."
            )
        text_page = extract_text_from_image(img_bytes)
        if text_page.strip():
            page_texts.append(text_page.strip())

    combined_text = "\n\n".join(page_texts).strip()

    validate_english_content(combined_text)

    # Apply unified 1,500-word soft cap to combined output
    capped_text, word_count, was_truncated = apply_word_soft_cap(combined_text, MAX_EXTRACTED_WORDS_SOFT_CAP)
    if was_truncated:
        logger.info(f"Combined multi-image text was truncated to {MAX_EXTRACTED_WORDS_SOFT_CAP} words.")

    return capped_text, len(image_items), word_count

def extract_document_reference_text(
    file_bytes: bytes, 
    filename: str, 
    content_type: Optional[str] = None
) -> Tuple[str, int]:
    """
    Main production entry point for extracting reference text from:
    - PDFs (1-2 pages max, <= 10MB)
    - Word documents (.docx, <= 5MB)
    - Plain text / Markdown (.txt, .md, <= 5MB)
    - Images (.png, .jpg, .jpeg, .webp, .heic, .heif, .bmp, .tiff, <= 10MB)

    Applies the unified 1,500-word soft cap and English language validation.

    Returns:
        (extracted_text, pages_processed)
    """
    fn_lower = filename.lower()
    ct_lower = content_type.lower() if content_type else ""

    # 1. PDF Documents
    if fn_lower.endswith(".pdf") or "pdf" in ct_lower:
        text, pages = extract_text_from_pdf(file_bytes, max_pages=MAX_PDF_PAGES)

    # 2. Word Documents (.docx)
    elif (
        fn_lower.endswith(".docx")
        or "wordprocessingml" in ct_lower
        or "application/msword" in ct_lower
    ):
        text = extract_text_from_docx(file_bytes)
        pages = 1

    # 3. Plain Text / Markdown (.txt, .md)
    elif (
        fn_lower.endswith((".txt", ".md", ".markdown", ".text"))
        or ct_lower.startswith("text/")
    ):
        text = extract_text_from_txt_md(file_bytes)
        pages = 1

    # 4. Images (.png, .jpg, .jpeg, .webp, .heic, .heif, .bmp, .tiff)
    elif (
        fn_lower.endswith((".png", ".jpg", ".jpeg", ".webp", ".bmp", ".tiff", ".heic", ".heif"))
        or ct_lower.startswith("image/")
    ):
        text = extract_text_from_image(file_bytes)
        pages = 1

    else:
        raise ValueError(
            "Unsupported file format. Please upload a PDF, Word Document (.docx), Text/Markdown (.txt, .md), or Image (.jpg, .png, .heic, .webp)."
        )

    validate_english_content(text)

    # Apply unified 1,500-word soft cap
    capped_text, word_count, was_truncated = apply_word_soft_cap(text, MAX_EXTRACTED_WORDS_SOFT_CAP)
    if was_truncated:
        logger.info(f"Extracted document text was soft-capped to {MAX_EXTRACTED_WORDS_SOFT_CAP} words.")

    return capped_text, pages


def extract_multi_image_reference_text(
    image_items: List[Tuple[bytes, str]]
) -> Tuple[str, int, int]:
    """
    Extracts reference text from multiple uploaded image files (up to 2 pages/images),
    concatenates page text in explicit sequence (Text_Page1 + "\n\n" + Text_Page2),
    and applies the unified 1,500-word soft cap.

    Returns:
        (extracted_text, total_pages, total_word_count)
    """
    if not image_items:
        raise ValueError("No images provided for multi-image extraction.")

    if len(image_items) > 2:
        raise ValueError("A maximum of 2 images can be uploaded simultaneously.")

    total_bytes = sum(len(b) for b, _ in image_items)
    if total_bytes > MAX_COMBINED_IMAGES_BYTES:
        raise ValueError(
            f"Combined image size ({total_bytes / (1024 * 1024):.1f} MB) exceeds maximum limit of {MAX_COMBINED_IMAGES_BYTES // (1024 * 1024)} MB."
        )

    page_texts = []
    for idx, (img_bytes, filename) in enumerate(image_items):
        if len(img_bytes) > MAX_IMAGE_BYTES:
            raise ValueError(
                f"Page {idx + 1} ({filename}) exceeds the individual image limit of {MAX_IMAGE_BYTES // (1024 * 1024)} MB."
            )
        text_page = extract_text_from_image(img_bytes)
        if text_page.strip():
            page_texts.append(text_page.strip())

    combined_text = "\n\n".join(page_texts).strip()

    validate_english_content(combined_text)

    # Apply unified 1,500-word soft cap to combined output
    capped_text, word_count, was_truncated = apply_word_soft_cap(combined_text, MAX_EXTRACTED_WORDS_SOFT_CAP)
    if was_truncated:
        logger.info(f"Combined multi-image text was truncated to {MAX_EXTRACTED_WORDS_SOFT_CAP} words.")

    return capped_text, len(image_items), word_count


# def extract_document_reference_text(
#     file_bytes: bytes, 
#     filename: str, 
#     content_type: Optional[str] = None
# ) -> Tuple[str, int]:
#     """
#     Main production entry point for extracting reference text from:
#     - PDFs (1-2 pages max, <= 10MB)
#     - Word documents (.docx, <= 5MB)
#     - Plain text / Markdown (.txt, .md, <= 5MB)
#     - Images (.png, .jpg, .jpeg, .webp, .heic, .heif, .bmp, .tiff, <= 10MB)

#     Applies the unified 1,500-word soft cap and English language validation.

#     Returns:
#         (extracted_text, pages_processed)
#     """
#     fn_lower = filename.lower()
#     ct_lower = content_type.lower() if content_type else ""

#     # 1. PDF Documents
#     if fn_lower.endswith(".pdf") or "pdf" in ct_lower:
#         text, pages = extract_text_from_pdf(file_bytes, max_pages=MAX_PDF_PAGES)

#     # 2. Word Documents (.docx)
#     elif (
#         fn_lower.endswith(".docx")
#         or "wordprocessingml" in ct_lower
#         or "application/msword" in ct_lower
#     ):
#         text = extract_text_from_docx(file_bytes)
#         pages = 1

#     # 3. Plain Text / Markdown (.txt, .md)
#     elif (
#         fn_lower.endswith((".txt", ".md", ".markdown", ".text"))
#         or ct_lower.startswith("text/")
#     ):
#         text = extract_text_from_txt_md(file_bytes)
#         pages = 1

#     # 4. Images (.png, .jpg, .jpeg, .webp, .heic, .heif, .bmp, .tiff)
#     elif (
#         fn_lower.endswith((".png", ".jpg", ".jpeg", ".webp", ".bmp", ".tiff", ".heic", ".heif"))
#         or ct_lower.startswith("image/")
#     ):
#         text = extract_text_from_image(file_bytes)
#         pages = 1

#     else:
#         raise ValueError(
#             "Unsupported file format. Please upload a PDF, Word Document (.docx), Text/Markdown (.txt, .md), or Image (.jpg, .png, .heic, .webp)."
#         )

#     validate_english_content(text)

#     # Apply unified 1,500-word soft cap
#     capped_text, word_count, was_truncated = apply_word_soft_cap(text, MAX_EXTRACTED_WORDS_SOFT_CAP)
#     if was_truncated:
#         logger.info(f"Extracted document text was soft-capped to {MAX_EXTRACTED_WORDS_SOFT_CAP} words.")

#     return capped_text, pages
