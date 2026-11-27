package com.demodrive.dto;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.LocalDateTime;

public class UserDto {

    @Data
    @NoArgsConstructor
    @AllArgsConstructor
    @Builder
    public static class UserProfileResponse {
        private Long id;
        private String email;
        private Long quotaLimitBytes;
        private Long usedBytes;
        private Long remainingBytes;
        private LocalDateTime createdAt;
    }
}
