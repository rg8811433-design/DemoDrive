package com.demodrive.repository;

import com.demodrive.model.FileRecord;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface FileRecordRepository extends JpaRepository<FileRecord, Long> {

    List<FileRecord> findAllByUserIdOrderByUploadedAtDesc(Long userId);

    Optional<FileRecord> findByIdAndUserId(Long id, Long userId);
}
