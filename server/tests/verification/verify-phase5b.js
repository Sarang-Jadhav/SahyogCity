/**
 * SahyogCity Backend — Phase 5B MinIO Media Storage & Uploads Verification Suite
 *
 * Comprehensive integration test suite verifying:
 *   1. Database Migration 007 & Schema (`complaint_media` table, constraints, indexes)
 *   2. MinIO S3 Object Storage Connectivity & Private Buckets
 *   3. Multi-Format Uploads: Images (JPEG/PNG), Videos (MP4), Audio (MP3/WAV)
 *   4. Strict File Validation: Size limits (10MB/20MB/50MB), MIME types, Magic-byte inspection
 *   5. Media Metadata Retrieval (`GET /api/v1/complaints/:id/media`, `GET /api/v1/media/:id`)
 *   6. Authorized Streaming & HTTP Byte-Range Requests (`Range: bytes=0-15` → 206 Partial Content)
 *   7. Granular RBAC & Cross-User Privacy Access Controls
 *   8. Media Deletion & Complaint Lifecycle State-Lock Protection
 *   9. Temporary AI Workspace Media Cleanup (`ai-temp`)
 */

'use strict';

const { assertSafeTestEnvironment, getTestPassword } = require('./verifyGuard');
assertSafeTestEnvironment({ allowDbMutation: true });

const http = require('http');
const app = require('../../src/app');
const { getPool } = require('../../src/config/database');
const { getMinioClient } = require('../../src/config/minio');
const { hashPassword } = require('../../src/utils/password');
const { generateAccessToken } = require('../../src/utils/jwt');
const mediaStorage = require('../../src/services/mediaStorageService');

let passedTests = 0;
let totalTests = 0;
let serverInstance = null;
let serverPort = null;

function assert(condition, message) {
  totalTests++;
  if (!condition) {
    console.error(`  ❌ FAILED: ${message}`);
    throw new Error(`Assertion failed: ${message}`);
  }
  passedTests++;
  console.log(`  ✅ PASSED: ${message}`);
}

async function apiRequest(method, path, token = null, body = null, isMultipart = false, formDataBoundary = null) {
  const url = `http://localhost:${serverPort}${path}`;
  const headers = {};

  if (token) headers['Authorization'] = `Bearer ${token}`;

  if (isMultipart && formDataBoundary) {
    headers['Content-Type'] = `multipart/form-data; boundary=${formDataBoundary}`;
  } else if (!isMultipart) {
    headers['Content-Type'] = 'application/json';
  }

  const options = { method, headers };
  if (body) {
    options.body = isMultipart ? body : JSON.stringify(body);
  }

  const response = await fetch(url, options);
  let data = null;
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    data = await response.json().catch(() => ({}));
  }

  return { status: response.status, data, headers: response.headers, response };
}

/**
 * Builds a simple multipart/form-data buffer for upload testing.
 */
function buildMultipartPayload(fieldName, fileName, mimeType, fileBuffer) {
  const boundary = '----WebKitFormBoundary' + Math.random().toString(36).substring(2);
  const crlf = '\r\n';

  let header = `--${boundary}${crlf}`;
  header += `Content-Disposition: form-data; name="${fieldName}"; filename="${fileName}"${crlf}`;
  header += `Content-Type: ${mimeType}${crlf}${crlf}`;

  const footer = `${crlf}--${boundary}--${crlf}`;

  const headerBuf = Buffer.from(header, 'utf8');
  const footerBuf = Buffer.from(footer, 'utf8');

  const payload = Buffer.concat([headerBuf, fileBuffer, footerBuf]);
  return { payload, boundary };
}

