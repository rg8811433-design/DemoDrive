package com.demodrive.service;

import com.demodrive.dto.FileDto;
import com.demodrive.exception.QuotaExceededException;
import com.demodrive.exception.ResourceNotFoundException;
import com.demodrive.exception.StorageException;
import com.demodrive.model.FileRecord;
import com.demodrive.model.User;
import com.demodrive.repository.FileRecordRepository;
import com.demodrive.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.io.InputStream;
import java.util.List;
import java.util.UUID;

@Slf4j
@Service
@RequiredArgsConstructor
public class FileService {

    private final UserRepository userRepository;
    private final FileRecordRepository fileRecordRepository;
    private final S3StorageService s3StorageService;

    /**
     * Upload a file with strict pessimistic concurrency lock on User,
     * quota check against 10 MB limit, S3 upload, and compensating rollback.
     */
    @Transactional
    public FileDto.FileUploadResponse uploadFile(Long userId, MultipartFile multipartFile) {
        if (multipartFile == null || multipartFile.isEmpty()) {
            throw new IllegalArgumentException("File cannot be empty");
        }

        long incomingBytes = multipartFile.getSize();
        String originalFilename = sanitizeFilename(multipartFile.getOriginalFilename());
        String contentType = multipartFile.getContentType() != null ? multipartFile.getContentType() : "application/octet-stream";

        log.info("Processing file upload: userId={}, fileName={}, sizeBytes={}", userId, originalFilename, incomingBytes);

        // 1. Acquire Pessimistic Write Lock on user row (SELECT ... FOR UPDATE)
        User user = userRepository.findByIdWithPessimisticLock(userId)
                .orElseThrow(() -> new ResourceNotFoundException("User not found: " + userId));

        // 2. Strict Quota Check
        long newUsedBytes = user.getUsedBytes() + incomingBytes;
        if (newUsedBytes > user.getQuotaLimitBytes()) {
            long remaining = Math.max(0L, user.getQuotaLimitBytes() - user.getUsedBytes());
            log.warn("Upload rejected: Quota exceeded for userId={}. Used={}, Incoming={}, Limit={}",
                    userId, user.getUsedBytes(), incomingBytes, user.getQuotaLimitBytes());
            throw new QuotaExceededException(String.format(
                    "Upload failed: File size (%d bytes) exceeds your remaining quota (%d bytes). Account quota limit is %d bytes (10 MB).",
                    incomingBytes, remaining, user.getQuotaLimitBytes()
            ));
        }

        // 3. Prepare S3 Key: users/{userId}/{fileId}_{originalFilename}
        String fileUniqueId = UUID.randomUUID().toString();
        String s3Key = String.format("users/%d/%s_%s", userId, fileUniqueId, originalFilename);

        // 4. Stream file to Amazon S3
        try (InputStream inputStream = multipartFile.getInputStream()) {
            s3StorageService.uploadFile(s3Key, inputStream, incomingBytes, contentType);
        } catch (Exception ex) {
            log.error("S3 upload failed for userId={}, s3Key={}: {}", userId, s3Key, ex.getMessage(), ex);
            // S3 upload failed before DB update: Spring Transaction will rollback, used_bytes remains unchanged.
            throw new StorageException("Failed to upload file to cloud storage: " + ex.getMessage(), ex);
        }

        // 5. Persist DB record and update user.used_bytes (with compensating rollback guard)
        FileRecord fileRecord;
        try {
            fileRecord = FileRecord.builder()
                    .user(user)
                    .fileName(originalFilename)
                    .s3Key(s3Key)
                    .sizeBytes(incomingBytes)
                    .contentType(contentType)
                    .build();

            fileRecord = fileRecordRepository.save(fileRecord);

            user.setUsedBytes(newUsedBytes);
            userRepository.save(user);
        } catch (Exception dbEx) {
            // Compensating Rollback: Clean up orphaned object from S3
            log.error("Database commit failed after S3 upload. Performing compensating rollback on S3 key: {}", s3Key, dbEx);
            try {
                s3StorageService.deleteFile(s3Key);
            } catch (Exception s3CleanEx) {
                log.error("Compensating rollback failed to delete orphaned S3 key {}: {}", s3Key, s3CleanEx.getMessage());
            }
            throw new StorageException("Database persistence failed during upload: " + dbEx.getMessage(), dbEx);
        }

        long remainingBytes = Math.max(0L, user.getQuotaLimitBytes() - user.getUsedBytes());
        log.info("File upload complete: fileId={}, userId={}, newUsedBytes={}/{}",
                fileRecord.getId(), userId, user.getUsedBytes(), user.getQuotaLimitBytes());

        return FileDto.FileUploadResponse.builder()
                .file(mapToFileResponse(fileRecord))
                .usedBytes(user.getUsedBytes())
                .quotaLimitBytes(user.getQuotaLimitBytes())
                .remainingBytes(remainingBytes)
                .build();
    }

