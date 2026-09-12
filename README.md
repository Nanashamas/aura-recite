# Anti-Mem

> An AI-powered semantic memory evaluation system with a modern Next.js frontend and high-performance Python backend.

## Project Structure

```
anti-mem/
├── Anti-Mem-Backend/   # Python API — multi-provider semantic recitation engine
└── Anti-Mem-Frontend/  # Next.js web interface
```

---

## 🚀 Backend Setup (`Anti-Mem-Backend`)

### Architecture: Multi-Provider Cloud LLM Engine
- **Primary / Default Provider:** Google Gemini API (`gemini-2.5-flash`) for ultra-low latency (<1.5s), near $0 cost, and high-accuracy semantic evaluation.
- **Secondary Provider:** Local Ollama (`qwen2.5:3b`) for offline/self-hosted privacy environments.
- **Mock Provider:** Deterministic in-memory evaluator for automated CI/CD and offline tests.

### Prerequisites
- Python 3.10+
- Google Gemini API Key (free from [Google AI Studio](https://aistudio.google.com/))

### Installation

```bash
cd Anti-Mem-Backend

# Create and activate virtual environment
python -m venv venv
venv\Scripts\activate        # Windows
# source venv/bin/activate   # macOS/Linux

# Install dependencies
pip install -r requirements.txt
```

### Configuration

```bash
# Copy the example env file and fill in your values
copy .env.example .env
```

| Variable | Description | Default |
|---|---|---|
| `RECITATION_EVAL_PROVIDER` | Active LLM evaluator provider (`gemini`, `ollama`, `mock`) | `gemini` |
| `GEMINI_API_KEY` | Google Gemini API Key | Required for Gemini |
| `GEMINI_MODEL` | Gemini model tag | `gemini-2.5-flash` |
| `GEMINI_TEMPERATURE` | Sampling temperature for deterministic grading | `0.1` |
| `OLLAMA_HOST` | Ollama server URL (for local fallback) | `http://localhost:11434` |
| `OLLAMA_MODEL` | Ollama model tag | `qwen2.5:3b` |

### Run the backend

```bash
python main.py
```

### Run tests

```bash
pytest test_semantic_eval.py -v
```

---

## 🖥️ Frontend Setup (`Anti-Mem-Frontend`)

### Prerequisites
- Node.js 18+

### Installation

```bash
cd Anti-Mem-Frontend
npm install
```

### Run the dev server

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

---

## 🔐 Security

- **Never commit `.env` files.** Use `.env.example` as a template.
- All secrets and API keys are excluded via `.gitignore`.
- API keys are handled securely server-side and never exposed to the client.

---

## License

Private repository — all rights reserved.
