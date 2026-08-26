"use client";

import { useState } from "react";
import axios from "axios";

export default function useVerifyRecitation() {
  // Core state metrics for tracking the lifecycle of our API request
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState(null);
  const [evaluationResult, setEvaluationResult] = useState(null);

  /**
   * Orchestrates the file submission workflow to the FastAPI endpoint.
   * @param {Blob} audioBlob - The compiled binary audio recording from the browser microphone.
   * @param {string} referenceText - The ground truth paragraph pasted by the user.
   * @param {string} mode - The scoring paradigm selection ("strict" or "semantic").
   */
  const verifyRecitation = async (audioBlob, referenceText, mode = "strict") => {
    setIsLoading(true);
    setError(null);
    setEvaluationResult(null); // Reset previous runs

    // Create a dynamic HTTP Multipart Form container
    const formData = new FormData();
    
    // Append fields to match your FastAPI Form arguments exactly:
    // Form(...), Form("strict"), File(...)
    formData.append("reference_text", referenceText);
    formData.append("mode", mode);
    
    // Append the file blob. We name it 'recitation.webm' so the backend reads it properly
    formData.append("file", audioBlob, "recitation.webm");

    try {
      // Connect straight to your local FastAPI server address
      const response = await axios.post(
        "http://localhost:8000/verify-recitation/",
        formData,
        {
          headers: {
            "Content-Type": "multipart/form-data",
          },
        }
      );

      // Save the structured JSON assessment data straight to our state
      setEvaluationResult(response.data);
    } catch (err) {
      console.error("Pipeline Communication Failure:", err);
      setError(
        err.response?.data?.detail || 
        "Failed to communicate with the evaluation backend server. Ensure FastAPI is active on port 8000."
      );
    } finally {
      setIsLoading(false);
    }
  };

  // Expose states and triggers cleanly to any listening UI interface panels
  return {
    verifyRecitation,
    isLoading,
    error,
    evaluationResult,
  };
}