import { copyFile, mkdir } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const input = path.normalize("src/assets/logo.png");
const assetOutput = path.normalize("src/assets/logo-cropped.png");
const publicOutput = path.normalize("public/logo-cropped.png");

async function readDimensions(file) {
  const metadata = await sharp(file).metadata();
  return {
    width: metadata.width ?? 0,
    height: metadata.height ?? 0,
  };
}

async function cropLogo() {
  const original = await readDimensions(input);

  await mkdir(path.dirname(assetOutput), { recursive: true });
  await mkdir(path.dirname(publicOutput), { recursive: true });

  await sharp(input)
    .ensureAlpha()
    .trim({
      background: { r: 0, g: 0, b: 0, alpha: 0 },
      threshold: 18,
    })
    .png({ compressionLevel: 9 })
    .toFile(assetOutput);

  const cropped = await readDimensions(assetOutput);
  await copyFile(assetOutput, publicOutput);

  const widthDelta = original.width - cropped.width;
  const heightDelta = original.height - cropped.height;

  console.log(`Original dimensions: ${original.width}x${original.height}`);
  console.log(`Cropped dimensions:  ${cropped.width}x${cropped.height}`);
  console.log(`Trim removed:         ${widthDelta}px wide, ${heightDelta}px tall`);
  console.log(`Saved cropped logo:   ${assetOutput}`);
  console.log(`Copied for Vite:      ${publicOutput}`);

  if (widthDelta === 0 && heightDelta === 0) {
    console.warn("Sharp trim did not change the image size. The visible artwork may already touch the PNG bounds.");
  }
}

cropLogo().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
