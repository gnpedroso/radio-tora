#!/usr/bin/env bash
# ------------------------------------------------------------------
# Prepares a fresh Ubuntu 24.04 VPS for Rádio Tora.
# Run ONCE as root:  bash setup-server.sh <user> "<your public ssh key>"
# What it does: unattended upgrades, non-root admin user, key-only SSH,
# firewall, fail2ban, Docker, and blocking AzuraCast's internal ports.
# Full procedure: docs/deployment.md, section 3.
# ------------------------------------------------------------------
set -euo pipefail

USER_NAME="${1:?pass the user name (e.g. tora)}"
PUBKEY="${2:?pass your public SSH key in quotes}"
DJ_PORT="${DJ_PORT:-8005}"   # live DJ input (BUTT/Mixxx)

echo "==> Updating the system"
export DEBIAN_FRONTEND=noninteractive
apt-get update -y && apt-get -o Dpkg::Options::=--force-confold upgrade -y
apt-get install -y ca-certificates curl git ufw fail2ban unattended-upgrades sqlite3
dpkg-reconfigure -f noninteractive unattended-upgrades
timedatectl set-timezone America/Sao_Paulo

echo "==> Creating user $USER_NAME"
id "$USER_NAME" >/dev/null 2>&1 || adduser --disabled-password --gecos "" "$USER_NAME"
usermod -aG sudo "$USER_NAME"
echo "==> Set a password for $USER_NAME (used only for sudo; login stays key-only)"
passwd "$USER_NAME"
install -d -m 700 -o "$USER_NAME" -g "$USER_NAME" "/home/$USER_NAME/.ssh"
echo "$PUBKEY" > "/home/$USER_NAME/.ssh/authorized_keys"
chown "$USER_NAME:$USER_NAME" "/home/$USER_NAME/.ssh/authorized_keys"
chmod 600 "/home/$USER_NAME/.ssh/authorized_keys"

echo "==> Hardening SSH (keys only, no root)"
cat > /etc/ssh/sshd_config.d/10-radio-tora.conf <<CONF
PermitRootLogin no
PasswordAuthentication no
KbdInteractiveAuthentication no
PubkeyAuthentication yes
MaxAuthTries 3
X11Forwarding no
AllowUsers $USER_NAME
CONF
sshd -t && systemctl reload ssh

echo "==> Firewall"
ufw default deny incoming
ufw default allow outgoing
ufw allow OpenSSH
ufw allow 80/tcp
ufw allow 443/tcp
ufw allow 443/udp
ufw allow "$DJ_PORT"/tcp comment "AzuraCast live DJ"
ufw --force enable

echo "==> fail2ban (blocks SSH brute force)"
cat > /etc/fail2ban/jail.d/sshd.local <<CONF
[sshd]
enabled = true
maxretry = 5
bantime = 1h
CONF
systemctl enable --now fail2ban

echo "==> Docker"
if ! command -v docker >/dev/null; then
  curl -fsSL https://get.docker.com | sh
fi
usermod -aG docker "$USER_NAME"

echo "==> Blocking external access to AzuraCast's internal ports"
# Docker bypasses ufw for published ports. The DOCKER-USER chain fixes that:
# 8080/8443 (panel, only Caddy uses it), 2022 (SFTP) and 8000-8499 (raw Icecast;
# listeners use /listen over HTTPS) are closed to the outside, except the DJ port.
cat > /usr/local/sbin/radio-tora-firewall.sh <<SCRIPT
#!/usr/bin/env bash
set -e
IFACE=\$(ip route show default | awk '{print \$5; exit}')
iptables -N RADIO_TORA 2>/dev/null || iptables -F RADIO_TORA
iptables -A RADIO_TORA -p tcp -m conntrack --ctorigdstport $DJ_PORT -j RETURN
iptables -A RADIO_TORA -p tcp -m conntrack --ctorigdstport 8080 -j DROP
iptables -A RADIO_TORA -p tcp -m conntrack --ctorigdstport 8443 -j DROP
iptables -A RADIO_TORA -p tcp -m conntrack --ctorigdstport 2022 -j DROP
iptables -A RADIO_TORA -p tcp -m conntrack --ctorigdstport 8000:8499 -j DROP
iptables -D DOCKER-USER -i "\$IFACE" -j RADIO_TORA 2>/dev/null || true
iptables -I DOCKER-USER -i "\$IFACE" -j RADIO_TORA
SCRIPT
chmod 700 /usr/local/sbin/radio-tora-firewall.sh
cat > /etc/systemd/system/radio-tora-firewall.service <<UNIT
[Unit]
Description=Rádio Tora - block internal ports published by Docker
After=docker.service
Requires=docker.service

[Service]
Type=oneshot
ExecStart=/usr/local/sbin/radio-tora-firewall.sh
RemainAfterExit=yes

[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload
systemctl enable --now radio-tora-firewall.service

echo
echo "Done! Before closing this session, test in ANOTHER terminal:"
echo "  ssh $USER_NAME@<vps-ip>"
echo "Next step: docs/deployment.md, section 4 (AzuraCast)."
