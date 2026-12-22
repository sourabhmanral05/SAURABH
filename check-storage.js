// Checks the storage settings in .env by storing, downloading and deleting one small
// test file, through the same code the billing app uses.
//
//   npm run check
//   npm run check -- https://your-app-address     also checks uploads from that address
import dotenv from 'dotenv';
import { DeleteObjectCommand, ListBucketsCommand } from '@aws-sdk/client-s3';
import { createStorage } from './src/storage.js';

const FIXES = {
  InvalidAccessKeyId: 'The key ID is wrong or was revoked. Copy the current keys into .env.',
  SignatureDoesNotMatch: 'The secret key is wrong. Copy it into .env again.',
  AccessDenied: 'The key needs both read and write access to this bucket.',
  NoSuchBucket: 'There is no bucket with the S3_BUCKET name in .env.',
};

/** Gives a refused link the same error name the SDK would use, so FIXES applies to both. */
async function expectOk(response) {
  if (response.ok) return response;
  const code = (await response.text()).match(/<Code>(\w+)<\/Code>/)?.[1];
  throw Object.assign(new Error(`Storage answered ${response.status} ${code ?? ''}`), { name: code });
}

async function check(appAddress) {
  if (!process.env.S3_BUCKET) {
    const { client } = createStorage({ ...process.env, S3_BUCKET: 'not-chosen-yet' });
    const { Buckets = [] } = await client.send(new ListBucketsCommand({}));
    throw new Error(Buckets.length
      ? `Add S3_BUCKET="name" to .env. Your buckets: ${Buckets.map(bucket => bucket.Name).join(', ')}`
      : 'Create a bucket, then add S3_BUCKET="its name" to .env.');
  }

  const storage = createStorage(process.env);
  await storage.list();
  console.log(`OK  Signed in and found the bucket "${storage.bucket}"`);

  const text = 'Test file from check-storage.js';
  const { key, url } = await storage.uploadLink('storage-check.csv');
  try {
    await expectOk(await fetch(url, { method: 'PUT', body: text }));
    console.log('OK  Stored a test file');
    const download = await expectOk(await fetch(await storage.downloadLink(key)));
    if (await download.text() !== text) throw new Error('The test file came back different.');
    console.log('OK  Downloaded it again, unchanged');
  } finally {
    await storage.client.send(new DeleteObjectCommand({ Bucket: storage.bucket, Key: key }));
  }
  console.log('OK  Deleted the test file');

  // Browsers ask the bucket for permission (CORS) before a web page may upload to it.
  const answer = await fetch(url, {
    method: 'OPTIONS',
    headers: { origin: appAddress, 'access-control-request-method': 'PUT', 'access-control-request-headers': 'content-type' },
  });
  const allows = (what, value) => (answer.headers.get(`access-control-allow-${what}`) ?? '')
    .split(',').some(item => ['*', value].includes(item.trim().toLowerCase()));
  if (!answer.ok || !allows('origin', appAddress) || !allows('methods', 'put') || !allows('headers', 'content-type')) {
    throw new Error(`The bucket does not accept uploads from web pages at ${appAddress}. Add a CORS rule that allows PUT and the content-type header.`);
  }
  console.log(`OK  Web pages at ${appAddress} may upload`);
}

dotenv.config({ quiet: true, override: true });
try {
  await check(new URL(process.argv[2] ?? 'https://example.com').origin);
  console.log('\nStorage is ready.');
} catch (error) {
  console.error(`\nNOT READY: ${FIXES[error.name] ?? error.message}`);
  process.exitCode = 1;
}