    /**
     * List all files owned by authenticated user.
     */
    @Transactional(readOnly = true)
    public List<FileDto.FileResponse> listFiles(Long userId) {
        return fileRecordRepository.findAllByUserIdOrderByUploadedAtDesc(userId)
                .stream()
                .map(this::mapToFileResponse)
                .toList();
    }

    /**
     * Generate short-lived S3 Pre-signed URL after verifying ownership.
     */
    @Transactional(readOnly = true)
    public FileDto.PresignedUrlResponse generateDownloadUrl(Long userId, Long fileId) {
        FileRecord file = fileRecordRepository.findByIdAndUserId(fileId, userId)
                .orElseThrow(() -> new ResourceNotFoundException("File not found or not owned by user: " + fileId));

        String presignedUrl = s3StorageService.generatePresignedDownloadUrl(file.getS3Key(), file.getFileName());

        return FileDto.PresignedUrlResponse.builder()
                .presignedUrl(presignedUrl)
                .expiresInSeconds(60L)
                .build();
    }

    /**
     * Delete file: verify ownership, update DB (delete record & subtract used_bytes)
     * inside @Transactional, then delete S3 object.
     */
    @Transactional
    public void deleteFile(Long userId, Long fileId) {
        log.info("Deleting file: userId={}, fileId={}", userId, fileId);

        User user = userRepository.findByIdWithPessimisticLock(userId)
                .orElseThrow(() -> new ResourceNotFoundException("User not found: " + userId));

        FileRecord file = fileRecordRepository.findByIdAndUserId(fileId, userId)
                .orElseThrow(() -> new ResourceNotFoundException("File not found or not owned by user: " + fileId));

        String s3Key = file.getS3Key();
        long reclaimedBytes = file.getSizeBytes();

        // Remove DB file record
        fileRecordRepository.delete(file);

        // Reclaim quota
        long updatedUsed = Math.max(0L, user.getUsedBytes() - reclaimedBytes);
        user.setUsedBytes(updatedUsed);
        userRepository.save(user);

        // Delete from S3 (relies on S3 Versioning / delete marker)
        try {
            s3StorageService.deleteFile(s3Key);
        } catch (Exception ex) {
            log.warn("S3 deleteObject failed for key={}, but DB quota reclaimed: {}", s3Key, ex.getMessage());
        }

        log.info("File deleted successfully: fileId={}, reclaimedBytes={}, newUsedBytes={}",
                fileId, reclaimedBytes, user.getUsedBytes());
    }

    private FileDto.FileResponse mapToFileResponse(FileRecord record) {
        return FileDto.FileResponse.builder()
                .id(record.getId())
                .fileName(record.getFileName())
                .s3Key(record.getS3Key())
                .sizeBytes(record.getSizeBytes())
                .contentType(record.getContentType())
                .uploadedAt(record.getUploadedAt())
                .build();
    }

    private String sanitizeFilename(String filename) {
        if (filename == null || filename.isBlank()) {
            return "unnamed_file";
        }
        return filename.replaceAll("[^a-zA-Z0-9._-]", "_");
    }
}
