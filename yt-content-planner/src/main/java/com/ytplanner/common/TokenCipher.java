package com.ytplanner.common;

import com.ytplanner.config.AppProperties;
import org.springframework.stereotype.Component;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.SecureRandom;
import java.util.Base64;

/**
 * Encrypts sensitive tokens (e.g. YouTube OAuth tokens) with AES-256-GCM before storing in H2.
 * Uses APP_ENCRYPTION_KEY (Base64 32 bytes) when provided, otherwise creates a persisted local key file
 * under the configured app data directory.
 */
@Component
public class TokenCipher {

    private static final int GCM_IV_LENGTH = 12;
    private static final int GCM_TAG_BITS = 128;
    private final SecretKey key;
    private final SecureRandom random = new SecureRandom();

    public TokenCipher(AppProperties properties) {
        this.key = loadOrCreateKey(properties);
    }

    private SecretKey loadOrCreateKey(AppProperties properties) {
        String configured = properties.encryptionKey();
        if (configured != null && !configured.isBlank()) {
            byte[] decoded = Base64.getDecoder().decode(configured.trim());
            if (decoded.length != 32) {
                throw new IllegalStateException("APP_ENCRYPTION_KEY must decode to exactly 32 bytes (AES-256).");
            }
            return new SecretKeySpec(decoded, "AES");
        }
        Path dataDir = Path.of(properties.dataDir() == null || properties.dataDir().isBlank() ? "./data" : properties.dataDir());
        Path keyFile = dataDir.resolve(".secret.key");
        try {
            Files.createDirectories(dataDir);
            if (Files.exists(keyFile)) {
                byte[] decoded = Base64.getDecoder().decode(Files.readString(keyFile, StandardCharsets.UTF_8).trim());
                return new SecretKeySpec(decoded, "AES");
            }
            KeyGenerator kg = KeyGenerator.getInstance("AES");
            kg.init(256, random);
            SecretKey generated = kg.generateKey();
            Files.writeString(keyFile, Base64.getEncoder().encodeToString(generated.getEncoded()), StandardCharsets.UTF_8);
            return generated;
        } catch (Exception e) {
            throw new IllegalStateException("Could not initialize encryption key at " + keyFile, e);
        }
    }

    public String encrypt(String plaintext) {
        if (plaintext == null || plaintext.isBlank()) {
            return null;
        }
        try {
            byte[] iv = new byte[GCM_IV_LENGTH];
            random.nextBytes(iv);
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE, key, new GCMParameterSpec(GCM_TAG_BITS, iv));
            byte[] ciphertext = cipher.doFinal(plaintext.getBytes(StandardCharsets.UTF_8));
            ByteBuffer buffer = ByteBuffer.allocate(iv.length + ciphertext.length);
            buffer.put(iv);
            buffer.put(ciphertext);
            return Base64.getEncoder().encodeToString(buffer.array());
        } catch (Exception e) {
            throw new IllegalStateException("Failed to encrypt token", e);
        }
    }

    public String decrypt(String encoded) {
        if (encoded == null || encoded.isBlank()) {
            return null;
        }
        try {
            byte[] raw = Base64.getDecoder().decode(encoded);
            byte[] iv = new byte[GCM_IV_LENGTH];
            byte[] ciphertext = new byte[raw.length - GCM_IV_LENGTH];
            ByteBuffer buffer = ByteBuffer.wrap(raw);
            buffer.get(iv);
            buffer.get(ciphertext);
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(GCM_TAG_BITS, iv));
            return new String(cipher.doFinal(ciphertext), StandardCharsets.UTF_8);
        } catch (Exception e) {
            throw new IllegalStateException("Failed to decrypt token", e);
        }
    }
}
