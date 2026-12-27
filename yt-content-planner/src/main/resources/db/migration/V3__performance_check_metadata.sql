ALTER TABLE performance_checks ADD COLUMN video_title VARCHAR(300);
ALTER TABLE performance_checks ADD COLUMN thumbnail_url VARCHAR(500);
ALTER TABLE performance_checks ADD COLUMN published_at TIMESTAMP;
ALTER TABLE performance_checks ADD COLUMN youtube_channel_title VARCHAR(200);
ALTER TABLE performance_checks ADD COLUMN duration_sec INT;
