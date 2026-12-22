#!/usr/bin/env bash
# Download the GGUF models used by the llama.cpp servers of the docker compose profile `llm`.
# Files land in ai_service/models/ (git-ignored). Not run in CI or tests.
#
#   ai_service/scripts/download_models.sh            # all three models
#   ai_service/scripts/download_models.sh chat       # only one of: chat | embed | rerank
#
# Override with HF_ENDPOINT (mirror) or HF_TOKEN (gated mirrors). Re-running skips files already present.
set -euo pipefail

MODELS_DIR="$(cd "$(dirname "$0")/.." && pwd)/models"
HF_ENDPOINT="${HF_ENDPOINT:-https://huggingface.co}"

# name | repository | file  (keep the file names in sync with LLM_MODEL_FILE / EMBED_MODEL_FILE / RERANK_MODEL_FILE)
MODELS=(
  "chat|Qwen/Qwen2.5-1.5B-Instruct-GGUF|qwen2.5-1.5b-instruct-q4_k_m.gguf"
  "embed|ggml-org/bge-m3-Q8_0-GGUF|bge-m3-q8_0.gguf"
  "rerank|gpustack/bge-reranker-v2-m3-GGUF|bge-reranker-v2-m3-Q8_0.gguf"
)

checksum() {
  if command -v sha256sum >/dev/null 2>&1; then sha256sum "$1" | cut -d' ' -f1; else shasum -a 256 "$1" | cut -d' ' -f1; fi
}

download() {
  local repo="$1" file="$2" target="$MODELS_DIR/$2"
  if [[ -s "$target" ]]; then
    echo "skip   $file (already present)"
  else
    echo "fetch  $repo/$file"
    local auth=()
    [[ -n "${HF_TOKEN:-}" ]] && auth=(-H "Authorization: Bearer $HF_TOKEN")
    curl -fL --retry 3 --progress-bar ${auth[@]+"${auth[@]}"} -o "$target.part" "$HF_ENDPOINT/$repo/resolve/main/$file"
    mv "$target.part" "$target"
  fi
  printf '       size %s bytes  sha256 %s\n' "$(wc -c <"$target" | tr -d ' ')" "$(checksum "$target")"
}

mkdir -p "$MODELS_DIR"
wanted="${1:-all}"
for entry in "${MODELS[@]}"; do
  IFS='|' read -r name repo file <<<"$entry"
  if [[ "$wanted" == "all" || "$wanted" == "$name" ]]; then
    download "$repo" "$file"
  fi
done
echo "Models in $MODELS_DIR. Start the servers with: docker compose --profile llm up -d"
