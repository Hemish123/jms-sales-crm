import "server-only";
import { promises as fs } from "fs";
import path from "path";
import crypto from "crypto";
import { S3Client, PutObjectCommand, GetObjectCommand } from "@aws-sdk/client-s3";
import { BlobServiceClient, type ContainerClient } from "@azure/storage-blob";

/**
 * File storage. STORAGE_DRIVER=local (default, ./uploads), s3
 * (AWS S3, Cloudflare R2, DigitalOcean Spaces, MinIO), or azure (Azure Blob Storage).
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

let azureContainerPromise: Promise<ContainerClient> | null = null;
function getAzureContainer() {
  if (!azureContainerPromise) {
    const connStr = process.env.AZURE_STORAGE_CONNECTION_STRING;
    if (!connStr) throw new Error("AZURE_STORAGE_CONNECTION_STRING is required when STORAGE_DRIVER=azure");
    const containerName = process.env.AZURE_STORAGE_CONTAINER || "uploads";
    const client = BlobServiceClient.fromConnectionString(connStr).getContainerClient(containerName);
    azureContainerPromise = client
      .createIfNotExists()
      .then(() => client)
      .catch((err) => {
        azureContainerPromise = null;
        throw err;
      });
  }
  return azureContainerPromise;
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
  if (driver === "azure") {
    const container = await getAzureContainer();
    await container.getBlockBlobClient(key).uploadData(data, { blobHTTPHeaders: { blobContentType: contentType } });
  } else if (driver === "s3") {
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
  if (driver === "azure") {
    const container = await getAzureContainer();
    return container.getBlockBlobClient(key).downloadToBuffer();
  }
  if (driver === "s3") {
    const res = await getS3().send(new GetObjectCommand({ Bucket: process.env.S3_BUCKET, Key: key }));
    const bytes = await res.Body!.transformToByteArray();
    return Buffer.from(bytes);
  }
  return fs.readFile(/*turbopackIgnore: true*/ localPath(key));
}