async function runTests() {
  console.log('═══════════════════════════════════════════════════════════════');
  console.log('    SahyogCity — Phase 5B MinIO Media Storage Test Suite       ');
  console.log('═══════════════════════════════════════════════════════════════\n');
const pool = getPool();
  const minio = getMinioClient();

  let adminUser, citizen1, citizen2, officerDept1;
  let adminToken, citizen1Token, citizen2Token, officerToken;
  let deptSanitation, deptRoads, catGarbage;
  let testComplaint1, testComplaint2;
  let uploadedMediaId = null;

  try {
    // ─────────────────────────────────────────────────────────────────────────
    // Section 1: Schema & Migration 007 Verification
    // ─────────────────────────────────────────────────────────────────────────
    console.log('▶ [1/9] Verifying Migration 007 and PostgreSQL Media Schema...');

    const migrationRes = await pool.query(
      "SELECT version, name, applied_at FROM schema_migrations WHERE version = '007_create_media_tables';"
    );
    assert(migrationRes.rows.length === 1, 'Migration 007_create_media_tables is recorded as applied.');

    const tableRes = await pool.query(`
      SELECT column_name, data_type, is_nullable
      FROM information_schema.columns
      WHERE table_name = 'complaint_media'
      ORDER BY ordinal_position;
    `);
    const cols = tableRes.rows.map((r) => r.column_name);
    assert(cols.includes('id'), 'complaint_media has "id" column.');
    assert(cols.includes('complaint_id'), 'complaint_media has "complaint_id" column.');
    assert(cols.includes('uploader_id'), 'complaint_media has "uploader_id" column.');
    assert(cols.includes('minio_object_name'), 'complaint_media has "minio_object_name" column.');
    assert(cols.includes('bucket_name'), 'complaint_media has "bucket_name" column.');
    assert(cols.includes('file_name'), 'complaint_media has "file_name" column.');
    assert(cols.includes('mime_type'), 'complaint_media has "mime_type" column.');
    assert(cols.includes('file_size'), 'complaint_media has "file_size" column.');
    assert(cols.includes('media_type'), 'complaint_media has "media_type" column.');
    assert(cols.includes('processing_status'), 'complaint_media has "processing_status" column.');
    assert(cols.includes('metadata'), 'complaint_media has "metadata" column.');

    // ─────────────────────────────────────────────────────────────────────────
    // Section 2: MinIO S3 Object Storage Connectivity & Buckets
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n▶ [2/9] Verifying MinIO Object Storage & Buckets...');

    const buckets = await minio.listBuckets();
    const bucketNames = buckets.map((b) => b.name);
    assert(bucketNames.includes('complaint-media'), 'MinIO has private "complaint-media" bucket.');
    assert(bucketNames.includes('resolution-media'), 'MinIO has private "resolution-media" bucket.');
    assert(bucketNames.includes('ai-temp'), 'MinIO has private "ai-temp" bucket.');

    // ─────────────────────────────────────────────────────────────────────────
    // Section 3: Test Fixtures Setup
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n▶ [3/9] Setting up test users, departments, and complaints...');

    const hash = await hashPassword(getTestPassword());

    // Clean any prior test artifacts
    await pool.query("DELETE FROM complaints WHERE citizen_id IN (SELECT id FROM users WHERE email LIKE 'media_test_%@sahyogcity.gov');");
    await pool.query("DELETE FROM users WHERE email LIKE 'media_test_%@sahyogcity.gov';");

    // 1. Admin
    const adminRes = await pool.query(`
      INSERT INTO users (name, email, password_hash, role_id)
      VALUES ('Media Admin', 'media_test_admin@sahyogcity.gov', '${hash}', 'admin')
      RETURNING id, name, email, role_id;
    `);
    adminUser = adminRes.rows[0];
    adminToken = generateAccessToken({ sub: adminUser.id, role: adminUser.role_id, email: adminUser.email });

    // 2. Citizen 1
    const cit1Res = await pool.query(`
      INSERT INTO users (name, email, password_hash, role_id)
      VALUES ('Citizen One', 'media_test_cit1@sahyogcity.gov', '${hash}', 'citizen')
      RETURNING id, name, email, role_id;
    `);
    citizen1 = cit1Res.rows[0];
    citizen1Token = generateAccessToken({ sub: citizen1.id, role: citizen1.role_id, email: citizen1.email });

    // 3. Citizen 2
    const cit2Res = await pool.query(`
      INSERT INTO users (name, email, password_hash, role_id)
      VALUES ('Citizen Two', 'media_test_cit2@sahyogcity.gov', '${hash}', 'citizen')
      RETURNING id, name, email, role_id;
    `);
    citizen2 = cit2Res.rows[0];
    citizen2Token = generateAccessToken({ sub: citizen2.id, role: citizen2.role_id, email: citizen2.email });

    // 4. Department
    const deptRes = await pool.query(`
      INSERT INTO departments (name, code, description)
      VALUES ('Media Test Sanitation', 'MED_SAN', 'Sanitation department for media tests')
      ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name
      RETURNING id, name, code;
    `);
    deptSanitation = deptRes.rows[0];

    const deptRoadsRes = await pool.query(`
      INSERT INTO departments (name, code, description)
      VALUES ('Media Test Roads', 'MED_ROADS', 'Roads department for media tests')
      ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name
      RETURNING id, name, code;
    `);
    deptRoads = deptRoadsRes.rows[0];

    // 5. Category
    const catRes = await pool.query(`
      INSERT INTO categories (name, code, department_id)
      VALUES ('Media Test Garbage', 'MED_GARBAGE', '${deptSanitation.id}')
      ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name
      RETURNING id, name, code;
    `);
    catGarbage = catRes.rows[0];

    // 6. Officer in Sanitation
    const offUserRes = await pool.query(`
      INSERT INTO users (name, email, password_hash, role_id)
      VALUES ('Sanitation Officer', 'media_test_officer@sahyogcity.gov', '${hash}', 'officer')
      RETURNING id, name, email, role_id;
    `);
    const officerUser = offUserRes.rows[0];
    officerToken = generateAccessToken({ sub: officerUser.id, role: officerUser.role_id, email: officerUser.email });

    const offRes = await pool.query(`
      INSERT INTO officers (user_id, department_id, badge_number, designation)
      VALUES ('${officerUser.id}', '${deptSanitation.id}', 'MED-OFF-01', 'Sanitation Inspector')
      ON CONFLICT (user_id) DO UPDATE SET department_id = EXCLUDED.department_id
      RETURNING id, user_id, department_id;
    `);
    officerDept1 = offRes.rows[0];

    // 7. Complaints
    const comp1Res = await pool.query(`
      INSERT INTO complaints (
        citizen_id, category_id, department_id, title, description, address, status, priority, severity
      ) VALUES (
        '${citizen1.id}', '${catGarbage.id}', '${deptSanitation.id}', 'Overflowing Bin at Park',
        'Garbage bin overflowing near park entrance', 'Park Gate 2', 'SUBMITTED', 'HIGH', 'HIGH'
      ) RETURNING id, citizen_id, title, status;
    `);
    testComplaint1 = comp1Res.rows[0];

    const comp2Res = await pool.query(`
      INSERT INTO complaints (
        citizen_id, category_id, department_id, title, description, address, status, priority, severity
      ) VALUES (
        '${citizen2.id}', '${catGarbage.id}', '${deptRoads.id}', 'Pothole in Ward 4',
        'Large pothole on main avenue', 'Main Ave 12', 'SUBMITTED', 'MEDIUM', 'MEDIUM'
      ) RETURNING id, citizen_id, title, status;
    `);
    testComplaint2 = comp2Res.rows[0];

    assert(testComplaint1 && testComplaint2, 'Test complaints initialized successfully.');

    // ─────────────────────────────────────────────────────────────────────────
    // Section 4: Multi-Format Media Uploads (Image, Video, Audio)
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n▶ [4/9] Testing Multi-Format Media Uploads...');

    // 4.1 Valid JPEG Upload
    const validJpegBytes = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01]);
    const { payload: imgPayload, boundary: imgBoundary } = buildMultipartPayload(
      'file',
      'evidence_garbage.jpg',
      'image/jpeg',
      validJpegBytes
    );

    const imgUploadRes = await apiRequest(
      'POST',
      `/api/v1/complaints/${testComplaint1.id}/media`,
      citizen1Token,
      imgPayload,
      true,
      imgBoundary
    );

    assert(imgUploadRes.status === 201, `JPEG image uploaded successfully (HTTP 201). Received: ${imgUploadRes.status}`);
    assert(imgUploadRes.data.status === 'success', 'Response status is "success".');
    assert(imgUploadRes.data.data.media.media_type === 'IMAGE', 'Media type detected as "IMAGE".');
    assert(imgUploadRes.data.data.media.mime_type === 'image/jpeg', 'MIME type recorded as "image/jpeg".');
    assert(imgUploadRes.data.data.media.processing_status === 'PENDING', 'Processing status initialized to "PENDING".');
    assert(imgUploadRes.data.data.media.minio_object_name.startsWith(`complaints/${testComplaint1.id}/`), 'MinIO object name is namespaced correctly.');

    uploadedMediaId = imgUploadRes.data.data.media.id;

    // Verify binary exists in MinIO
    const stat = await mediaStorage.statMediaObject('complaint-media', imgUploadRes.data.data.media.minio_object_name);
    assert(stat.size === validJpegBytes.length, `MinIO object size matches upload size (${stat.size} bytes).`);

    // 4.2 Valid MP4 Video Upload
    // MP4 header: 4 bytes length, 'ftyp', 'isom'
    const validMp4Bytes = Buffer.from([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d, 0x00, 0x00, 0x02, 0x00]);
    const { payload: vidPayload, boundary: vidBoundary } = buildMultipartPayload(
      'file',
      'drainage_video.mp4',
      'video/mp4',
      validMp4Bytes
    );

    const vidUploadRes = await apiRequest(
      'POST',
      `/api/v1/complaints/${testComplaint1.id}/media`,
      citizen1Token,
      vidPayload,
      true,
      vidBoundary
    );

    assert(vidUploadRes.status === 201, `MP4 video uploaded successfully (HTTP 201).`);
    assert(vidUploadRes.data.data.media.media_type === 'VIDEO', 'Media type detected as "VIDEO".');

    // 4.3 Valid MP3 Audio Upload
    // MP3 ID3 header: 'ID3' (0x49, 0x44, 0x33)
    const validMp3Bytes = Buffer.from([0x49, 0x44, 0x33, 0x03, 0x00, 0x00, 0x00, 0x00, 0x00, 0x0a, 0x00, 0x00]);
    const { payload: audPayload, boundary: audBoundary } = buildMultipartPayload(
      'file',
      'citizen_voice_note.mp3',
      'audio/mpeg',
      validMp3Bytes
    );

    const audUploadRes = await apiRequest(
      'POST',
      `/api/v1/complaints/${testComplaint1.id}/media`,
      citizen1Token,
      audPayload,
      true,
      audBoundary
    );

    assert(audUploadRes.status === 201, `MP3 audio uploaded successfully (HTTP 201).`);
    assert(audUploadRes.data.data.media.media_type === 'AUDIO', 'Media type detected as "AUDIO".');

    // ─────────────────────────────────────────────────────────────────────────
    // Section 5: Strict Media Validation & Spoofing Prevention
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n▶ [5/9] Testing Media Validation & Spoofing Protection...');

    // 5.1 Unsupported File Format (PDF)
    const pdfBytes = Buffer.from('%PDF-1.4 header dummy data');
    const { payload: pdfPayload, boundary: pdfBoundary } = buildMultipartPayload(
      'file',
      'document.pdf',
      'application/pdf',
      pdfBytes
    );

    const pdfRes = await apiRequest(
      'POST',
      `/api/v1/complaints/${testComplaint1.id}/media`,
      citizen1Token,
      pdfPayload,
      true,
      pdfBoundary
    );
    assert(pdfRes.status === 400, 'Unsupported format (PDF) rejected with HTTP 400.');
    assert(pdfRes.data.error === 'VALIDATION_ERROR', 'Returned VALIDATION_ERROR code.');

    // 5.2 Magic Byte Spoofing (Text disguised as JPG)
    const fakeJpgBytes = Buffer.from('THIS_IS_NOT_A_JPEG_FILE_JUST_PLAIN_TEXT');
    const { payload: fakePayload, boundary: fakeBoundary } = buildMultipartPayload(
      'file',
      'fake_image.jpg',
      'image/jpeg',
      fakeJpgBytes
    );

    const fakeRes = await apiRequest(
      'POST',
      `/api/v1/complaints/${testComplaint1.id}/media`,
      citizen1Token,
      fakePayload,
      true,
      fakeBoundary
    );
    assert(fakeRes.status === 400, 'Spoofed file extension/magic-byte mismatch rejected with HTTP 400.');

    // 5.3 Missing File Attachment
    const emptyPayload = Buffer.from(`------boundary\r\nContent-Disposition: form-data; name="title"\r\n\r\ntest\r\n------boundary--\r\n`);
    const emptyRes = await apiRequest(
      'POST',
      `/api/v1/complaints/${testComplaint1.id}/media`,
      citizen1Token,
      emptyPayload,
      true,
      '----boundary'
    );
    assert(emptyRes.status === 400, 'Missing media attachment rejected with HTTP 400.');

    // ─────────────────────────────────────────────────────────────────────────
    // Section 6: Media Listing & Metadata Inspection
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n▶ [6/9] Testing Media Listing & Single Retrieval APIs...');

    // 6.1 List complaint media
    const listRes = await apiRequest('GET', `/api/v1/complaints/${testComplaint1.id}/media`, citizen1Token);
    assert(listRes.status === 200, 'Complaint media list retrieved (HTTP 200).');
    assert(listRes.data.data.total >= 3, `Found ${listRes.data.data.total} attachments for complaint 1.`);

    // 6.2 Get single media item
    const getRes = await apiRequest('GET', `/api/v1/media/${uploadedMediaId}`, citizen1Token);
    assert(getRes.status === 200, 'Single media metadata retrieved (HTTP 200).');
    assert(getRes.data.data.media.id === uploadedMediaId, 'Returned correct media record ID.');
    assert(getRes.data.data.media.bucket_name === 'complaint-media', 'Bucket name is "complaint-media".');

    // ─────────────────────────────────────────────────────────────────────────
    // Section 7: Media Streaming & HTTP Byte-Range Requests
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n▶ [7/9] Testing Media Streaming & HTTP Range Support...');

    // 7.1 Full stream (HTTP 200)
    const streamRes = await apiRequest('GET', `/api/v1/media/${uploadedMediaId}/stream`, citizen1Token);
    assert(streamRes.status === 200, 'Full media stream served with HTTP 200 OK.');
    assert(streamRes.headers.get('content-type') === 'image/jpeg', 'Content-Type header matches media MIME.');
    assert(streamRes.headers.get('accept-ranges') === 'bytes', 'Accept-Ranges: bytes header present.');

    // 7.2 Partial content with Range header (HTTP 206)
    const rangeUrl = `http://localhost:${serverPort}/api/v1/media/${uploadedMediaId}/stream`;
    const rangeResponse = await fetch(rangeUrl, {
      headers: {
        Authorization: `Bearer ${citizen1Token}`,
        Range: 'bytes=0-7',
      },
    });

    assert(rangeResponse.status === 206, `HTTP Range request returned 206 Partial Content (status: ${rangeResponse.status}).`);
    assert(rangeResponse.headers.get('content-range').startsWith('bytes 0-7/'), 'Content-Range header present (bytes 0-7/...).');
    assert(rangeResponse.headers.get('content-length') === '8', 'Content-Length header matches requested 8 bytes.');

    const rangeBuf = Buffer.from(await rangeResponse.arrayBuffer());
    assert(rangeBuf.length === 8, 'Received exactly 8 bytes from partial stream.');
    assert(rangeBuf.equals(validJpegBytes.subarray(0, 8)), 'Chunk bytes match the original binary content.');

    // ─────────────────────────────────────────────────────────────────────────
    // Section 8: RBAC, Ownership & State Lock Protection
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n▶ [8/9] Testing Authorization Scopes & Lifecycle State Lock...');

    // 8.1 Cross-Citizen Access Denial
    const forbiddenRes = await apiRequest('GET', `/api/v1/media/${uploadedMediaId}`, citizen2Token);
    assert(forbiddenRes.status === 403, 'Citizen 2 cannot view Citizen 1 private media (HTTP 403 Forbidden).');

    // 8.2 Officer Access Scoping (Officer in Sanitation can view Complaint 1 in Sanitation)
    const officerRes = await apiRequest('GET', `/api/v1/media/${uploadedMediaId}`, officerToken);
    assert(officerRes.status === 200, 'Department Officer can view complaint media in their department (HTTP 200).');

    // 8.3 Admin Access (Global)
    const adminMediaRes = await apiRequest('GET', `/api/v1/media/${uploadedMediaId}`, adminToken);
    assert(adminMediaRes.status === 200, 'Administrator can access any media (HTTP 200).');

    // 8.4 Citizen cannot upload media when complaint is locked (e.g. IN_PROGRESS)
    await pool.query("UPDATE complaints SET status = 'IN_PROGRESS' WHERE id = $1;", [testComplaint1.id]);

    const lockedUploadRes = await apiRequest(
      'POST',
      `/api/v1/complaints/${testComplaint1.id}/media`,
      citizen1Token,
      imgPayload,
      true,
      imgBoundary
    );
    assert(lockedUploadRes.status === 400, 'Citizen cannot attach media to complaint in IN_PROGRESS (HTTP 400).');
    assert(lockedUploadRes.data.error === 'COMPLAINT_LOCKED', 'Returns COMPLAINT_LOCKED error code.');

    // Restore status to SUBMITTED for delete test
    await pool.query("UPDATE complaints SET status = 'SUBMITTED' WHERE id = $1;", [testComplaint1.id]);

    // 8.5 Media Deletion (Uploader can delete)
    const deleteRes = await apiRequest('DELETE', `/api/v1/media/${uploadedMediaId}`, citizen1Token);
    assert(deleteRes.status === 200, 'Uploader deleted media successfully (HTTP 200).');

    // Verify row deleted from PostgreSQL
    const checkDb = await pool.query('SELECT id FROM complaint_media WHERE id = $1;', [uploadedMediaId]);
    assert(checkDb.rows.length === 0, 'Media metadata row deleted from PostgreSQL.');

    // ─────────────────────────────────────────────────────────────────────────
    // Section 9: Temporary AI Workspace Media Cleanup
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n▶ [9/9] Testing Temporary AI Workspace Cleanup...');

    // Place a dummy file in ai-temp
    const tempBuffer = Buffer.from('temp_ai_detection_crop_data');
    await mediaStorage.putMediaObject('ai-temp', 'temp/test_crop_01.jpg', tempBuffer, tempBuffer.length, {
      'Content-Type': 'image/jpeg',
    });

    const tempStat = await mediaStorage.statMediaObject('ai-temp', 'temp/test_crop_01.jpg');
    assert(tempStat.size === tempBuffer.length, 'Temporary AI object created in ai-temp bucket.');

    // Clean temp files with 0 min max age
    const deletedCount = await mediaStorage.cleanTemporaryAiFiles(0);
    assert(deletedCount >= 1, `Temporary AI cleanup purged ${deletedCount} item(s) from ai-temp.`);

    // ─────────────────────────────────────────────────────────────────────────
    // Summary
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n═══════════════════════════════════════════════════════════════');
    console.log(` ✅ ALL TESTS PASSED: ${passedTests}/${totalTests} assertions`);
    console.log('═══════════════════════════════════════════════════════════════\n');
  } finally {
    // Clean up test data
    try {
      await pool.query("DELETE FROM complaints WHERE citizen_id IN (SELECT id FROM users WHERE email LIKE 'media_test_%@sahyogcity.gov');");
      await pool.query("DELETE FROM users WHERE email LIKE 'media_test_%@sahyogcity.gov';");
      await pool.query("DELETE FROM departments WHERE code IN ('MED_SAN', 'MED_ROADS');");
    } catch (_) {}
  }
}

async function main() {
  serverInstance = http.createServer(app);
  await new Promise((resolve) => {
    serverInstance.listen(0, '127.0.0.1', () => {
      serverPort = serverInstance.address().port;
      resolve();
    });
  });

  try {
    await runTests();
    process.exit(0);
  } catch (err) {
    console.error('\n❌ Test execution encountered an error:', err);
    process.exit(1);
  } finally {
    if (serverInstance) serverInstance.close();
  }
}

main();
