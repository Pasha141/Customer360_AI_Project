-- OTP hashes contain a 32-character salt, a colon, and a 64-character digest.
ALTER TABLE otp_verifications
  MODIFY COLUMN otp_hash CHAR(97) COLLATE utf8mb4_unicode_ci NOT NULL;
