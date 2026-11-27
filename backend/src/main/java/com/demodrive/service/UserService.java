package com.demodrive.service;

import com.demodrive.dto.AuthDto;
import com.demodrive.dto.UserDto;
import com.demodrive.model.User;
import com.demodrive.repository.UserRepository;
import com.demodrive.security.JwtService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Slf4j
@Service
@RequiredArgsConstructor
public class UserService {

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtService jwtService;
    private final AuthenticationManager authenticationManager;

    @Value("${app.storage.quota-limit-bytes:10485760}")
    private Long defaultQuotaLimitBytes;

    @Transactional
    public AuthDto.AuthResponse register(AuthDto.RegisterRequest request) {
        String email = request.getEmail().trim().toLowerCase();
        if (userRepository.existsByEmail(email)) {
            throw new IllegalArgumentException("User with email " + email + " already exists");
        }

        User user = User.builder()
                .email(email)
                .passwordHash(passwordEncoder.encode(request.getPassword()))
                .quotaLimitBytes(defaultQuotaLimitBytes)
                .usedBytes(0L)
                .build();

        User savedUser = userRepository.save(user);
        log.info("New user registered successfully: id={}, email={}", savedUser.getId(), savedUser.getEmail());

        String token = jwtService.generateToken(savedUser.getId(), savedUser.getEmail());

        return AuthDto.AuthResponse.builder()
                .token(token)
                .tokenType("Bearer")
                .userId(savedUser.getId())
                .email(savedUser.getEmail())
                .build();
    }

    public AuthDto.AuthResponse login(AuthDto.LoginRequest request) {
        String email = request.getEmail().trim().toLowerCase();
        authenticationManager.authenticate(
                new UsernamePasswordAuthenticationToken(email, request.getPassword())
        );

        User user = userRepository.findByEmail(email)
                .orElseThrow(() -> new IllegalArgumentException("User not found: " + email));

        String token = jwtService.generateToken(user.getId(), user.getEmail());

        return AuthDto.AuthResponse.builder()
                .token(token)
                .tokenType("Bearer")
                .userId(user.getId())
                .email(user.getEmail())
                .build();
    }

    @Transactional(readOnly = true)
    public UserDto.UserProfileResponse getProfile(Long userId) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new IllegalArgumentException("User not found with id: " + userId));

        long remainingBytes = Math.max(0L, user.getQuotaLimitBytes() - user.getUsedBytes());

        return UserDto.UserProfileResponse.builder()
                .id(user.getId())
                .email(user.getEmail())
                .quotaLimitBytes(user.getQuotaLimitBytes())
                .usedBytes(user.getUsedBytes())
                .remainingBytes(remainingBytes)
                .createdAt(user.getCreatedAt())
                .build();
    }
}
