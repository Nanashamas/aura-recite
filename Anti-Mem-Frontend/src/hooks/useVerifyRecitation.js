"use client";

import { useState, useRef } from "react";
import axios from "axios";

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

export default function useVerifyRecitation() {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState(null);
  const [evaluationResult, setEvaluationResult] = useState(null);

  const abortControllerRef = useRef(null);

  /**
   * Resets evaluation states and cancels any pending network requests.
   */
  const cancelVerification = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setEvaluationResult(null);
    setError(null);
    setIsLoading(false);
  };

  /**
   * Orchestrates the file submission workflow to the FastAPI endpoint.
   */
  const verifyRecitation = async (audioBlob, referenceText, mode = "strict") => {
    // Abort any previous pending evaluation request
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }

    const controller = new AbortController();
    abortControllerRef.current = controller;

    setIsLoading(true);
    setError(null);
    setEvaluationResult(null);

    const formData = new FormData();
    formData.append("reference_text", referenceText);
    const ext = audioBlob.type?.includes("mp4") ? "mp4" : audioBlob.type?.includes("aac") ? "aac" : "webm";
    formData.append("file", audioBlob, `recitation.${ext}`);

    try {
      const response = await axios.post(
        `${API_BASE_URL}/verify-recitation/`,
        formData,
        {
          headers: {
            "Content-Type": "multipart/form-data",
          },
          signal: controller.signal,
        }
      );

      setEvaluationResult(response.data);
    } catch (err) {
      // Ignore manual aborts when user re-records or cancels
      if (axios.isCancel(err) || err.name === "CanceledError" || err.name === "AbortError") {
        return;
      }

      console.error("Pipeline Communication Failure:", err);

      // Handle Rate Limiting (429) cleanly
      if (err.response?.status === 429) {
        setError("You've reached the daily beta trial limit! Contact us to unlock unlimited access.");
        return;
      }

      // Handle Payload Limits (413)
      if (err.response?.status === 413) {
        setError("The audio recording file is too large. Please record a shorter recitation.");
        return;
      }

      // User-friendly production fallback
      setError(
        err.response?.data?.detail ||
          "Failed to process your recitation. Please check your connection and try again."
      );
    } finally {
      if (abortControllerRef.current === controller) {
        setIsLoading(false);
        abortControllerRef.current = null;
      }
    }
  };

  return {
    verifyRecitation,
    cancelVerification,
    clearEvaluation: cancelVerification,
    resetError: () => setError(null),
    isLoading,
    error,
    evaluationResult,
  };
}


// "use client";

// import { useState } from "react";
// import axios from "axios";

// export default function useVerifyRecitation() {
//   // Core state metrics for tracking the lifecycle of our API request
//   const [isLoading, setIsLoading] = useState(false);
//   const [error, setError] = useState(null);
//   const [evaluationResult, setEvaluationResult] = useState(null);

//   /**
//    * Orchestrates the file submission workflow to the FastAPI endpoint.
//    * @param {Blob} audioBlob - The compiled binary audio recording from the browser microphone.
//    * @param {string} referenceText - The ground truth paragraph pasted by the user.
//    * @param {string} mode - The scoring paradigm selection ("strict" or "semantic").
//    */
//   const verifyRecitation = async (audioBlob, referenceText, mode = "strict") => {
//     setIsLoading(true);
//     setError(null);
//     setEvaluationResult(null); // Reset previous runs

//     // Create a dynamic HTTP Multipart Form container
//     const formData = new FormData();
    
//     // Append fields to match your FastAPI Form arguments exactly:
//     // Form(...), Form("strict"), File(...)
//     formData.append("reference_text", referenceText);
//     formData.append("mode", mode);
    
//     // Append the file blob. We name it 'recitation.webm' so the backend reads it properly
//     formData.append("file", audioBlob, "recitation.webm");

//     try {
//       // Connect straight to your local FastAPI server address
//       const response = await axios.post(
//         "http://localhost:8000/verify-recitation/",
//         formData,
//         {
//           headers: {
//             "Content-Type": "multipart/form-data",
//           },
//         }
//       );

//       // Save the structured JSON assessment data straight to our state
//       setEvaluationResult(response.data);
//     } catch (err) {
//       console.error("Pipeline Communication Failure:", err);
//       setError(
//         err.response?.data?.detail || 
//         "Failed to communicate with the evaluation backend server. Ensure FastAPI is active on port 8000."
//       );
//     } finally {
//       setIsLoading(false);
//     }
//   };

//   // Expose states and triggers cleanly to any listening UI interface panels
//   return {
//     verifyRecitation,
//     isLoading,
//     error,
//     evaluationResult,
//   };
// }