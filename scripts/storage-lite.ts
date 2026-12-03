// Seed-time copy of src/lib/storage.ts (that module is server-only and cannot run under tsx).
import { promises as fs } from "fs";
import path from "path";
import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";

export async function putFileForSeed(key: string, data: Buffer, contentType: string) {
  if ((process.env.STORAGE_DRIVER ?? "local") === "s3") {
    const s3 = new S3Client({
      region: process.env.S3_REGION ?? "auto",
      endpoint: process.env.S3_ENDPOINT || undefined,
      forcePathStyle: !!process.env.S3_ENDPOINT,
      credentials: { accessKeyId: process.env.S3_ACCESS_KEY_ID ?? "", secretAccessKey: process.env.S3_SECRET_ACCESS_KEY ?? "" },
    });
    await s3.send(new PutObjectCommand({ Bucket: process.env.S3_BUCKET, Key: key, Body: data, ContentType: contentType }));
  } else {
    const p = path.resolve(process.env.UPLOAD_DIR ?? "./uploads", key);
    await fs.mkdir(path.dirname(p), { recursive: true });
    await fs.writeFile(p, data);
  }
  return key;
}
