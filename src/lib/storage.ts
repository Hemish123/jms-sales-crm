import "server-only";
import { promises as fs } from "fs";
import path from "path";
import crypto from "crypto";
import { S3Client, PutObjectCommand, GetObjectCommand } from "@aws-sdk/client-s3";

/**
 * File storage. STORAGE_DRIVER=local (default, ./uploads) or s3
 * (any S3-compatible bucket: AWS S3, Cloudflare R2, DigitalOcean Spaces, MinIO).
 */
const driver = process.env.STORAGE_DRIVER ?? "local";
const localRoot = path.resolve(/*turbopackIgnore: true*/ process.env.UPLOAD_DIR ?? "./uploads");

let s3: S3Client | null = null;
function getS3() {
  if (!s3) {
    s3 = new S3Client({
      region: process.env.S3_REGION ?? "auto",
      endpoint: process.env.S3_ENDPOINT || undefined,
      forcePathStyle: !!process.env.S3_ENDPOINT,
      credentials: {
        accessKeyId: process.env.S3_ACCESS_KEY_ID ?? "",
        secretAccessKey: process.env.S3_SECRET_ACCESS_KEY ?? "",
      },
    });
  }
  return s3;
}

function safeName(name: string) {
  return name.replace(/[^a-zA-Z0-9._-]+/g, "_").slice(-120);
}

export function newKey(folder: string, fileName: string) {
  return `${folder}/${new Date().toISOString().slice(0, 10)}/${crypto.randomUUID()}-${safeName(fileName)}`;
}

function localPath(key: string) {
  const p = path.resolve(/*turbopackIgnore: true*/ localRoot, key);
  if (!p.startsWith(localRoot + path.sep)) throw new Error("Invalid storage key");
  return p;
}

export async function putFile(key: string, data: Buffer, contentType: string): Promise<string> {
  if (driver === "s3") {
    await getS3().send(
      new PutObjectCommand({ Bucket: process.env.S3_BUCKET, Key: key, Body: data, ContentType: contentType }),
    );
  } else {
    const p = localPath(key);
    await fs.mkdir(/*turbopackIgnore: true*/ path.dirname(p), { recursive: true });
    await fs.writeFile(/*turbopackIgnore: true*/ p, data);
  }
  return key;
}

export async function getFile(key: string): Promise<Buffer> {
  if (driver === "s3") {
    const res = await getS3().send(new GetObjectCommand({ Bucket: process.env.S3_BUCKET, Key: key }));
    const bytes = await res.Body!.transformToByteArray();
    return Buffer.from(bytes);
  }
  return fs.readFile(/*turbopackIgnore: true*/ localPath(key));
}
