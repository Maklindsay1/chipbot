# Host ChipBot for free

ChipBot needs three things that most free web hosts do not give you:

1. A Node server that stays up (for the routine scheduler).
2. A disk that keeps files (the SQLite database in `.chipbot`).
3. Docker, so each bot can get its own computer.

Free plans on Render, Koyeb, Fly.io, Vercel and Cloudflare do not give you all
three. Render and Koyeb lose local files on every restart; Vercel and Cloudflare
Workers have no disk and no Docker.

So the free way is one free virtual machine (VM) that you own. Oracle Cloud
"Always Free" is the best one: it stays free with no time limit.

## What Oracle gives you, free

- Arm VM: up to 2 cores and 12 GB RAM (Ampere A1).
- 200 GB of disk in total.
- 10 TB of traffic each month.

You need a bank card for identity checks. Oracle holds a small amount and
does not charge it for Always Free resources.

## Steps

### 1. Make the VM

1. Sign up at https://cloud.oracle.com and pick a home region close to you.
2. Menu -> Compute -> Instances -> **Create instance**.
3. Image: **Ubuntu 24.04**. Shape: **VM.Standard.A1.Flex**, 2 OCPUs, 12 GB.
   If it says "out of capacity", try another availability domain, or 1 OCPU.
4. Boot volume: 50 GB. Download the SSH key it offers you.
5. Create the instance and copy its public IP address.

### 2. Open the web port

1. Networking -> Virtual Cloud Networks -> your VCN -> Security Lists ->
   Default Security List -> **Add Ingress Rule**.
2. Source `0.0.0.0/0`, protocol TCP, destination port `80` (and `3000` while you test).

### 3. Install Docker on the VM

```bash
ssh -i /path/to/key ubuntu@YOUR_VM_IP
sudo apt update && sudo apt install -y docker.io git
sudo usermod -aG docker ubuntu
newgrp docker
```

### 4. Get the code and start ChipBot

```bash
git clone https://github.com/Maklindsay1/chipbot.git
cd chipbot
docker build -f docker/bot.Dockerfile -t chipbot/desktop:latest docker/
docker compose up -d --build
```

Then open `http://YOUR_VM_IP:3000`.

### 5. Set your own secret

Make a random value and put it in a `.env` file next to `docker-compose.yml`:

```bash
echo "CHIPBOT_SECRET=$(openssl rand -hex 32)" > .env
docker compose up -d
```

Add provider keys in the same file when you have them (see `.env.example`).
With no keys ChipBot still answers with its free lanes and demo model.

### 6. Keep it running

`restart: unless-stopped` in `docker-compose.yml` starts ChipBot again after a
reboot. Data lives in the `chipbot-data` Docker volume, so restarts keep users,
bots and chats.

Back up the database now and then:

```bash
docker compose exec chipbot npm run backup
```

## Temporary link (for showing the app now)

Until the VM is ready, ChipBot can run here and be shared through a free
Cloudflare tunnel. Two commands do all of it:

- `npm run keepalive` starts a watchdog. It checks every 20 seconds. If the app
  or the tunnel stops, it starts it again by itself.
- `npm run link` gives you the public link. It also starts the watchdog when it
  is not running. Wait a few seconds if the link is new.

The link is written to `.chipbot/live-link.txt`. If the link itself is replaced,
run `npm run link` again to get the new one. The watchdog log is `/tmp/cb-watch.log`.

This link lasts while this machine runs. A new link is needed after a machine
restart. For a link that never changes, use the VM steps above.
