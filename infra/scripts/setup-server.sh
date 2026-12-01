#!/usr/bin/env bash
# ------------------------------------------------------------------
# Prepara uma VPS Ubuntu 24.04 nova para a Rádio Tora.
# Rode como root UMA vez:  bash setup-server.sh <usuario> "<sua chave ssh pública>"
# O que faz: atualizações automáticas, usuário sem root, SSH só com chave,
# firewall, fail2ban, Docker e bloqueio das portas internas do AzuraCast.
# ------------------------------------------------------------------
set -euo pipefail

USER_NAME="${1:?informe o nome do usuário (ex.: tora)}"
PUBKEY="${2:?informe sua chave SSH pública entre aspas}"
DJ_PORT="${DJ_PORT:-8005}"   # porta para locutores ao vivo (BUTT/Mixxx)

echo "==> Atualizando o sistema"
export DEBIAN_FRONTEND=noninteractive
apt-get update -y && apt-get -o Dpkg::Options::=--force-confold upgrade -y
apt-get install -y ca-certificates curl git ufw fail2ban unattended-upgrades sqlite3
dpkg-reconfigure -f noninteractive unattended-upgrades
timedatectl set-timezone America/Sao_Paulo

echo "==> Criando usuário $USER_NAME"
id "$USER_NAME" >/dev/null 2>&1 || adduser --disabled-password --gecos "" "$USER_NAME"
usermod -aG sudo "$USER_NAME"
echo "==> Defina uma senha para $USER_NAME (usada só no sudo; o login continua por chave)"
passwd "$USER_NAME"
install -d -m 700 -o "$USER_NAME" -g "$USER_NAME" "/home/$USER_NAME/.ssh"
echo "$PUBKEY" > "/home/$USER_NAME/.ssh/authorized_keys"
chown "$USER_NAME:$USER_NAME" "/home/$USER_NAME/.ssh/authorized_keys"
chmod 600 "/home/$USER_NAME/.ssh/authorized_keys"

echo "==> Endurecendo o SSH (só chave, sem root)"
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
ufw allow "$DJ_PORT"/tcp comment "AzuraCast DJ ao vivo"
ufw --force enable

echo "==> fail2ban (bloqueia força bruta no SSH)"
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

echo "==> Bloqueando acesso externo às portas internas do AzuraCast"
# O Docker ignora o ufw para portas publicadas. A cadeia DOCKER-USER resolve:
# 8080/8443 (painel interno, só o Caddy usa) e 8000-8499 (Icecast direto,
# os ouvintes usam /listen pelo HTTPS) ficam fechadas para fora, menos a porta do DJ.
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
Description=Rádio Tora - bloqueia portas internas publicadas pelo Docker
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
echo "Pronto! Antes de fechar esta sessão, teste em OUTRO terminal:"
echo "  ssh $USER_NAME@<ip-da-vps>"
echo "Próximo passo: docs/deploy.md, seção AzuraCast."
