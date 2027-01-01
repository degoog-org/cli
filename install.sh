#!/usr/bin/env sh
# Nothing nicer than a sexy install script to get you going.
# Use me babe: curl -fsSL https://raw.githubusercontent.com/degoog-org/cli/main/install.sh | sh
set -e

CMD_NAME="degoog-cli"
IMAGE="ghcr.io/degoog-org/cli:latest"
RELEASES="https://github.com/degoog-org/cli/releases/latest/download"

GREEN="\033[32m"
RESET="\033[0m"

ok()  { printf "${GREEN}ok${RESET}  %s\n" "$1"; }
die() { printf "error: %s\n" "$1" >&2; exit 1; }

LABEL="$CMD_NAME"
for ARG in "$@"; do
  case "$ARG" in
    --beta)
      LABEL="$CMD_NAME beta"
      IMAGE="ghcr.io/degoog-org/cli:develop"
      RELEASES="https://github.com/degoog-org/cli/releases/download/beta"
      ;;
    *) die "unknown option: $ARG" ;;
  esac
done

check_path() {
  DIR="$(dirname "$1")"
  case ":$PATH:" in
    *":$DIR:"*) ;;
    *) printf "note: add %s to your PATH: export PATH=\"%s:\$PATH\"\n" "$DIR" "$DIR" ;;
  esac
}

pick_install_dir() {
  if [ -w "/usr/local/bin" ]; then
    printf "/usr/local/bin"
  elif command -v sudo > /dev/null 2>&1; then
    printf "/usr/local/bin"
  else
    mkdir -p "$HOME/.local/bin"
    printf "%s/.local/bin" "$HOME"
  fi
}

install_to() {
  INSTALL_DIR="$(pick_install_dir)"
  if [ -w "$INSTALL_DIR" ]; then
    mv "$1" "$INSTALL_DIR/$CMD_NAME"
    chmod +x "$INSTALL_DIR/$CMD_NAME"
  else
    sudo mv "$1" "$INSTALL_DIR/$CMD_NAME"
    sudo chmod +x "$INSTALL_DIR/$CMD_NAME"
  fi
  printf "%s" "$INSTALL_DIR/$CMD_NAME"
}

HAS_DOCKER=0
HAS_DOWNLOAD=0
command -v docker > /dev/null 2>&1 && HAS_DOCKER=1
{ command -v curl > /dev/null 2>&1 || command -v wget > /dev/null 2>&1; } && HAS_DOWNLOAD=1

exec 3</dev/tty 2>/dev/null || exec 3<&0

# Build the menu dynamically based on what's available

printf "\nHow do you want to install %s?\n\n" "$LABEL"

OPTS=""
N=0

if [ "$HAS_DOCKER" = "1" ]; then
  N=$((N+1)); printf "  %s) Docker (recommended)\n" "$N"
  OPTS="${OPTS}docker "
fi

if [ "$HAS_DOWNLOAD" = "1" ]; then
  N=$((N+1)); printf "  %s) Native binary\n" "$N"
  OPTS="${OPTS}binary "
fi

if [ "$N" = "0" ]; then
  die "Docker is not installed and no download tool found. Install Docker from https://docs.docker.com/get-docker/ and try again."
fi

printf "\n"
printf "Choice [1]: "
read -r CHOICE <&3 2>/dev/null || CHOICE=""
CHOICE="${CHOICE:-1}"

METHOD=$(echo "$OPTS" | cut -d' ' -f"$CHOICE")
if [ -z "$METHOD" ]; then
  die "invalid choice"
fi

# Docker

if [ "$METHOD" = "docker" ]; then
  printf "Pulling image...\n"
  docker pull "$IMAGE"

  TMP="$(mktemp)"
  cat > "$TMP" <<EOF
#!/usr/bin/env sh
set -e
CONFIG_DIR="\$HOME/.config/degoog"
mkdir -p "\$CONFIG_DIR"
docker run --rm -it \\
  -e DEGOOG_CONFIG_HOME=/degoog-config \\
  -v "\$CONFIG_DIR:/degoog-config" \\
  -v "\$(pwd):/workspace" \\
  -w /workspace \\
  $IMAGE "\$@"
EOF

  INSTALLED="$(install_to "$TMP")"
  ok "installed $LABEL (Docker) to $INSTALLED"
  check_path "$INSTALLED"
  exit 0
fi

# Binary

OS=$(uname -s | tr '[:upper:]' '[:lower:]')
ARCH=$(uname -m)

case "$OS" in
  linux)
    case "$ARCH" in
      x86_64)  BINARY="degoog-cli-linux-x64" ;;
      aarch64) BINARY="degoog-cli-linux-arm64" ;;
      *) die "unsupported architecture: $ARCH" ;;
    esac
    ;;
  darwin)
    case "$ARCH" in
      x86_64)  BINARY="degoog-cli-darwin-x64" ;;
      arm64)   BINARY="degoog-cli-darwin-arm64" ;;
      *) die "unsupported architecture: $ARCH" ;;
    esac
    ;;
  *) die "unsupported OS: $OS - install Docker instead: https://docs.docker.com/get-docker/" ;;
esac

TMP="$(mktemp)"
printf "Downloading %s...\n" "$BINARY"

if command -v curl > /dev/null 2>&1; then
  curl -fsSL "$RELEASES/$BINARY" -o "$TMP"
else
  wget -qO "$TMP" "$RELEASES/$BINARY"
fi

INSTALLED="$(install_to "$TMP")"
ok "installed $LABEL (binary) to $INSTALLED"
check_path "$INSTALLED"
