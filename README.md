# 🚀 DemoDrive

> A secure, production-grade cloud storage and automated backup vault built with **React**, **Spring Boot**, **PostgreSQL**, and **Amazon Web Services (AWS)**.

---

## 📌 Executive Overview

**DemoDrive** is a cloud-native personal storage drive that provides per-user storage isolation, strict quota governance (10 MB quota limit), zero-credential cloud security via AWS IAM Instance Roles, high durability with dedicated Amazon EBS block volumes, and efficient media delivery using Amazon S3 Pre-signed URLs.

Designed for multi-developer collaboration and strict cloud governance, DemoDrive combines transactional consistency with cloud object storage, ensuring seamless file lifecycle management, atomic rollbacks on upload failures, and instant quota reclamation upon deletion.

---

## 🏗️ System Architecture & Infrastructure

### 1. High-Level Architecture Diagram

```mermaid
flowchart TD
    subgraph ClientLayer ["Client & Evaluators (Public Internet)"]
        Browser["React Single Page Application (SPA)\n• Auth Forms\n• Drag-and-Drop Uploader\n• Quota Progress Bar\n• File Manager UI"]
        Evaluator["External Evaluators & Developers"]
    end

    subgraph AWSCloud ["AWS Cloud (Root Account Secured with MFA)"]
        subgraph VPC ["Custom Amazon VPC (10.0.0.0/16)"]
            subgraph PublicSubnet ["Public Subnet"]
                IGW["Internet Gateway"]
                SG["Security Group\n• HTTP/HTTPS (0.0.0.0/0)\n• SSH Port 22 (Authorized IPs)"]
                
                subgraph EC2Instance ["Amazon EC2 (Linux Host)"]
                    IAMRole["IAM Instance Profile Role\n(Temporary STS Credentials)"]
                    Nginx["Nginx Web Server\n(Hosts React Production Build)"]
                    SpringBoot["Spring Boot Backend (REST API)\n• Security & JWT Auth\n• StorageService\n• QuotaManager & Pessimistic Locks"]
                end
            end

            subgraph StoragePersistence ["Block Storage & Database"]
                EBS["Amazon EBS Volume\nMounted at /mnt/ebs-db\n(PostgreSQL Data Files & Logs)"]
                Snapshots[("Scheduled EBS Snapshots\nPoint-in-Time Recovery")]
            end
        end

        subgraph S3Storage ["Object Storage Layer"]
            S3Bucket[("Amazon S3 Private Bucket\n• Block Public Access: ON\n• S3 Versioning: Enabled\n• users/{userId}/{fileId}_{filename}")]
        end
    end

    %% Network & Traffic Flows
    Evaluator -->|HTTP / HTTPS| IGW
    Browser -->|HTTP / HTTPS| IGW
    IGW --> SG
    SG --> Nginx
    Nginx -->|Reverse Proxy / Direct| SpringBoot

    %% Internal EC2 to Storage Flows
    SpringBoot -->|JPA / JDBC Read/Write| EBS
    EBS -.->|Checkpoints & Snapshots| Snapshots
    SpringBoot -->|AWS SDK v2 via IAM Role| S3Bucket
    SpringBoot -.->|Issues Pre-Signed Download URL (60s)| Browser
    Browser ==>|Direct S3 Download via Pre-signed URL| S3Bucket
```

### 2. Infrastructure & Component Roles

| Component | Technology / AWS Service | Role & Responsibility |
| :--- | :--- | :--- |
| **Frontend** | React (SPA) | Responsive dashboard featuring drag-and-drop file uploads, dynamic 10 MB quota progress meter, file table, and direct-to-S3 download triggers. |
| **Reverse Proxy & Host** | Nginx on EC2 | Serves compiled static React assets and forwards API calls to the Spring Boot application server. |
| **Backend API** | Spring Boot (Java) | Enforces authentication (JWT/BCrypt), multipart boundary verification, transactional database operations with pessimistic locks, and S3 SDK coordination. |
| **Virtual Network** | Amazon VPC (`10.0.0.0/16`) | Network perimeter with private/public routing segmentation, Internet Gateway (IGW), and stateful Security Groups. HTTP/HTTPS open to `0.0.0.0/0` for external evaluators; SSH (port 22) whitelisted strictly to developer IPs. |
| **Database Persistence** | PostgreSQL on Amazon EBS | Persistent raw block storage formatted and mounted to `/mnt/ebs-db`. Houses database catalogs, users, and file metadata. Independent from instance lifecycle with automated snapshot backup. |
| **Object Storage** | Amazon S3 | Private bucket storing actual uploaded binary blobs (`Block Public Access` strictly enabled). Objects organized as `users/{userId}/{fileId}_{originalFilename}` with S3 Versioning enabled. |
| **Identity & Security** | AWS IAM Instance Profile | Grants EC2 short-lived credentials via AWS STS (`s3:PutObject`, `s3:GetObject`, `s3:DeleteObject`). Eliminates hardcoded API secret keys in source code. |

