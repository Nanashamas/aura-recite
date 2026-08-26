<#
.SYNOPSIS
    Automated Ollama setup script for the Semantic Recitation Evaluation Service.
    Downloads and installs Ollama for Windows, then pulls the Qwen2.5-3B model.

.DESCRIPTION
    This script:
      1. Checks if Ollama is already installed.
      2. If not, downloads the official Windows installer and runs it silently.
      3. Pulls the qwen2.5:3b model for local inference.
      4. Verifies the setup by running a quick test prompt.

.USAGE
    Run from PowerShell (as Administrator recommended for PATH changes):
      .\setup_ollama.ps1

    To use a different model:
      .\setup_ollama.ps1 -Model "qwen2.5:1.5b"

.NOTES
    Ollama requires Windows 10 or later.
    Internet access is required for the initial download only.
    After setup, all inference runs 100% locally with no internet required.
#>

param(
    [string]$Model = "qwen2.5:3b",
    [string]$InstallerUrl = "https://ollama.com/download/OllamaSetup.exe",
    [string]$InstallerPath = "$env:TEMP\OllamaSetup.exe"
)

# ---------------------------------------------------------------------------
# HELPERS
# ---------------------------------------------------------------------------

function Write-Step {
    param([string]$Message)
    Write-Host "`n==> $Message" -ForegroundColor Cyan
}

function Write-Success {
    param([string]$Message)
    Write-Host "[OK] $Message" -ForegroundColor Green
}

function Write-Warn {
    param([string]$Message)
    Write-Host "[WARN] $Message" -ForegroundColor Yellow
}

function Write-Fail {
    param([string]$Message)
    Write-Host "[FAIL] $Message" -ForegroundColor Red
}

# ---------------------------------------------------------------------------
# STEP 1: Check if Ollama is already installed
# ---------------------------------------------------------------------------

Write-Step "Checking for existing Ollama installation..."

$ollamaCmd = Get-Command ollama -ErrorAction SilentlyContinue

if ($ollamaCmd) {
    $version = & ollama --version 2>&1
    Write-Success "Ollama is already installed: $version"
} else {
    Write-Warn "Ollama not found. Downloading installer..."

    # ---------------------------------------------------------------------------
    # STEP 2: Download installer
    # ---------------------------------------------------------------------------
    Write-Step "Downloading Ollama installer from $InstallerUrl..."

    try {
        $ProgressPreference = 'SilentlyContinue'  # Suppress progress bar for speed
        Invoke-WebRequest -Uri $InstallerUrl -OutFile $InstallerPath -UseBasicParsing
        Write-Success "Downloaded to $InstallerPath"
    } catch {
        Write-Fail "Download failed: $_"
        Write-Host "Please download manually from: https://ollama.com/download" -ForegroundColor Yellow
        exit 1
    }

    # ---------------------------------------------------------------------------
    # STEP 3: Run installer silently
    # ---------------------------------------------------------------------------
    Write-Step "Installing Ollama (silent install)..."

    try {
        $process = Start-Process -FilePath $InstallerPath -ArgumentList "/SILENT" -Wait -PassThru
        if ($process.ExitCode -ne 0) {
            Write-Fail "Installer exited with code $($process.ExitCode)"
            exit 1
        }
        Write-Success "Ollama installed successfully."
        Remove-Item $InstallerPath -ErrorAction SilentlyContinue
    } catch {
        Write-Fail "Installation failed: $_"
        exit 1
    }

    # Reload PATH so 'ollama' command is found in this session
    $env:PATH = [System.Environment]::GetEnvironmentVariable("PATH", "Machine") + ";" +
                [System.Environment]::GetEnvironmentVariable("PATH", "User")
}

# ---------------------------------------------------------------------------
# STEP 4: Ensure Ollama server is running
# ---------------------------------------------------------------------------

Write-Step "Starting Ollama server (if not already running)..."

$ollamaRunning = $false
try {
    $resp = Invoke-WebRequest -Uri "http://localhost:11434/api/tags" -UseBasicParsing -TimeoutSec 3 -ErrorAction Stop
    if ($resp.StatusCode -eq 200) {
        $ollamaRunning = $true
        Write-Success "Ollama server is already running."
    }
} catch {
    $ollamaRunning = $false
}

if (-not $ollamaRunning) {
    Write-Host "  Starting ollama serve in background..." -ForegroundColor Gray
    Start-Process -FilePath "ollama" -ArgumentList "serve" -WindowStyle Hidden
    Start-Sleep -Seconds 3  # Give server time to start

    # Verify it started
    try {
        $resp = Invoke-WebRequest -Uri "http://localhost:11434/api/tags" -UseBasicParsing -TimeoutSec 5 -ErrorAction Stop
        if ($resp.StatusCode -eq 200) {
            Write-Success "Ollama server started successfully."
        }
    } catch {
        Write-Fail "Ollama server did not start. Try running 'ollama serve' manually."
        exit 1
    }
}

# ---------------------------------------------------------------------------
# STEP 5: Pull the Qwen2.5 model
# ---------------------------------------------------------------------------

Write-Step "Pulling model: $Model (this may take several minutes on first run)..."
Write-Host "  Model size: ~2GB for qwen2.5:3b — please wait..." -ForegroundColor Gray

try {
    & ollama pull $Model
    if ($LASTEXITCODE -ne 0) {
        Write-Fail "Failed to pull model $Model (exit code $LASTEXITCODE)"
        exit 1
    }
    Write-Success "Model '$Model' pulled successfully."
} catch {
    Write-Fail "ollama pull failed: $_"
    exit 1
}

# ---------------------------------------------------------------------------
# STEP 6: Verification — quick test inference
# ---------------------------------------------------------------------------

Write-Step "Verifying model with a test prompt..."

try {
    $testOutput = & ollama run $Model "Respond with exactly: SETUP_VERIFIED" 2>&1
    if ($testOutput -match "SETUP_VERIFIED") {
        Write-Success "Model inference verified: $testOutput"
    } else {
        Write-Warn "Model responded (verification string not found, but inference worked):"
        Write-Host "  $testOutput" -ForegroundColor Gray
    }
} catch {
    Write-Warn "Verification test failed (model may still work): $_"
}

# ---------------------------------------------------------------------------
# DONE
# ---------------------------------------------------------------------------

Write-Host "`n" + ("=" * 60) -ForegroundColor Cyan
Write-Host "  OLLAMA SETUP COMPLETE" -ForegroundColor Green
Write-Host "=" * 60 -ForegroundColor Cyan
Write-Host ""
Write-Host "  Model:   $Model" -ForegroundColor White
Write-Host "  Server:  http://localhost:11434" -ForegroundColor White
Write-Host ""
Write-Host "  Next steps:" -ForegroundColor Yellow
Write-Host "  1. Copy .env.example to .env and verify OLLAMA_MODEL=$Model"
Write-Host "  2. Start the backend: uvicorn main:app --reload"
Write-Host "  3. Check health: GET http://localhost:8000/semantic-health/"
Write-Host "  4. Run tests:   pytest test_semantic_eval.py -v"
Write-Host ""
