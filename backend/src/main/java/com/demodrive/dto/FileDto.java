package com.demodrive.dto;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.LocalDateTime;

public class FileDto {

    @Data
    @NoArgsConstructor
    @AllArgsConstructor
    @Builder
    public static class FileResponse {
        private Long id;
        private String fileName;
        private String s3Key;
        private Long sizeBytes;
        private String contentType;
        private LocalDateTime uploadedAt;
    }

    @Data
    @NoArgsConstructor
    @AllArgsConstructor
    @Builder
    public static class FileUploadResponse {
        private FileResponse file;
        private Long usedBytes;
        private Long quotaLimitBytes;
        private Long remainingBytes;
    }

    @Data
    @NoArgsConstructor
    @AllArgsConstructor
    @Builder
    public static class PresignedUrlResponse {
        private String presignedUrl;
        private Long expiresInSeconds;
    }
}
