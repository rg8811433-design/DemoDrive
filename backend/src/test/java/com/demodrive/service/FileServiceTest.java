package com.demodrive.service;

import com.demodrive.dto.FileDto;
import com.demodrive.exception.QuotaExceededException;
import com.demodrive.model.FileRecord;
import com.demodrive.model.User;
import com.demodrive.repository.FileRecordRepository;
import com.demodrive.repository.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.mock.web.MockMultipartFile;

import java.io.InputStream;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class FileServiceTest {

    @Mock
    private UserRepository userRepository;

    @Mock
    private FileRecordRepository fileRecordRepository;

    @Mock
    private S3StorageService s3StorageService;

    @InjectMocks
    private FileService fileService;

    private User testUser;

    @BeforeEach
    void setUp() {
        testUser = User.builder()
                .id(1L)
                .email("test@demodrive.com")
                .passwordHash("hashed")
                .quotaLimitBytes(10485760L) // 10 MB
                .usedBytes(0L)
                .build();
    }

    @Test
    @DisplayName("Upload succeeds when file size is within 10 MB quota")
    void testUploadFile_Success() {
        // 4 MB file = 4 * 1024 * 1024 = 4194304 bytes
        byte[] content = new byte[4 * 1024 * 1024];
        MockMultipartFile file = new MockMultipartFile("file", "document.pdf", "application/pdf", content);

        when(userRepository.findByIdWithPessimisticLock(1L)).thenReturn(Optional.of(testUser));
        when(fileRecordRepository.save(any(FileRecord.class))).thenAnswer(invocation -> {
            FileRecord fr = invocation.getArgument(0);
            fr.setId(100L);
            return fr;
        });

        FileDto.FileUploadResponse response = fileService.uploadFile(1L, file);

        assertNotNull(response);
        assertEquals(4194304L, response.getUsedBytes());
        assertEquals(10485760L - 4194304L, response.getRemainingBytes());
        verify(s3StorageService, times(1)).uploadFile(anyString(), any(InputStream.class), eq(4194304L), eq("application/pdf"));
        verify(userRepository, times(1)).save(testUser);
    }

    @Test
    @DisplayName("Upload fails and throws QuotaExceededException when exceeding 10 MB quota")
    void testUploadFile_ExceedsQuota() {
        // Set user already having 9 MB used
        testUser.setUsedBytes(9 * 1024 * 1024L);

        // Incoming file is 2 MB -> total 11 MB > 10 MB limit
        byte[] content = new byte[2 * 1024 * 1024];
        MockMultipartFile file = new MockMultipartFile("file", "big.zip", "application/zip", content);

        when(userRepository.findByIdWithPessimisticLock(1L)).thenReturn(Optional.of(testUser));

        QuotaExceededException exception = assertThrows(QuotaExceededException.class, () -> {
            fileService.uploadFile(1L, file);
        });

        assertTrue(exception.getMessage().contains("exceeds your remaining quota"));
        verify(s3StorageService, never()).uploadFile(anyString(), any(), anyLong(), anyString());
        verify(fileRecordRepository, never()).save(any());
    }

    @Test
    @DisplayName("Delete file reclaims quota from user.used_bytes")
    void testDeleteFile_ReclaimsQuota() {
        testUser.setUsedBytes(5 * 1024 * 1024L);
        FileRecord fileRecord = FileRecord.builder()
                .id(10L)
                .user(testUser)
                .fileName("test.png")
                .s3Key("users/1/uuid_test.png")
                .sizeBytes(2 * 1024 * 1024L) // 2 MB
                .contentType("image/png")
                .build();

        when(userRepository.findByIdWithPessimisticLock(1L)).thenReturn(Optional.of(testUser));
        when(fileRecordRepository.findByIdAndUserId(10L, 1L)).thenReturn(Optional.of(fileRecord));

        fileService.deleteFile(1L, 10L);

        // 5 MB - 2 MB = 3 MB remaining used
        assertEquals(3 * 1024 * 1024L, testUser.getUsedBytes());
        verify(fileRecordRepository, times(1)).delete(fileRecord);
        verify(s3StorageService, times(1)).deleteFile("users/1/uuid_test.png");
        verify(userRepository, times(1)).save(testUser);
    }
}
