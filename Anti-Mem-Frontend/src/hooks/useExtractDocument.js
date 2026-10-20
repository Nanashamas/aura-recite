"use client";

import { useState } from "react";
import axios from "axios";

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

export default function useExtractDocument() {
  const [isExtracting, setIsExtracting] = useState(false);
  const [extractError, setExtractError] = useState(null);
  const [extractedMeta, setExtractedMeta] = useState(null);

  const allowedExtensions = [".pdf", ".png", ".jpg", ".jpeg", ".webp", ".bmp", ".tiff"];

  const validateFile = (file) => {
    const fileNameLower = file.name.toLowerCase();
    const isAllowed =
      allowedExtensions.some((ext) => fileNameLower.endsWith(ext)) ||
      file.type.startsWith("image/") ||
      file.type === "application/pdf";

    if (!isAllowed) {
      return "Unsupported file type. Please upload a PDF or an Image (.png, .jpg, .jpeg, .webp).";
    }

    if (file.size > 10 * 1024 * 1024) {
      return `"${file.name}" exceeds the 10MB limit.`;
    }

    return null;
  };

  /**
   * Helper to handle specific HTTP status codes returned by the API
   */
  const handleHttpStatusErrors = (response, fallback400Msg) => {
    if (response.status === 429) {
      setExtractError("You're moving fast! Please wait a minute before uploading another document.");
      return true;
    }

    if (response.status === 413) {
      setExtractError("File is too large. Please upload a file smaller than 10MB.");
      return true;
    }

    if (response.status === 400) {
      setExtractError(response.data?.detail || fallback400Msg);
      return true;
    }

    return false;
  };

  /**
   * Uploads a single PDF or Image to the backend.
   */
  const extractDocument = async (file) => {
    if (!file) return null;

    setIsExtracting(true);
    setExtractError(null);
    setExtractedMeta(null);

    const validationError = validateFile(file);
    if (validationError) {
      setExtractError(validationError);
      setIsExtracting(false);
      return null;
    }

    const formData = new FormData();
    formData.append("file", file);

    try {
      const response = await axios.post(
        `${API_BASE_URL}/extract-reference-text/`,
        formData,
        { validateStatus: (status) => status < 500 }
      );

      if (handleHttpStatusErrors(response, "No readable text found in the document.")) {
        return null;
      }

      const data = response.data;
      if (data && data.extracted_text) {
        setExtractedMeta({
          filename: data.filename,
          wordCount: data.word_count,
          pagesProcessed: data.pages_processed,
        });
        return data.extracted_text;
      } else {
        setExtractError("No text content could be extracted from this document.");
        return null;
      }
    } catch (err) {
      if (err.response?.status === 429) {
        setExtractError("You're moving fast! Please wait a minute before uploading another document.");
      } else {
        setExtractError(
          err.response?.data?.detail ||
          err.message ||
          "Failed to extract text. Please ensure the backend is running."
        );
      }
      return null;
    } finally {
      setIsExtracting(false);
    }
  };

  /**
   * Uploads multiple consecutive images (ordered pages) to the backend.
   */
  const extractMultiImages = async (files) => {
    if (!files || files.length === 0) return null;

    setIsExtracting(true);
    setExtractError(null);
    setExtractedMeta(null);

    for (const file of files) {
      const errorMsg = validateFile(file);
      if (errorMsg) {
        setExtractError(errorMsg);
        setIsExtracting(false);
        return null;
      }
    }

    const formData = new FormData();
    files.forEach((file) => {
      formData.append("files", file);
    });

    try {
      const response = await axios.post(
        `${API_BASE_URL}/extract-multi-images/`,
        formData,
        { validateStatus: (status) => status < 500 }
      );

      if (handleHttpStatusErrors(response, "No readable text found in the images.")) {
        return null;
      }

      const data = response.data;
      const extracted = data.extracted_text || data.text;

      if (extracted) {
        setExtractedMeta({
          filename: `${files.length} pages combined`,
          wordCount: data.word_count || extracted.replace(/[\u2014\u2013\-]/g, " ").trim().split(/\s+/).filter(Boolean).length,
          pagesProcessed: files.length,
        });
        return extracted;
      } else {
        setExtractError("No text content could be extracted from these images.");
        return null;
      }
    } catch (err) {
      if (err.response?.status === 429) {
        setExtractError("You're moving fast! Please wait a minute before uploading another document.");
      } else {
        setExtractError(
          err.response?.data?.detail ||
          err.message ||
          "Failed to extract text from images. Please ensure the backend is running."
        );
      }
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