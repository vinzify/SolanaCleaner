# Setting Up Your Own Solana RPC Node

# Basic usage (5 wallets)
npx ts-node wallet_generator.ts

# Check more wallets
NUM_WALLETS=10 npx ts-node wallet_generator.ts

# Use custom RPC
SOLANA_RPC_URL="your-rpc-url" npx ts-node wallet_generator.ts



This guide will help you set up your own Solana RPC node. Running your own node gives you better reliability and control over your RPC requests.

## System Requirements

Minimum hardware requirements for a Solana RPC node:
- CPU: 16 cores / 32 threads, or equivalent AMD (Ryzen 5950X or better)
- RAM: 128GB
- Storage: 2TB NVMe SSD (Samsung 970 Pro or better)
- Operating System: Linux (Ubuntu 20.04 LTS recommended)
- Internet: High-speed connection with 1 Gbps up/down minimum

## Installation Steps

1. **Update System**
```bash
sudo apt update && sudo apt upgrade -y
```

2. **Install Required Dependencies**
```bash
sudo apt install -y libssl-dev libudev-dev pkg-config zlib1g-dev llvm clang cmake make libprotobuf-dev protobuf-compiler
```

3. **Install Rust**
```bash
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
source $HOME/.cargo/env
rustup component add rustfmt
```

4. **Install Solana CLI**
```bash
sh -c "$(curl -sSfL https://release.solana.com/v1.17.0/install)"
```

5. **Create Solana System User**
```bash
sudo adduser solana --disabled-password
sudo usermod -aG sudo solana
```

6. **Configure System Limits**
```bash
sudo bash -c "cat >/etc/sysctl.d/21-solana-validator.conf <<EOF
# Increase UDP buffer sizes
net.core.rmem_default = 134217728
net.core.rmem_max = 134217728
net.core.wmem_default = 134217728
net.core.wmem_max = 134217728

# Increase memory mapped files limit
vm.max_map_count = 1000000

# Increase number of allowed open files
fs.nr_open = 1000000
EOF"

sudo sysctl -p /etc/sysctl.d/21-solana-validator.conf
```

7. **Configure Systemd Service**
Create a systemd service file for your RPC node:

```bash
sudo bash -c 'cat > /etc/systemd/system/solana-rpc.service << EOF
[Unit]
Description=Solana RPC Node
After=network.target
StartLimitIntervalSec=0

[Service]
Type=simple
Restart=always
RestartSec=1
User=solana
LimitNOFILE=1000000
Environment="PATH=/bin:/usr/bin:/home/solana/.local/share/solana/install/active_release/bin"
ExecStart=/home/solana/.local/share/solana/install/active_release/bin/solana-validator \
    --identity /home/solana/validator-keypair.json \
    --ledger /home/solana/ledger \
    --rpc-port 8899 \
    --dynamic-port-range 8000-8020 \
    --no-voting \
    --enable-rpc-transaction-history \
    --enable-cpi-and-log-storage \
    --rpc-bind-address 0.0.0.0 \
    --private-rpc \
    --maximum-local-snapshot-age 1000 \
    --snapshot-interval-slots 100 \
    --maximum-full-snapshots-to-retain 1 \
    --maximum-incremental-snapshots-to-retain 1 \
    --limit-ledger-size 50000000 \
    --entrypoint entrypoint.mainnet-beta.solana.com:8001 \
    --expected-genesis-hash 5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d \
    --wal-recovery-mode skip_any_corrupted_record

[Install]
WantedBy=multi-user.target
EOF'
```

8. **Create Validator Identity**
```bash
solana-keygen new -o ~/validator-keypair.json
```

9. **Start the RPC Service**
```bash
sudo systemctl daemon-reload
sudo systemctl enable solana-rpc
sudo systemctl start solana-rpc
```

## Monitoring

1. **Check Service Status**
```bash
sudo systemctl status solana-rpc
```

2. **View Logs**
```bash
journalctl -u solana-rpc -f
```

3. **Monitor Catchup**
```bash
solana catchup ~/validator-keypair.json
```

## Security Considerations

1. **Firewall Configuration**
```bash
sudo ufw allow 8899/tcp  # RPC port
sudo ufw allow 8900/tcp  # RPC Websocket port
sudo ufw allow 8001/tcp  # Gossip port
sudo ufw allow 8003-8020/tcp  # Port range
```

2. **RPC Authentication**
For private RPC endpoints, implement authentication using a reverse proxy like Nginx:

```bash
sudo apt install nginx
```

Example Nginx configuration for RPC authentication:
```nginx
server {
    listen 443 ssl;
    server_name your-rpc-domain.com;

    ssl_certificate /etc/letsencrypt/live/your-rpc-domain.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/your-rpc-domain.com/privkey.pem;

    location / {
        auth_basic "Restricted Access";
        auth_basic_user_file /etc/nginx/.htpasswd;
        
        proxy_pass http://localhost:8899;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
    }
}
```

## Usage with Your Wallet Generator

Update your `wallet_generator.ts` to use your custom RPC:

```typescript
const CUSTOM_RPC = {
  url: 'http://your-server-ip:8899',  // or https://your-rpc-domain.com
  username: 'your-username',  // if using authentication
  password: 'your-password'   // if using authentication
};

// Initialize connection with authentication if needed
const connection = new Connection(CUSTOM_RPC.url, {
  commitment: 'confirmed',
  httpHeaders: CUSTOM_RPC.username ? {
    'Authorization': 'Basic ' + Buffer.from(`${CUSTOM_RPC.username}:${CUSTOM_RPC.password}`).toString('base64')
  } : undefined
});
```

## Maintenance

1. **Regular Updates**
```bash
solana-install update
```

2. **Ledger Cleanup**
```bash
solana-ledger-tool --ledger /home/solana/ledger purge
```

3. **Monitoring Disk Space**
```bash
df -h /home/solana/ledger
```

## Cost Considerations

Running a Solana RPC node involves significant costs:
- Hardware: $3,000 - $5,000 initial investment
- Hosting: $500 - $1,000/month (depending on provider)
- Bandwidth: $200 - $500/month (depending on usage)
- Power: $100 - $200/month

Consider these costs when deciding between running your own node versus using existing RPC providers.

## Alternative: Light RPC Node

If you don't need full historical data, you can run a lighter version by modifying the systemd service configuration:

```bash
--limit-ledger-size 50000000 \  # Reduce ledger size
--no-snapshot-fetch \           # Don't fetch snapshots
--no-genesis-fetch \            # Don't fetch genesis
--no-incremental-snapshots \    # Disable incremental snapshots
```

This will require less storage and resources but won't provide full historical data. 