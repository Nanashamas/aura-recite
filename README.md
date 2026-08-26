# Anti-Mem

> An AI-powered semantic memory evaluation system with a modern Next.js frontend and Python backend.

## Project Structure

```
anti-mem/
├── Anti-Mem-Backend/   # Python API — semantic evaluation engine
└── Anti-Mem-Frontend/  # Next.js web interface
```

---

## 🚀 Backend Setup (`Anti-Mem-Backend`)

### Prerequisites
- Python 3.10+
- [Ollama](https://ollama.com/) (for local LLM inference with Qwen2.5)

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

| Variable | Description |
|---|---|
| `GEMINI_API_KEY` | Your Google Gemini API key |
| `OLLAMA_HOST` | Ollama server URL (default: `http://localhost:11434`) |
| `OLLAMA_MODEL` | Qwen2.5 model tag (`qwen2.5:1.5b` or `qwen2.5:3b`) |
| `OLLAMA_TIMEOUT_S` | LLM inference timeout in seconds |

### Pull the local model

```powershell
# Windows — run the setup script
.\setup_ollama.ps1
```

### Run the backend

```bash
python app.py
```

### Run tests

```bash
pytest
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
- All secrets are excluded via `.gitignore`.
- The Gemini API key and any tokens must be stored locally only.

---

## License

Private repository — all rights reserved.
