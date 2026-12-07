#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP_NAME="${APP_NAME:-xbvr-pmv}"

default_app_dir() {
  if [[ -n "${APP_DIR:-}" ]]; then
    printf '%s\n' "$APP_DIR"
    return
  fi

  case "$(uname -s)" in
    Darwin)
      printf '%s\n' "$HOME/Library/Application Support/$APP_NAME"
      ;;
    Linux)
      if [[ -n "${WSL_DISTRO_NAME:-}" || -n "${WSL_INTEROP:-}" ]]; then
        printf '%s\n' "$HOME/.local/share/${APP_NAME}-wsl"
      else
        printf '%s\n' "${XDG_DATA_HOME:-$HOME/.local/share}/$APP_NAME"
      fi
      ;;
    *)
      printf '%s\n' "${XDG_DATA_HOME:-$HOME/.local/share}/$APP_NAME"
      ;;
  esac
}

APP_DIR="${APP_DIR:-$(default_app_dir)}"
BIN="${BIN:-$APP_DIR/xbvr-server}"
PID_FILE="${PID_FILE:-$APP_DIR/xbvr-server.pid}"
WEB_PORT="${WEB_PORT:-19999}"
WS_PORT="${WS_PORT:-19998}"
DMS_PORT="${DMS_PORT:-1338}"
GO_BUILD_TAGS="${GO_BUILD_TAGS:-json1}"

NO_BUILD=0
BUILD_UI=1
FOREGROUND=0

usage() {
  cat <<EOF
Usage: ./startup [options]

Options:
  --no-build     Skip go build
  --no-build-ui  Skip UI bundle rebuild before go build
  --build-ui     Force UI bundle rebuild before go build (default)
  --foreground   Run in foreground (no nohup/background)
  -h, --help     Show this help

Env overrides:
  APP_DIR, BIN, WEB_PORT, WS_PORT, DMS_PORT, LOG_FILE
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --no-build)
      NO_BUILD=1
      ;;
    --no-build-ui)
      BUILD_UI=0
      ;;
    --build-ui)
      BUILD_UI=1
      ;;
    --foreground)
      FOREGROUND=1
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "Unknown option: $1"
      usage
      exit 1
      ;;
  esac
  shift
done

LOG_FILE="${LOG_FILE:-/tmp/xbvr-${WEB_PORT}.log}"

mkdir -p "$APP_DIR"
cd "$SCRIPT_DIR"

stop_existing_server() {
  if [[ -f "$PID_FILE" ]]; then
    local pid
    pid="$(cat "$PID_FILE" 2>/dev/null || true)"
    if [[ -n "$pid" ]] && kill -0 "$pid" 2>/dev/null; then
      echo "[startup] Stopping existing server PID=$pid from $PID_FILE..."
      kill "$pid" 2>/dev/null || true
      sleep 1
    fi
    rm -f "$PID_FILE"
  fi

  local needle="$BIN -app_dir $APP_DIR -web_port $WEB_PORT -ws_addr 0.0.0.0:$WS_PORT"
  while IFS= read -r pid command; do
    if [[ "$command" == *"$needle"* ]]; then
      echo "[startup] Stopping existing server PID=$pid (matched command line)..."
      kill "$pid" 2>/dev/null || true
    fi
  done < <(ps -ax -o pid= -o command=)
  sleep 1
}

stop_port_listener() {
  local port="$1"
  local pids=()

  if command -v lsof >/dev/null 2>&1; then
    while IFS= read -r pid; do
      [[ -n "$pid" ]] && pids+=("$pid")
    done < <(lsof -tiTCP:"$port" -sTCP:LISTEN 2>/dev/null || true)
  elif command -v fuser >/dev/null 2>&1; then
    local pid
    for pid in $(fuser -n tcp "$port" 2>/dev/null || true); do
      [[ -n "$pid" ]] && pids+=("$pid")
    done
  fi

  if [[ "${#pids[@]}" -eq 0 ]]; then
    return
  fi

  echo "[startup] Stopping listener(s) on TCP port $port: ${pids[*]}..."
  kill "${pids[@]}" 2>/dev/null || true
  sleep 1

  local still_running=()
  local pid
  for pid in "${pids[@]}"; do
    if kill -0 "$pid" 2>/dev/null; then
      still_running+=("$pid")
    fi
  done

  if [[ "${#still_running[@]}" -gt 0 ]]; then
    echo "[startup] Listener(s) still running on TCP port $port, forcing stop: ${still_running[*]}..."
    kill -9 "${still_running[@]}" 2>/dev/null || true
    sleep 1
  fi
}

if [[ "$BUILD_UI" -eq 1 ]]; then
  if [[ ! -x "$SCRIPT_DIR/ui-new/node_modules/.bin/vite" || ! -x "$SCRIPT_DIR/ui-new/node_modules/.bin/tsc" ]]; then
    echo "[startup] Installing UI dependencies..."
    npm ci --prefix ui-new
  fi
  echo "[startup] Building UI bundle..."
  npm run build --prefix ui-new
fi

if [[ "$NO_BUILD" -eq 0 || ! -x "$BIN" ]]; then
  echo "[startup] Building server binary..."
  if [[ -n "$GO_BUILD_TAGS" ]]; then
    CGO_ENABLED=1 go build -tags "$GO_BUILD_TAGS" -o "$BIN" .
  else
    CGO_ENABLED=1 go build -o "$BIN" .
  fi
fi

echo "[startup] Checking for an existing server for app_dir=$APP_DIR..."
stop_existing_server
stop_port_listener "$DMS_PORT"

CMD=("$BIN" "-app_dir" "$APP_DIR" "-web_port" "$WEB_PORT" "-ws_addr" "0.0.0.0:$WS_PORT")

if [[ "$FOREGROUND" -eq 1 ]]; then
  echo "[startup] Starting in foreground..."
  echo "[startup] URL: http://127.0.0.1:${WEB_PORT}/"
  exec "${CMD[@]}"
fi

echo "[startup] Starting in background..."
nohup "${CMD[@]}" >"$LOG_FILE" 2>&1 &
PID=$!
printf '%s\n' "$PID" > "$PID_FILE"
sleep 1

if ! kill -0 "$PID" 2>/dev/null; then
  echo "[startup] Failed to start. Last log lines:"
  tail -n 80 "$LOG_FILE" || true
  rm -f "$PID_FILE"
  exit 1
fi

echo "[startup] Started PID=$PID"
echo "[startup] URL: http://127.0.0.1:${WEB_PORT}/"
echo "[startup] Log: $LOG_FILE"
