#!/bin/bash
set -e

echo "This legacy host installer is disabled for the current demo."
echo "Use docker compose as documented in README.md; response actions are simulation-only."
exit 1

echo "=== IDPS Detection Worker Deployment Script ==="
echo ""

# Colors
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
NC='\033[0m'

# Check if running as root
if [ "$EUID" -eq 0 ]; then 
   echo -e "${RED}ERROR: Do not run this script as root${NC}"
   echo "Run as regular user with sudo privileges"
   exit 1
fi

echo -e "${YELLOW}Step 1: Creating directories...${NC}"
sudo mkdir -p /var/log/idps
sudo mkdir -p /etc/idps
sudo mkdir -p /etc/iptables
sudo chown $USER:$USER /var/log/idps
echo -e "${GREEN}✓ Directories created${NC}"

echo ""
echo -e "${YELLOW}Step 2: Creating configuration files...${NC}"

# Create whitelist
if [ ! -f /etc/idps/ip_whitelist.txt ]; then
    echo -e "127.0.0.1\n::1\nlocalhost" | sudo tee /etc/idps/ip_whitelist.txt > /dev/null
    echo -e "${GREEN}✓ Created /etc/idps/ip_whitelist.txt${NC}"
else
    echo "  Whitelist already exists, skipping"
fi

# Create admin IPs file
if [ ! -f /etc/idps/admin_ips.txt ]; then
    echo "# Add admin IP addresses here (one per line)" | sudo tee /etc/idps/admin_ips.txt > /dev/null
    echo "192.168.1.100" | sudo tee -a /etc/idps/admin_ips.txt > /dev/null
    echo -e "${GREEN}✓ Created /etc/idps/admin_ips.txt${NC}"
    echo -e "${YELLOW}  ⚠ Edit /etc/idps/admin_ips.txt to add your admin IPs${NC}"
else
    echo "  Admin IPs file already exists, skipping"
fi

# Copy detection worker config
if [ ! -f /etc/idps/detection_worker.conf ]; then
    if [ -f detection_worker.conf.example ]; then
        sudo cp detection_worker.conf.example /etc/idps/detection_worker.conf
        echo -e "${GREEN}✓ Created /etc/idps/detection_worker.conf${NC}"
    else
        echo -e "${YELLOW}  ⚠ detection_worker.conf.example not found, skipping${NC}"
    fi
else
    echo "  Config already exists, skipping"
fi

echo ""
echo -e "${YELLOW}Step 3: Installing Python dependencies...${NC}"
if [ -f requirements_detection.txt ]; then
    pip3 install -r requirements_detection.txt --user
    echo -e "${GREEN}✓ Dependencies installed${NC}"
else
    echo -e "${YELLOW}  ⚠ requirements_detection.txt not found, skipping${NC}"
fi

echo ""
echo -e "${YELLOW}Step 4: Configuring sudo access for iptables...${NC}"
if [ -f docs/sudoers.d_idps ]; then
    sudo cp docs/sudoers.d_idps /etc/sudoers.d/idps
    sudo chmod 0440 /etc/sudoers.d/idps
    echo -e "${GREEN}✓ Sudo access configured${NC}"
else
    echo -e "${RED}  ✗ docs/sudoers.d_idps not found${NC}"
    echo "  Creating default sudoers file..."
    sudo bash -c "cat > /etc/sudoers.d/idps << 'SUDOEOF'
# IDPS Detection Worker - iptables access
$USER ALL=(ALL) NOPASSWD: /usr/sbin/iptables, /usr/sbin/ip6tables, /usr/sbin/iptables-save, /usr/sbin/iptables-restore
SUDOEOF"
    sudo chmod 0440 /etc/sudoers.d/idps
    echo -e "${GREEN}✓ Default sudoers file created${NC}"
fi

echo ""
echo -e "${YELLOW}Step 5: Installing systemd service...${NC}"
if [ -f idps-detection.service ]; then
    sudo cp idps-detection.service /etc/systemd/system/
    sudo systemctl daemon-reload
    echo -e "${GREEN}✓ Systemd service installed${NC}"
else
    echo -e "${YELLOW}  ⚠ idps-detection.service not found, skipping${NC}"
fi

echo ""
echo -e "${YELLOW}Step 6: Applying database migrations...${NC}"
if [ -d service/detection_api ]; then
    cd service/detection_api
    if [ -d venv ]; then
        source venv/bin/activate
        alembic upgrade head
        deactivate
        cd ../..
        echo -e "${GREEN}✓ Database migrations applied${NC}"
    else
        cd ../..
        echo -e "${YELLOW}  ⚠ Virtual environment not found, skipping migrations${NC}"
    fi
else
    echo -e "${YELLOW}  ⚠ service/detection_api not found, skipping migrations${NC}"
fi

echo ""
echo -e "${GREEN}=== Deployment Complete! ===${NC}"
echo ""
echo "Next steps:"
echo "1. Edit /etc/idps/admin_ips.txt with your admin IPs"
echo "2. Edit /etc/idps/detection_worker.conf if needed"
echo "3. Start the service:"
echo "   sudo systemctl enable idps-detection"
echo "   sudo systemctl start idps-detection"
echo ""
echo "4. Check status:"
echo "   sudo systemctl status idps-detection"
echo "   curl http://localhost:8001/health"
echo ""
echo "5. View logs:"
echo "   sudo journalctl -u idps-detection -f"
echo "   tail -f /var/log/idps/detection_worker.log"