---

## 🗄️ Database Design & Quota Math

### 1. Data Schema (PostgreSQL on EBS)

All storage counters are tracked in **exact integer bytes** (`BIGINT` / `long`) to eliminate floating-point rounding drift.

#### `users` Table
| Column | Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` / `BIGINT` | `PRIMARY KEY` | Unique identifier for the account |
| `email` | `VARCHAR(255)` | `UNIQUE, NOT NULL` | User email address / username |
| `password_hash` | `VARCHAR(255)` | `NOT NULL` | One-way BCrypt password hash |
| `quota_limit_bytes` | `BIGINT` | `DEFAULT 10485760` | Fixed quota limit: 10 MB (`10 * 1024 * 1024` bytes) |
| `used_bytes` | `BIGINT` | `DEFAULT 0` | Current aggregate bytes used by uploaded files |
| `created_at` | `TIMESTAMP` | `DEFAULT NOW()` | User creation timestamp |

#### `files` Table
| Column | Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` / `BIGINT` | `PRIMARY KEY` | Unique file record ID |
| `user_id` | `UUID` / `BIGINT` | `FOREIGN KEY (users.id)` | Ownership reference |
| `file_name` | `VARCHAR(255)` | `NOT NULL` | Original user-uploaded display filename |
| `s3_key` | `VARCHAR(512)` | `NOT NULL` | Full S3 object key (`users/{userId}/{fileId}_{filename}`) |
| `size_bytes` | `BIGINT` | `NOT NULL` | Exact byte count of the file payload |
| `content_type` | `VARCHAR(100)` | `NOT NULL` | File MIME type (e.g., `application/pdf`, `image/png`) |
| `uploaded_at` | `TIMESTAMP` | `DEFAULT NOW()` | Upload completion timestamp |

### 2. Quota Mathematics

$$\text{remaining\_bytes} = \text{quota\_limit\_bytes} - \text{used\_bytes}$$

* **Default Quota:** $10\text{ MB} = 10 \times 1024 \times 1024\text{ bytes} = 10,485,760\text{ bytes}$.
* **Example:**
  1. Initial state: $\text{used\_bytes} = 0$, $\text{remaining\_bytes} = 10,485,760\text{ bytes}$ ($10\text{ MB}$).
  2. Upload $4\text{ MB}$ ($4,194,304\text{ bytes}$):
     $$\text{used\_bytes} = 4,194,304\text{ bytes}$$
     $$\text{remaining\_bytes} = 10,485,760 - 4,194,304 = 6,291,456\text{ bytes } (6\text{ MB})$$

---

## 🔄 End-to-End Service Flows

### Flow A: File Upload with Concurrency Guard & Atomic Rollback
```mermaid
sequenceDiagram
    autonumber
    actor User as React Client
    participant API as Spring Boot (EC2)
    participant DB as PostgreSQL (EBS)
    participant S3 as Amazon S3 Bucket

    User->>API: POST /api/files/upload (multipart/form-data + Bearer Token)
    API->>API: Extract file.getSize() (incomingBytes)
    API->>DB: Begin @Transactional + SELECT ... FOR UPDATE (Pessimistic Lock on User)
    
    alt incomingBytes + user.used_bytes > quota_limit_bytes
        API-->>User: HTTP 400 / 413 "Exceeds 10 MB account quota" (Rollback TX)
    else Within Quota
        API->>S3: Stream bytes to users/{userId}/{fileId}_{filename}
        alt S3 Upload Fails
            API->>DB: Rollback Transaction (used_bytes unchanged)
            API-->>User: HTTP 500 / 502 "S3 Upload Failed"
        else S3 Upload Succeeded
            API->>DB: INSERT into files (...)
            API->>DB: UPDATE users SET used_bytes = used_bytes + incomingBytes
            alt DB Commit Fails
                API->>S3: S3Client.deleteObject(s3Key) (Compensating Rollback)
                API-->>User: HTTP 500 "Database persistence error"
            else DB Commit Success
                API-->>User: HTTP 201 Created (Metadata + new used_bytes)
                User->>User: Update UI Quota Meter & append file to table
            end
        end
    end
```

