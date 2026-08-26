"use client";

import { useState } from "react";
import axios from "axios";

export default function useExtractDocument() {
  const [isExtracting, setIsExtracting] = useState(false);
  const [extractError, setExtractError] = useState(null);
  const [extractedMeta, setExtractedMeta] = useState(null);

  /**
   * Uploads a single document (PDF, Word .docx, .txt, .md, or Image .png, .jpg, .heic, .webp)
   * to the backend for text extraction.
   * @param {File} file
   * @returns {Promise<string|null>} The extracted text or null on failure
   */
  const extractDocument = async (file) => {
    if (!file) return null;

    setIsExtracting(true);
    setExtractError(null);
    setExtractedMeta(null);

    const fileNameLower = file.name.toLowerCase();
    const isDoc = fileNameLower.endsWith(".docx") || fileNameLower.endsWith(".txt") || fileNameLower.endsWith(".md");
    const isPdf = fileNameLower.endsWith(".pdf") || file.type === "application/pdf";
    const isImg =
      fileNameLower.endsWith(".png") ||
      fileNameLower.endsWith(".jpg") ||
      fileNameLower.endsWith(".jpeg") ||
      fileNameLower.endsWith(".webp") ||
      fileNameLower.endsWith(".heic") ||
      fileNameLower.endsWith(".heif") ||
      fileNameLower.endsWith(".bmp") ||
      fileNameLower.endsWith(".tiff") ||
      file.type.startsWith("image/");

    if (!isDoc && !isPdf && !isImg) {
      setExtractError(
        "Unsupported file format. Please upload a PDF (max 2 pages), Word document (.docx), Text/Markdown (.txt, .md), or Image (.jpg, .png, .heic, .webp)."
      );
      setIsExtracting(false);
      return null;
    }

    // Enforce size limits: 5MB for Word/Txt/MD, 10MB for PDF/Image
    const maxSize = isDoc ? 5 * 1024 * 1024 : 10 * 1024 * 1024;
    if (file.size > maxSize) {
      setExtractError(
        `File exceeds the ${isDoc ? "5 MB" : "10 MB"} limit for this format.`
      );
      setIsExtracting(false);
      return null;
    }

    const formData = new FormData();
    formData.append("file", file);

    try {
      const response = await axios.post(
        "http://localhost:8000/extract-reference-text/",
        formData,
        {
          validateStatus: (status) => status < 500,
        }
      );

      if (response.status === 400) {
        const message = response.data?.detail || "No readable text found in document.";
        setExtractError(message);
        return null;
      }

      const data = response.data;
      if (data && data.extracted_text) {
        setExtractedMeta({
          filename: data.filename,
          wordCount: data.word_count,
          pagesProcessed: data.pages_processed,
          type: "single",
        });
        return data.extracted_text;
      } else {
        setExtractError("No readable text could be extracted from this document.");
        return null;
      }
    } catch (err) {
      const message =
        err.response?.data?.detail ||
        err.message ||
        "Failed to extract text from document. Ensure backend is running.";
      setExtractError(message);
      return null;
    } finally {
      setIsExtracting(false);
    }
  };

  /**
   * Uploads up to 2 ordered images (e.g. [Page 1, Page 2]) for ordered OCR extraction.
   * Concatenates output: Text_Page1 + "\n\n" + Text_Page2 with unified 1,500-word soft cap.
   * @param {Array<File>} files
   * @returns {Promise<string|null>}
   */
  const extractMultiImages = async (files) => {
    if (!files || files.length === 0) return null;

    if (files.length > 2) {
      setExtractError("A maximum of 2 images can be uploaded simultaneously.");
      return null;
    }

    setIsExtracting(true);
    setExtractError(null);
    setExtractedMeta(null);

    let totalSize = 0;
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const fn = file.name.toLowerCase();
      const isImg =
        fn.endsWith(".png") ||
        fn.endsWith(".jpg") ||
        fn.endsWith(".jpeg") ||
        fn.endsWith(".webp") ||
        fn.endsWith(".heic") ||
        fn.endsWith(".heif") ||
        fn.endsWith(".bmp") ||
        fn.endsWith(".tiff") ||
        file.type.startsWith("image/");

      if (!isImg) {
        setExtractError(`Page ${i + 1} (${file.name}) is not a supported image format (.jpg, .png, .heic, .webp).`);
        setIsExtracting(false);
        return null;
      }

      if (file.size > 10 * 1024 * 1024) {
        setExtractError(`Page ${i + 1} (${file.name}) exceeds the 10 MB per-image limit.`);
        setIsExtracting(false);
        return null;
      }
      totalSize += file.size;
    }

    if (totalSize > 20 * 1024 * 1024) {
      setExtractError("Combined image size exceeds the 20 MB total limit.");
      setIsExtracting(false);
      return null;
    }

    const formData = new FormData();
    files.forEach((file) => {
      formData.append("files", file);
    });

    try {
      const response = await axios.post(
        "http://localhost:8000/extract-multi-images/",
        formData,
        {
          validateStatus: (status) => status < 500,
        }
      );

      if (response.status === 400) {
        const message = response.data?.detail || "No readable text found across uploaded images.";
        setExtractError(message);
        return null;
      }

      const data = response.data;
      if (data && data.extracted_text) {
        setExtractedMeta({
          filename: data.filename,
          filenames: data.filenames,
          wordCount: data.word_count,
          pagesProcessed: data.pages_processed,
          type: "multi-image",
        });
        return data.extracted_text;
      } else {
        setExtractError("No text could be extracted from the uploaded images.");
        return null;
      }
    } catch (err) {
      const message =
        err.response?.data?.detail ||
        err.message ||
        "Failed to extract text from images. Ensure backend is running.";
      setExtractError(message);
      return null;
    } finally {
      setIsExtracting(false);
    }
  };

  const clearExtractError = () => setExtractError(null);
  const clearExtractedMeta = () => setExtractedMeta(null);

  return {
    extractDocument,
    extractMultiImages,
    isExtracting,
    extractError,
    clearExtractError,
    extractedMeta,
    clearExtractedMeta,
  };
}