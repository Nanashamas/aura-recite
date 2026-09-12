import os
import io
from flask import Flask, request, jsonify
from google import genai
from google.genai import types
from PIL import Image
from dotenv import load_dotenv

# Load environment variables from .env file
load_dotenv()



app = Flask(__name__)

# Allowed image extensions
ALLOWED_EXTENSIONS = {'.jpg', '.jpeg', '.png', '.webp'}
MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024  # 10 MB limit

# Initialize the Gemini client lazily or globally
api_key = os.getenv("GEMINI_API_KEY")
if not api_key:
    raise RuntimeError("GEMINI_API_KEY environment variable is missing. Please set it in your environment or .env file.")

client = genai.Client(api_key=api_key)


def is_allowed_file(filename: str) -> bool:
    ext = os.path.splitext(filename)[1].lower()
    return ext in ALLOWED_EXTENSIONS


@app.route('/api/extract-text', methods=['POST'])
def extract_text():
    # 1. Check if request contains the file key 'image'
    if 'image' not in request.files:
        return jsonify({'success': False, 'error': 'Missing image file key in request.'}), 400

    file = request.files['image']

    # 2. Check for empty filename selection
    if file.filename == '' or file.filename is None:
        return jsonify({'success': False, 'error': 'No file selected for upload.'}), 400

    # 3. Validate image file extension
    if not is_allowed_file(file.filename):
        return jsonify({
            'success': False, 
            'error': f'Invalid file extension. Allowed extensions: {", ".join(ALLOWED_EXTENSIONS)}'
        }), 400

    try:
        # Read file into memory and check size limit
        file_bytes = file.read()
        if len(file_bytes) > MAX_FILE_SIZE_BYTES:
            return jsonify({'success': False, 'error': 'File size exceeds maximum limit of 10MB.'}), 400

        # Load image safely in-memory with PIL
        image = Image.open(io.BytesIO(file_bytes))
        
        # System prompt tuned specifically for distorted, curved book spines
        system_instruction = (
            "You are a specialized OCR engine for distorted, curved, and warped document scans.\n"
            "Instructions:\n"
            "- Extract every word, character, and line in exact reading order (top-to-bottom).\n"
            "- Pay critical attention to the inner margins, book spines, and curved right/left edges. Do NOT skip lines in curved shadows.\n"
            "- Maintain original paragraph breaks and line structures.\n"
            "- Return ONLY the raw extracted text. Do not add conversational prefixes, markdown code blocks, or meta notes."
        )

        # Call Gemini 3.5 Flash via official SDK
        response = client.models.generate_content(
            model="gemini-3.5-flash-lite",
            contents=[image, system_instruction],
            config=types.GenerateContentConfig(
                temperature=0.0  # Force deterministic extraction and prevent hallucinations
            )
        )

        extracted_text = response.text.strip() if response.text else ""

        return jsonify({
            'success': True,
            'text': extracted_text
        }), 200

    except Exception as e:
        return jsonify({
            'success': False,
            'error': f'Failed to process image OCR: {str(e)}'
        }), 500


if __name__ == '__main__':
    app.run(host='0.0.0.0', port=5000, debug=True)