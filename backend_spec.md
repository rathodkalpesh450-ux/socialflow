# Backend Architecture Specification

Since the runtime environment for this demo is Client-Side React, the full backend logic is mocked in `services/`. However, for production deployment, the following stack is required.

## 1. Database Schema (PostgreSQL)

```sql
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

CREATE TABLE users (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  email VARCHAR(255) UNIQUE NOT NULL,
  name VARCHAR(255),
  avatar TEXT,
  password_hash VARCHAR(255),
  role VARCHAR(50) DEFAULT 'EDITOR',
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE facebook_pages (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID REFERENCES users(id),
  page_id VARCHAR(255) UNIQUE NOT NULL,
  page_name VARCHAR(255),
  access_token TEXT NOT NULL, -- Long-Lived Page Access Token
  token_expires_at TIMESTAMP WITH TIME ZONE,
  category VARCHAR(100),
  tasks TEXT[], -- Array of tasks/permissions
  connected_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE posts (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  page_id UUID REFERENCES facebook_pages(id),
  caption TEXT,
  hashtags TEXT[], -- Array of strings
  post_type VARCHAR(20) NOT NULL, -- 'IMAGE', 'VIDEO', 'REEL', 'TEXT'
  status VARCHAR(50) DEFAULT 'DRAFT',
  scheduled_at TIMESTAMP WITH TIME ZONE,
  timezone VARCHAR(50) DEFAULT 'UTC',
  recurrence_rule TEXT, -- RRULE string
  media_urls JSONB, -- Array of S3 URLs
  fb_post_id VARCHAR(255),
  copyright_status VARCHAR(50) DEFAULT 'CHECKING',
  copyright_data JSONB, -- Stores the full analysis result
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE job_queue (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  post_id UUID REFERENCES posts(id),
  status VARCHAR(50) DEFAULT 'PENDING', -- PENDING, PROCESSING, COMPLETED, FAILED
  attempt_count INT DEFAULT 0,
  next_retry_at TIMESTAMP WITH TIME ZONE
);
```

## 2. API Endpoints

### Media Upload & Post Creation

**POST /api/upload/photo**
*   **Body**: `Multipart/Form-Data` (files), `caption`, `hashtags`, `scheduled_at`
*   **Logic**:
    1.  Validate file types (`image/jpeg`, `image/png`).
    2.  Upload to S3/Storage.
    3.  Create `Post` record with type `IMAGE`.
    4.  Add to Job Queue.

**POST /api/bulk/apply-global-caption**
*   **Body**: `{ post_ids: [], caption: string, hashtags: [], overwrite: boolean }`
*   **Logic**:
    1.  Verify ownership of posts.
    2.  Update `caption` and `hashtags` columns for specified IDs.
    3.  If `overwrite` is false, only update empty fields or append.

**POST /api/bulk/save-per-file**
*   **Body**: `{ updates: [{ id: string, caption: string, hashtags: [] }] }`
*   **Logic**:
    1.  Batch update posts with specific metadata.

**POST /api/bulk/import-csv**
*   **Body**: `Multipart/Form-Data` (csv file)
*   **Logic**:
    1.  Parse CSV.
    2.  Match filenames to existing uploaded media in session or temporary storage.
    3.  Return mapping of filename -> metadata.

### Copyright Detection

**POST /api/copyright/check**
*   **Body**: `Multipart/Form-Data` (video file) or `url`
*   **Logic**:
    1.  Extract audio track.
    2.  Generate fingerprint.
    3.  Match against database (e.g., Audible Magic, Pex, or Meta Rights Manager API).
    4.  Return `CLEAN`, `WARNING`, or `BLOCKED` with match details.

## 3. Worker Queue (Bull + Redis)

**File: `worker/publishQueue.ts`**

```typescript
import Queue from 'bull';
import { publishToFacebook } from './facebookApi';

const publishQueue = new Queue('facebook-publish', process.env.REDIS_URL);

publishQueue.process(async (job) => {
  const { postId, mediaUrls, caption, hashtags, accessToken, pageId, postType } = job.data;
  
  // Combine caption and hashtags
  const finalMessage = `${caption}\n\n${hashtags.join(' ')}`;
  
  // 1. Pre-flight Copyright Check (Double check before publish)
  if (postType === 'REEL' || postType === 'VIDEO') {
      const isClean = await verifyCopyrightStatus(postId);
      if (!isClean) throw new Error("Copyright violation detected during final check");
  }

  try {
    let result;
    if (postType === 'TEXT') {
        result = await createFeedPost(pageId, finalMessage, [], accessToken);
    } else if (postType === 'REEL') {
        const videoId = await uploadReel(mediaUrls[0], accessToken, pageId);
        result = await publishReel(pageId, videoId, finalMessage, accessToken);
    } else {
        const mediaIds = await Promise.all(mediaUrls.map(url => uploadUnpublishedMedia(url, accessToken, pageId)));
        result = await createFeedPost(pageId, finalMessage, mediaIds, accessToken);
    }
    return { success: true, fbId: result.id };
  } catch (error) {
    throw error;
  }
});
```

## 4. Docker Compose

```yaml
version: '3.8'
services:
  web:
    build: .
    ports:
      - "3000:3000"
    environment:
      - DATABASE_URL=postgres://user:pass@db:5432/socialflow
      - REDIS_URL=redis://redis:6379
      - FB_APP_ID=your_app_id
      - FB_APP_SECRET=your_app_secret
    depends_on:
      - db
      - redis
  
  worker:
    build: .
    command: npm run worker
    environment:
      - DATABASE_URL=postgres://user:pass@db:5432/socialflow
      - REDIS_URL=redis://redis:6379
    depends_on:
      - db
      - redis

  db:
    image: postgres:14
    environment:
      POSTGRES_USER: user
      POSTGRES_PASSWORD: pass
      POSTGRES_DB: socialflow
    volumes:
      - pgdata:/var/lib/postgresql/data

  redis:
    image: redis:6

volumes:
  pgdata:
```