# AWS Handoff Guide: DemoDrive Cloud Deployment

This document provides exact deployment commands, systemd unit configurations, environment variables, Nginx configurations, and cloud infrastructure checklists for deploying **DemoDrive** on **Amazon Web Services (AWS)**.

---

## 1. System Architecture Review

```
[Evaluators / Clients] (0.0.0.0/0)
          │  HTTP / HTTPS
          ▼
   [Internet Gateway]
          │
    [Amazon VPC (10.0.0.0/16)]
          │
  [Security Group] ── Allow HTTP/HTTPS (Port 80/443), SSH Port 22 (Whitelisted Dev IP)
          │
  [Amazon EC2 Instance]
   ├── Nginx (Port 80) ── Hosts compiled React Single Page App + reverse-proxies /api/
   ├── Spring Boot (Port 8080) ── Runs as a systemd service, uses EC2 IAM Instance Profile
   └── PostgreSQL 16 ── Runs on EC2, persistent data directory mounted on Amazon EBS
          │
  [Amazon EBS Volume] ── Formatted (ext4/xfs), mounted at `/mnt/ebs-db` (Snapshots enabled)
          │
  [Amazon S3 Private Bucket] ── Versioning ON, Block Public Access ON (pre-signed download URLs)
```

---

## 2. EC2 Instance Environment Variables & Config Keys

### A. Spring Boot Backend Environment Variables
Set these in `/etc/demodrive/backend.env` on your EC2 host:

```bash
# AWS Cloud Configuration (IAM Instance Profile provides AWS credentials via STS automatically)
AWS_REGION=us-east-1
APP_S3_BUCKET=demodrive-vault-bucket-unique-suffix

# Database Configuration (PostgreSQL running with data on /mnt/ebs-db)
SPRING_DATASOURCE_URL=jdbc:postgresql://localhost:5432/demodrive
SPRING_DATASOURCE_USERNAME=demodrive_user
SPRING_DATASOURCE_PASSWORD=StrongDatabasePassword123!

# Security & Quota Settings
APP_JWT_SECRET=404E635266556A586E3272357538782F413F4428472B4B6250645367566B5970
APP_CORS_ALLOWED_ORIGINS=http://YOUR_EC2_PUBLIC_IP,https://YOUR_DOMAIN.com,http://localhost:3000

# Server Port
PORT=8080
```

> **Note on AWS Credentials:** Do **NOT** set `AWS_ACCESS_KEY_ID` or `AWS_SECRET_ACCESS_KEY` on EC2. The AWS SDK v2 will automatically detect the **IAM Instance Profile Role** attached to your EC2 instance via the instance metadata service (IMDSv2).

### B. React Frontend Build Environment Variable
When building the React frontend, pass your EC2 public IP or domain name:

```bash
# In frontend/.env.production or passed via command line
VITE_API_URL=http://YOUR_EC2_PUBLIC_IP:8080
# Or if Nginx reverse-proxies /api/ on port 80:
# VITE_API_URL=http://YOUR_EC2_PUBLIC_IP
```

---

## 3. Step-by-Step Build & Run Commands on EC2

### Step 1: Package the Spring Boot Backend (JAR)

Run this on your dev machine or EC2 build host:
```bash
cd backend
mvn clean package -DskipTests
# The packaged artifact is located at:
# backend/target/demodrive-backend-1.0.0.jar
```

Copy the JAR to the EC2 production location:
```bash
sudo mkdir -p /opt/demodrive /etc/demodrive
sudo cp target/demodrive-backend-1.0.0.jar /opt/demodrive/demodrive-backend.jar
sudo chown -R ubuntu:ubuntu /opt/demodrive /etc/demodrive
```

### Step 2: Configure Spring Boot Systemd Service

Create the service unit file `/etc/systemd/system/demodrive-backend.service`:

```ini
[Unit]
Description=DemoDrive Spring Boot Cloud Storage Service
After=syslog.target network.target postgresql.service

[Service]
Type=simple
User=ubuntu
Group=ubuntu
EnvironmentFile=/etc/demodrive/backend.env
ExecStart=/usr/bin/java -Xms256m -Xmx512m -jar /opt/demodrive/demodrive-backend.jar
Restart=always
RestartSec=10
StandardOutput=syslog
StandardError=syslog
SyslogIdentifier=demodrive-backend

[Install]
WantedBy=multi-user.target
```

Enable and start the service:
```bash
sudo systemctl daemon-reload
sudo systemctl enable demodrive-backend
sudo systemctl start demodrive-backend
sudo systemctl status demodrive-backend
```

Check live logs:
```bash
journalctl -u demodrive-backend -f
```

---

