package com.demodrive.service;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import software.amazon.awssdk.core.sync.RequestBody;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.model.DeleteObjectRequest;
import software.amazon.awssdk.services.s3.model.GetObjectRequest;
import software.amazon.awssdk.services.s3.model.PutObjectRequest;
import software.amazon.awssdk.services.s3.presigner.S3Presigner;
import software.amazon.awssdk.services.s3.presigner.model.GetObjectPresignRequest;
import software.amazon.awssdk.services.s3.presigner.model.PresignedGetObjectRequest;

import java.io.InputStream;
import java.time.Duration;

@Slf4j
@Service
@RequiredArgsConstructor
public class S3StorageService {

    private final S3Client s3Client;
    private final S3Presigner s3Presigner;

    @Value("${app.storage.s3-bucket:demodrive-vault-bucket}")
    private String bucketName;

    @Value("${app.storage.presigned-url-expiration-seconds:60}")
    private long presignedExpirationSeconds;

    /**
     * Upload an object stream to S3.
     */
    public void uploadFile(String s3Key, InputStream inputStream, long contentLength, String contentType) {
        log.info("Uploading object to S3: bucket={}, key={}, size={}", bucketName, s3Key, contentLength);
        PutObjectRequest putObjectRequest = PutObjectRequest.builder()
                .bucket(bucketName)
                .key(s3Key)
                .contentType(contentType)
                .contentLength(contentLength)
                .build();

        s3Client.putObject(putObjectRequest, RequestBody.fromInputStream(inputStream, contentLength));
        log.info("Successfully uploaded object to S3: key={}", s3Key);
    }

    /**
     * Generate a short-lived pre-signed download URL (default 60 seconds).
     */
    public String generatePresignedDownloadUrl(String s3Key, String originalFilename) {
        log.info("Generating presigned download URL for key: {}", s3Key);

        GetObjectRequest getObjectRequest = GetObjectRequest.builder()
                .bucket(bucketName)
                .key(s3Key)
                .responseContentDisposition("attachment; filename=\"" + originalFilename + "\"")
                .build();

        GetObjectPresignRequest presignRequest = GetObjectPresignRequest.builder()
                .signatureDuration(Duration.ofSeconds(presignedExpirationSeconds))
                .getObjectRequest(getObjectRequest)
                .build();

        PresignedGetObjectRequest presignedGetObjectRequest = s3Presigner.presignGetObject(presignRequest);
        return presignedGetObjectRequest.url().toString();
    }

    /**
     * Delete an object from S3. Creates an S3 Delete Marker when S3 Versioning is enabled.
     */
    public void deleteFile(String s3Key) {
        log.info("Deleting object from S3: bucket={}, key={}", bucketName, s3Key);
        try {
            DeleteObjectRequest deleteRequest = DeleteObjectRequest.builder()
                    .bucket(bucketName)
                    .key(s3Key)
                    .build();
            s3Client.deleteObject(deleteRequest);
            log.info("S3 deleteObject finished for key={}", s3Key);
        } catch (Exception ex) {
            log.error("Failed to delete S3 object key={}: {}", s3Key, ex.getMessage(), ex);
            throw ex;
        }
    }
}
