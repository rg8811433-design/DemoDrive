package com.demodrive.controller;

import com.demodrive.dto.FileDto;
import com.demodrive.security.UserPrincipal;
import com.demodrive.service.FileService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.util.List;

@RestController
@RequestMapping("/api/files")
@RequiredArgsConstructor
public class FileController {

    private final FileService fileService;

    @PostMapping(value = "/upload", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<FileDto.FileUploadResponse> uploadFile(
            @AuthenticationPrincipal UserPrincipal currentUser,
            @RequestParam("file") MultipartFile file) {

        FileDto.FileUploadResponse response = fileService.uploadFile(currentUser.getId(), file);
        return new ResponseEntity<>(response, HttpStatus.CREATED);
    }

    @GetMapping
    public ResponseEntity<List<FileDto.FileResponse>> listFiles(
            @AuthenticationPrincipal UserPrincipal currentUser) {

        List<FileDto.FileResponse> files = fileService.listFiles(currentUser.getId());
        return ResponseEntity.ok(files);
    }

    @GetMapping("/{id}/download")
    public ResponseEntity<FileDto.PresignedUrlResponse> getDownloadUrl(
            @AuthenticationPrincipal UserPrincipal currentUser,
            @PathVariable("id") Long id) {

        FileDto.PresignedUrlResponse response = fileService.generateDownloadUrl(currentUser.getId(), id);
        return ResponseEntity.ok(response);
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> deleteFile(
            @AuthenticationPrincipal UserPrincipal currentUser,
            @PathVariable("id") Long id) {

        fileService.deleteFile(currentUser.getId(), id);
        return ResponseEntity.noContent().build();
    }
}