### Flow B: Secure Off-Loaded File Download (Pre-signed S3 URL)
```mermaid
sequenceDiagram
    autonumber
    actor User as React Client
    participant API as Spring Boot (EC2)
    participant S3 as Amazon S3 Bucket

    User->>API: GET /api/files/{fileId}/download (Auth Header)
    API->>API: Verify authentication & ownership (file.userId == currentUser.id)
    API->>API: S3Presigner generates short-lived URL (valid for 60s)
    API-->>User: HTTP 200 OK { presignedUrl: "https://s3.amazonaws.com/..." }
    User->>S3: GET direct request to presignedUrl
    S3-->>User: Stream binary file directly (Zero EC2 bandwidth consumed)
```

### Flow C: Account Registration & Authentication
```mermaid
sequenceDiagram
    autonumber
    actor User as React Client
    participant API as Spring Boot (EC2)
    participant DB as PostgreSQL (EBS)

    User->>API: POST /api/auth/register { email, password }
    API->>API: Validate input & hash password via BCrypt
    API->>DB: INSERT INTO users (email, password_hash, quota_limit_bytes=10485760, used_bytes=0)
    API-->>User: HTTP 201 Created + Signed JWT Token
    User->>API: GET /api/user/me (Authorization: Bearer <token>)
    API-->>User: HTTP 200 OK { used_bytes: 0, quota_limit_bytes: 10485760, remaining_bytes: 10485760 }
```

### Flow D: File Deletion & Quota Space Reclamation
```mermaid
sequenceDiagram
    autonumber
    actor User as React Client
    participant API as Spring Boot (EC2)
    participant DB as PostgreSQL (EBS)
    participant S3 as Amazon S3 Bucket

    User->>API: DELETE /api/files/{fileId}
    API->>API: Verify ownership & fetch file.size_bytes
    API->>S3: S3Client.deleteObject(file.s3_key) (Creates S3 Delete Marker)
    API->>DB: Begin @Transactional
    API->>DB: DELETE FROM files WHERE id = fileId
    API->>DB: UPDATE users SET used_bytes = used_bytes - file.size_bytes
    API->>DB: Commit Transaction
    API-->>User: HTTP 204 No Content
    User->>User: Re-render file list & reclaim progress bar space
```

---

## 🛡️ Reliability, Security & Edge Cases

| Scenario | Risk | Mitigation Strategy |
| :--- | :--- | :--- |
| **Concurrent Uploads** | Two simultaneous 6 MB uploads bypass the 10 MB limit | Backend applies database **pessimistic locking** (`PESSIMISTIC_WRITE` / `SELECT ... FOR UPDATE`) on the user record during quota calculation. |
| **S3 Network Drop** | S3 stream aborts mid-transfer | Quota counter is not incremented; transaction aborts; returns HTTP `502`/`500`. |
| **Database Commit Crash** | File lands in S3, but DB commit fails | Catch block triggers compensating transaction: calls S3 `DeleteObject` on the orphaned object. |
| **Huge Payloads** | Malicious requests exceeding memory limits | Spring Boot enforces strict multipart constraints (`spring.servlet.multipart.max-file-size=10MB`, `max-request-size=10MB`). |
| **Credential Exposure** | Leaked AWS keys in code repository | EC2 assumes an **IAM Instance Profile Role**. SDK pulls short-lived credentials via metadata service automatically. |
| **Accidental Deletions** | Human error or compromised keys delete files | S3 bucket has **S3 Versioning** enabled, retaining recoverable object revisions. |
| **Instance Hardware Failure** | EC2 termination or corruption | Database files reside on a standalone **EBS volume** with point-in-time **EBS Snapshots**. New instances can mount the restored snapshot directly. |

---

## 📡 REST API Reference

### Authentication
* `POST /api/auth/register` - Create account (email, password).
* `POST /api/auth/login` - Authenticate credentials and receive JWT.
* `GET /api/user/me` - Fetch profile, used bytes, quota limit, and remaining bytes.

### Files & Storage
* `POST /api/files/upload` - Upload a multipart file (`multipart/form-data`).
* `GET /api/files` - List metadata of all files owned by authenticated user.
* `GET /api/files/{id}/download` - Generate short-lived S3 Pre-signed URL (60 seconds).
* `DELETE /api/files/{id}` - Delete file from S3, remove DB record, and reclaim quota.

---

## 💻 Tech Stack Summary

* **Frontend:** React, HTML5, CSS3/Tailwind, Axios.
* **Backend:** Java 17+, Spring Boot, Spring Security (JWT), Spring Data JPA / Hibernate, AWS SDK for Java 2.x (`S3Client`, `S3Presigner`).
* **Database:** PostgreSQL running on persistent Amazon EBS storage.
* **Infrastructure:** AWS (EC2, EBS, S3, VPC, Security Groups, IAM Instance Profiles).
