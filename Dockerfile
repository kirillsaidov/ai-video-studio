# The studio with what it cannot run without: Node, Chromium, ffmpeg, Python and a C compiler, and the AI assistants
# Claude Code and OpenCode. You sign in to them inside the container; those on your computer are never used.
# Everything optional (the D compiler, speech recognition) is downloaded in the app when you choose it.
FROM node:24-bookworm-slim

ARG PUID=1000
ARG PGID=1000
ENV PLAYWRIGHT_BROWSERS_PATH=/opt/browsers

RUN apt-get update \
 && apt-get install -y --no-install-recommends bash ca-certificates curl ffmpeg findutils g++ gcc git gpgv less libcurl4 libxml2 make procps python3 python3-venv ripgrep unzip xz-utils \
 && rm -rf /var/lib/apt/lists/*

# Another value, such as the date, gets the newest versions: docker compose build --build-arg ASSISTANTS=$(date +%F)
ARG ASSISTANTS=1
# OpenCode comes for several processors; only the build for this one is installed
RUN echo "assistants: ${ASSISTANTS}" \
 && v=$(npm view @opencode/cli version) && a=$(node -p process.arch) && b= \
 && if [ "$a" = x64 ] && ! grep -qw avx2 /proc/cpuinfo; then b=-baseline; fi \
 && npm install -g --no-audit --no-fund @anthropic-ai/claude-code \
 && npm install -g --no-audit --no-fund --omit=optional "@opencode/cli@$v" "@opencode/cli-linux-$a$b@$v" \
 && npm cache clean --force && claude --version && opencode --version

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci && npx playwright-core install --with-deps chromium-headless-shell && rm -rf /var/lib/apt/lists/* && npm cache clean --force
COPY . .

# Run as your own user, so files in the bound folders belong to you
RUN groupmod -o -g ${PGID} node && usermod -o -u ${PUID} node \
 && mkdir -p /app/videos /data /repos /footage /home/node/.claude /home/node/.dub /home/node/.local/share /home/node/.local/state /home/node/.config/opencode && chown -R node:node /app/videos /data /home/node
USER node

ENV HOST=0.0.0.0 PORT=4600 VIDEOS_DIR=/app/videos DATA_DIR=/data REPOS_DIR=/repos FOOTAGE_DIR=/footage CLAUDE_CONFIG_DIR=/home/node/.claude SHELL=/bin/bash STUDIO_DOCKER=1 DISABLE_AUTOUPDATER=1
EXPOSE 4600
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s CMD curl -fs http://localhost:4600/api/me >/dev/null || exit 1
CMD ["node", "studio/server.mjs"]
