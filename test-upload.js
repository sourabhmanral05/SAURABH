// Uploads a small text file to the "uploads" bucket, lists the bucket and reads the file back.
// Run it with: npm run test:upload
import { config } from 'dotenv';
import { Files } from 'files-sdk';
import { neon } from 'files-sdk/neon';

// `neon deploy` writes the storage settings to .env if that file exists, otherwise to .env.local.
config({ path: ['.env', '.env.local'], quiet: true });

const bucket = 'uploads';
const key = 'test/hello.txt';
const text = `Hello from Neon Object Storage! Written at ${new Date().toISOString()}`;

const files = new Files({ adapter: neon({ bucket }) });

await files.upload(key, text, { contentType: 'text/plain; charset=utf-8' });
console.log(`Uploaded ${key} to the bucket "${bucket}".`);

console.log(`\nFiles in "${bucket}":`);
for await (const file of files.listAll()) console.log(`  ${file.key}  (${file.size} bytes)`);

const contents = await (await files.download(key)).text();
console.log(`\nContents of ${key}, read back from the bucket:\n  ${contents}`);

if (contents !== text) throw new Error('The file came back different from what was uploaded.');
console.log('\nOK: the file came back exactly as it was uploaded.');
