import { GetObjectCommand, PutObjectCommand, S3 } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

/*
 * Bills attached to claims live privately in DigitalOcean Spaces under
 * `payments/<companyId>/bills/<userId>/`, and bills of budget expenses
 * under `budget/<companyId>/bills/`. The browser uploads straight to
 * Spaces with a signed link (as agreements and chat files do), and reads
 * them back only through /api/payments/claims/<id>/bill or
 * /api/budget/expenses/<id>/bill after an access check.
 */

const storage = {
  client: new S3({
    forcePathStyle: false,
    endpoint: process.env.SPACES_ENDPOINT,
    region: 'us-east-1',
    credentials: {
      accessKeyId: process.env.SPACES_ACCESS_KEY_ID || '',
      secretAccessKey: process.env.SPACES_SECRET_KEY || '',
    },
  }),
  bucket: process.env.SPACES_NAME || '',
};

export const BILL_MAX_BYTES = 10 * 1024 * 1024;

const BILL_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
  'application/pdf',
];

export const billPrefix = (companyId: string, userId: string) =>
  `payments/${companyId}/bills/${userId}/`;

/** Bills of expenses typed into a company's Budget. */
export const budgetBillPrefix = (companyId: string) =>
  `budget/${companyId}/bills/`;

/** Why a bill can't be uploaded, or null. */
export function checkBill(type: string, size: number) {
  if (!BILL_TYPES.includes(type))
    return 'Attach a photo (JPG, PNG, HEIC) or a PDF of the bill.';
  if (!(size > 0) || size > BILL_MAX_BYTES)
    return 'The bill must be under 10 MB.';
  return null;
}

/** A signed link the browser can PUT one bill to, valid for 30 minutes. */
export async function presignBillUpload(
  key: string,
  type: string,
  size: number,
) {
  const url = await getSignedUrl(
    storage.client,
    new PutObjectCommand({
      Bucket: storage.bucket,
      Key: key,
      ACL: 'private',
      ContentType: type,
      ContentLength: size,
    }),
    {
      expiresIn: 30 * 60,
      signableHeaders: new Set(['content-type', 'content-length']),
    },
  );
  return { url, headers: { 'Content-Type': type } };
}

/** A link to see a bill for ten minutes. */
export function signedBillUrl(key: string, name: string, type: string) {
  const safe = name.replace(/[^\w\s.-]+/g, '').trim() || 'bill';
  return getSignedUrl(
    storage.client,
    new GetObjectCommand({
      Bucket: storage.bucket,
      Key: key,
      ResponseContentType: type,
      ResponseContentDisposition: `inline; filename="${safe}"`,
    }),
    { expiresIn: 10 * 60 },
  );
}

/** A bill's bytes, for Claude to read. */
export async function readBill(key: string) {
  const res = await storage.client.send(
    new GetObjectCommand({ Bucket: storage.bucket, Key: key }),
  );
  if (!res.Body) return null;
  return Buffer.from(await res.Body.transformToByteArray());
}
