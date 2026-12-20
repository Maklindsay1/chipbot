# ChipBot bot computer: a small Linux desktop with a browser, files and a terminal.
# Build:  docker build -f docker/bot.Dockerfile -t chipbot/desktop:latest docker/
# ChipBot starts one container per bot (name: chipbot-bot-<id>).
FROM debian:bookworm-slim

ENV DEBIAN_FRONTEND=noninteractive
RUN apt-get update && apt-get install -y --no-install-recommends \
      xvfb x11vnc fluxbox scrot imagemagick x11-utils \
      chromium python3 python3-pip curl ca-certificates bash procps \
      xterm vim-tiny git \
 && rm -rf /var/lib/apt/lists/*

RUN useradd -m -u 1000 chip
COPY bot-entry.sh /usr/local/bin/bot-entry
RUN chmod +x /usr/local/bin/bot-entry

ENV DISPLAY=:99
ENV HOME=/home/chip
USER chip
WORKDIR /home/chip

EXPOSE 5900
CMD ["/usr/local/bin/bot-entry"]