### Step 3: Build & Host React Frontend with Nginx

1. Build static production assets:
```bash
cd frontend
export VITE_API_URL=http://<YOUR_EC2_PUBLIC_IP>:8080
npm install
npm run build
```

2. Deploy compiled files to `/var/www/demodrive`:
```bash
sudo mkdir -p /var/www/demodrive
sudo cp -r dist/* /var/www/demodrive/
sudo chown -R www-data:www-data /var/www/demodrive
```

3. Nginx Site Configuration (`/etc/nginx/sites-available/demodrive`):
```nginx
server {
    listen 80;
    server_name YOUR_EC2_PUBLIC_IP; # Or your domain

    root /var/www/demodrive;
    index index.html;

    # Handle React Client-Side Routing
    location / {
        try_files $uri $uri/ /index.html;
    }

    # Reverse proxy API requests to Spring Boot
    location /api/ {
        proxy_pass http://127.0.0.1:8080/api/;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_cache_bypass $http_upgrade;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;

        # Allow 12 MB uploads for quota enforcement
        client_max_body_size 12M;
    }

    error_page 500 502 503 504 /50x.html;
    location = /50x.html {
        root /usr/share/nginx/html;
    }
}
```

Enable site and restart Nginx:
```bash
sudo ln -s /etc/nginx/sites-available/demodrive /etc/nginx/sites-enabled/
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t
sudo systemctl restart nginx
```

---

### Step 4: Mount EBS Volume for PostgreSQL Persistence

1. Identify attached EBS block device:
```bash
lsblk
# Identify disk, e.g. /dev/xvdf or /dev/nvme1n1
```

2. Format file system (only on first creation!):
```bash
sudo mkfs -t ext4 /dev/nvme1n1
```

3. Create mount directory and mount volume:
```bash
sudo mkdir -p /mnt/ebs-db
sudo mount /dev/nvme1n1 /mnt/ebs-db
```

4. Persist mount in `/etc/fstab` (using UUID):
```bash
# Get UUID
sudo blkid /dev/nvme1n1
# Add entry to /etc/fstab:
# UUID=xxxx-xxxx-xxxx /mnt/ebs-db ext4 defaults,nofail 0 2
```

5. Move PostgreSQL data directory to `/mnt/ebs-db`:
```bash
sudo systemctl stop postgresql
sudo cp -R -p /var/lib/postgresql /mnt/ebs-db/
# Edit /etc/postgresql/16/main/postgresql.conf:
# data_directory = '/mnt/ebs-db/postgresql/16/main'
sudo systemctl start postgresql
```

---

## 4. "What to Share with Your AI Cloud Mentor" Checklist

When opening your next chat or asking your AI Cloud Mentor for step-by-step guidance, copy and paste this filled checklist:

```markdown
### DemoDrive AWS Deployment Details

1. **AWS Region:** [e.g., us-east-1]
2. **VPC CIDR:** [e.g., 10.0.0.0/16]
3. **Subnet ID:** [e.g., subnet-0a1b2c3d4e (Public Subnet)]
4. **Internet Gateway Attached:** [Yes / No]
5. **EC2 Instance Type & ID:** [e.g., t3.micro / t3.small, i-0123456789abcdef0]
6. **EC2 Public IP:** [e.g., 54.210.xx.xx]
7. **Security Group Rules:**
   - Inbound Port 80 (HTTP) -> 0.0.0.0/0
   - Inbound Port 443 (HTTPS) -> 0.0.0.0/0
   - Inbound Port 22 (SSH) -> [My IP / 0.0.0.0/0]
   - Inbound Port 8080 (optional direct Spring Boot test) -> [My IP]
8. **IAM Instance Profile Role Name:** [e.g., DemoDriveEC2S3Role]
   - Attached Policies:
     - `s3:PutObject`
     - `s3:GetObject`
     - `s3:DeleteObject`
     - Resource: `arn:aws:s3:::demodrive-vault-bucket/*`
9. **Amazon S3 Bucket Name:** [e.g., demodrive-vault-bucket-unique123]
   - S3 Versioning: [Enabled]
   - Block Public Access: [All Enabled]
10. **Amazon EBS Volume:**
    - Volume ID: [e.g., vol-0987654321fedcba0]
    - Size: [e.g., 20 GiB, gp3]
    - Mount Path: `/mnt/ebs-db`
    - Automated Snapshots: [AWS Data Lifecycle Manager (DLM) or manual]
11. **Current Command / Step Being Executed:** [e.g., "Mounting EBS volume" or "Starting Spring Boot systemd service"]
12. **Error Logs (if any):**
    ```
    [Paste journalctl -u demodrive-backend -n 50 or nginx error.log here]
    ```
```
