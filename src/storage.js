// File storage for the billing app, on any S3-compatible bucket (Neon Object Storage).
//
// Files travel directly between the browser and the bucket through short-lived signed
// links. The Worker only checks the user's login and signs links, so the storage keys
// never leave it.
import { GetObjectCommand, PutObjectCommand, S3Client, S3ServiceException, paginateListObjectsV2 } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

const SETTINGS = ['AWS_ENDPOINT_URL_S3', 'AWS_REGION', 'AWS_ACCESS_KEY_ID', 'AWS_SECRET_ACCESS_KEY', 'S3_BUCKET'];
const FOLDER = 'billing-files/';
const FILE_TYPES = /\.(csv|xlsx|xlsm|xls)$/i;
const LINK_SECONDS = 300;
const LIST_LIMIT = 500;

/** An error whose message is safe and useful to show to the user. */
class StorageError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const fileName = key => key.slice(key.lastIndexOf('/') + 1);

export function createStorage(env) {
  // Values pasted from a .env file often keep their quotes, which are never part of the value.
  const settings = Object.fromEntries(
    SETTINGS.map(name => [name, (env[name] ?? '').trim().replace(/^(["'])(.*)\1$/, '$2')]),
  );
  const missing = SETTINGS.filter(name => !settings[name]);
  if (missing.length) throw new StorageError(503, `File storage is not set up yet. Missing: ${missing.join(', ')}.`);

  const bucket = settings.S3_BUCKET;
  const client = new S3Client({
    endpoint: settings.AWS_ENDPOINT_URL_S3,
    region: settings.AWS_REGION,
    credentials: { accessKeyId: settings.AWS_ACCESS_KEY_ID, secretAccessKey: settings.AWS_SECRET_ACCESS_KEY },
    forcePathStyle: true, // Neon only accepts endpoint/bucket/key addresses.
    // By default the SDK signs a checksum of an empty file into upload links, which breaks real uploads.
    requestChecksumCalculation: 'WHEN_REQUIRED',
  });

  return {
    client,
    bucket,

    /** The newest files first, plus the total number stored. */
    async list() {
      const files = [];
      for await (const page of paginateListObjectsV2({ client }, { Bucket: bucket, Prefix: FOLDER })) {
        for (const { Key, Size, LastModified } of page.Contents ?? []) {
          const name = fileName(Key);
          if (name) files.push({ key: Key, name, size: Size, modified: LastModified.toISOString() });
        }
      }
      files.sort((a, b) => b.modified.localeCompare(a.modified));
      return { files: files.slice(0, LIST_LIMIT), total: files.length };
    },

    /** A link the browser can PUT one new file to. */
    async uploadLink(originalName) {
      // Keep the user's own name, apart from control characters and those Windows does not allow.
      const cleaned = String(originalName ?? '').replace(/[\p{Cc}\p{Cs}<>:"/\\|?*]/gu, '_');
      const name = [...cleaned].slice(-120).join('');
      if (!FILE_TYPES.test(name)) throw new StorageError(400, 'Only CSV and Excel files (.csv, .xlsx, .xlsm, .xls) can be stored.');
      // A random folder per upload means a new file can never overwrite an older one.
      const key = `${FOLDER}${new Date().toISOString().slice(0, 10)}/${crypto.randomUUID()}/${name}`;
      const url = await getSignedUrl(client, new PutObjectCommand({ Bucket: bucket, Key: key }), { expiresIn: LINK_SECONDS });
      return { key, url };
    },

    /** A link that downloads one stored file under its own name. */
    async downloadLink(key) {
      const name = fileName(key);
      if (!key.startsWith(FOLDER) || !name) throw new StorageError(400, 'Unknown file.');
      const encodedName = encodeURIComponent(name).replace(/[!'()*]/g, c => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
      const command = new GetObjectCommand({
        Bucket: bucket,
        Key: key,
        ResponseContentDisposition: `attachment; filename*=UTF-8''${encodedName}`,
      });
      return getSignedUrl(client, command, { expiresIn: LINK_SECONDS });
    },
  };
}

/** Allows only signed-in, all-plant users: storage holds every plant's files, like the Import Center. */
async function requireAllPlantSession(backend) {
  const response = await backend('/api/react/dashboard');
  if (response.status >= 300 && response.status < 400) throw new StorageError(401, 'Please sign in to continue.');
  const session = response.ok ? (await response.json().catch(() => null))?.session : null;
  if (!session) throw new StorageError(503, 'Your login could not be checked because the billing server is unavailable.');
  // When login is switched off in config.json nobody has been identified, so storage stays closed.
  if (!session.logged_in) throw new StorageError(401, 'Please sign in to continue.');
  if (!session.can_mutate) throw new StorageError(403, 'File storage is available to an administrator or all-plant session.');
}

/**
 * Answers /api/storage/* requests.
 * `backend(path)` must GET that path from the Flask app as the current user.
 */
export async function handleStorage(request, env, backend) {
  const json = (status, body) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
  const { pathname, searchParams } = new URL(request.url);
  try {
    await requireAllPlantSession(backend);
    const storage = createStorage(env);
    switch (`${request.method} ${pathname}`) {
      case 'GET /api/storage/files':
        return json(200, { ok: true, ...(await storage.list()) });
      case 'POST /api/storage/upload-link': {
        const body = await request.json().catch(() => null);
        return json(200, { ok: true, ...(await storage.uploadLink(body?.name)) });
      }
      case 'GET /api/storage/download-link':
        return json(200, { ok: true, url: await storage.downloadLink(searchParams.get('key') ?? '') });
      default:
        throw new StorageError(404, 'Unknown storage request.');
    }
  } catch (error) {
    if (error instanceof StorageError) return json(error.status, { ok: false, error: error.message });
    console.error('Storage request failed:', error);
    // The provider's error code (NoSuchBucket, InvalidAccessKeyId, ...) says what to fix without exposing details.
    const message = error instanceof S3ServiceException
      ? `File storage refused the request (${error.name}).`
      : 'File storage could not be reached. Check the AWS_ENDPOINT_URL_S3 setting.';
    return json(502, { ok: false, error: message });
  }
}
